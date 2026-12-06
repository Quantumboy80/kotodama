"use client";

import React, { useState, useEffect, useRef } from "react";
import { toast } from "sonner";
import {
  ArrowDownIcon,
  GlobeIcon,
  NotebookIcon,
  SparkleIcon,
} from "@phosphor-icons/react";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { MessageInput } from "@/components/ui/message-input";
import { MessageList } from "@/components/ui/message-list";
import { useAutoScroll } from "@/hooks/use-auto-scroll";
import type { Message } from "@/components/ui/chat-message";
import {
  University,
  Degree,
  Year,
  Semester,
  MessageRole,
} from "@prisma/client";
import Logo, { type KotodamaLogoStatus } from "@/components/core/Logo";
import { telegramLogger } from "@/utils/telegram-logger";

interface AcademicContext {
  university: University;
  degree: Degree;
  year: Year;
  semester: Semester;
  subject: string;
}

interface ChatMessage {
  id: string;
  role: MessageRole;
  content: string;
  model?: string | null;
  createdAt: Date;
}

interface RetrievedSources {
  notes: Array<{ title: string; scope: string; slug: string }>;
  web: Array<{ title: string; url: string }>;
  pages: Array<{ title: string; url: string }>;
}

interface ChatWindowProps {
  chatId: string | null;
  academicContext: AcademicContext;
  apiKey?: string;
  userId: string;
  userProfile?: {
    university?: string;
    degree?: string;
    year?: string;
    semester?: string;
  } | null;
  isOnboarded?: boolean;
  onChatCreated: (chatId: string) => void;
  onAcademicContextChange?: (context: AcademicContext) => void;
}

const GEMINI_MODELS = [
  { value: "gemini-2.5-flash", label: "Gemini 2.5 Flash (Balanced)" },
  { value: "gemini-2.5-pro", label: "Gemini 2.5 Pro (Most Capable)" },
  { value: "gemini-2.5-flash-lite", label: "Gemini 2.5 Flash Lite (Fast)" },
  { value: "gemini-flash-latest", label: "Gemini Flash Latest" },
];

const OPENAI_MODELS = [
  { value: "gpt-4o", label: "GPT-4o (Most Capable)" },
  { value: "gpt-4o-mini", label: "GPT-4o-Mini (Fast)" },
  { value: "o3-mini", label: "o3-mini (Reasoning)" },
];

const DEEPSEEK_MODELS = [
  { value: "deepseek-chat", label: "DeepSeek V3 (Chat)" },
  { value: "deepseek-reasoner", label: "DeepSeek R1 (Reasoning)" },
];

const getAlternativeModel = (currentModel: string): string => {
  if (currentModel === "gemini-2.5-pro") return "gemini-2.5-flash";
  if (currentModel === "gemini-2.5-flash") return "gemini-2.5-flash-lite";
  if (currentModel === "gemini-2.5-flash-lite") return "gemini-2.0-flash";
  if (currentModel === "gpt-4o") return "gpt-4o-mini";
  return "gemini-2.5-flash";
};

export default function ChatWindow({
  chatId,
  academicContext,
  userId,
  onChatCreated,
}: ChatWindowProps) {
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [logoStatus, setLogoStatus] = useState<KotodamaLogoStatus>("idle");
  const [selectedModel, setSelectedModel] = useState<string>("gemini-2.5-flash");
  const [provider, setProvider] = useState<string>("gemini");
  const [currentChatId, setCurrentChatId] = useState<string | null>(chatId);
  const [enableWebSearch, setEnableWebSearch] = useState(true);
  const [enableNotesRag, setEnableNotesRag] = useState(true);
  const [latestSources, setLatestSources] = useState<RetrievedSources | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);

  // Load existing chat messages and provider settings
  useEffect(() => {
    const savedProvider = localStorage.getItem("ai_provider") || "gemini";
    setProvider(savedProvider);
    const savedModel = localStorage.getItem("ai_model");
    if (savedModel) {
      if (
        savedProvider === "gemini" &&
        !GEMINI_MODELS.some((m) => m.value === savedModel)
      ) {
        setSelectedModel("gemini-2.5-flash");
        localStorage.setItem("ai_model", "gemini-2.5-flash");
      } else {
        setSelectedModel(savedModel);
      }
    }

    const loadMessages = async () => {
      if (chatId) {
        try {
          const response = await fetch(`/api/ai/chat/${chatId}?userId=${userId}`);
          if (!response.ok) {
            throw new Error("Failed to fetch chat");
          }
          const chat = await response.json();
          if (chat) {
            const convertedMessages: Message[] = chat.messages.map(
              (msg: ChatMessage) => ({
                id: msg.id,
                role: msg.role.toLowerCase() as "user" | "assistant",
                content: msg.content,
                createdAt: new Date(msg.createdAt),
              }),
            );
            setMessages(convertedMessages);
          }
        } catch (error) {
          await telegramLogger("Error loading chat messages:", error);
          toast.error("Failed to load chat messages");
        }
      } else {
        setMessages([]);
        setLatestSources(null);
      }
    };

    loadMessages();
    setCurrentChatId(chatId);
  }, [chatId, userId]);

  const handleInputChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    setInput(e.target.value);
  };

  const handleSubmit = async (
    event?: { preventDefault?: () => void },
    overrideText?: string,
  ) => {
    event?.preventDefault?.();

    const rawText = (overrideText ?? input).trim();
    if (!rawText || isLoading) return;

    setInput("");
    setIsLoading(true);
    setLogoStatus("thinking");
    setLatestSources(null);

    const controller = new AbortController();
    abortControllerRef.current = controller;

    // Snapshot previous history before appending new message
    const historySnapshot = messages.map((m) => ({
      role: m.role === "assistant" ? ("model" as const) : ("user" as const),
      parts: [{ text: m.content }],
    }));

    try {
      let activeChatId = currentChatId;
      if (!activeChatId) {
        const autoTitle =
          rawText.length > 48 ? `${rawText.slice(0, 48).trim()}...` : rawText;
        const chatResponse = await fetch("/api/ai/chat/create", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            userId,
            university: academicContext.university || University.MEDICAPS,
            degree: academicContext.degree || Degree.BTECH_CSE,
            year: academicContext.year || Year.FIRST_YEAR,
            semester: academicContext.semester || Semester.FIRST_SEMESTER,
            subject: academicContext.subject || "General",
            name: autoTitle,
          }),
        });

        if (!chatResponse.ok) {
          throw new Error("Failed to create chat");
        }

        const newChat = await chatResponse.json();
        activeChatId = newChat.id;
        setCurrentChatId(activeChatId);
        onChatCreated(activeChatId!);
      }

      const userMsg: Message = {
        id: Date.now().toString(),
        role: "user",
        content: rawText,
        createdAt: new Date(),
      };
      setMessages((prev) => [...prev, userMsg]);

      const messageResponse = await fetch("/api/ai/message/create", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          chatId: activeChatId,
          role: "USER",
          content: rawText,
          model: selectedModel,
        }),
      });

      if (!messageResponse.ok) {
        throw new Error("Failed to save message");
      }

      const encryptedApiKey =
        localStorage.getItem("gemini_api_key_encrypted") || undefined;
      const savedProvider = localStorage.getItem("ai_provider") || "gemini";
      const savedBaseUrl = localStorage.getItem("ai_base_url") || "";

      const response = await fetch("/api/ai/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({
          message: rawText,
          chatId: activeChatId,
          history: historySnapshot,
          model: selectedModel,
          apiKey: encryptedApiKey,
          isEncrypted: Boolean(encryptedApiKey),
          university: academicContext.university,
          degree: academicContext.degree,
          year: academicContext.year,
          semester: academicContext.semester,
          subject: academicContext.subject || "General",
          provider: savedProvider,
          baseUrl: savedBaseUrl || undefined,
          enableWebSearch,
          enableNotesRag,
        }),
      });

      if (!response.ok) {
        let errorMessage = "Failed to send message. Please try again.";
        try {
          const errorData = await response.json();
          if (errorData.error) {
            errorMessage = errorData.error;
            if (
              errorMessage.includes("overloaded") ||
              response.status === 503
            ) {
              const alt = getAlternativeModel(selectedModel);
              errorMessage = `Model overloaded. Try switching to ${alt}.`;
            }
          }
        } catch {
          errorMessage = `HTTP error ${response.status}. Please try again.`;
        }
        throw new Error(errorMessage);
      }

      if (!response.body) {
        throw new Error("No response body");
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let fullResponse = "";
      let sseBuffer = "";

      const assistantMsg: Message = {
        id: (Date.now() + 1).toString(),
        role: "assistant",
        content: "",
        createdAt: new Date(),
      };
      setMessages((prev) => [...prev, assistantMsg]);

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        sseBuffer += decoder.decode(value, { stream: true });
        const lines = sseBuffer.split("\n");
        sseBuffer = lines.pop() || "";

        for (const line of lines) {
          if (line.startsWith("data: ")) {
            try {
              const data = JSON.parse(line.slice(6));
              if (data.sources) {
                setLatestSources(data.sources);
              } else if (data.text) {
                fullResponse += data.text;
                setMessages((prev) =>
                  prev.map((msg, index) =>
                    index === prev.length - 1
                      ? { ...msg, content: fullResponse }
                      : msg,
                  ),
                );
              } else if (data.done) {
                if (fullResponse) {
                  await fetch("/api/ai/message/create", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                      chatId: activeChatId,
                      role: "ASSISTANT",
                      content: fullResponse,
                      model: selectedModel,
                    }),
                  });
                }
                setLogoStatus("response");
                setTimeout(() => setLogoStatus("idle"), 2500);
                return;
              } else if (data.error) {
                throw new Error(data.error);
              }
            } catch (parseErr) {
              if (parseErr instanceof Error && !parseErr.message.includes("JSON")) {
                throw parseErr;
              }
            }
          }
        }
      }

      if (fullResponse) {
        await fetch("/api/ai/message/create", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            chatId: activeChatId,
            role: "ASSISTANT",
            content: fullResponse,
            model: selectedModel,
          }),
        });
        setLogoStatus("response");
        setTimeout(() => setLogoStatus("idle"), 2500);
      }
    } catch (error: unknown) {
      if ((error as Error)?.name === "AbortError") {
        toast.info("Generation stopped");
        return;
      }
      await telegramLogger("Error sending message:", error);
      const errorMessage =
        error instanceof Error
          ? error.message
          : "Failed to send message. Please try again.";
      toast.error(errorMessage, { duration: 6000 });
      setMessages((prev) => prev.slice(0, -1));
      setLogoStatus("idle");
    } finally {
      setIsLoading(false);
      abortControllerRef.current = null;
    }
  };

  const stop = () => {
    abortControllerRef.current?.abort();
    setIsLoading(false);
    setLogoStatus("idle");
  };

  const {
    containerRef,
    scrollToBottom,
    handleScroll,
    shouldAutoScroll,
    handleTouchStart,
  } = useAutoScroll([messages]);

  return (
    <div className="flex h-full flex-col" data-lenis-prevent>
      {/* Header */}
      <div className="border-b p-3 sm:p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 sm:gap-3">
            <Logo className="size-9 sm:size-10" status={logoStatus} />
            <div>
              <h3 className="font-excon text-base font-bold text-gray-900 sm:text-lg dark:text-white">
                Kotodama AI
              </h3>
              <p className="text-xs text-muted-foreground">
                Memory Graph • Notes RAG • Live Web Search
              </p>
            </div>
          </div>

          <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
            {/* Tool toggles */}
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setEnableNotesRag((v) => !v)}
              className={`h-8 gap-1.5 rounded-md border-2 border-black text-xs font-bold transition-all dark:border-white/20 ${
                enableNotesRag
                  ? "bg-black text-white dark:bg-white dark:text-black"
                  : "bg-white text-black opacity-60 dark:bg-zinc-900 dark:text-white"
              }`}
              title="Search your personal & community notes and cross-chat memory"
            >
              <NotebookIcon className="h-3.5 w-3.5" weight="duotone" />
              Notes & Memory
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setEnableWebSearch((v) => !v)}
              className={`h-8 gap-1.5 rounded-md border-2 border-black text-xs font-bold transition-all dark:border-white/20 ${
                enableWebSearch
                  ? "bg-black text-white dark:bg-white dark:text-black"
                  : "bg-white text-black opacity-60 dark:bg-zinc-900 dark:text-white"
              }`}
              title="Search the live web & read URLs"
            >
              <GlobeIcon className="h-3.5 w-3.5" weight="duotone" />
              Web Search
            </Button>

            {provider !== "custom" ? (
              <Select
                value={selectedModel}
                onValueChange={(val) => {
                  setSelectedModel(val);
                  localStorage.setItem("ai_model", val);
                }}
                disabled={isLoading}
              >
                <SelectTrigger className="h-8 w-full rounded-md border-2 border-black text-xs font-bold text-black shadow-[2px_2px_0px_0px_#000] transition-all sm:w-52 dark:border-white/20 dark:text-white dark:shadow-[2px_2px_0px_0px_#757373]">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent className="rounded-md border-2 border-black bg-white shadow-[4px_4px_0px_0px_#000] dark:border-white/20 dark:bg-zinc-800 dark:shadow-[4px_4px_0px_0px_#757373]">
                  {provider === "gemini" &&
                    GEMINI_MODELS.map((model) => (
                      <SelectItem key={model.value} value={model.value} className="text-xs">
                        {model.label}
                      </SelectItem>
                    ))}
                  {provider === "openai" &&
                    OPENAI_MODELS.map((model) => (
                      <SelectItem key={model.value} value={model.value} className="text-xs">
                        {model.label}
                      </SelectItem>
                    ))}
                  {provider === "deepseek" &&
                    DEEPSEEK_MODELS.map((model) => (
                      <SelectItem key={model.value} value={model.value} className="text-xs">
                        {model.label}
                      </SelectItem>
                    ))}
                </SelectContent>
              </Select>
            ) : (
              <input
                type="text"
                placeholder="Custom Model (e.g. claude-3-7-sonnet)"
                value={selectedModel}
                onChange={(e) => {
                  setSelectedModel(e.target.value);
                  localStorage.setItem("ai_model", e.target.value);
                }}
                disabled={isLoading}
                className="h-8 w-full rounded-md border-2 border-black bg-white px-3 text-xs font-bold text-black shadow-[2px_2px_0px_0px_#000] focus:outline-none sm:w-52 dark:border-white/20 dark:bg-zinc-900 dark:text-white"
              />
            )}
          </div>
        </div>
      </div>

      {/* Chat Content Area */}
      <div className="mx-2 mt-3 flex min-h-0 flex-1 flex-col sm:mx-4 sm:mt-4">
        <div
          className="relative flex-1 overflow-y-auto"
          ref={containerRef}
          onScroll={handleScroll}
          onTouchStart={handleTouchStart}
          data-lenis-prevent
        >
          <div className="pb-4">
            {messages.length > 0 ? (
              <>
                <MessageList messages={messages} isTyping={isLoading} />
                {latestSources &&
                  (latestSources.notes.length > 0 ||
                    latestSources.web.length > 0 ||
                    latestSources.pages.length > 0) && (
                    <div className="mt-3 flex flex-wrap items-center gap-1.5 px-1">
                      <span className="flex items-center gap-1 text-xs font-bold text-muted-foreground">
                        <SparkleIcon className="h-3.5 w-3.5" /> Sources:
                      </span>
                      {latestSources.notes.map((n, idx) => (
                        <Badge
                          key={`note-${idx}`}
                          variant="secondary"
                          className="border border-black/20 text-[11px] font-medium dark:border-white/20"
                        >
                          Note: {n.title}
                        </Badge>
                      ))}
                      {latestSources.web.map((w, idx) => (
                        <a
                          key={`web-${idx}`}
                          href={w.url}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          <Badge
                            variant="outline"
                            className="cursor-pointer border-black/20 text-[11px] font-medium hover:bg-zinc-100 dark:border-white/20 dark:hover:bg-zinc-800"
                          >
                            {w.title.slice(0, 36)}
                            {w.title.length > 36 ? "..." : ""}
                          </Badge>
                        </a>
                      ))}
                      {latestSources.pages.map((p, idx) => (
                        <a
                          key={`page-${idx}`}
                          href={p.url}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          <Badge
                            variant="outline"
                            className="cursor-pointer border-black/20 text-[11px] font-medium hover:bg-zinc-100 dark:border-white/20 dark:hover:bg-zinc-800"
                          >
                            Page: {p.title.slice(0, 32)}
                          </Badge>
                        </a>
                      ))}
                    </div>
                  )}
              </>
            ) : (
              <div className="mt-10 flex items-center justify-center sm:mt-16">
                <div className="max-w-xl space-y-5 px-4 text-center">
                  <Logo className="mx-auto size-20" status={logoStatus} />
                  <div className="space-y-2">
                    <h2 className="font-excon text-xl font-black text-gray-900 sm:text-2xl dark:text-white">
                      How can I help you today?
                    </h2>
                    <p className="text-sm text-gray-500 dark:text-gray-400">
                      Ask anything—debug code, explore concepts, summarize your uploaded notes & community resources, or search the live web.
                    </p>
                  </div>

                  <div className="flex flex-wrap justify-center gap-2 pt-2">
                    {[
                      "Summarize my uploaded notes and key takeaways",
                      "Explain a complex topic step by step with examples",
                      "Search the web for the latest developments in AI agents",
                      "Help me debug code or design a system architecture",
                    ].map((suggestion, i) => (
                      <button
                        key={i}
                        type="button"
                        onClick={() => handleSubmit(undefined, suggestion)}
                        className="rounded-lg border-2 border-black bg-white px-3 py-2 text-xs font-bold text-black shadow-[3px_3px_0px_0px_#000] transition-all hover:translate-x-0.5 hover:translate-y-0.5 hover:shadow-[1px_1px_0px_0px_#000] dark:border-white/20 dark:bg-zinc-900 dark:text-white dark:shadow-[3px_3px_0px_0px_#757373]"
                      >
                        {suggestion}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>

          {!shouldAutoScroll && messages.length > 0 && (
            <div className="pointer-events-none sticky bottom-2 flex w-full justify-end pr-2">
              <Button
                onClick={scrollToBottom}
                className="pointer-events-auto h-8 w-8 rounded-full border border-black bg-white shadow-md dark:border-white/20 dark:bg-zinc-900"
                size="icon"
                variant="ghost"
              >
                <ArrowDownIcon className="h-4 w-4" weight="duotone" />
              </Button>
            </div>
          )}
        </div>

        {/* Chat Input — Always enabled, no subject lock */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleSubmit(e);
          }}
          className="pt-2 pb-3"
        >
          <MessageInput
            value={input}
            onChange={handleInputChange}
            isGenerating={isLoading}
            stop={stop}
            disabled={false}
            placeholder="Ask Kotodama AI anything (notes, web search, URLs, code, or any topic)..."
          />
        </form>
      </div>
    </div>
  );
}
