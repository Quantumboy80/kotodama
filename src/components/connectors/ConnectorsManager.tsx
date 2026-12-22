"use client";

import React, { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { toast } from "sonner";
import { Link } from "next-view-transitions";
import {
  BookOpen,
  FileText,
  FolderGit2,
  Globe,
  Plug,
  Plus,
  Power,
  Sparkles,
  Trash2,
} from "lucide-react";
import type { ConnectorType, WorkspaceConnector } from "@/lib/ai/connectors";

interface ConnectorsManagerProps {
  userId: string;
}

const CONNECTOR_CATALOG: Array<{
  type: ConnectorType;
  title: string;
  description: string;
  badge: string;
  icon: React.ComponentType<{ className?: string }>;
  defaultName: string;
}> = [
  {
    type: "github",
    title: "GitHub",
    description:
      "Connect your GitHub username, repository, or token to pull READMEs, repos, and project code into Kotodama AI.",
    badge: "Code & Repos",
    icon: FolderGit2,
    defaultName: "My GitHub",
  },
  {
    type: "notion",
    title: "Notion",
    description:
      "Connect a Notion integration token to search and read your personal Notion study pages and databases.",
    badge: "Workspace",
    icon: BookOpen,
    defaultName: "My Notion",
  },
  {
    type: "gdrive",
    title: "Google Docs & Drive",
    description:
      "Attach shared Google Docs or Google Sheets links so Kotodama AI can read and summarize them directly.",
    badge: "Docs & Sheets",
    icon: FileText,
    defaultName: "Google Doc",
  },
  {
    type: "mcp",
    title: "Custom MCP Server",
    description:
      "Connect any remote Model Context Protocol (MCP) HTTP endpoint to discover and run external tools in AI chat.",
    badge: "MCP Protocol",
    icon: Plug,
    defaultName: "Custom MCP",
  },
  {
    type: "web",
    title: "Workspace URL / Docs",
    description:
      "Link any course portal, documentation site, or syllabus page to keep it connected as a live reference.",
    badge: "Web Source",
    icon: Globe,
    defaultName: "Course Portal",
  },
];

export default function ConnectorsManager({ userId }: ConnectorsManagerProps) {
  const storageKey = `kotodama_connectors_${userId}`;
  const [connectors, setConnectors] = useState<WorkspaceConnector[]>([]);
  const [modalOpen, setModalOpen] = useState(false);
  const [selectedType, setSelectedType] = useState<ConnectorType>("github");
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

  const openAddModal = (type: ConnectorType) => {
    const template = CONNECTOR_CATALOG.find((c) => c.type === type);
    setSelectedType(type);
    setName(template?.defaultName || "Connector");
    setRepoOrUser("");
    setToken("");
    setUrl("");
    setMcpUrl("");
    setModalOpen(true);
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      toast.error("Please enter a connector name.");
      return;
    }

    if (selectedType === "github" && !repoOrUser.trim()) {
      toast.error("Please enter a GitHub username or owner/repo.");
      return;
    }
    if (selectedType === "notion" && !token.trim()) {
      toast.error("Please enter your Notion Integration Token.");
      return;
    }
    if ((selectedType === "gdrive" || selectedType === "web") && !url.trim()) {
      toast.error("Please enter a valid URL.");
      return;
    }
    if (selectedType === "mcp" && !mcpUrl.trim()) {
      toast.error("Please enter your MCP Server HTTP URL.");
      return;
    }

    const newConn: WorkspaceConnector = {
      id: `${selectedType}-${Date.now()}`,
      type: selectedType,
      name: name.trim(),
      enabled: true,
      config: {
        ...(repoOrUser.trim() ? { repoOrUser: repoOrUser.trim() } : {}),
        ...(token.trim() ? { token: token.trim() } : {}),
        ...(url.trim() ? { url: url.trim() } : {}),
        ...(mcpUrl.trim() ? { mcpUrl: mcpUrl.trim() } : {}),
      },
    };

    persist([newConn, ...connectors]);
    setModalOpen(false);
    toast.success(`${newConn.name} connected! Kotodama AI can now use it.`);
  };

  const toggleConnector = (id: string) => {
    const next = connectors.map((c) =>
      c.id === id ? { ...c, enabled: !c.enabled } : c,
    );
    persist(next);
  };

  const removeConnector = (id: string) => {
    persist(connectors.filter((c) => c.id !== id));
    toast.success("Connector removed.");
  };

  const activeCount = connectors.filter((c) => c.enabled).length;

  return (
    <div className="space-y-8">
      {/* Active Connected Apps */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-excon text-xl font-black text-black dark:text-white">
            Connected Apps &amp; MCP ({activeCount} active)
          </h2>
          <p className="text-sm text-muted-foreground">
            Enabled connectors automatically supply live context to Kotodama AI when you chat.
          </p>
        </div>
        <Link href="/ai">
          <Button className="gap-2 border-2 border-black bg-black font-bold text-white shadow-[3px_3px_0px_0px_#000] hover:translate-x-0.5 hover:translate-y-0.5 dark:border-white/20 dark:bg-white dark:text-black">
            <Sparkles className="h-4 w-4" />
            Use in AI Chat
          </Button>
        </Link>
      </div>

      {connectors.length > 0 && (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {connectors.map((conn) => {
            const meta = CONNECTOR_CATALOG.find((c) => c.type === conn.type);
            const Icon = meta?.icon || Plug;
            return (
              <Card
                key={conn.id}
                className={`border-2 border-black shadow-[4px_4px_0px_0px_#000] transition-all dark:border-white/20 dark:shadow-[4px_4px_0px_0px_#333] ${
                  conn.enabled
                    ? "bg-white dark:bg-zinc-900"
                    : "bg-zinc-100 opacity-70 dark:bg-zinc-950"
                }`}
              >
                <CardHeader className="pb-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <div className="rounded-lg border border-black/20 bg-zinc-100 p-2 dark:border-white/20 dark:bg-zinc-800">
                        <Icon className="h-4 w-4" />
                      </div>
                      <div>
                        <CardTitle className="text-base font-bold">
                          {conn.name}
                        </CardTitle>
                        <CardDescription className="text-xs uppercase">
                          {conn.type}
                        </CardDescription>
                      </div>
                    </div>
                    <Badge
                      className={
                        conn.enabled
                          ? "bg-emerald-500 text-white"
                          : "bg-zinc-500 text-white"
                      }
                    >
                      {conn.enabled ? "Active" : "Paused"}
                    </Badge>
                  </div>
                </CardHeader>
                <CardContent className="space-y-3">
                  <p className="truncate font-mono text-xs text-muted-foreground">
                    {conn.config.repoOrUser ||
                      conn.config.mcpUrl ||
                      conn.config.url ||
                      "Token configured"}
                  </p>
                  <div className="flex gap-2">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => toggleConnector(conn.id)}
                      className="flex-1 gap-1.5 border border-black font-bold dark:border-white/20"
                    >
                      <Power className="h-3.5 w-3.5" />
                      {conn.enabled ? "Disable" : "Enable"}
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="destructive"
                      onClick={() => removeConnector(conn.id)}
                      className="border border-black px-2.5"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      {/* Available Integrations Catalog */}
      <div className="space-y-4">
        <h3 className="font-excon text-lg font-bold text-black dark:text-white">
          Available Connectors &amp; Plugins
        </h3>
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {CONNECTOR_CATALOG.map((item) => {
            const Icon = item.icon;
            return (
              <Card
                key={item.type}
                className="flex flex-col justify-between border-2 border-black bg-white shadow-[5px_5px_0px_0px_#000] dark:border-white/20 dark:bg-zinc-900 dark:shadow-[5px_5px_0px_0px_#333]"
              >
                <CardHeader>
                  <div className="mb-2 flex items-center justify-between">
                    <div className="rounded-xl border-2 border-black bg-zinc-50 p-2.5 dark:border-white/20 dark:bg-zinc-800">
                      <Icon className="h-5 w-5" />
                    </div>
                    <Badge variant="secondary" className="text-xs font-bold">
                      {item.badge}
                    </Badge>
                  </div>
                  <CardTitle className="font-excon text-lg font-black">
                    {item.title}
                  </CardTitle>
                  <CardDescription className="text-sm leading-relaxed">
                    {item.description}
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <Button
                    type="button"
                    onClick={() => openAddModal(item.type)}
                    className="w-full gap-2 border-2 border-black bg-emerald-500 font-bold text-white shadow-[3px_3px_0px_0px_#000] hover:bg-emerald-600"
                  >
                    <Plus className="h-4 w-4" />
                    Connect {item.title}
                  </Button>
                </CardContent>
              </Card>
            );
          })}
        </div>
      </div>

      {/* Add Connector Dialog */}
      <Dialog open={modalOpen} onOpenChange={setModalOpen}>
        <DialogContent className="max-w-md border-2 border-black bg-white text-black shadow-[8px_8px_0px_0px_#000] dark:border-white/20 dark:bg-zinc-950 dark:text-white">
          <DialogHeader>
            <DialogTitle className="font-excon text-xl font-black">
              Connect{" "}
              {CONNECTOR_CATALOG.find((c) => c.type === selectedType)?.title}
            </DialogTitle>
            <DialogDescription>
              Credentials are stored locally in your browser and sent securely only when you query Kotodama AI.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSave} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="conn-name" className="font-bold">
                Display Name *
              </Label>
              <Input
                id="conn-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Semester 5 Repo"
                className="border-2 border-black dark:border-white/20"
                required
              />
            </div>

            {selectedType === "github" && (
              <>
                <div className="space-y-1.5">
                  <Label htmlFor="gh-repo" className="font-bold">
                    GitHub Username or Repository *
                  </Label>
                  <Input
                    id="gh-repo"
                    value={repoOrUser}
                    onChange={(e) => setRepoOrUser(e.target.value)}
                    placeholder="e.g. Quantumboy80 or Quantumboy80/kotodama"
                    className="border-2 border-black dark:border-white/20"
                    required
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="gh-token" className="font-bold">
                    Personal Access Token (Optional for private repos)
                  </Label>
                  <Input
                    id="gh-token"
                    type="password"
                    value={token}
                    onChange={(e) => setToken(e.target.value)}
                    placeholder="ghp_..."
                    className="border-2 border-black dark:border-white/20"
                  />
                </div>
              </>
            )}

            {selectedType === "notion" && (
              <div className="space-y-1.5">
                <Label htmlFor="notion-token" className="font-bold">
                  Notion Integration Token *
                </Label>
                <Input
                  id="notion-token"
                  type="password"
                  value={token}
                  onChange={(e) => setToken(e.target.value)}
                  placeholder="ntn_... or secret_..."
                  className="border-2 border-black dark:border-white/20"
                  required
                />
              </div>
            )}

            {(selectedType === "gdrive" || selectedType === "web") && (
              <div className="space-y-1.5">
                <Label htmlFor="conn-url" className="font-bold">
                  {selectedType === "gdrive"
                    ? "Google Docs / Sheets Share URL *"
                    : "Workspace / Docs URL *"}
                </Label>
                <Input
                  id="conn-url"
                  type="url"
                  value={url}
                  onChange={(e) => setUrl(e.target.value)}
                  placeholder={
                    selectedType === "gdrive"
                      ? "https://docs.google.com/document/d/..."
                      : "https://..."
                  }
                  className="border-2 border-black dark:border-white/20"
                  required
                />
              </div>
            )}

            {selectedType === "mcp" && (
              <>
                <div className="space-y-1.5">
                  <Label htmlFor="mcp-url" className="font-bold">
                    MCP Server HTTP Endpoint *
                  </Label>
                  <Input
                    id="mcp-url"
                    type="url"
                    value={mcpUrl}
                    onChange={(e) => setMcpUrl(e.target.value)}
                    placeholder="https://your-mcp-server.example.com/mcp"
                    className="border-2 border-black dark:border-white/20"
                    required
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="mcp-token" className="font-bold">
                    Bearer Token (Optional)
                  </Label>
                  <Input
                    id="mcp-token"
                    type="password"
                    value={token}
                    onChange={(e) => setToken(e.target.value)}
                    placeholder="Bearer secret..."
                    className="border-2 border-black dark:border-white/20"
                  />
                </div>
              </>
            )}

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setModalOpen(false)}
                className="border-2 border-black font-bold"
              >
                Cancel
              </Button>
              <Button
                type="submit"
                className="border-2 border-black bg-emerald-500 font-bold text-white shadow-[3px_3px_0px_0px_#000]"
              >
                Save Connector
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
