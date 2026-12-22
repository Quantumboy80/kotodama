"use client";

import React, { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { format, formatDistanceToNow, isToday, isYesterday } from "date-fns";
import { ChatCircleIcon, SidebarIcon, XIcon } from "@phosphor-icons/react";
import { Search, Plug, ArrowLeft } from "lucide-react";
import ChatWindow from "./ChatWindow";
import ConnectorsManager from "@/components/connectors/ConnectorsManager";
import { University, Degree, Year, Semester } from "@prisma/client";
import { cn } from "@/lib/utils";

interface AcademicContext {
  university: University;
  degree: Degree;
  year: Year;
  semester: Semester;
  subject: string;
}

interface UserChat {
  id: string;
  name: string;
  university: University;
  degree: Degree;
  year: Year;
  semester: Semester;
  subject: string;
  updatedAt: Date;
  messages: Array<{
    content: string;
    createdAt: Date;
    role: "USER" | "ASSISTANT";
  }>;
  _count: {
    messages: number;
  };
}

interface AIChatInterfaceProps {
  userChats: UserChat[];
  userId: string;
  userProfile?: {
    university?: string;
    degree?: string;
    year?: string;
    semester?: string;
  } | null;
  isOnboarded?: boolean;
}

// Simple sidebar component
function ChatSidebar({
  chats,
  selectedChat,
  onSelectChat,
}: {
  chats: UserChat[];
  selectedChat: string | null;
  onSelectChat: (chatId: string) => void;
}) {
  if (chats.length === 0) {
    return (
      <div className="flex flex-1 items-center justify-center p-8">
        <div className="text-center">
          <ChatCircleIcon
            className="mx-auto mb-4 h-12 w-12 text-gray-400 dark:text-gray-600"
            weight="duotone"
          />
          <p className="text-sm font-medium text-gray-500 dark:text-gray-400">
            No chats yet
          </p>
          <p className="mt-1 text-xs text-gray-400 dark:text-gray-500">
            Start a new conversation to get help with your studies
          </p>
        </div>
      </div>
    );
  }

  return (
    <ScrollArea className="h-full">
      <div className="max-w-xs p-2">
        {chats.map((chat) => {
          const isSelected = selectedChat === chat.id;

          return (
            <Button
              key={chat.id}
              variant={isSelected ? "default" : "ghost"}
              className={cn(
                "mb-1 h-auto w-full justify-start rounded-md border-2 p-3 text-left font-bold transition-all duration-200",
                isSelected
                  ? "border-black bg-black text-white shadow-[4px_4px_0px_0px_#000] hover:shadow-[2px_2px_0px_0px_#000] dark:border-white dark:bg-white dark:text-black dark:shadow-[4px_4px_0px_0px_#757373] dark:hover:shadow-[2px_2px_0px_0px_#757373]"
                  : "dark:bg-background dark:hover:bg-background/80 border-black/20 bg-white text-black shadow-[2px_2px_0px_0px_#000] hover:bg-gray-50 hover:shadow-[4px_4px_0px_0px_#000] dark:border-white/20 dark:text-white dark:shadow-[2px_2px_0px_0px_#757373] dark:hover:shadow-[4px_4px_0px_0px_#757373]",
              )}
              onClick={() => onSelectChat(chat.id)}
            >
              <div className="flex w-full flex-col gap-2">
                <div className="flex items-center justify-between gap-2">
                  <h3
                    className={cn(
                      "flex-1 truncate text-sm font-medium",
                      isSelected
                        ? "text-primary-foreground"
                        : "text-foreground",
                    )}
                  >
                    {chat.name}
                  </h3>
                  <span
                    className={cn(
                      "shrink-0 text-xs",
                      isSelected
                        ? "text-primary-foreground/80"
                        : "text-muted-foreground",
                    )}
                  >
                    {formatDistanceToNow(new Date(chat.updatedAt), {
                      addSuffix: true,
                    })}
                  </span>
                </div>

                <div className="flex items-center justify-between gap-2">
                  {chat.subject && chat.subject !== "General" ? (
                    <Badge
                      variant={isSelected ? "outline" : "secondary"}
                      className={cn(
                        "shrink-0 text-xs",
                        isSelected &&
                          "border-primary-foreground/20 text-primary-foreground",
                      )}
                    >
                      {chat.subject}
                    </Badge>
                  ) : (
                    <span />
                  )}
                  <span
                    className={cn(
                      "shrink-0 text-xs",
                      isSelected
                        ? "text-primary-foreground/80"
                        : "text-muted-foreground",
                    )}
                  >
                    {chat._count.messages} message
                    {chat._count.messages !== 1 ? "s" : ""}
                  </span>
                </div>
              </div>
            </Button>
          );
        })}
      </div>
    </ScrollArea>
  );
}

export default function AIChatInterface({
  userChats,
  userId,
  userProfile,
  isOnboarded = false,
}: AIChatInterfaceProps) {
  const router = useRouter();
  const [selectedChat, setSelectedChat] = useState<string | null>(null);
  const [academicContext, setAcademicContext] =
    useState<AcademicContext | null>(null);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [showPlugins, setShowPlugins] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState<
    Array<{
      id: string;
      name: string;
      subject: string;
      updatedAt: string;
      snippet: string;
    }>
  >([]);
  const [isSearching, setIsSearching] = useState(false);

  // Ctrl+K / Cmd+K shortcut to open chat search
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setSearchOpen((v) => !v);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  // Fetch search results when modal is open or query changes
  useEffect(() => {
    if (!searchOpen) return;
    let cancelled = false;
    const timer = setTimeout(async () => {
      setIsSearching(true);
      try {
        const res = await fetch(
          `/api/ai/chat/search?q=${encodeURIComponent(searchQuery.trim())}`,
        );
        if (res.ok && !cancelled) {
          const data = await res.json();
          setSearchResults(data.results || []);
        }
      } catch {
        // Ignore network errors
      } finally {
        if (!cancelled) setIsSearching(false);
      }
    }, 180);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [searchOpen, searchQuery]);

  const formatSearchDate = (iso: string) => {
    const d = new Date(iso);
    if (isToday(d)) return "Today";
    if (isYesterday(d)) return "Yesterday";
    return format(d, "MMM d");
  };

  const handleStartNewChat = (context: AcademicContext) => {
    setAcademicContext(context);
    setSelectedChat(null);
  };

  const handleSelectChat = (chatId: string) => {
    setShowPlugins(false);
    setSelectedChat(chatId);

    // Find the chat and set its academic context
    const chat = userChats.find((c) => c.id === chatId);
    if (chat) {
      setAcademicContext({
        university: chat.university,
        degree: chat.degree,
        year: chat.year,
        semester: chat.semester,
        subject: chat.subject,
      });
    }
  };

  const handleNewChatClick = () => {
    setShowPlugins(false);
    setSelectedChat(null);
    setAcademicContext(null);
  };

  return (
    <>
      <div className="h-full overflow-hidden" data-lenis-prevent>
        {/* Mobile Layout */}
        <div className="flex h-full flex-col md:hidden">
          {/* Mobile Header */}
          <div className="flex-shrink-0 border-b-4 border-white p-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setMobileMenuOpen(true)}
                  className="h-8 w-8 rounded-md border-2 border-black/20 p-0 font-bold text-black shadow-[2px_2px_0px_0px_#000] transition-all duration-200 hover:shadow-[4px_4px_0px_0px_#000] dark:border-white/20 dark:text-white dark:shadow-[2px_2px_0px_0px_#757373] dark:hover:shadow-[4px_4px_0px_0px_#757373]"
                >
                  <SidebarIcon className="h-4 w-4" weight="duotone" />
                </Button>
                <h2 className="text-lg font-bold">AI Chat</h2>
              </div>
              <div className="flex gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setShowPlugins((v) => !v)}
                  title="Plugins & Connectors"
                  className={`h-8 rounded-md border-2 border-black px-2 text-xs font-bold shadow-[2px_2px_0px_0px_#000] dark:border-white/20 dark:shadow-[2px_2px_0px_0px_#757373] ${
                    showPlugins
                      ? "bg-black text-white dark:bg-white dark:text-black"
                      : "bg-white text-black dark:bg-zinc-900 dark:text-white"
                  }`}
                >
                  <Plug className="h-3.5 w-3.5" />
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setSearchOpen(true)}
                  title="Search chats (Ctrl+K)"
                  className="h-8 w-8 rounded-md border-2 border-black p-0 text-black shadow-[2px_2px_0px_0px_#000] dark:border-white/20 dark:text-white dark:shadow-[2px_2px_0px_0px_#757373]"
                >
                  <Search className="h-3.5 w-3.5" />
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={handleNewChatClick}
                  className="rounded-md border-2 border-black px-2 text-xs font-bold text-black shadow-[4px_4px_0px_0px_#000] transition-all duration-200 hover:shadow-[2px_2px_0px_0px_#000] dark:border-white/20 dark:text-white dark:shadow-[4px_4px_0px_0px_#757373] dark:hover:shadow-[2px_2px_0px_0px_#757373]"
                >
                  New
                </Button>
              </div>
            </div>
          </div>

          {/* Mobile Chat Window or Plugins */}
          <div className="flex-1 overflow-hidden">
            {showPlugins ? (
              <div className="h-full overflow-y-auto p-4">
                <div className="mb-4 flex items-center justify-between">
                  <h2 className="font-excon text-xl font-black">Plugins &amp; Connectors</h2>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => setShowPlugins(false)}
                    className="gap-1.5 border-2 border-black font-bold"
                  >
                    <ArrowLeft className="h-4 w-4" /> Back to Chat
                  </Button>
                </div>
                <ConnectorsManager userId={userId} />
              </div>
            ) : (
              <ChatWindow
                chatId={selectedChat}
                academicContext={
                  academicContext || {
                    university: University.MEDICAPS,
                    degree: Degree.BTECH_CSE,
                    year: Year.FIRST_YEAR,
                    semester: Semester.FIRST_SEMESTER,
                    subject: "",
                  }
                }
                userId={userId}
                userProfile={userProfile}
                isOnboarded={isOnboarded}
                onChatCreated={(chatId: string) => {
                  setSelectedChat(chatId);
                  router.refresh();
                }}
                onAcademicContextChange={handleStartNewChat}
                onOpenPlugins={() => setShowPlugins(true)}
              />
            )}
          </div>

          {/* Mobile Sidebar Overlay */}
          {mobileMenuOpen && (
            <div
              className="fixed inset-0 z-50 bg-black/50"
              onClick={() => setMobileMenuOpen(false)}
            >
              <div
                className="absolute top-0 left-0 h-full w-80 max-w-[85vw] bg-white shadow-xl dark:bg-gray-950"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="flex h-full flex-col">
                  {/* Mobile Sidebar Header */}
                  <div className="border-b p-3">
                    <div className="flex items-center justify-between">
                      <h2 className="text-lg font-medium">Chat History</h2>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => setMobileMenuOpen(false)}
                        className="h-8 w-8 p-0"
                      >
                        <XIcon className="h-4 w-4" weight="duotone" />
                      </Button>
                    </div>
                  </div>

                  {/* Mobile Sidebar Content */}
                  <ChatSidebar
                    chats={userChats}
                    selectedChat={selectedChat}
                    onSelectChat={(chatId: string) => {
                      handleSelectChat(chatId);
                      setMobileMenuOpen(false);
                    }}
                  />
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Desktop Layout */}
        {sidebarCollapsed ? (
          /* Full Screen Chat when sidebar is collapsed */
          <div className="hidden h-full md:flex">
            <div className="flex h-full w-full flex-col">
              {/* Header with toggle button */}
              <div className="border-b p-4">
                <div className="flex items-center justify-between">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setSidebarCollapsed(false)}
                    className="rounded-md border-2 border-black font-bold text-black shadow-[4px_4px_0px_0px_#000] transition-all duration-200 hover:shadow-[2px_2px_0px_0px_#000] dark:border-white/20 dark:text-white dark:shadow-[4px_4px_0px_0px_#757373] dark:hover:shadow-[2px_2px_0px_0px_#757373]"
                  >
                    <SidebarIcon className="mr-2 h-4 w-4" weight="duotone" />
                    Show Sidebar
                  </Button>
                  <div className="flex gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={handleNewChatClick}
                      className="rounded-md border-2 border-black font-bold text-black shadow-[4px_4px_0px_0px_#000] transition-all duration-200 hover:shadow-[2px_2px_0px_0px_#000] dark:border-white/20 dark:text-white dark:shadow-[4px_4px_0px_0px_#757373] dark:hover:shadow-[2px_2px_0px_0px_#757373]"
                    >
                      New Chat
                    </Button>
                  </div>
                </div>
              </div>

              {/* Full screen chat */}
              <div className="flex-1 overflow-hidden">
                {showPlugins ? (
                  <div className="mx-auto h-full max-w-5xl overflow-y-auto p-6">
                    <div className="mb-6 flex items-center justify-between">
                      <h2 className="font-excon text-2xl font-black">Plugins &amp; Connectors</h2>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => setShowPlugins(false)}
                        className="gap-1.5 border-2 border-black font-bold"
                      >
                        <ArrowLeft className="h-4 w-4" /> Back to Chat
                      </Button>
                    </div>
                    <ConnectorsManager userId={userId} />
                  </div>
                ) : (
                  <ChatWindow
                    chatId={selectedChat}
                    academicContext={
                      academicContext || {
                        university: University.MEDICAPS,
                        degree: Degree.BTECH_CSE,
                        year: Year.FIRST_YEAR,
                        semester: Semester.FIRST_SEMESTER,
                        subject: "",
                      }
                    }
                    userId={userId}
                    userProfile={userProfile}
                    isOnboarded={isOnboarded}
                    onChatCreated={(chatId: string) => {
                      setSelectedChat(chatId);
                      router.refresh();
                    }}
                    onAcademicContextChange={handleStartNewChat}
                    onOpenPlugins={() => setShowPlugins(true)}
                  />
                )}
              </div>
            </div>
          </div>
        ) : (
          /* Fixed layout when sidebar is open */
          <div className="hidden h-full md:flex">
            {/* Desktop Sidebar */}
            <div className="w-80 flex-shrink-0 border-r">
              <div className="flex h-full flex-col">
                <div className="border-b p-3">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="text-lg font-bold">History</h2>
                    <div className="flex items-center gap-2">
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => setSearchOpen(true)}
                        title="Search chats (Ctrl+K)"
                        className="h-8 w-8 rounded-md border-2 border-black/20 p-0 font-bold text-black shadow-[2px_2px_0px_0px_#000] transition-all duration-200 hover:shadow-[4px_4px_0px_0px_#000] dark:border-white/20 dark:text-white dark:shadow-[2px_2px_0px_0px_#757373] dark:hover:shadow-[4px_4px_0px_0px_#757373]"
                      >
                        <Search className="h-4 w-4" />
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={handleNewChatClick}
                        className="h-8 rounded-md border-2 border-black px-2 text-xs font-bold text-black shadow-[4px_4px_0px_0px_#000] transition-all duration-200 hover:shadow-[2px_2px_0px_0px_#000] dark:border-white/20 dark:text-white dark:shadow-[4px_4px_0px_0px_#757373] dark:hover:shadow-[2px_2px_0px_0px_#757373]"
                      >
                        New Chat
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => setSidebarCollapsed(true)}
                        title="Hide sidebar"
                        className="h-8 w-8 rounded-md border-2 border-black/20 p-0 font-bold text-black shadow-[2px_2px_0px_0px_#000] transition-all duration-200 hover:shadow-[4px_4px_0px_0px_#000] dark:border-white/20 dark:text-white dark:shadow-[2px_2px_0px_0px_#757373] dark:hover:shadow-[4px_4px_0px_0px_#757373]"
                      >
                        <SidebarIcon className="h-4 w-4" weight="duotone" />
                      </Button>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowPlugins((v) => !v)}
                    className={`mt-2.5 flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs font-bold transition-colors ${
                      showPlugins
                        ? "bg-black text-white dark:bg-white dark:text-black"
                        : "text-zinc-700 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-800/80"
                    }`}
                  >
                    <Plug className="h-4 w-4" />
                    <span>Plugins &amp; Connectors</span>
                  </button>
                </div>

                <ChatSidebar
                  chats={userChats}
                  selectedChat={selectedChat}
                  onSelectChat={handleSelectChat}
                />
              </div>
            </div>

            {/* Desktop Main Content */}
            <div className="min-w-0 flex-1">
              <div className="flex h-full flex-col">
                {showPlugins ? (
                  <div className="mx-auto h-full w-full max-w-5xl overflow-y-auto p-6">
                    <div className="mb-6 flex items-center justify-between">
                      <h2 className="font-excon text-2xl font-black">Plugins &amp; Connectors</h2>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => setShowPlugins(false)}
                        className="gap-1.5 border-2 border-black font-bold"
                      >
                        <ArrowLeft className="h-4 w-4" /> Back to Chat
                      </Button>
                    </div>
                    <ConnectorsManager userId={userId} />
                  </div>
                ) : (
                  <ChatWindow
                    chatId={selectedChat}
                    academicContext={
                      academicContext || {
                        university: University.MEDICAPS,
                        degree: Degree.BTECH_CSE,
                        year: Year.FIRST_YEAR,
                        semester: Semester.FIRST_SEMESTER,
                        subject: "",
                      }
                    }
                    userId={userId}
                    userProfile={userProfile}
                    isOnboarded={isOnboarded}
                    onChatCreated={(chatId: string) => {
                      setSelectedChat(chatId);
                      router.refresh();
                    }}
                    onAcademicContextChange={handleStartNewChat}
                    onOpenPlugins={() => setShowPlugins(true)}
                  />
                )}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* ChatGPT-style Search Modal */}
      <Dialog open={searchOpen} onOpenChange={setSearchOpen}>
        <DialogContent className="max-w-xl gap-0 overflow-hidden rounded-2xl border border-black/15 bg-white p-0 shadow-2xl dark:border-white/15 dark:bg-zinc-900">
          <DialogTitle className="sr-only">Search chats</DialogTitle>
          <div className="flex items-center gap-3 border-b border-black/10 px-4 py-3 dark:border-white/10">
            <Search className="h-4 w-4 shrink-0 text-zinc-400" />
            <input
              type="text"
              autoFocus
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search chats, topics, or messages..."
              className="flex-1 bg-transparent text-sm text-black placeholder:text-zinc-500 focus:outline-none dark:text-white dark:placeholder:text-zinc-400"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                className="text-xs font-medium text-zinc-500 hover:text-black dark:hover:text-white"
              >
                Clear
              </button>
            )}
          </div>

          <div className="max-h-96 overflow-y-auto p-2 [&::-webkit-scrollbar]:w-1.5 [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-zinc-300 dark:[&::-webkit-scrollbar-thumb]:bg-zinc-700">
            <div className="px-2.5 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
              {searchQuery.trim() ? "Matching chats" : "Recent chats"}
            </div>

            {isSearching ? (
              <div className="py-8 text-center text-xs text-muted-foreground">
                Searching...
              </div>
            ) : searchResults.length === 0 ? (
              <div className="py-8 text-center text-xs text-muted-foreground">
                {searchQuery.trim()
                  ? `No chats found matching "${searchQuery}"`
                  : "No chats yet"}
              </div>
            ) : (
              <div className="space-y-0.5">
                {searchResults.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      handleSelectChat(item.id);
                      setSearchOpen(false);
                    }}
                    className="flex w-full items-start justify-between gap-3 rounded-xl px-3 py-2.5 text-left transition-colors hover:bg-zinc-100 dark:hover:bg-zinc-800/80"
                  >
                    <div className="flex min-w-0 flex-1 items-start gap-3">
                      <ChatCircleIcon
                        className="mt-0.5 h-4 w-4 shrink-0 text-zinc-400"
                        weight="duotone"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-sm font-semibold text-black dark:text-white">
                          {item.name}
                        </div>
                        {item.snippet && (
                          <div className="mt-0.5 line-clamp-1 text-xs text-zinc-500 dark:text-zinc-400">
                            {item.snippet}
                          </div>
                        )}
                      </div>
                    </div>
                    <span className="shrink-0 text-[11px] text-zinc-400">
                      {formatSearchDate(item.updatedAt)}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
