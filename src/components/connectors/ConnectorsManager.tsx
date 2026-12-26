"use client";

import React, { useEffect, useMemo, useState } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { toast } from "sonner";
import {
  BookOpen,
  Check,
  FileText,
  FolderGit2,
  Globe,
  Plug,
  Plus,
  Search,
  Trash2,
  Video,
} from "lucide-react";
import type { ConnectorType, WorkspaceConnector } from "@/lib/ai/connectors";

interface ConnectorsManagerProps {
  userId: string;
}

interface CatalogPlugin {
  id: string;
  type: ConnectorType;
  category: "Popular" | "Productivity" | "Developer Tools";
  title: string;
  subtitle: string;
  iconBg: string;
  iconColor: string;
  icon: React.ComponentType<{ className?: string }>;
  permissions: string[];
}

const PLUGIN_CATALOG: CatalogPlugin[] = [
  {
    id: "gdrive",
    type: "gdrive",
    category: "Popular",
    title: "Google Drive",
    subtitle: "Drive, Docs, Sheets or Slides",
    iconBg: "bg-blue-500/15",
    iconColor: "text-blue-500",
    icon: FileText,
    permissions: [
      "Read shared Google Docs and Sheets content",
      "Summarize study notes directly in AI chat",
      "Embed documents inside your Kotodama notes",
    ],
  },
  {
    id: "github",
    type: "github",
    category: "Popular",
    title: "GitHub",
    subtitle: "Repos, READMEs, issues & code",
    iconBg: "bg-zinc-500/15",
    iconColor: "text-zinc-900 dark:text-white",
    icon: FolderGit2,
    permissions: [
      "Read public or private repositories via token",
      "Reference READMEs and project files in AI chat",
      "Link repositories directly inside your notes",
    ],
  },
  {
    id: "notion",
    type: "notion",
    category: "Popular",
    title: "Notion",
    subtitle: "Create docs, tasks, databases",
    iconBg: "bg-zinc-900/10 dark:bg-white/15",
    iconColor: "text-zinc-900 dark:text-white",
    icon: BookOpen,
    permissions: [
      "Search your Notion pages and databases",
      "Pull page context directly into Kotodama AI",
      "Respect your Notion integration permissions",
    ],
  },
  {
    id: "web",
    type: "web",
    category: "Productivity",
    title: "Web & Course Portal",
    subtitle: "Embed any docs or LMS site",
    iconBg: "bg-emerald-500/15",
    iconColor: "text-emerald-500",
    icon: Globe,
    permissions: [
      "Fetch readable text from your linked docs",
      "Keep course portals accessible inside notes",
      "Use live site content in AI responses",
    ],
  },
  {
    id: "youtube",
    type: "web",
    category: "Productivity",
    title: "YouTube Channel",
    subtitle: "Lectures, playlists & tutorials",
    iconBg: "bg-red-500/15",
    iconColor: "text-red-500",
    icon: Video,
    permissions: [
      "Attach and watch study videos inside Kotodama",
      "Reference video pages in AI conversations",
    ],
  },
  {
    id: "mcp",
    type: "mcp",
    category: "Developer Tools",
    title: "Custom MCP Server",
    subtitle: "Connect any HTTP JSON-RPC MCP tool",
    iconBg: "bg-purple-500/15",
    iconColor: "text-purple-500",
    icon: Plug,
    permissions: [
      "Discover available tools via MCP tools/list",
      "Invoke external tools safely during AI chat",
      "Optional Bearer token authentication",
    ],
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

  // Connect / OAuth-style Modal state
  const [selectedPlugin, setSelectedPlugin] = useState<CatalogPlugin | null>(null);
  const [editingConnector, setEditingConnector] = useState<WorkspaceConnector | null>(null);
  const [name, setName] = useState("");
  const [repoOrUser, setRepoOrUser] = useState("");
  const [token, setToken] = useState("");
  const [url, setUrl] = useState("");
  const [mcpUrl, setMcpUrl] = useState("");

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
    connectors.find((c) => c.type === plugin.type);

  const openConnectModal = (plugin: CatalogPlugin) => {
    const existing = getExistingForPlugin(plugin);
    setSelectedPlugin(plugin);
    setEditingConnector(existing || null);
    setName(existing?.name || plugin.title);
    setRepoOrUser(existing?.config.repoOrUser || "");
    setToken(existing?.config.token || "");
    setUrl(existing?.config.url || "");
    setMcpUrl(existing?.config.mcpUrl || "");
  };

  const closeModal = () => {
    setSelectedPlugin(null);
    setEditingConnector(null);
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

    const updated: WorkspaceConnector = {
      id: editingConnector?.id || `${selectedPlugin.type}-${Date.now()}`,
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
      persist(connectors.map((c) => (c.id === editingConnector.id ? updated : c)));
      toast.success(`${updated.name} updated!`);
    } else {
      persist([updated, ...connectors]);
      toast.success(`Connected to ${updated.name}!`);
    }

    closeModal();
  };

  const toggleConnector = (id: string) => {
    persist(
      connectors.map((c) => (c.id === id ? { ...c, enabled: !c.enabled } : c)),
    );
  };

  const removeConnector = (id: string) => {
    persist(connectors.filter((c) => c.id !== id));
    toast.success("Disconnected.");
    closeModal();
  };

  const filteredCatalog = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return PLUGIN_CATALOG;
    return PLUGIN_CATALOG.filter(
      (p) =>
        p.title.toLowerCase().includes(q) ||
        p.subtitle.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q),
    );
  }, [searchQuery]);

  const activeConnectorsCount = connectors.filter((c) => c.enabled).length;

  return (
    <div className="w-full space-y-6">
      {/* ChatGPT-style Plugins Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <h2 className="text-2xl font-semibold tracking-tight text-black dark:text-white">
          Plugins
        </h2>

        <div className="flex items-center gap-2.5">
          <div className="relative flex-1 sm:w-64 sm:flex-initial">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search plugins"
              className="h-9 w-full rounded-full border border-black/15 bg-zinc-50 pl-9 pr-4 text-sm text-black placeholder:text-zinc-500 focus:border-black/40 focus:outline-none dark:border-white/15 dark:bg-zinc-900 dark:text-white dark:placeholder:text-zinc-400 dark:focus:border-white/30"
            />
          </div>
          <Button
            type="button"
            onClick={() => openConnectModal(PLUGIN_CATALOG[5])}
            className="h-9 shrink-0 rounded-full bg-black px-4 text-xs font-semibold text-white hover:bg-zinc-800 dark:bg-white dark:text-black dark:hover:bg-zinc-200"
          >
            Add MCP
          </Button>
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

      {activeTab === "connected" ? (
        connectors.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-black/15 py-12 text-center text-sm text-muted-foreground dark:border-white/15">
            No plugins connected yet. Switch to <strong>Plugins</strong> and click <strong>+</strong> to connect an app.
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {connectors.map((conn) => {
              const meta = PLUGIN_CATALOG.find((p) => p.type === conn.type) || PLUGIN_CATALOG[5];
              const Icon = meta.icon;
              return (
                <div
                  key={conn.id}
                  className="flex items-center justify-between gap-3 rounded-xl border border-black/10 bg-zinc-50/70 px-3.5 py-3 transition-colors hover:bg-zinc-100 dark:border-white/10 dark:bg-zinc-900/60 dark:hover:bg-zinc-800/80"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <div
                      className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${meta.iconBg}`}
                    >
                      <Icon className={`h-5 w-5 ${meta.iconColor}`} />
                    </div>
                    <div className="min-w-0">
                      <div className="truncate text-sm font-semibold text-black dark:text-white">
                        {conn.name}
                      </div>
                      <div className="truncate text-xs text-muted-foreground">
                        {conn.config.repoOrUser ||
                          conn.config.mcpUrl ||
                          conn.config.url ||
                          "Connected"}
                      </div>
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => toggleConnector(conn.id)}
                      className={`rounded-full px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                        conn.enabled
                          ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400"
                          : "bg-zinc-200 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-400"
                      }`}
                    >
                      {conn.enabled ? "Active" : "Paused"}
                    </button>
                    <button
                      type="button"
                      onClick={() => removeConnector(conn.id)}
                      className="rounded-full p-1.5 text-zinc-400 hover:bg-red-500/10 hover:text-red-500"
                      title="Disconnect"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )
      ) : (
        /* Categorized 2-Column Horizontal Directory (Exact ChatGPT Plugins Style) */
        <div className="space-y-7">
          {CATEGORIES.map((category) => {
            const items = filteredCatalog.filter((p) => p.category === category);
            if (items.length === 0) return null;

            return (
              <section key={category} className="space-y-2.5">
                <h3 className="px-1 text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                  {category}
                </h3>

                <div className="grid grid-cols-1 gap-x-6 gap-y-1 md:grid-cols-2">
                  {items.map((plugin) => {
                    const Icon = plugin.icon;
                    const existing = getExistingForPlugin(plugin);
                    const isConnected = Boolean(existing?.enabled);

                    return (
                      <button
                        key={plugin.id}
                        type="button"
                        onClick={() => openConnectModal(plugin)}
                        className="group flex w-full items-center justify-between gap-4 rounded-xl px-2.5 py-2.5 text-left transition-colors hover:bg-zinc-100 dark:hover:bg-zinc-800/70"
                      >
                        <div className="flex min-w-0 items-center gap-3.5">
                          <div
                            className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${plugin.iconBg}`}
                          >
                            <Icon className={`h-5 w-5 ${plugin.iconColor}`} />
                          </div>
                          <div className="min-w-0">
                            <div className="truncate text-sm font-semibold text-black dark:text-white">
                              {plugin.title}
                            </div>
                            <div className="truncate text-xs text-zinc-500 dark:text-zinc-400">
                              {plugin.subtitle}
                            </div>
                          </div>
                        </div>

                        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-zinc-400 transition-colors group-hover:bg-zinc-200 group-hover:text-black dark:group-hover:bg-zinc-700 dark:group-hover:text-white">
                          {isConnected ? (
                            <Check className="h-4 w-4 text-emerald-500" />
                          ) : (
                            <Plus className="h-4 w-4" />
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </section>
            );
          })}
        </div>
      )}

      {/* Notion/ChatGPT-style "Connect with <App>" Consent Modal */}
      <Dialog open={Boolean(selectedPlugin)} onOpenChange={(o) => !o && closeModal()}>
        <DialogContent className="w-[92vw] sm:max-w-md rounded-2xl border border-black/15 bg-white p-6 text-black shadow-2xl dark:border-white/15 dark:bg-zinc-900 dark:text-white">
          {selectedPlugin && (
            <>
              <DialogHeader className="items-center text-center">
                <div
                  className={`mb-2 flex h-12 w-12 items-center justify-center rounded-2xl ${selectedPlugin.iconBg}`}
                >
                  <selectedPlugin.icon
                    className={`h-6 w-6 ${selectedPlugin.iconColor}`}
                  />
                </div>
                <DialogTitle className="text-lg font-bold">
                  Connect with {selectedPlugin.title}
                </DialogTitle>
                <DialogDescription className="text-xs text-zinc-500 dark:text-zinc-400">
                  {selectedPlugin.subtitle}
                </DialogDescription>
              </DialogHeader>

              <div className="space-y-1.5 rounded-xl bg-zinc-50 p-3.5 text-xs text-zinc-600 dark:bg-zinc-800/60 dark:text-zinc-300">
                <div className="mb-1.5 font-semibold text-zinc-900 dark:text-zinc-100">
                  Through {selectedPlugin.title}, Kotodama will be able to:
                </div>
                {selectedPlugin.permissions.map((perm, idx) => (
                  <div key={idx} className="flex items-start gap-2">
                    <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-500" />
                    <span>{perm}</span>
                  </div>
                ))}
              </div>

              <form onSubmit={handleConnectSubmit} className="space-y-3">
                {selectedPlugin.type === "github" && (
                  <>
                    <div className="space-y-1">
                      <Label htmlFor="gh-repo" className="text-xs font-semibold">
                        Username or Repository *
                      </Label>
                      <Input
                        id="gh-repo"
                        value={repoOrUser}
                        onChange={(e) => setRepoOrUser(e.target.value)}
                        placeholder="e.g. Quantumboy80 or owner/repo"
                        className="rounded-lg border-black/15 dark:border-white/15"
                        required
                      />
                    </div>
                    <div className="space-y-1">
                      <Label htmlFor="gh-token" className="text-xs font-semibold">
                        Access Token (Optional for private repos)
                      </Label>
                      <Input
                        id="gh-token"
                        type="password"
                        value={token}
                        onChange={(e) => setToken(e.target.value)}
                        placeholder="ghp_..."
                        className="rounded-lg border-black/15 dark:border-white/15"
                      />
                    </div>
                  </>
                )}

                {selectedPlugin.type === "notion" && (
                  <div className="space-y-1">
                    <Label htmlFor="notion-token" className="text-xs font-semibold">
                      Notion Integration Token *
                    </Label>
                    <Input
                      id="notion-token"
                      type="password"
                      value={token}
                      onChange={(e) => setToken(e.target.value)}
                      placeholder="ntn_... or secret_..."
                      className="rounded-lg border-black/15 dark:border-white/15"
                      required
                    />
                  </div>
                )}

                {(selectedPlugin.type === "gdrive" ||
                  selectedPlugin.type === "web") && (
                  <div className="space-y-1">
                    <Label htmlFor="conn-url" className="text-xs font-semibold">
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
                      className="rounded-lg border-black/15 dark:border-white/15"
                      required
                    />
                  </div>
                )}

                {selectedPlugin.type === "mcp" && (
                  <>
                    <div className="space-y-1">
                      <Label htmlFor="mcp-name" className="text-xs font-semibold">
                        Server Name *
                      </Label>
                      <Input
                        id="mcp-name"
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        placeholder="My MCP Server"
                        className="rounded-lg border-black/15 dark:border-white/15"
                        required
                      />
                    </div>
                    <div className="space-y-1">
                      <Label htmlFor="mcp-url" className="text-xs font-semibold">
                        MCP HTTP Endpoint *
                      </Label>
                      <Input
                        id="mcp-url"
                        type="url"
                        value={mcpUrl}
                        onChange={(e) => setMcpUrl(e.target.value)}
                        placeholder="https://your-mcp.example.com/mcp"
                        className="rounded-lg border-black/15 dark:border-white/15"
                        required
                      />
                    </div>
                    <div className="space-y-1">
                      <Label htmlFor="mcp-token" className="text-xs font-semibold">
                        Bearer Token (Optional)
                      </Label>
                      <Input
                        id="mcp-token"
                        type="password"
                        value={token}
                        onChange={(e) => setToken(e.target.value)}
                        placeholder="Optional secret token"
                        className="rounded-lg border-black/15 dark:border-white/15"
                      />
                    </div>
                  </>
                )}

                <div className="flex flex-col gap-2 pt-2">
                  <Button
                    type="submit"
                    className="w-full rounded-full bg-blue-600 font-semibold text-white hover:bg-blue-700"
                  >
                    {editingConnector ? "Update Connection" : "Continue & Connect"}
                  </Button>
                  {editingConnector && (
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => removeConnector(editingConnector.id)}
                      className="w-full rounded-full border-red-500/30 font-semibold text-red-500 hover:bg-red-500/10"
                    >
                      Disconnect
                    </Button>
                  )}
                  <Button
                    type="button"
                    variant="ghost"
                    onClick={closeModal}
                    className="w-full rounded-full font-semibold"
                  >
                    Cancel
                  </Button>
                </div>
              </form>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
