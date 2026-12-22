"use client";

import React, { useState, useEffect, useRef } from "react";
import { toast } from "sonner";
import {
  ArrowDownIcon,
  ArrowUpIcon,
  BookOpenIcon,
  BrainIcon,
  CodeIcon,
  FileTextIcon,
  GlobeIcon,
  GraduationCapIcon,
  MicrophoneIcon,
  NotebookIcon,
  PaperclipIcon,
  PlusIcon,
  SparkleIcon,
  SquareIcon,
  CompassIcon,
  XIcon,
} from "@phosphor-icons/react";
import { ListTree, Plug } from "lucide-react";
import type { WorkspaceConnector } from "@/lib/ai/connectors";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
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
import type { AIMode } from "@/utils/ai-system-prompt";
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
  connectors?: Array<{ title: string; type: string; url?: string }>;
}

interface AttachedFile {
  name: string;
  mimeType: string;
  textContent?: string;
  base64Data?: string;
  previewUrl?: string;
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
  onOpenPlugins?: () => void;
}

const MODE_LABELS: Record<AIMode, string> = {
  instant: "Instant",
  thinking: "Thinking",
  "deep-research": "Deep Research",
  "guided-learning": "Guided Learning",
  canvas: "Canvas",
};

export default function ChatWindow({
  chatId,
  academicContext,
  userId,
  onChatCreated,
  onOpenPlugins,
}: ChatWindowProps) {
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [logoStatus, setLogoStatus] = useState<KotodamaLogoStatus>("idle");
  const [currentChatId, setCurrentChatId] = useState<string | null>(chatId);
  const [mode, setMode] = useState<AIMode>("instant");
  const [enableWebSearch, setEnableWebSearch] = useState(true);
  const [enableNotesRag, setEnableNotesRag] = useState(true);
  const [plusMenuOpen, setPlusMenuOpen] = useState(false);
  const [attachedFiles, setAttachedFiles] = useState<AttachedFile[]>([]);
  const [isListening, setIsListening] = useState(false);
  const [tocOpen, setTocOpen] = useState(false);
  const [activeQuestionId, setActiveQuestionId] = useState<string | null>(null);
  const [activeConnectors, setActiveConnectors] = useState<WorkspaceConnector[]>([]);
  const [latestSources, setLatestSources] = useState<RetrievedSources | null>(
    null,
  );

  // Load enabled workspace connectors & MCP servers for this user
  useEffect(() => {
    try {
      const raw = localStorage.getItem(`kotodama_connectors_${userId}`);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          setActiveConnectors(parsed.filter((c) => c.enabled));
        }
      }
    } catch {
      // Ignore storage errors
    }
  }, [userId]);

  const abortControllerRef = useRef<AbortController | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const plusMenuRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  // Close + menu on outside click
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (
        plusMenuRef.current &&
        !plusMenuRef.current.contains(e.target as Node)
      ) {
        setPlusMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  // Load existing chat messages
  useEffect(() => {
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

  // Auto-resize textarea
  useEffect(() => {
    if (!textareaRef.current) return;
    textareaRef.current.style.height = "auto";
    textareaRef.current.style.height = `${Math.min(textareaRef.current.scrollHeight, 180)}px`;
  }, [input]);

  const readFileAsBase64 = (file: File): Promise<string> =>
    new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const result = String(reader.result || "");
        const commaIdx = result.indexOf(",");
        resolve(commaIdx !== -1 ? result.slice(commaIdx + 1) : result);
      };
      reader.onerror = () => reject(new Error("Failed to read file"));
      reader.readAsDataURL(file);
    });

  const handleFileAttach = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const selected = Array.from(e.target.files || []);
    if (selected.length === 0) return;
    e.target.value = "";
    setPlusMenuOpen(false);

    const newAttachments: AttachedFile[] = [];

    for (const file of selected.slice(0, 4)) {
      const isBinaryMultimodal =
        file.type.startsWith("image/") ||
        file.type === "application/pdf" ||
        file.type.startsWith("audio/") ||
        file.type.startsWith("video/") ||
        /\.(png|jpe?g|webp|gif|pdf|mp3|wav|m4a|ogg|webm|mp4|mov)$/i.test(
          file.name,
        );

      if (isBinaryMultimodal) {
        if (file.size > 3 * 1024 * 1024) {
          toast.error(
            `${file.name} is over 3 MB. For large videos/PDFs, upload to Notes or paste a YouTube/Drive link.`,
          );
          continue;
        }
        try {
          const base64Data = await readFileAsBase64(file);
          const mimeType =
            file.type ||
            (file.name.toLowerCase().endsWith(".pdf")
              ? "application/pdf"
              : "application/octet-stream");
          const previewUrl = mimeType.startsWith("image/")
            ? URL.createObjectURL(file)
            : undefined;
          newAttachments.push({
            name: file.name,
            mimeType,
            base64Data,
            previewUrl,
          });
        } catch {
          toast.error(`Could not read ${file.name}.`);
        }
      } else {
        if (file.size > 2 * 1024 * 1024) {
          toast.error(`${file.name} is too large.`);
          continue;
        }
        try {
          const text = await file.text();
          newAttachments.push({
            name: file.name,
            mimeType: file.type || "text/plain",
            textContent: text.slice(0, 25000),
          });
        } catch {
          toast.error(`Could not read ${file.name}.`);
        }
      }
    }

    if (newAttachments.length > 0) {
      setAttachedFiles((prev) => [...prev, ...newAttachments].slice(0, 4));
      toast.success(
        `Attached ${newAttachments.map((f) => f.name).join(", ")}`,
      );
    }
  };

  const toggleVoiceInput = () => {
    const SpeechRecognition =
      (window as any).SpeechRecognition ||
      (window as any).webkitSpeechRecognition;

    if (!SpeechRecognition) {
      toast.error("Voice input is not supported in this browser.");
      return;
    }

    if (isListening) {
      setIsListening(false);
      return;
    }

    try {
      const recognition = new SpeechRecognition();
      recognition.lang = "en-US";
      recognition.interimResults = false;
      recognition.maxAlternatives = 1;

      setIsListening(true);
      recognition.onresult = (event: any) => {
        const transcript = event.results?.[0]?.[0]?.transcript || "";
        if (transcript) {
          setInput((prev) => (prev ? `${prev} ${transcript}` : transcript));
        }
        setIsListening(false);
      };
      recognition.onerror = () => {
        setIsListening(false);
      };
      recognition.onend = () => {
        setIsListening(false);
      };
      recognition.start();
    } catch {
      setIsListening(false);
    }
  };

  const handleSubmit = async (
    event?: { preventDefault?: () => void },
    overrideText?: string,
    overrideMode?: AIMode,
  ) => {
    event?.preventDefault?.();

    const rawText = (overrideText ?? input).trim();
    if ((!rawText && attachedFiles.length === 0) || isLoading) return;

    const effectivePrompt =
      rawText || "Please analyze the attached file(s) and explain them clearly.";
    const activeMode = overrideMode ?? mode;
    const filesPayload = attachedFiles;

    setInput("");
    setAttachedFiles([]);
    setPlusMenuOpen(false);
    setIsLoading(true);
    setLogoStatus("thinking");
    setLatestSources(null);

    const controller = new AbortController();
    abortControllerRef.current = controller;

    const historySnapshot = messages.map((m) => ({
      role: m.role === "assistant" ? ("model" as const) : ("user" as const),
      parts: [{ text: m.content }],
    }));

    try {
      let activeChatId = currentChatId;
      let createdNewChatId: string | null = null;
      if (!activeChatId) {
        const autoTitle =
          effectivePrompt.length > 48
            ? `${effectivePrompt.slice(0, 48).trim()}...`
            : effectivePrompt;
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
        createdNewChatId = activeChatId;
        setCurrentChatId(activeChatId);
      }

      const displayContent =
        filesPayload.length > 0
          ? `${filesPayload.map((f) => `📎 ${f.name}`).join("  ")}\n\n${effectivePrompt}`
          : effectivePrompt;

      const textAttachmentContext = filesPayload
        .filter((f) => f.textContent)
        .map((f) => `--- File: ${f.name} ---\n${f.textContent}`)
        .join("\n\n");

      const binaryAttachments = filesPayload
        .filter((f) => f.base64Data)
        .map((f) => ({
          name: f.name,
          mimeType: f.mimeType,
          data: f.base64Data!,
        }));

      const userMsg: Message = {
        id: Date.now().toString(),
        role: "user",
        content: displayContent,
        createdAt: new Date(),
      };
      setMessages((prev) => [...prev, userMsg]);

      const messageResponse = await fetch("/api/ai/message/create", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          chatId: activeChatId,
          role: "USER",
          content: displayContent,
          model: "auto",
        }),
      });

      if (!messageResponse.ok) {
        throw new Error("Failed to save message");
      }

      const encryptedApiKey =
        localStorage.getItem("gemini_api_key_encrypted") || undefined;
      const savedProvider = localStorage.getItem("ai_provider") || "auto";
      const savedBaseUrl = localStorage.getItem("ai_base_url") || "";
      const savedModel = localStorage.getItem("ai_model") || undefined;

      const fetchAIStream = async () =>
        fetch("/api/ai/chat", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          signal: controller.signal,
          body: JSON.stringify({
            message: effectivePrompt,
            chatId: activeChatId,
            history: historySnapshot,
            model: savedProvider === "custom" ? savedModel : undefined,
            apiKey: encryptedApiKey,
            isEncrypted: Boolean(encryptedApiKey),
            university: academicContext.university,
            degree: academicContext.degree,
            year: academicContext.year,
            semester: academicContext.semester,
            subject: academicContext.subject || "General",
            provider: savedProvider === "custom" ? "custom" : "auto",
            baseUrl: savedBaseUrl || undefined,
            enableWebSearch,
            enableNotesRag,
            mode: activeMode,
            attachmentContext: textAttachmentContext || undefined,
            attachments: binaryAttachments,
            connectors: activeConnectors,
          }),
        });

      let response = await fetchAIStream();
      if (!response.ok && response.status >= 500) {
        // Automatic single client-side retry on transient 5xx
        response = await fetchAIStream();
      }

      if (!response.ok) {
        let errorMessage = "Failed to send message. Please try again.";
        try {
          const errorData = await response.json();
          if (errorData.error) errorMessage = errorData.error;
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

      const processLine = (line: string) => {
        if (!line.startsWith("data: ")) return;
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
        } else if (data.error) {
          throw new Error(data.error);
        }
      };

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        sseBuffer += decoder.decode(value, { stream: true });
        const lines = sseBuffer.split("\n");
        sseBuffer = lines.pop() || "";

        for (const line of lines) {
          try {
            processLine(line);
          } catch (parseErr) {
            if (
              parseErr instanceof Error &&
              !parseErr.message.includes("JSON")
            ) {
              throw parseErr;
            }
          }
        }
      }

      // Flush remaining buffered SSE lines
      const finalChunk = sseBuffer + decoder.decode();
      for (const line of finalChunk.split("\n")) {
        try {
          processLine(line);
        } catch (parseErr) {
          if (
            parseErr instanceof Error &&
            !parseErr.message.includes("JSON")
          ) {
            throw parseErr;
          }
        }
      }

      if (!fullResponse.trim()) {
        throw new Error("No response received. Please try sending again.");
      }

      await fetch("/api/ai/message/create", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          chatId: activeChatId,
          role: "ASSISTANT",
          content: fullResponse,
          model: "auto",
        }),
      });

      if (createdNewChatId) {
        onChatCreated(createdNewChatId);
      }

      setLogoStatus("response");
      setTimeout(() => setLogoStatus("idle"), 2500);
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

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSubmit();
    }
  };

  const renderComposer = (centered = false) => (
    <div ref={plusMenuRef} className={`relative w-full ${centered ? "max-w-2xl mx-auto" : "max-w-3xl mx-auto"}`}>
      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept="image/*,application/pdf,audio/*,video/*,.txt,.md,.csv,.json,.js,.ts,.tsx,.jsx,.py,.java,.cpp,.c,.html,.css"
        className="hidden"
        onChange={handleFileAttach}
      />

      {/* + Tools Popover Menu (ChatGPT / Gemini style) */}
      {plusMenuOpen && (
        <div
          className={`absolute left-0 z-50 w-72 rounded-2xl border border-black/15 bg-white p-1.5 shadow-2xl dark:border-white/15 dark:bg-zinc-900 ${
            centered ? "top-full mt-2" : "bottom-full mb-2"
          }`}
        >
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm transition-colors hover:bg-zinc-100 dark:hover:bg-zinc-800"
          >
            <PaperclipIcon className="h-4 w-4 shrink-0 text-zinc-600 dark:text-zinc-300" />
            <div>
              <div className="font-semibold text-black dark:text-white">
                Add photos, PDFs, audio &amp; video
              </div>
              <div className="text-xs text-muted-foreground">
                Images, PDFs, voice clips, videos, or code (up to 3 MB)
              </div>
            </div>
          </button>

          <button
            type="button"
            onClick={() => {
              setEnableNotesRag((v) => !v);
              setPlusMenuOpen(false);
            }}
            className="flex w-full items-center justify-between rounded-xl px-3 py-2.5 text-left text-sm transition-colors hover:bg-zinc-100 dark:hover:bg-zinc-800"
          >
            <div className="flex items-center gap-3">
              <NotebookIcon className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
              <div>
                <div className="font-semibold text-black dark:text-white">
                  Notes &amp; Memory
                </div>
                <div className="text-xs text-muted-foreground">
                  Personal, community &amp; graph memory
                </div>
              </div>
            </div>
            <span
              className={`h-2.5 w-2.5 rounded-full ${
                enableNotesRag ? "bg-emerald-500" : "bg-zinc-300 dark:bg-zinc-700"
              }`}
            />
          </button>

          <button
            type="button"
            onClick={() => {
              setEnableWebSearch((v) => !v);
              setPlusMenuOpen(false);
            }}
            className="flex w-full items-center justify-between rounded-xl px-3 py-2.5 text-left text-sm transition-colors hover:bg-zinc-100 dark:hover:bg-zinc-800"
          >
            <div className="flex items-center gap-3">
              <GlobeIcon className="h-4 w-4 shrink-0 text-blue-600 dark:text-blue-400" />
              <div>
                <div className="font-semibold text-black dark:text-white">
                  Web search
                </div>
                <div className="text-xs text-muted-foreground">
                  Find real-time info &amp; read URLs
                </div>
              </div>
            </div>
            <span
              className={`h-2.5 w-2.5 rounded-full ${
                enableWebSearch ? "bg-blue-500" : "bg-zinc-300 dark:bg-zinc-700"
              }`}
            />
          </button>

          <div className="my-1 border-t border-black/10 dark:border-white/10" />

          <button
            type="button"
            onClick={() => {
              setMode("deep-research");
              setEnableWebSearch(true);
              setPlusMenuOpen(false);
            }}
            className="flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left text-sm transition-colors hover:bg-zinc-100 dark:hover:bg-zinc-800"
          >
            <CompassIcon className="h-4 w-4 shrink-0 text-sky-500" />
            <div>
              <div className="font-semibold text-black dark:text-white">
                Deep research
              </div>
              <div className="text-xs text-muted-foreground">
                Multi-source detailed report
              </div>
            </div>
          </button>

          <button
            type="button"
            onClick={() => {
              setMode("thinking");
              setPlusMenuOpen(false);
            }}
            className="flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left text-sm transition-colors hover:bg-zinc-100 dark:hover:bg-zinc-800"
          >
            <BrainIcon className="h-4 w-4 shrink-0 text-purple-500" />
            <div>
              <div className="font-semibold text-black dark:text-white">
                Thinking
              </div>
              <div className="text-xs text-muted-foreground">
                Step-by-step reasoning for hard problems
              </div>
            </div>
          </button>

          <button
            type="button"
            onClick={() => {
              setMode("guided-learning");
              setPlusMenuOpen(false);
            }}
            className="flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left text-sm transition-colors hover:bg-zinc-100 dark:hover:bg-zinc-800"
          >
            <GraduationCapIcon className="h-4 w-4 shrink-0 text-amber-500" />
            <div>
              <div className="font-semibold text-black dark:text-white">
                Guided learning
              </div>
              <div className="text-xs text-muted-foreground">
                Interactive tutor &amp; intuition builder
              </div>
            </div>
          </button>

          <button
            type="button"
            onClick={() => {
              setMode("canvas");
              setPlusMenuOpen(false);
            }}
            className="flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left text-sm transition-colors hover:bg-zinc-100 dark:hover:bg-zinc-800"
          >
            <CodeIcon className="h-4 w-4 shrink-0 text-zinc-500" />
            <div>
              <div className="font-semibold text-black dark:text-white">
                Canvas &amp; Code
              </div>
              <div className="text-xs text-muted-foreground">
                Clean docs, essays, and production code
              </div>
            </div>
          </button>

          <div className="my-1 border-t border-black/10 dark:border-white/10" />

          <button
            type="button"
            onClick={() => {
              setPlusMenuOpen(false);
              onOpenPlugins?.();
            }}
            className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-sm transition-colors hover:bg-zinc-100 dark:hover:bg-zinc-800"
          >
            <div className="flex items-center gap-3">
              <Plug className="h-4 w-4 shrink-0 text-emerald-500" />
              <div>
                <div className="font-semibold text-black dark:text-white">
                  Plugins &amp; Connectors
                </div>
                <div className="text-xs text-muted-foreground">
                  GitHub, Notion, Drive &amp; MCP servers
                </div>
              </div>
            </div>
            {activeConnectors.length > 0 && (
              <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold text-emerald-600 dark:text-emerald-400">
                {activeConnectors.length}
              </span>
            )}
          </button>
        </div>
      )}

      {/* Main Composer Card */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          handleSubmit(e);
        }}
        className="rounded-3xl border border-black/15 bg-zinc-50 p-3 shadow-lg transition-all focus-within:border-black/40 dark:border-white/15 dark:bg-zinc-900/95 dark:focus-within:border-white/30"
      >
        {attachedFiles.length > 0 && (
          <div className="mb-2 flex flex-wrap gap-2">
            {attachedFiles.map((file, idx) => (
              <div
                key={`${file.name}-${idx}`}
                className="flex items-center gap-2 rounded-xl border border-black/10 bg-white px-2.5 py-1.5 text-xs dark:border-white/10 dark:bg-zinc-800"
              >
                {file.previewUrl ? (
                  <img
                    src={file.previewUrl}
                    alt={file.name}
                    className="h-7 w-7 rounded object-cover"
                  />
                ) : (
                  <FileTextIcon className="h-4 w-4 shrink-0 text-emerald-500" />
                )}
                <span className="max-w-[140px] truncate font-medium text-black dark:text-white">
                  {file.name}
                </span>
                <button
                  type="button"
                  onClick={() =>
                    setAttachedFiles((prev) => prev.filter((_, i) => i !== idx))
                  }
                  className="text-zinc-400 hover:text-black dark:hover:text-white"
                >
                  <XIcon className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}

        <textarea
          ref={textareaRef}
          rows={1}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder="Ask anything, paste a link, or reference your notes..."
          className="w-full resize-none bg-transparent px-2 py-1.5 text-sm text-black placeholder:text-zinc-500 focus:outline-none sm:text-base dark:text-white dark:placeholder:text-zinc-400"
        />

        <div className="mt-2 flex items-center justify-between gap-2">
          {/* Left: + button + active tool pills */}
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setPlusMenuOpen((v) => !v)}
              title="Tools, files & connectors"
              className="flex h-8 w-8 items-center justify-center rounded-full border border-black/15 bg-white text-black transition-colors hover:bg-zinc-100 dark:border-white/15 dark:bg-zinc-800 dark:text-white dark:hover:bg-zinc-700"
            >
              <PlusIcon className="h-4 w-4" weight="bold" />
            </button>

            {mode !== "instant" && (
              <button
                type="button"
                onClick={() => setMode("instant")}
                className="flex h-7 items-center gap-1 rounded-full border border-black/15 bg-black px-2.5 text-xs font-semibold text-white dark:border-white/20 dark:bg-white dark:text-black"
                title="Click to reset to Instant mode"
              >
                {MODE_LABELS[mode]}
                <XIcon className="h-3 w-3" />
              </button>
            )}

            {enableWebSearch && (
              <span className="hidden items-center gap-1 rounded-full bg-zinc-200/70 px-2.5 py-1 text-[11px] font-medium text-zinc-700 sm:inline-flex dark:bg-zinc-800 dark:text-zinc-300">
                <GlobeIcon className="h-3 w-3" /> Web
              </span>
            )}
            {enableNotesRag && (
              <span className="hidden items-center gap-1 rounded-full bg-zinc-200/70 px-2.5 py-1 text-[11px] font-medium text-zinc-700 sm:inline-flex dark:bg-zinc-800 dark:text-zinc-300">
                <NotebookIcon className="h-3 w-3" /> Notes
              </span>
            )}
            {activeConnectors.length > 0 && (
              <button
                type="button"
                onClick={() => onOpenPlugins?.()}
                className="hidden items-center gap-1 rounded-full bg-emerald-500/15 px-2.5 py-1 text-[11px] font-medium text-emerald-700 hover:bg-emerald-500/25 sm:inline-flex dark:text-emerald-300"
                title="Manage connected apps & MCP"
              >
                <Plug className="h-3 w-3" /> {activeConnectors.length} App
                {activeConnectors.length > 1 ? "s" : ""}
              </button>
            )}
          </div>

          {/* Right: Mode toggle, Mic, Send/Stop */}
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() =>
                setMode((m) => (m === "thinking" ? "instant" : "thinking"))
              }
              className={`flex h-8 items-center gap-1.5 rounded-full px-3 text-xs font-semibold transition-colors ${
                mode === "thinking"
                  ? "bg-black text-white dark:bg-white dark:text-black"
                  : "text-zinc-600 hover:bg-zinc-200/70 dark:text-zinc-300 dark:hover:bg-zinc-800"
              }`}
              title="Toggle Instant vs Thinking reasoning"
            >
              <BrainIcon className="h-3.5 w-3.5" weight="duotone" />
              <span className="hidden sm:inline">
                {mode === "thinking" ? "Thinking" : "Instant"}
              </span>
            </button>

            <button
              type="button"
              onClick={toggleVoiceInput}
              title="Voice input"
              className={`flex h-8 w-8 items-center justify-center rounded-full transition-colors ${
                isListening
                  ? "bg-red-500 text-white animate-pulse"
                  : "text-zinc-600 hover:bg-zinc-200/70 dark:text-zinc-300 dark:hover:bg-zinc-800"
              }`}
            >
              <MicrophoneIcon className="h-4 w-4" weight="duotone" />
            </button>

            {isLoading ? (
              <button
                type="button"
                onClick={stop}
                title="Stop generating"
                className="flex h-8 w-8 items-center justify-center rounded-full bg-black text-white transition-transform hover:scale-105 dark:bg-white dark:text-black"
              >
                <SquareIcon className="h-3.5 w-3.5" weight="fill" />
              </button>
            ) : (
              <button
                type="submit"
                disabled={!input.trim() && attachedFiles.length === 0}
                title="Send message"
                className="flex h-8 w-8 items-center justify-center rounded-full bg-black text-white transition-all hover:scale-105 disabled:opacity-30 dark:bg-white dark:text-black"
              >
                <ArrowUpIcon className="h-4 w-4" weight="bold" />
              </button>
            )}
          </div>
        </div>
      </form>
    </div>
  );

  const userQuestions = messages.filter((m) => m.role === "user");

  const scrollToQuestion = (msgId: string) => {
    setActiveQuestionId(msgId);
    const el = document.getElementById(`chat-msg-${msgId}`);
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  };

  return (
    <div className="flex h-full flex-col" data-lenis-prevent>
      {/* Minimal Top Bar */}
      <div className="flex items-center justify-between border-b border-black/10 px-4 py-2.5 dark:border-white/10">
        <div className="flex items-center gap-2.5">
          <Logo className="size-8" status={logoStatus} />
          <span className="font-excon text-sm font-bold text-black sm:text-base dark:text-white">
            Kotodama
          </span>
        </div>
        {userQuestions.length > 0 && (
          <button
            type="button"
            onClick={() => setTocOpen((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-full border border-black/15 bg-white px-3 py-1 text-xs font-semibold text-zinc-700 transition-colors hover:bg-zinc-100 dark:border-white/15 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800"
            title="Toggle Questions Progress Tracker"
          >
            <ListTree className="h-3.5 w-3.5" />
            <span>Questions ({userQuestions.length})</span>
          </button>
        )}
      </div>

      {/* Main Area */}
      {messages.length === 0 ? (
        /* Centered Welcome + Composer (ChatGPT / Kimi / Gemini style) */
        <div className="flex flex-1 flex-col items-center justify-center px-4 pb-12">
          <div className="w-full max-w-2xl space-y-6 text-center">
            <div className="space-y-3">
              <Logo className="mx-auto size-16" status={logoStatus} />
              <h1 className="font-excon text-2xl font-bold tracking-tight text-black sm:text-3xl dark:text-white">
                Ready when you are.
              </h1>
            </div>

            {renderComposer(true)}

            {/* Quick Action Pills (Kimi style) */}
            <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
              {[
                {
                  label: "Deep Research",
                  icon: CompassIcon,
                  action: () => {
                    setMode("deep-research");
                    setEnableWebSearch(true);
                    textareaRef.current?.focus();
                  },
                },
                {
                  label: "Summarize My Notes",
                  icon: NotebookIcon,
                  action: () =>
                    handleSubmit(
                      undefined,
                      "Summarize the notes and resources I have uploaded on Kotodama.",
                    ),
                },
                {
                  label: "Guided Learning",
                  icon: GraduationCapIcon,
                  action: () => {
                    setMode("guided-learning");
                    textareaRef.current?.focus();
                  },
                },
                {
                  label: "Code & Debug",
                  icon: CodeIcon,
                  action: () => {
                    setMode("canvas");
                    textareaRef.current?.focus();
                  },
                },
                {
                  label: "Quiz Me",
                  icon: BookOpenIcon,
                  action: () =>
                    handleSubmit(
                      undefined,
                      "Create a 5-question practice quiz based on my notes or recent study topics.",
                    ),
                },
              ].map((pill) => {
                const Icon = pill.icon;
                return (
                  <button
                    key={pill.label}
                    type="button"
                    onClick={pill.action}
                    className="inline-flex items-center gap-1.5 rounded-full border border-black/15 bg-white px-3.5 py-1.5 text-xs font-medium text-zinc-700 transition-colors hover:bg-zinc-100 dark:border-white/15 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800"
                  >
                    <Icon className="h-3.5 w-3.5" weight="duotone" />
                    {pill.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      ) : (
        /* Active Conversation + Floating Right-Edge Question Tracker */
        <div className="relative flex min-h-0 w-full flex-1 flex-col">
          <div
            className="relative flex-1 overflow-y-auto py-4 [&::-webkit-scrollbar]:w-2 [&::-webkit-scrollbar-track]:bg-transparent [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-zinc-300 dark:[&::-webkit-scrollbar-thumb]:bg-zinc-700"
            ref={containerRef}
            onScroll={handleScroll}
            onTouchStart={handleTouchStart}
            data-lenis-prevent
          >
            <div className="mx-auto w-full max-w-4xl px-3 sm:px-6">
              <MessageList messages={messages} isTyping={isLoading} />

              {latestSources &&
                (latestSources.notes.length > 0 ||
                  latestSources.web.length > 0 ||
                  latestSources.pages.length > 0 ||
                  (latestSources.connectors?.length || 0) > 0) && (
                  <div className="mt-4 flex flex-wrap items-center gap-1.5 px-1">
                    <span className="flex items-center gap-1 text-xs font-semibold text-muted-foreground">
                      <SparkleIcon className="h-3.5 w-3.5" /> Sources:
                    </span>
                    {latestSources.connectors?.map((c, idx) => (
                      <Badge
                        key={`conn-${idx}`}
                        variant="secondary"
                        className="border border-emerald-500/30 bg-emerald-500/10 text-[11px] font-medium text-emerald-700 dark:text-emerald-300"
                      >
                        {c.title}
                      </Badge>
                    ))}
                    {latestSources.notes.map((n, idx) => (
                      <Badge
                        key={`note-${idx}`}
                        variant="secondary"
                        className="border border-black/15 text-[11px] font-medium dark:border-white/15"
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
                          className="cursor-pointer border-black/15 text-[11px] font-medium hover:bg-zinc-100 dark:border-white/15 dark:hover:bg-zinc-800"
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
                          className="cursor-pointer border-black/15 text-[11px] font-medium hover:bg-zinc-100 dark:border-white/15 dark:hover:bg-zinc-800"
                        >
                          Page: {p.title.slice(0, 32)}
                        </Badge>
                      </a>
                    ))}
                  </div>
                )}

              {!shouldAutoScroll && (
                <div className="pointer-events-none sticky bottom-2 flex w-full justify-end pr-2">
                  <Button
                    onClick={scrollToBottom}
                    className="pointer-events-auto h-8 w-8 rounded-full border border-black/20 bg-white shadow-md dark:border-white/20 dark:bg-zinc-900"
                    size="icon"
                    variant="ghost"
                  >
                    <ArrowDownIcon className="h-4 w-4" weight="duotone" />
                  </Button>
                </div>
              )}
            </div>
          </div>

          <div className="mx-auto w-full max-w-4xl px-3 pt-2 pb-4 sm:px-6">
            {renderComposer(false)}
          </div>

          {/* Floating Right-Edge Minimap / Question Progress Tracker */}
          {userQuestions.length > 0 && (
            <div
              className="fixed right-4 top-1/2 z-30 -translate-y-1/2 md:absolute md:right-4"
              onMouseEnter={() => setTocOpen(true)}
              onMouseLeave={() => setTocOpen(false)}
            >
              <div className="relative flex items-center justify-end">
                {/* Expanded floating popover card */}
                {tocOpen && (
                  <div className="mr-3 max-h-72 w-64 overflow-y-auto rounded-2xl border border-black/15 bg-white/95 p-1.5 shadow-2xl backdrop-blur-md dark:border-white/15 dark:bg-zinc-900/95 [&::-webkit-scrollbar]:w-1 [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-zinc-300 dark:[&::-webkit-scrollbar-thumb]:bg-zinc-700">
                    {userQuestions.map((q, idx) => {
                      const preview = q.content
                        .replace(/^📎[^\n]*\n+/, "")
                        .replace(/\s+/g, " ")
                        .trim();
                      const isActive =
                        activeQuestionId === q.id ||
                        (!activeQuestionId && idx === userQuestions.length - 1);
                      return (
                        <button
                          key={q.id}
                          type="button"
                          onClick={() => {
                            scrollToQuestion(q.id);
                            setTocOpen(false);
                          }}
                          title={preview}
                          className={`flex w-full items-center rounded-xl px-3 py-2 text-left text-xs transition-colors ${
                            isActive
                              ? "bg-zinc-100 font-semibold text-black dark:bg-zinc-800 dark:text-white"
                              : "text-zinc-600 hover:bg-zinc-100/70 hover:text-black dark:text-zinc-400 dark:hover:bg-zinc-800/60 dark:hover:text-white"
                          }`}
                        >
                          <span className="truncate">
                            {preview || `Question ${idx + 1}`}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}

                {/* Minimalist tick-bar progress strip */}
                <div className="hidden cursor-pointer flex-col items-end gap-2 rounded-full py-2 pl-2 sm:flex">
                  {userQuestions.map((q, idx) => {
                    const isActive =
                      activeQuestionId === q.id ||
                      (!activeQuestionId && idx === userQuestions.length - 1);
                    return (
                      <button
                        key={q.id}
                        type="button"
                        onClick={() => scrollToQuestion(q.id)}
                        aria-label={`Jump to question ${idx + 1}`}
                        className={`h-[2.5px] rounded-full transition-all duration-200 ${
                          isActive
                            ? "w-5 bg-black dark:bg-white"
                            : "w-3 bg-zinc-400/50 hover:w-4 hover:bg-zinc-600 dark:bg-zinc-600 dark:hover:bg-zinc-300"
                        }`}
                      />
                    );
                  })}
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
