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
import {
  queryConnectedWorkspaces,
  type WorkspaceConnector,
} from "@/lib/ai/connectors";

const rateLimitStore = new Map<string, { count: number; resetTime: number }>();

const RATE_LIMIT_WINDOW = 60 * 1000;
const RATE_LIMIT_MAX_REQUESTS = 60;
let roundRobinCounter = 0;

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
  provider: z
    .enum(["auto", "gemini", "openai", "deepseek", "custom"])
    .default("auto"),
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
  connectors: z
    .array(
      z.object({
        id: z.string(),
        type: z.enum(["github", "notion", "gdrive", "mcp", "web"]),
        name: z.string(),
        enabled: z.boolean(),
        config: z.object({
          repoOrUser: z.string().optional(),
          token: z.string().optional(),
          url: z.string().optional(),
          mcpUrl: z.string().optional(),
        }),
      }),
    )
    .max(8)
    .optional()
    .default([]),
});

function checkRateLimit(rateKey: string): {
  allowed: boolean;
  remaining: number;
} {
  const now = Date.now();
  if (rateLimitStore.size > 5000) {
    for (const [k, v] of rateLimitStore.entries()) {
      if (now > v.resetTime) rateLimitStore.delete(k);
    }
  }

  const entry = rateLimitStore.get(rateKey);
  if (!entry || now > entry.resetTime) {
    rateLimitStore.set(rateKey, {
      count: 1,
      resetTime: now + RATE_LIMIT_WINDOW,
    });
    return { allowed: true, remaining: RATE_LIMIT_MAX_REQUESTS - 1 };
  }

  if (entry.count >= RATE_LIMIT_MAX_REQUESTS) {
    return { allowed: false, remaining: 0 };
  }

  entry.count++;
  rateLimitStore.set(rateKey, entry);

  return {
    allowed: true,
    remaining: RATE_LIMIT_MAX_REQUESTS - entry.count,
  };
}

function splitKeys(raw?: string): string[] {
  if (!raw) return [];
  return raw
    .split(",")
    .map((k) => k.trim())
    .filter(Boolean);
}

function rotateKeys(keys: string[]): string[] {
  if (keys.length <= 1) return keys;
  const offset = roundRobinCounter++ % keys.length;
  return [...keys.slice(offset), ...keys.slice(0, offset)];
}

async function discoverGeminiCandidates(
  apiKey: string,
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
      { signal: AbortSignal.timeout(4000) },
    );
    if (!res.ok) return staticFallbacks;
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
          !name.includes("audio"),
      );

    const merged = Array.from(
      new Set([
        ...staticFallbacks.filter((m) => discovered.includes(m)),
        ...discovered.sort((a, b) => b.localeCompare(a)),
      ]),
    );
    return merged.length > 0 ? merged : staticFallbacks;
  } catch {
    return staticFallbacks;
  }
}

interface ProviderAttempt {
  provider: "gemini" | "openai" | "deepseek" | "custom";
  model: string;
  apiKey: string;
  baseUrl?: string;
}

export async function POST(request: NextRequest) {
  try {
    const userId = await getUserId();
    if (!userId) {
      return NextResponse.json(
        { error: "User not authenticated", retryable: false },
        { status: 401 },
      );
    }

    const rateLimit = checkRateLimit(`user:${userId}`);
    if (!rateLimit.allowed) {
      return NextResponse.json(
        {
          error: "Too many requests. Please wait a moment and try again.",
          retryAfter: RATE_LIMIT_WINDOW / 1000,
        },
        {
          status: 429,
          headers: {
            "X-RateLimit-Limit": RATE_LIMIT_MAX_REQUESTS.toString(),
            "X-RateLimit-Remaining": rateLimit.remaining.toString(),
          },
        },
      );
    }

    const body = await request.json();
    const validatedData = chatSchema.parse(body);

    const geminiKeys = rotateKeys(splitKeys(process.env.GEMINI_API_KEY));
    const openaiKeys = rotateKeys(splitKeys(process.env.OPENAI_API_KEY));
    const deepseekKeys = rotateKeys(splitKeys(process.env.DEEPSEEK_API_KEY));

    let decryptedClientKey = "";
    if (validatedData.apiKey) {
      try {
        decryptedClientKey = decryptApiKey(validatedData.apiKey, userId);
      } catch {
        // Ignore decryption failure
      }
    }

    if (
      geminiKeys.length === 0 &&
      openaiKeys.length === 0 &&
      deepseekKeys.length === 0 &&
      !decryptedClientKey
    ) {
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

    const [dbHistory, memoryContext, webResults, fetchedPages, connectorResults] =
      await Promise.all([
        validatedData.chatId
          ? loadChatHistoryFromDb(validatedData.chatId, userId, 30)
          : Promise.resolve([]),
        validatedData.enableNotesRag
          ? retrievePlatformKnowledge(userId, userMessage, validatedData.chatId)
          : Promise.resolve(null),
        runWebSearch
          ? searchWeb(userMessage, webResultLimit)
          : Promise.resolve([]),
        explicitUrls.length > 0
          ? Promise.all(
              explicitUrls.map((u) => fetchUrlContent(u, 3500)),
            ).then((pages) =>
              pages.filter((p): p is NonNullable<typeof p> => Boolean(p)),
            )
          : Promise.resolve([]),
        validatedData.connectors.length > 0
          ? queryConnectedWorkspaces(
              validatedData.connectors as WorkspaceConnector[],
              userMessage,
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
      connectorResults,
      subjectHint: validatedData.subject,
      mode: validatedData.mode,
    });

    const preferHighReasoning =
      validatedData.mode === "thinking" ||
      validatedData.mode === "deep-research";

    // Build ordered failover queue across all configured providers & models
    const attempts: ProviderAttempt[] = [];

    if (validatedData.provider === "custom" && decryptedClientKey) {
      attempts.push({
        provider: "custom",
        model: validatedData.model || "gpt-4o-mini",
        apiKey: decryptedClientKey,
        baseUrl: validatedData.baseUrl,
      });
    }

    for (const gKey of geminiKeys) {
      const primary = preferHighReasoning
        ? "gemini-3.5-flash"
        : "gemini-3.5-flash-lite";
      attempts.push({ provider: "gemini", model: primary, apiKey: gKey });
      attempts.push({
        provider: "gemini",
        model: preferHighReasoning
          ? "gemini-3.5-flash-lite"
          : "gemini-3.5-flash",
        apiKey: gKey,
      });
      attempts.push({
        provider: "gemini",
        model: "gemini-flash-latest",
        apiKey: gKey,
      });
    }

    for (const oKey of openaiKeys) {
      attempts.push({
        provider: "openai",
        model: preferHighReasoning ? "o3-mini" : "gpt-4o-mini",
        apiKey: oKey,
      });
      attempts.push({
        provider: "openai",
        model: "gpt-4o",
        apiKey: oKey,
      });
    }

    for (const dKey of deepseekKeys) {
      attempts.push({
        provider: "deepseek",
        model: preferHighReasoning ? "deepseek-reasoner" : "deepseek-chat",
        apiKey: dKey,
      });
    }

    if (attempts.length === 0 && decryptedClientKey) {
      attempts.push({
        provider: "gemini",
        model: "gemini-3.5-flash-lite",
        apiKey: decryptedClientKey,
      });
    }

    const buildGeminiBody = (includeYoutubeFileData: boolean) => {
      const userParts: any[] = [{ text: fullUserPrompt }];
      for (const att of validatedData.attachments) {
        userParts.push({
          inlineData: {
            mimeType: att.mimeType,
            data: att.data,
          },
        });
      }
      if (includeYoutubeFileData && youtubeUrls.length > 0) {
        userParts.push({ fileData: { fileUri: youtubeUrls[0] } });
      }
      return {
        systemInstruction: { parts: [{ text: systemPrompt }] },
        contents: [
          ...conversationHistory.map((msg) => ({
            role: msg.role,
            parts: msg.parts.map((part) => ({ text: part.text })),
          })),
          { role: "user", parts: userParts },
        ],
        generationConfig: {
          maxOutputTokens: 8192,
          temperature: validatedData.mode === "thinking" ? 0.5 : 0.7,
          topP: 0.9,
        },
      };
    };

    const buildOpenAIBody = (model: string) => {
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

      return {
        model,
        messages: [
          { role: "system", content: systemPrompt },
          ...conversationHistory.map((msg) => ({
            role: msg.role === "model" ? "assistant" : "user",
            content: msg.parts.map((p) => p.text).join(""),
          })),
          { role: "user", content: userMessageContent },
        ],
        temperature: 0.7,
        max_tokens: 8192,
        stream: true,
      };
    };

    let activeResponse: Response | null = null;
    let activeProvider: ProviderAttempt["provider"] = "gemini";
    let lastErrorStatus = 500;
    let lastErrorDetails: any = null;
    const triedGeminiModels = new Set<string>();
    let discoveredGemini = false;

    const executeAttempt = async (
      attempt: ProviderAttempt,
      includeYtFileData = true,
    ): Promise<Response | null> => {
      try {
        if (attempt.provider === "gemini") {
          triedGeminiModels.add(`${attempt.apiKey.slice(-6)}:${attempt.model}`);
          return await fetch(
            `https://generativelanguage.googleapis.com/v1beta/models/${attempt.model}:streamGenerateContent?alt=sse&key=${attempt.apiKey}`,
            {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify(buildGeminiBody(includeYtFileData)),
              signal: AbortSignal.timeout(25000),
            },
          );
        }

        let apiUrl = "https://api.openai.com/v1/chat/completions";
        if (attempt.provider === "deepseek") {
          apiUrl = "https://api.deepseek.com/chat/completions";
        } else if (attempt.provider === "custom") {
          const base = attempt.baseUrl || "https://api.openai.com/v1";
          apiUrl = base.endsWith("/chat/completions")
            ? base
            : `${base.replace(/\/$/, "")}/chat/completions`;
        }

        return await fetch(apiUrl, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${attempt.apiKey}`,
          },
          body: JSON.stringify(buildOpenAIBody(attempt.model)),
          signal: AbortSignal.timeout(25000),
        });
      } catch (err) {
        console.warn(
          `Attempt failed (${attempt.provider}/${attempt.model}):`,
          err,
        );
        return null;
      }
    };

    for (let i = 0; i < attempts.length; i++) {
      const attempt = attempts[i];
      let res = await executeAttempt(attempt, true);

      // Retry without YouTube fileData if 400
      if (res && res.status === 400 && attempt.provider === "gemini" && youtubeUrls.length > 0) {
        res = await executeAttempt(attempt, false);
      }

      if (res && res.ok && res.body) {
        activeResponse = res;
        activeProvider = attempt.provider;
        break;
      }

      if (res) {
        lastErrorStatus = res.status;
        const errText = await res.text().catch(() => "");
        try {
          lastErrorDetails = JSON.parse(errText);
        } catch {
          lastErrorDetails = { error: { message: errText } };
        }

        // If Gemini 404/400, dynamically discover other working Gemini models once
        if (
          attempt.provider === "gemini" &&
          (res.status === 404 || res.status === 400) &&
          !discoveredGemini
        ) {
          discoveredGemini = true;
          const discovered = await discoverGeminiCandidates(
            attempt.apiKey,
            preferHighReasoning,
          );
          const extra = discovered
            .filter(
              (m) => !triedGeminiModels.has(`${attempt.apiKey.slice(-6)}:${m}`),
            )
            .slice(0, 3)
            .map((m) => ({
              provider: "gemini" as const,
              model: m,
              apiKey: attempt.apiKey,
            }));
          attempts.splice(i + 1, 0, ...extra);
        }

        // Stop failover only on invalid auth (401/403) if no other providers exist
        if ((res.status === 401 || res.status === 403) && i === attempts.length - 1) {
          break;
        }
      }
    }

    if (!activeResponse || !activeResponse.body) {
      const upstreamMsg = lastErrorDetails?.error?.message;
      return NextResponse.json(
        {
          error: upstreamMsg
            ? `AI service error (${lastErrorStatus}): ${upstreamMsg}`
            : `All AI models are currently busy (${lastErrorStatus}). Please try again.`,
          details: lastErrorDetails,
          retryable: true,
        },
        { status: lastErrorStatus === 401 || lastErrorStatus === 403 ? lastErrorStatus : 503 },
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
      connectors: connectorResults.map((c) => ({
        title: c.title,
        type: c.type,
        url: c.url,
      })),
    };

    const encoder = new TextEncoder();
    const upstreamBody = activeResponse.body;

    const stream = new ReadableStream({
      async start(controller) {
        let emittedAnyText = false;
        let streamClosed = false;

        const safeClose = () => {
          if (!streamClosed) {
            streamClosed = true;
            controller.close();
          }
        };

        try {
          if (
            sourcesSummary.notes.length > 0 ||
            sourcesSummary.web.length > 0 ||
            sourcesSummary.pages.length > 0 ||
            sourcesSummary.connectors.length > 0
          ) {
            controller.enqueue(
              encoder.encode(
                `data: ${JSON.stringify({ sources: sourcesSummary })}\n\n`,
              ),
            );
          }

          const parser = createParser({
            onEvent: (event) => {
              if (streamClosed) return;
              try {
                if (event.data === "[DONE]") {
                  if (!emittedAnyText) {
                    controller.enqueue(
                      encoder.encode(
                        `data: ${JSON.stringify({
                          error:
                            "Model returned an empty response. Please try again.",
                          retryable: true,
                        })}\n\n`,
                      ),
                    );
                  } else {
                    controller.enqueue(encoder.encode('data: {"done": true}\n\n'));
                  }
                  safeClose();
                  return;
                }

                const data = JSON.parse(event.data);
                let text = "";
                if (activeProvider === "gemini") {
                  text = data?.candidates?.[0]?.content?.parts?.[0]?.text || "";
                } else {
                  text = data?.choices?.[0]?.delta?.content || "";
                }
                if (text) {
                  emittedAnyText = true;
                  controller.enqueue(
                    encoder.encode(`data: ${JSON.stringify({ text })}\n\n`),
                  );
                }
              } catch {
                // Ignore keep-alive chunks
              }
            },
          });

          const reader = upstreamBody.getReader();
          const decoder = new TextDecoder();

          while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            parser.feed(decoder.decode(value, { stream: true }));
          }

          // Flush trailing decoder bytes
          const trailing = decoder.decode();
          if (trailing) parser.feed(trailing);

          if (!streamClosed) {
            if (!emittedAnyText) {
              controller.enqueue(
                encoder.encode(
                  `data: ${JSON.stringify({
                    error:
                      "No response was generated. Please try asking again.",
                    retryable: true,
                  })}\n\n`,
                ),
              );
            } else {
              controller.enqueue(encoder.encode('data: {"done": true}\n\n'));
            }
            safeClose();
          }
        } catch (error) {
          console.error("Streaming error:", error);
          if (!streamClosed) {
            const errorMessage =
              error instanceof Error ? error.message : "Stream error occurred";
            controller.enqueue(
              encoder.encode(
                `data: ${JSON.stringify({
                  error: errorMessage,
                  retryable: true,
                })}\n\n`,
              ),
            );
            safeClose();
          }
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
