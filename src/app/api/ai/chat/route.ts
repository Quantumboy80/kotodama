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
  message: z.string().min(1).max(20000),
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
  model: z.string().optional(),
  apiKey: z.string().optional(),
  isEncrypted: z.boolean().default(true),
  university: z.string().optional().default("MEDICAPS"),
  degree: z.string().optional().default("BTECH_CSE"),
  year: z.string().optional().default("FIRST_YEAR"),
  semester: z.string().optional().default("FIRST_SEMESTER"),
  subject: z.string().optional().default("General"),
  provider: z.enum(["auto", "gemini", "openai", "deepseek", "custom"]).default("auto"),
  baseUrl: z.string().optional(),
  enableWebSearch: z.boolean().optional().default(true),
  enableNotesRag: z.boolean().optional().default(true),
  mode: z
    .enum(["instant", "thinking", "deep-research", "guided-learning", "canvas"])
    .optional()
    .default("instant"),
  attachmentContext: z.string().max(30000).optional(),
  attachments: z
    .array(
      z.object({
        name: z.string(),
        mimeType: z.string(),
        data: z.string().max(4_500_000),
      }),
    )
    .max(4)
    .optional()
    .default([]),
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

function resolveProviderAndKey(
  requestedProvider: string,
  encryptedClientKey: string | undefined,
  userId: string,
): { provider: "gemini" | "openai" | "deepseek" | "custom"; apiKey: string } {
  const envGemini = process.env.GEMINI_API_KEY?.trim() || "";
  const envOpenai = process.env.OPENAI_API_KEY?.trim() || "";
  const envDeepseek = process.env.DEEPSEEK_API_KEY?.trim() || "";

  if (requestedProvider === "auto") {
    if (envGemini) return { provider: "gemini", apiKey: envGemini };
    if (envOpenai) return { provider: "openai", apiKey: envOpenai };
    if (envDeepseek) return { provider: "deepseek", apiKey: envDeepseek };
  } else if (requestedProvider === "gemini" && envGemini) {
    return { provider: "gemini", apiKey: envGemini };
  } else if (requestedProvider === "openai" && envOpenai) {
    return { provider: "openai", apiKey: envOpenai };
  } else if (requestedProvider === "deepseek" && envDeepseek) {
    return { provider: "deepseek", apiKey: envDeepseek };
  }

  // Fallback to any available server key
  if (envGemini) return { provider: "gemini", apiKey: envGemini };
  if (envOpenai) return { provider: "openai", apiKey: envOpenai };
  if (envDeepseek) return { provider: "deepseek", apiKey: envDeepseek };

  // Client encrypted key fallback
  if (encryptedClientKey) {
    try {
      const decrypted = decryptApiKey(encryptedClientKey, userId);
      if (decrypted) {
        const p =
          requestedProvider === "auto"
            ? "gemini"
            : (requestedProvider as "gemini" | "openai" | "deepseek" | "custom");
        return { provider: p, apiKey: decrypted };
      }
    } catch {
      // Ignore decryption errors
    }
  }

  return { provider: "gemini", apiKey: "" };
}

async function discoverGeminiCandidates(
  apiKey: string,
  excludeModels: Set<string>,
  preferHighReasoning: boolean,
): Promise<string[]> {
  const staticFallbacks = preferHighReasoning
    ? [
        "gemini-3.5-flash",
        "gemini-3.5-flash-lite",
        "gemini-3-flash-preview",
        "gemini-flash-latest",
        "gemini-pro-latest",
        "gemini-2.5-flash-lite",
        "gemini-2.5-pro",
      ]
    : [
        "gemini-3.5-flash-lite",
        "gemini-3.5-flash",
        "gemini-3-flash-preview",
        "gemini-flash-latest",
        "gemini-2.5-flash-lite",
      ];

  try {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models?key=${apiKey}`,
      { signal: AbortSignal.timeout(5000) },
    );
    if (!res.ok) {
      return staticFallbacks.filter((m) => !excludeModels.has(m));
    }
    const data = await res.json();
    const discovered: string[] = (data?.models || [])
      .filter(
        (m: any) =>
          Array.isArray(m.supportedGenerationMethods) &&
          m.supportedGenerationMethods.includes("generateContent"),
      )
      .map((m: any) => String(m.name || "").replace(/^models\//, ""))
      .filter(
        (name: string) =>
          name.includes("gemini") &&
          !name.includes("embedding") &&
          !name.includes("imagen") &&
          !name.includes("tts") &&
          !name.includes("audio") &&
          !excludeModels.has(name),
      );

    // Prioritize known good models, then sort remaining by version descending
    const merged = Array.from(
      new Set([
        ...staticFallbacks.filter((m) => discovered.includes(m) && !excludeModels.has(m)),
        ...discovered.sort((a, b) => b.localeCompare(a)),
      ]),
    );

    return merged.length > 0
      ? merged
      : staticFallbacks.filter((m) => !excludeModels.has(m));
  } catch {
    return staticFallbacks.filter((m) => !excludeModels.has(m));
  }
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

    const { provider, apiKey: actualApiKey } = resolveProviderAndKey(
      validatedData.provider,
      validatedData.apiKey,
      userId,
    );

    if (!actualApiKey) {
      return NextResponse.json(
        {
          error:
            "AI service is not configured yet. Please add GEMINI_API_KEY (or OPENAI_API_KEY / DEEPSEEK_API_KEY) in Vercel Environment Variables.",
          retryable: false,
        },
        { status: 503 },
      );
    }

    const userMessage = validatedData.message.trim();
    const fullUserPrompt = validatedData.attachmentContext
      ? `${userMessage}\n\n[Attached File Content]\n${validatedData.attachmentContext}`
      : userMessage;

    const explicitUrls = extractUrlsFromText(userMessage);
    const youtubeUrls = explicitUrls.filter((u) =>
      /(?:youtube\.com\/(?:watch\?v=|shorts\/)|youtu\.be\/)/i.test(u),
    );
    const webResultLimit = validatedData.mode === "deep-research" ? 8 : 5;
    const runWebSearch =
      (validatedData.enableWebSearch || validatedData.mode === "deep-research") &&
      shouldTriggerWebSearch(userMessage);

    const [dbHistory, memoryContext, webResults, fetchedPages] = await Promise.all([
      validatedData.chatId
        ? loadChatHistoryFromDb(validatedData.chatId, userId, 30)
        : Promise.resolve([]),
      validatedData.enableNotesRag
        ? retrievePlatformKnowledge(userId, userMessage, validatedData.chatId)
        : Promise.resolve(null),
      runWebSearch ? searchWeb(userMessage, webResultLimit) : Promise.resolve([]),
      explicitUrls.length > 0
        ? Promise.all(explicitUrls.map((u) => fetchUrlContent(u, 3500))).then((pages) =>
            pages.filter((p): p is NonNullable<typeof p> => Boolean(p)),
          )
        : Promise.resolve([]),
    ]);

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
      mode: validatedData.mode,
    });

    const preferHighReasoning =
      validatedData.mode === "thinking" || validatedData.mode === "deep-research";

    let response: Response;

    if (provider === "gemini") {
      const userParts: any[] = [{ text: fullUserPrompt }];

      for (const att of validatedData.attachments) {
        userParts.push({
          inlineData: {
            mimeType: att.mimeType,
            data: att.data,
          },
        });
      }

      if (youtubeUrls.length > 0) {
        userParts.push({
          fileData: {
            fileUri: youtubeUrls[0],
          },
        });
      }

      const buildGeminiBody = (parts: any[]) => ({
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
            parts,
          },
        ],
        generationConfig: {
          maxOutputTokens: 8192,
          temperature: validatedData.mode === "thinking" ? 0.5 : 0.7,
          topP: 0.9,
        },
      });

      const geminiRequestBody = buildGeminiBody(userParts);

      const initialModel = preferHighReasoning
        ? "gemini-3.5-flash"
        : "gemini-3.5-flash-lite";
      const triedModels = new Set<string>([initialModel]);

      response = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${initialModel}:streamGenerateContent?alt=sse&key=${actualApiKey}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(geminiRequestBody),
        },
      );

      if (response.status === 404 || response.status === 400) {
        const candidates = await discoverGeminiCandidates(
          actualApiKey,
          triedModels,
          preferHighReasoning,
        );

        for (const candidate of candidates.slice(0, 4)) {
          if (triedModels.has(candidate)) continue;
          triedModels.add(candidate);

          const retryRes = await fetch(
            `https://generativelanguage.googleapis.com/v1beta/models/${candidate}:streamGenerateContent?alt=sse&key=${actualApiKey}`,
            {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify(geminiRequestBody),
            },
          );

          response = retryRes;
          if (retryRes.ok || (retryRes.status !== 404 && retryRes.status !== 400)) {
            break;
          }
        }
      }

      // If YouTube fileData caused a 400, retry without fileData using fetched webpage/web context
      if (response.status === 400 && youtubeUrls.length > 0) {
        const partsWithoutFileData = userParts.filter((p) => !p.fileData);
        const lastTried = Array.from(triedModels).pop() || initialModel;
        response = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${lastTried}:streamGenerateContent?alt=sse&key=${actualApiKey}`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(buildGeminiBody(partsWithoutFileData)),
          },
        );
      }
    } else {
      let apiUrl = "https://api.openai.com/v1/chat/completions";
      let defaultModel = preferHighReasoning ? "o3-mini" : "gpt-4o-mini";

      if (provider === "deepseek") {
        apiUrl = "https://api.deepseek.com/chat/completions";
        defaultModel = preferHighReasoning ? "deepseek-reasoner" : "deepseek-chat";
      } else if (provider === "custom") {
        const base = validatedData.baseUrl || "https://api.openai.com/v1";
        apiUrl = base.endsWith("/chat/completions")
          ? base
          : `${base.replace(/\/$/, "")}/chat/completions`;
        defaultModel = validatedData.model || "gpt-4o-mini";
      }

      const imageAttachments = validatedData.attachments.filter((a) =>
        a.mimeType.startsWith("image/"),
      );
      const userMessageContent: any =
        imageAttachments.length > 0
          ? [
              { type: "text", text: fullUserPrompt },
              ...imageAttachments.map((img) => ({
                type: "image_url",
                image_url: { url: `data:${img.mimeType};base64,${img.data}` },
              })),
            ]
          : fullUserPrompt;

      const openaiMessages = [
        { role: "system", content: systemPrompt },
        ...conversationHistory.map((msg) => ({
          role: msg.role === "model" ? "assistant" : "user",
          content: msg.parts.map((p) => p.text).join(""),
        })),
        { role: "user", content: userMessageContent },
      ];

      response = await fetch(apiUrl, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${actualApiKey}`,
        },
        body: JSON.stringify({
          model: defaultModel,
          messages: openaiMessages,
          temperature: 0.7,
          max_tokens: 8192,
          stream: true,
        }),
      });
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
            error: "Rate limit reached. Please wait a moment and try again.",
            details: errorDetails,
            retryable: true,
          },
          { status: 429 },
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
                if (provider === "gemini") {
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
