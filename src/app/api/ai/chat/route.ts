import { createParser } from "eventsource-parser";
import { NextRequest, NextResponse } from "next/server";
import * as z from "zod";
import { generateSystemPrompt } from "@/utils/ai-system-prompt";
import { getUserId } from "@/lib/db/user";
import { decryptApiKey } from "@/lib/api-server";
import {
  loadChatHistoryFromDb,
  retrievePlatformKnowledge,
} from "@/lib/ai/memory-rag";
import {
  extractUrlsFromText,
  fetchUrlContent,
  searchWeb,
  shouldTriggerWebSearch,
} from "@/lib/ai/web-search";

const rateLimitStore = new Map<string, { count: number; resetTime: number }>();

const RATE_LIMIT_WINDOW = 60 * 1000;
const RATE_LIMIT_MAX_REQUESTS = 40;

const chatSchema = z.object({
  message: z.string().min(1).max(12000),
  chatId: z.string().optional(),
  history: z
    .array(
      z.object({
        role: z.enum(["user", "model"]),
        parts: z.array(z.object({ text: z.string() })),
      }),
    )
    .optional()
    .default([]),
  model: z.string().default("gemini-2.5-flash"),
  apiKey: z.string().optional(),
  isEncrypted: z.boolean().default(true),
  university: z.string().optional().default("MEDICAPS"),
  degree: z.string().optional().default("BTECH_CSE"),
  year: z.string().optional().default("FIRST_YEAR"),
  semester: z.string().optional().default("FIRST_SEMESTER"),
  subject: z.string().optional().default("General"),
  provider: z.enum(["gemini", "openai", "deepseek", "custom"]).default("gemini"),
  baseUrl: z.string().optional(),
  enableWebSearch: z.boolean().optional().default(true),
  enableNotesRag: z.boolean().optional().default(true),
});

function getClientIP(request: NextRequest): string {
  const forwarded = request.headers.get("x-forwarded-for");
  const realIP = request.headers.get("x-real-ip");
  const cfConnectingIP = request.headers.get("cf-connecting-ip");

  if (forwarded) return forwarded.split(",")[0].trim();
  if (realIP) return realIP;
  if (cfConnectingIP) return cfConnectingIP;
  return "unknown";
}

function checkRateLimit(clientIP: string): {
  allowed: boolean;
  remaining: number;
} {
  const now = Date.now();
  const clientData = rateLimitStore.get(clientIP);

  if (!clientData || now > clientData.resetTime) {
    rateLimitStore.set(clientIP, {
      count: 1,
      resetTime: now + RATE_LIMIT_WINDOW,
    });
    return { allowed: true, remaining: RATE_LIMIT_MAX_REQUESTS - 1 };
  }

  if (clientData.count >= RATE_LIMIT_MAX_REQUESTS) {
    return { allowed: false, remaining: 0 };
  }

  clientData.count++;
  rateLimitStore.set(clientIP, clientData);

  return {
    allowed: true,
    remaining: RATE_LIMIT_MAX_REQUESTS - clientData.count,
  };
}

export async function POST(request: NextRequest) {
  try {
    const clientIP = getClientIP(request);
    const rateLimit = checkRateLimit(clientIP);

    if (!rateLimit.allowed) {
      return NextResponse.json(
        {
          error: "Too many requests. Please try again later.",
          retryAfter: RATE_LIMIT_WINDOW / 1000,
        },
        {
          status: 429,
          headers: {
            "X-RateLimit-Limit": RATE_LIMIT_MAX_REQUESTS.toString(),
            "X-RateLimit-Remaining": rateLimit.remaining.toString(),
            "X-RateLimit-Reset": (Date.now() + RATE_LIMIT_WINDOW).toString(),
          },
        },
      );
    }

    const body = await request.json();
    const validatedData = chatSchema.parse(body);

    const userId = await getUserId();
    if (!userId) {
      return NextResponse.json(
        { error: "User not authenticated", retryable: false },
        { status: 401 },
      );
    }

    // Resolve API key from server environment variables or encrypted client fallback
    let actualApiKey = "";
    if (validatedData.provider === "gemini") {
      actualApiKey = process.env.GEMINI_API_KEY || "";
    } else if (validatedData.provider === "openai") {
      actualApiKey = process.env.OPENAI_API_KEY || "";
    } else if (validatedData.provider === "deepseek") {
      actualApiKey = process.env.DEEPSEEK_API_KEY || "";
    }

    if (!actualApiKey && validatedData.apiKey) {
      try {
        actualApiKey = decryptApiKey(validatedData.apiKey, userId);
      } catch {
        // Ignore fallback decryption failure
      }
    }

    if (!actualApiKey) {
      return NextResponse.json(
        {
          error:
            "AI service is currently not configured by the administrator. Please configure the backend API key (GEMINI_API_KEY / OPENAI_API_KEY / DEEPSEEK_API_KEY).",
          retryable: false,
        },
        { status: 503 },
      );
    }

    const userMessage = validatedData.message.trim();
    const explicitUrls = extractUrlsFromText(userMessage);

    // Run Memory/Notes RAG, DB History load, Web Search, and URL Surfing in parallel
    const [dbHistory, memoryContext, webResults, fetchedPages] = await Promise.all([
      validatedData.chatId
        ? loadChatHistoryFromDb(validatedData.chatId, userId, 30)
        : Promise.resolve([]),
      validatedData.enableNotesRag
        ? retrievePlatformKnowledge(userId, userMessage, validatedData.chatId)
        : Promise.resolve(null),
      validatedData.enableWebSearch && shouldTriggerWebSearch(userMessage)
        ? searchWeb(userMessage, 5)
        : Promise.resolve([]),
      explicitUrls.length > 0
        ? Promise.all(explicitUrls.map((u) => fetchUrlContent(u, 3500))).then((pages) =>
            pages.filter((p): p is NonNullable<typeof p> => Boolean(p)),
          )
        : Promise.resolve([]),
    ]);

    // Merge DB history (authoritative) or client history, avoiding duplicating the latest user message
    let conversationHistory =
      dbHistory.length > 0 ? dbHistory : validatedData.history;

    if (conversationHistory.length > 0) {
      const last = conversationHistory[conversationHistory.length - 1];
      const lastText = last.parts.map((p) => p.text).join("").trim();
      if (last.role === "user" && lastText === userMessage) {
        conversationHistory = conversationHistory.slice(0, -1);
      }
    }

    const systemPrompt = await generateSystemPrompt({
      memoryContext,
      webResults,
      fetchedPages,
      subjectHint: validatedData.subject,
    });

    const geminiRequestBody = {
      systemInstruction: {
        parts: [{ text: systemPrompt }],
      },
      contents: [
        ...conversationHistory.map((msg) => ({
          role: msg.role,
          parts: msg.parts.map((part) => ({ text: part.text })),
        })),
        {
          role: "user",
          parts: [{ text: userMessage }],
        },
      ],
      generationConfig: {
        maxOutputTokens: 8192,
        temperature: 0.7,
        topP: 0.9,
      },
    };

    const openaiMessages = [
      {
        role: "system",
        content: systemPrompt,
      },
      ...conversationHistory.map((msg) => ({
        role: msg.role === "model" ? "assistant" : "user",
        content: msg.parts.map((p) => p.text).join(""),
      })),
      {
        role: "user",
        content: userMessage,
      },
    ];

    const openaiRequestBody = {
      model: validatedData.model,
      messages: openaiMessages,
      temperature: 0.7,
      max_tokens: 8192,
      stream: true,
    };

    let apiUrl = "";
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
    };
    let bodyPayload: any;

    if (validatedData.provider === "gemini") {
      apiUrl = `https://generativelanguage.googleapis.com/v1beta/models/${validatedData.model}:streamGenerateContent?alt=sse&key=${actualApiKey}`;
      bodyPayload = geminiRequestBody;
    } else {
      if (validatedData.provider === "openai") {
        apiUrl = "https://api.openai.com/v1/chat/completions";
      } else if (validatedData.provider === "deepseek") {
        apiUrl = "https://api.deepseek.com/chat/completions";
      } else {
        const base = validatedData.baseUrl || "https://api.openai.com/v1";
        apiUrl = base.endsWith("/chat/completions")
          ? base
          : `${base.replace(/\/$/, "")}/chat/completions`;
      }
      headers["Authorization"] = `Bearer ${actualApiKey}`;
      bodyPayload = openaiRequestBody;
    }

    let response = await fetch(apiUrl, {
      method: "POST",
      headers,
      body: JSON.stringify(bodyPayload),
    });

    // If Gemini returns 404 (e.g., deprecated/retired model cached in browser), auto-discover an available model and retry
    if (response.status === 404 && validatedData.provider === "gemini") {
      try {
        const modelsRes = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models?key=${actualApiKey}`,
          { signal: AbortSignal.timeout(5000) },
        );
        if (modelsRes.ok) {
          const modelsData = await modelsRes.json();
          const available = (modelsData?.models || [])
            .filter(
              (m: any) =>
                Array.isArray(m.supportedGenerationMethods) &&
                m.supportedGenerationMethods.includes("generateContent"),
            )
            .map((m: any) => String(m.name || "").replace(/^models\//, ""));

          const preferredOrder = [
            "gemini-2.5-flash",
            "gemini-2.5-pro",
            "gemini-2.5-flash-lite",
            "gemini-flash-latest",
            "gemini-pro-latest",
          ];
          const fallbackModel =
            preferredOrder.find((p) => available.includes(p)) ||
            available.find((m: string) => m.includes("gemini") && m.includes("flash")) ||
            available.find((m: string) => m.includes("gemini"));

          if (fallbackModel && fallbackModel !== validatedData.model) {
            const retryUrl = `https://generativelanguage.googleapis.com/v1beta/models/${fallbackModel}:streamGenerateContent?alt=sse&key=${actualApiKey}`;
            response = await fetch(retryUrl, {
              method: "POST",
              headers,
              body: JSON.stringify(bodyPayload),
            });
          }
        }
      } catch (fallbackErr) {
        console.warn("Gemini fallback model discovery failed:", fallbackErr);
      }
    }

    if (!response.ok) {
      const errorText = await response.text();
      console.error("AI API error:", response.status, errorText);

      let errorDetails;
      try {
        errorDetails = JSON.parse(errorText);
      } catch {
        errorDetails = { error: { message: errorText } };
      }

      if (response.status === 400) {
        return NextResponse.json(
          {
            error: "Invalid API key or request. Please check your credentials.",
            details: errorDetails,
          },
          { status: 400 },
        );
      }

      if (response.status === 401 || response.status === 403) {
        return NextResponse.json(
          {
            error: "Authentication failed. Please check your API key permissions.",
            details: errorDetails,
          },
          { status: response.status },
        );
      }

      if (response.status === 429) {
        return NextResponse.json(
          {
            error:
              "Quota or Rate limit exceeded (429). Please wait a moment before trying again.",
            details: errorDetails,
            retryable: true,
          },
          { status: 429 },
        );
      }

      if (response.status === 503) {
        return NextResponse.json(
          {
            error:
              "The AI model is currently overloaded. Please try again in a few moments or switch models.",
            details: errorDetails,
            retryable: true,
          },
          { status: 503 },
        );
      }

      const upstreamMsg = errorDetails?.error?.message;
      return NextResponse.json(
        {
          error: upstreamMsg
            ? `AI service error (${response.status}): ${upstreamMsg}`
            : `AI service error (${response.status}). Please try again.`,
          details: errorDetails,
          retryable: response.status >= 500,
        },
        { status: response.status },
      );
    }

    const sourcesSummary = {
      notes: (memoryContext?.matchedNotes || []).map((n) => ({
        title: n.title,
        scope: n.scope,
        slug: n.slug,
      })),
      web: webResults.map((w) => ({
        title: w.title,
        url: w.url,
      })),
      pages: fetchedPages.map((p) => ({
        title: p.title,
        url: p.url,
      })),
    };

    const encoder = new TextEncoder();

    const stream = new ReadableStream({
      async start(controller) {
        try {
          if (
            sourcesSummary.notes.length > 0 ||
            sourcesSummary.web.length > 0 ||
            sourcesSummary.pages.length > 0
          ) {
            controller.enqueue(
              encoder.encode(`data: ${JSON.stringify({ sources: sourcesSummary })}\n\n`),
            );
          }

          const parser = createParser({
            onEvent: (event) => {
              try {
                if (event.data === "[DONE]") {
                  controller.enqueue(encoder.encode('data: {"done": true}\n\n'));
                  controller.close();
                  return;
                }

                const data = JSON.parse(event.data);
                let text = "";
                if (validatedData.provider === "gemini") {
                  text = data?.candidates?.[0]?.content?.parts?.[0]?.text || "";
                } else {
                  text = data?.choices?.[0]?.delta?.content || "";
                }
                if (text) {
                  controller.enqueue(
                    encoder.encode(`data: ${JSON.stringify({ text })}\n\n`),
                  );
                }
              } catch {
                // Ignore keep-alive chunks
              }
            },
          });

          if (!response.body) {
            throw new Error("No response body");
          }

          const reader = response.body.getReader();
          const decoder = new TextDecoder();

          while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            parser.feed(decoder.decode(value, { stream: true }));
          }

          controller.enqueue(encoder.encode('data: {"done": true}\n\n'));
          controller.close();
        } catch (error) {
          console.error("Streaming error:", error);
          const errorMessage =
            error instanceof Error ? error.message : "Stream error occurred";
          controller.enqueue(
            encoder.encode(
              `data: ${JSON.stringify({ error: errorMessage, retryable: true })}\n\n`,
            ),
          );
          controller.close();
        }
      },
    });

    return new NextResponse(stream, {
      status: 200,
      headers: {
        "Content-Type": "text/event-stream",
        "Cache-Control": "no-cache",
        Connection: "keep-alive",
        "Access-Control-Allow-Origin": "*",
        "X-RateLimit-Limit": RATE_LIMIT_MAX_REQUESTS.toString(),
        "X-RateLimit-Remaining": rateLimit.remaining.toString(),
      },
    });
  } catch (error) {
    console.error("Chat API Error:", error);

    if (error instanceof z.ZodError) {
      return NextResponse.json(
        {
          error: "Invalid request data",
          details: error.errors,
        },
        { status: 400 },
      );
    }

    return NextResponse.json(
      {
        error: "Internal server error. Please try again.",
        retryable: true,
      },
      { status: 500 },
    );
  }
}

export async function GET() {
  return NextResponse.json({ error: "Method not allowed" }, { status: 405 });
}
