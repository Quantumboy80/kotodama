"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogTitle,
} from "@/components/ui/dialog";
import { toast } from "sonner";
import { AnimatePresence, motion } from "motion/react";
import {
  CheckCircle2,
  ExternalLink,
  Globe,
  Loader2,
  MessageCircle,
  MinusCircle,
  MoreHorizontal,
  Plug,
  Plus,
  Settings,
  X,
} from "lucide-react";
import { FaviconSearch } from "@/components/ui/favicon-search";
import type { ConnectorType, WorkspaceConnector } from "@/lib/ai/connectors";

interface ConnectorsManagerProps {
  userId: string;
}

// Actual crisp brand SVG logos
function GoogleDriveLogo({ className = "h-6 w-6" }: { className?: string }) {
  return (
    <svg viewBox="0 0 87.3 78" className={className} aria-hidden="true">
      <path
        d="M6.6 66.85l3.85 6.65c.8 1.4 1.95 2.5 3.3 3.3L27.5 53H0c0 1.55.4 3.1 1.2 4.5z"
        fill="#0066da"
      />
      <path
        d="M43.65 25L29.9 1.2c-1.35.8-2.5 1.9-3.3 3.3L1.2 48.5A9.06 9.06 0 0 0 0 53h27.5z"
        fill="#00ac47"
      />
      <path
        d="M73.55 76.8c1.35-.8 2.5-1.9 3.3-3.3l1.6-2.75L86.1 57.5c.8-1.4 1.2-2.95 1.2-4.5H59.8L65.7 64.5z"
        fill="#ea4335"
      />
      <path
        d="M43.65 25L57.4 1.2A9.06 9.06 0 0 0 52.9 0H34.4c-1.55 0-3.1.45-4.5 1.2z"
        fill="#00832d"
      />
      <path
        d="M59.8 53H27.5L13.75 76.8c1.35.8 2.9 1.2 4.5 1.2h50.8c1.6 0 3.15-.45 4.5-1.2z"
        fill="#2684fc"
      />
      <path
        d="M73.4 26.5l-12.7-22c-.8-1.4-1.95-2.5-3.3-3.3L43.65 25 59.8 53h27.45c0-1.55-.4-3.1-1.2-4.5z"
        fill="#ffba00"
      />
    </svg>
  );
}

function GitHubLogo({ className = "h-6 w-6" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="currentColor"
      className={className}
      aria-hidden="true"
    >
      <path d="M12 .5C5.65.5.5 5.65.5 12c0 5.08 3.29 9.39 7.86 10.91.58.1.79-.25.79-.56v-2.01c-3.2.7-3.87-1.54-3.87-1.54-.52-1.33-1.28-1.69-1.28-1.69-1.04-.71.08-.7.08-.7 1.15.08 1.76 1.18 1.76 1.18 1.03 1.76 2.69 1.25 3.35.96.1-.74.4-1.25.73-1.54-2.55-.29-5.24-1.28-5.24-5.68 0-1.25.45-2.28 1.18-3.08-.12-.29-.51-1.46.11-3.04 0 0 .96-.31 3.15 1.18a10.9 10.9 0 0 1 5.74 0c2.19-1.49 3.15-1.18 3.15-1.18.62 1.58.23 2.75.11 3.04.74.8 1.18 1.83 1.18 3.08 0 4.41-2.69 5.39-5.25 5.67.41.36.78 1.06.78 2.13v3.16c0 .31.21.67.8.56A11.51 11.51 0 0 0 23.5 12C23.5 5.65 18.35.5 12 .5Z" />
    </svg>
  );
}

function NotionLogo({ className = "h-6 w-6" }: { className?: string }) {
  return (
    <svg viewBox="0 0 100 100" className={className} aria-hidden="true">
      <path
        d="M6.017 4.313l55.333 -4.087c6.797 -0.583 8.543 -0.19 12.817 2.917l17.663 12.443c2.913 2.14 3.883 2.723 3.883 5.053v68.243c0 4.277 -1.553 6.807 -6.99 7.193L24.467 99.967c-4.08 0.193 -6.023 -0.39 -8.16 -3.113L3.3 79.94c-2.333 -3.113 -3.3 -5.443 -3.3 -8.167V11.113c0 -3.497 1.553 -6.413 6.017 -6.8z"
        fill="#fff"
      />
      <path
        fillRule="evenodd"
        clipRule="evenodd"
        d="M61.35 0.227l-55.333 4.087C1.553 4.7 0 7.617 0 11.113v60.66c0 2.723 0.967 5.053 3.3 8.167l13.007 16.913c2.137 2.723 4.08 3.307 8.16 3.113l64.257 -3.89c5.433 -0.387 6.99 -2.917 6.99 -7.193V20.64c0 -2.21 -0.873 -2.847 -3.443 -4.733L74.167 3.143c-4.273 -3.107 -6.02 -3.5 -12.817 -2.917zM25.92 19.523c-5.247 0.353 -6.437 0.433 -9.417 -1.99L8.927 11.507c-0.77 -0.78 -0.383 -1.753 1.557 -1.947l53.193 -3.887c4.467 -0.39 6.793 1.167 8.54 2.527l9.123 6.61c0.39 0.197 1.36 1.36 0.193 1.36l-54.933 3.307 -0.68 0.047zM19.803 88.3V30.367c0 -2.53 0.777 -3.697 3.103 -3.893L86 22.78c2.14 -0.193 3.107 1.167 3.107 3.693v57.547c0 2.53 -0.39 4.67 -3.883 4.863l-60.377 3.5c-3.493 0.193 -5.043 -0.97 -5.043 -4.083zm59.6 -54.827c0.387 1.75 0 3.5 -1.75 3.7l-2.91 0.577v42.773c-2.527 1.36 -4.853 2.137 -6.797 2.137 -3.107 0 -3.883 -0.973 -6.21 -3.887l-19.03 -29.94v28.967l6.02 1.363s0 3.5 -4.857 3.5l-13.39 0.777c-0.39 -0.78 0 -2.723 1.357 -3.11l3.497 -0.97v-38.3L30.48 40.667c-0.39 -1.75 0.58 -4.277 3.3 -4.473l14.367 -0.967 19.8 30.327v-26.83l-5.047 -0.58c-0.39 -2.143 1.163 -3.7 3.103 -3.89l13.4 -0.78z"
        fill="#000"
      />
    </svg>
  );
}

function YouTubeLogo({ className = "h-6 w-6" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
      <path
        d="M23.498 6.186a3.016 3.016 0 0 0-2.122-2.136C19.505 3.545 12 3.545 12 3.545s-7.505 0-9.377.505A3.017 3.017 0 0 0 .502 6.186C0 8.07 0 12 0 12s0 3.93.502 5.814a3.016 3.016 0 0 0 2.122 2.136c1.871.505 9.376.505 9.376.505s7.505 0 9.377-.505a3.015 3.015 0 0 0 2.122-2.136C24 15.93 24 12 24 12s0-3.93-.502-5.814z"
        fill="#FF0000"
      />
      <path d="M9.545 15.568V8.432L15.818 12l-6.273 3.568z" fill="#fff" />
    </svg>
  );
}

interface CatalogPlugin {
  id: string;
  type: ConnectorType;
  category: "Popular" | "Productivity" | "Developer Tools";
  title: string;
  subtitle: string;
  vendor: string;
  externalUrl: string;
  iconBg: string;
  renderLogo: (className?: string) => React.ReactNode;
}

const PLUGIN_CATALOG: CatalogPlugin[] = [
  {
    id: "gdrive",
    type: "gdrive",
    category: "Popular",
    title: "Google Drive",
    subtitle: "Drive, Docs, Sheets or Slides",
    vendor: "Google",
    externalUrl: "https://drive.google.com",
    iconBg: "bg-white border border-black/10 dark:bg-zinc-900 dark:border-white/10",
    renderLogo: (cls) => <GoogleDriveLogo className={cls} />,
  },
  {
    id: "github",
    type: "github",
    category: "Popular",
    title: "GitHub",
    subtitle: "Triage PRs, issues, repos & code",
    vendor: "GitHub",
    externalUrl: "https://github.com",
    iconBg: "bg-white border border-black/10 dark:bg-zinc-900 dark:border-white/10",
    renderLogo: (cls) => (
      <GitHubLogo className={`${cls} text-black dark:text-white`} />
    ),
  },
  {
    id: "notion",
    type: "notion",
    category: "Popular",
    title: "Notion",
    subtitle: "Create docs, tasks, databases",
    vendor: "Notion",
    externalUrl: "https://www.notion.so",
    iconBg: "bg-white border border-black/10 dark:bg-white",
    renderLogo: (cls) => <NotionLogo className={cls} />,
  },
  {
    id: "youtube",
    type: "web",
    category: "Productivity",
    title: "YouTube",
    subtitle: "Lectures, playlists & tutorials",
    vendor: "Google",
    externalUrl: "https://www.youtube.com",
    iconBg: "bg-white border border-black/10 dark:bg-zinc-900 dark:border-white/10",
    renderLogo: (cls) => <YouTubeLogo className={cls} />,
  },
  {
    id: "web",
    type: "web",
    category: "Productivity",
    title: "Web & Course Portal",
    subtitle: "Embed any docs or LMS site",
    vendor: "Kotodama",
    externalUrl: "https://kotodama-tau.vercel.app",
    iconBg: "bg-emerald-500/15 border border-emerald-500/20",
    renderLogo: (cls) => <Globe className={`${cls} text-emerald-500`} />,
  },
  {
    id: "mcp",
    type: "mcp",
    category: "Developer Tools",
    title: "Custom MCP Server",
    subtitle: "Connect any HTTP JSON-RPC MCP tool",
    vendor: "MCP",
    externalUrl: "https://modelcontextprotocol.io",
    iconBg: "bg-purple-500/15 border border-purple-500/20",
    renderLogo: (cls) => <Plug className={`${cls} text-purple-500`} />,
  },
];

const CATEGORIES: Array<CatalogPlugin["category"]> = [
  "Popular",
  "Productivity",
  "Developer Tools",
];

export default function ConnectorsManager({ userId }: ConnectorsManagerProps) {
  const storageKey = `kotodama_connectors_${userId}`;
  const [connectors, setConnectors] = useState<WorkspaceConnector[]>([]);
  const [searchQuery, setSearchQuery] = useState("");
  const [activeTab, setActiveTab] = useState<"plugins" | "connected">("plugins");

  // Modal & connecting state (matches ChatGPT/Notion flow)
  const [selectedPlugin, setSelectedPlugin] = useState<CatalogPlugin | null>(null);
  const [editingConnector, setEditingConnector] = useState<WorkspaceConnector | null>(null);
  const [isConnecting, setIsConnecting] = useState(false);
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const [disconnectedBanner, setDisconnectedBanner] = useState<string | null>(null);

  const [name, setName] = useState("");
  const [repoOrUser, setRepoOrUser] = useState("");
  const [token, setToken] = useState("");
  const [url, setUrl] = useState("");
  const [mcpUrl, setMcpUrl] = useState("");

  const menuContainerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(storageKey);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) setConnectors(parsed);
      }
    } catch {
      // Ignore storage errors
    }
  }, [storageKey]);

  // Close ••• dropdown on outside click
  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (
        menuContainerRef.current &&
        !menuContainerRef.current.contains(e.target as Node)
      ) {
        setOpenMenuId(null);
      }
    };
    document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, []);

  const persist = (next: WorkspaceConnector[]) => {
    setConnectors(next);
    try {
      localStorage.setItem(storageKey, JSON.stringify(next));
    } catch {
      // Ignore storage errors
    }
  };

  const getExistingForPlugin = (plugin: CatalogPlugin) =>
    connectors.find((c) => c.type === plugin.type && c.name === plugin.title) ||
    connectors.find((c) => c.type === plugin.type && (plugin.id !== "youtube" && plugin.id !== "web" ? true : c.name === plugin.title));

  const openConnectModal = (plugin: CatalogPlugin) => {
    const existing = getExistingForPlugin(plugin);
    setSelectedPlugin(plugin);
    setEditingConnector(existing || null);
    setIsConnecting(false);
    setName(existing?.name || plugin.title);
    setRepoOrUser(existing?.config.repoOrUser || "");
    setToken(existing?.config.token || "");
    setUrl(existing?.config.url || "");
    setMcpUrl(existing?.config.mcpUrl || "");
  };

  const closeModal = () => {
    if (isConnecting) return;
    setSelectedPlugin(null);
    setEditingConnector(null);
    setIsConnecting(false);
  };

  const handleConnectSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedPlugin) return;

    if (selectedPlugin.type === "github" && !repoOrUser.trim()) {
      toast.error("Please enter a GitHub username or owner/repo.");
      return;
    }
    if (selectedPlugin.type === "notion" && !token.trim()) {
      toast.error("Please enter your Notion Integration Token.");
      return;
    }
    if (
      (selectedPlugin.type === "gdrive" || selectedPlugin.type === "web") &&
      !url.trim()
    ) {
      toast.error("Please enter a valid URL.");
      return;
    }
    if (selectedPlugin.type === "mcp" && !mcpUrl.trim()) {
      toast.error("Please enter your MCP Server HTTP URL.");
      return;
    }

    // Show "Finishing connection..." pill animation like ChatGPT/Notion
    setIsConnecting(true);

    setTimeout(() => {
      const updated: WorkspaceConnector = {
        id: editingConnector?.id || `${selectedPlugin.id}-${Date.now()}`,
        type: selectedPlugin.type,
        name: name.trim() || selectedPlugin.title,
        enabled: true,
        config: {
          ...(repoOrUser.trim() ? { repoOrUser: repoOrUser.trim() } : {}),
          ...(token.trim() ? { token: token.trim() } : {}),
          ...(url.trim() ? { url: url.trim() } : {}),
          ...(mcpUrl.trim() ? { mcpUrl: mcpUrl.trim() } : {}),
        },
      };

      if (editingConnector) {
        persist(
          connectors.map((c) => (c.id === editingConnector.id ? updated : c)),
        );
      } else {
        persist([updated, ...connectors]);
      }

      setIsConnecting(false);
      setSelectedPlugin(null);
      setEditingConnector(null);
      setDisconnectedBanner(null);
      toast.success(`${updated.name} connected`);
    }, 950);
  };

  const handleDisconnect = (conn: WorkspaceConnector) => {
    persist(connectors.filter((c) => c.id !== conn.id));
    setOpenMenuId(null);
    setDisconnectedBanner(`${conn.name} disconnected`);
    setTimeout(() => {
      setDisconnectedBanner((curr) =>
        curr === `${conn.name} disconnected` ? null : curr,
      );
    }, 4500);
  };

  const filteredCatalog = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return PLUGIN_CATALOG;
    return PLUGIN_CATALOG.filter(
      (p) =>
        p.title.toLowerCase().includes(q) ||
        p.subtitle.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q) ||
        p.vendor.toLowerCase().includes(q),
    );
  }, [searchQuery]);

  const activeConnectorsCount = connectors.filter((c) => c.enabled).length;

  return (
    <div ref={menuContainerRef} className="w-full space-y-6">
      {/* Header with FaviconSearch bar & Disconnected green pill banner */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-3">
          <h2 className="text-2xl font-semibold tracking-tight text-black dark:text-white">
            Plugins
          </h2>

          <AnimatePresence>
            {disconnectedBanner && (
              <motion.div
                initial={{ opacity: 0, y: -6, scale: 0.96 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -6, scale: 0.96 }}
                className="inline-flex items-center gap-2 rounded-full border border-emerald-500/30 bg-emerald-600/15 px-3.5 py-1 text-xs font-medium text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300"
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                <span>{disconnectedBanner}</span>
                <button
                  type="button"
                  onClick={() => setDisconnectedBanner(null)}
                  className="ml-0.5 rounded-full p-0.5 hover:bg-emerald-500/20"
                  aria-label="Dismiss"
                >
                  <X className="h-3 w-3" />
                </button>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        <div className="flex items-center gap-2.5">
          <FaviconSearch
            value={searchQuery}
            onChange={setSearchQuery}
            placeholder="Search plugins or paste URL..."
            className="w-full sm:w-64"
            inputClassName="rounded-full h-9 py-1.5 text-sm bg-zinc-50 dark:bg-zinc-900"
          />
          <button
            type="button"
            onClick={() => openConnectModal(PLUGIN_CATALOG[5])}
            className="h-9 shrink-0 rounded-full bg-black px-4 text-xs font-semibold text-white transition-colors hover:bg-zinc-800 dark:bg-white dark:text-black dark:hover:bg-zinc-200"
          >
            Add MCP
          </button>
        </div>
      </div>

      {/* Filter Pills */}
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => setActiveTab("plugins")}
          className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors ${
            activeTab === "plugins"
              ? "bg-black text-white dark:bg-zinc-800 dark:text-white"
              : "text-zinc-500 hover:bg-zinc-100 hover:text-black dark:text-zinc-400 dark:hover:bg-zinc-900 dark:hover:text-white"
          }`}
        >
          Plugins
        </button>
        <button
          type="button"
          onClick={() => setActiveTab("connected")}
          className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors ${
            activeTab === "connected"
              ? "bg-black text-white dark:bg-zinc-800 dark:text-white"
              : "text-zinc-500 hover:bg-zinc-100 hover:text-black dark:text-zinc-400 dark:hover:bg-zinc-900 dark:hover:text-white"
          }`}
        >
          Connected ({activeConnectorsCount})
        </button>
      </div>

      {/* Directory List */}
      <div className="space-y-7">
        {(activeTab === "connected"
          ? (["Connected"] as const)
          : CATEGORIES
        ).map((category) => {
          const items =
            activeTab === "connected"
              ? filteredCatalog.filter((p) => Boolean(getExistingForPlugin(p)))
              : filteredCatalog.filter((p) => p.category === category);

          if (items.length === 0) {
            if (activeTab === "connected") {
              return (
                <div
                  key="empty-connected"
                  className="rounded-2xl border border-dashed border-black/15 py-12 text-center text-sm text-muted-foreground dark:border-white/15"
                >
                  No plugins connected yet. Switch to <strong>Plugins</strong> and click <strong>+</strong> to connect an app.
                </div>
              );
            }
            return null;
          }

          return (
            <section key={category} className="space-y-2">
              {activeTab !== "connected" && (
                <h3 className="px-2 text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                  {category}
                </h3>
              )}

              <div className="grid grid-cols-1 gap-x-6 gap-y-1 md:grid-cols-2">
                {items.map((plugin) => {
                  const existing = getExistingForPlugin(plugin);
                  const isConnected = Boolean(existing?.enabled);
                  const isMenuOpen = openMenuId === plugin.id;

                  return (
                    <div
                      key={plugin.id}
                      className="relative flex w-full items-center justify-between gap-4 rounded-xl px-2.5 py-2.5 transition-colors hover:bg-zinc-100 dark:hover:bg-zinc-800/70"
                    >
                      <button
                        type="button"
                        onClick={() => openConnectModal(plugin)}
                        className="flex min-w-0 flex-1 items-center gap-3.5 text-left"
                      >
                        <div
                          className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${plugin.iconBg}`}
                        >
                          {plugin.renderLogo("h-5 w-5")}
                        </div>
                        <div className="min-w-0">
                          <div className="truncate text-sm font-semibold text-black dark:text-white">
                            {plugin.title}
                          </div>
                          <div className="truncate text-xs text-zinc-500 dark:text-zinc-400">
                            {plugin.subtitle}
                          </div>
                        </div>
                      </button>

                      {/* Right action: + when disconnected, ••• dropdown when connected */}
                      {isConnected && existing ? (
                        <div className="relative shrink-0">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setOpenMenuId(isMenuOpen ? null : plugin.id);
                            }}
                            className="flex h-8 w-8 items-center justify-center rounded-full text-zinc-500 transition-colors hover:bg-zinc-200 hover:text-black dark:text-zinc-400 dark:hover:bg-zinc-700 dark:hover:text-white"
                            aria-label={`${plugin.title} options`}
                          >
                            <MoreHorizontal className="h-4 w-4" />
                          </button>

                          {isMenuOpen && (
                            <div className="absolute right-0 top-full z-50 mt-1 w-44 rounded-2xl border border-black/10 bg-white p-1.5 shadow-2xl dark:border-white/10 dark:bg-zinc-900">
                              <button
                                type="button"
                                onClick={() => {
                                  setOpenMenuId(null);
                                  toast.info(
                                    `${plugin.title} is active! Ask about it in AI Chat.`,
                                  );
                                }}
                                className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-medium text-zinc-800 transition-colors hover:bg-zinc-100 dark:text-zinc-200 dark:hover:bg-zinc-800"
                              >
                                <MessageCircle className="h-3.5 w-3.5" />
                                Try now
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setOpenMenuId(null);
                                  openConnectModal(plugin);
                                }}
                                className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-medium text-zinc-800 transition-colors hover:bg-zinc-100 dark:text-zinc-200 dark:hover:bg-zinc-800"
                              >
                                <Settings className="h-3.5 w-3.5" />
                                Settings
                              </button>
                              <div className="my-1 border-t border-black/10 dark:border-white/10" />
                              <button
                                type="button"
                                onClick={() => handleDisconnect(existing)}
                                className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-medium text-red-500 transition-colors hover:bg-red-500/10"
                              >
                                <MinusCircle className="h-3.5 w-3.5" />
                                Disconnect
                              </button>
                            </div>
                          )}
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => openConnectModal(plugin)}
                          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-zinc-400 transition-colors hover:bg-zinc-200 hover:text-black dark:hover:bg-zinc-700 dark:hover:text-white"
                          aria-label={`Connect ${plugin.title}`}
                        >
                          <Plus className="h-4 w-4" />
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>
          );
        })}
      </div>

      {/* Exact ChatGPT/Notion Connect Modal + "Finishing connection..." State */}
      <Dialog open={Boolean(selectedPlugin)} onOpenChange={(o) => !o && closeModal()}>
        <DialogContent className="w-[92vw] sm:max-w-[380px] rounded-3xl border border-black/10 bg-white p-7 text-black shadow-2xl dark:border-white/10 dark:bg-[#1f1f1f] dark:text-white">
          {selectedPlugin && (
            <div className="flex flex-col items-center text-center">
              <div
                className={`mb-4 flex h-14 w-14 items-center justify-center rounded-2xl shadow-sm ${selectedPlugin.iconBg}`}
              >
                {selectedPlugin.renderLogo("h-8 w-8")}
              </div>

              <DialogTitle className="text-lg font-bold tracking-tight">
                {selectedPlugin.title}
              </DialogTitle>
              <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
                {selectedPlugin.subtitle}
              </p>
              <p className="mt-0.5 text-xs text-zinc-400 dark:text-zinc-500">
                By {selectedPlugin.vendor}
              </p>

              {isConnecting ? (
                <div className="mt-6 w-full">
                  <div className="flex h-11 w-full items-center justify-center gap-2 rounded-full bg-zinc-200 text-sm font-medium text-zinc-800 dark:bg-zinc-500/50 dark:text-zinc-200">
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>Finishing connection...</span>
                  </div>
                </div>
              ) : (
                <form
                  onSubmit={handleConnectSubmit}
                  className="mt-5 w-full space-y-3 text-left"
                >
                  {selectedPlugin.type === "github" && (
                    <>
                      <div className="space-y-1">
                        <Label htmlFor="gh-repo" className="text-xs font-medium">
                          Username or Repository *
                        </Label>
                        <Input
                          id="gh-repo"
                          value={repoOrUser}
                          onChange={(e) => setRepoOrUser(e.target.value)}
                          placeholder="e.g. Quantumboy80 or owner/repo"
                          className="h-9 rounded-xl border-black/15 bg-zinc-50 text-xs dark:border-white/15 dark:bg-zinc-800"
                          required
                        />
                      </div>
                      <div className="space-y-1">
                        <Label htmlFor="gh-token" className="text-xs font-medium">
                          Access Token (Optional)
                        </Label>
                        <Input
                          id="gh-token"
                          type="password"
                          value={token}
                          onChange={(e) => setToken(e.target.value)}
                          placeholder="ghp_..."
                          className="h-9 rounded-xl border-black/15 bg-zinc-50 text-xs dark:border-white/15 dark:bg-zinc-800"
                        />
                      </div>
                    </>
                  )}

                  {selectedPlugin.type === "notion" && (
                    <div className="space-y-1">
                      <Label htmlFor="notion-token" className="text-xs font-medium">
                        Notion Integration Token *
                      </Label>
                      <Input
                        id="notion-token"
                        type="password"
                        value={token}
                        onChange={(e) => setToken(e.target.value)}
                        placeholder="ntn_... or secret_..."
                        className="h-9 rounded-xl border-black/15 bg-zinc-50 text-xs dark:border-white/15 dark:bg-zinc-800"
                        required
                      />
                    </div>
                  )}

                  {(selectedPlugin.type === "gdrive" ||
                    selectedPlugin.type === "web") && (
                    <div className="space-y-1">
                      <Label htmlFor="conn-url" className="text-xs font-medium">
                        {selectedPlugin.type === "gdrive"
                          ? "Google Docs / Sheets URL *"
                          : "Website / Channel URL *"}
                      </Label>
                      <Input
                        id="conn-url"
                        type="url"
                        value={url}
                        onChange={(e) => setUrl(e.target.value)}
                        placeholder="https://..."
                        className="h-9 rounded-xl border-black/15 bg-zinc-50 text-xs dark:border-white/15 dark:bg-zinc-800"
                        required
                      />
                    </div>
                  )}

                  {selectedPlugin.type === "mcp" && (
                    <>
                      <div className="space-y-1">
                        <Label htmlFor="mcp-name" className="text-xs font-medium">
                          Server Name *
                        </Label>
                        <Input
                          id="mcp-name"
                          value={name}
                          onChange={(e) => setName(e.target.value)}
                          placeholder="My MCP Server"
                          className="h-9 rounded-xl border-black/15 bg-zinc-50 text-xs dark:border-white/15 dark:bg-zinc-800"
                          required
                        />
                      </div>
                      <div className="space-y-1">
                        <Label htmlFor="mcp-url" className="text-xs font-medium">
                          MCP HTTP Endpoint *
                        </Label>
                        <Input
                          id="mcp-url"
                          type="url"
                          value={mcpUrl}
                          onChange={(e) => setMcpUrl(e.target.value)}
                          placeholder="https://your-mcp.example.com/mcp"
                          className="h-9 rounded-xl border-black/15 bg-zinc-50 text-xs dark:border-white/15 dark:bg-zinc-800"
                          required
                        />
                      </div>
                      <div className="space-y-1">
                        <Label htmlFor="mcp-token" className="text-xs font-medium">
                          Bearer Token (Optional)
                        </Label>
                        <Input
                          id="mcp-token"
                          type="password"
                          value={token}
                          onChange={(e) => setToken(e.target.value)}
                          placeholder="Optional token"
                          className="h-9 rounded-xl border-black/15 bg-zinc-50 text-xs dark:border-white/15 dark:bg-zinc-800"
                        />
                      </div>
                    </>
                  )}

                  <div className="flex flex-col gap-2.5 pt-3">
                    <button
                      type="submit"
                      className="flex h-11 w-full items-center justify-center rounded-full bg-black text-sm font-semibold text-white transition-opacity hover:opacity-90 dark:bg-white dark:text-black"
                    >
                      {editingConnector
                        ? "Save changes"
                        : "Continue with Kotodama"}
                    </button>
                    <a
                      href={selectedPlugin.externalUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex h-11 w-full items-center justify-center gap-1.5 rounded-full border border-black/15 text-sm font-medium text-black transition-colors hover:bg-zinc-100 dark:border-white/20 dark:text-white dark:hover:bg-white/10"
                    >
                      <span>Continue to {selectedPlugin.title}</span>
                      <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                  </div>
                </form>
              )}
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
