import { fetchUrlContent } from "./web-search";

export type ConnectorType = "github" | "notion" | "gdrive" | "mcp" | "web";

export interface WorkspaceConnector {
  id: string;
  type: ConnectorType;
  name: string;
  enabled: boolean;
  config: {
    // GitHub: repo ("owner/repo") or username, optional token
    repoOrUser?: string;
    token?: string;
    // Google Drive/Docs or Web URL
    url?: string;
    // MCP Server HTTP endpoint
    mcpUrl?: string;
  };
}

export interface ConnectorResult {
  connectorName: string;
  type: ConnectorType;
  title: string;
  url?: string;
  content: string;
}

async function fetchGitHubContext(
  connector: WorkspaceConnector,
  query: string,
): Promise<ConnectorResult[]> {
  const { repoOrUser, token } = connector.config;
  if (!repoOrUser) return [];

  const headers: Record<string, string> = {
    Accept: "application/vnd.github+json",
    "User-Agent": "Kotodama-Study-Assistant",
  };
  if (token) {
    headers["Authorization"] = `Bearer ${token}`;
  }

  const results: ConnectorResult[] = [];

  try {
    if (repoOrUser.includes("/")) {
      // Specific owner/repo
      const cleanRepo = repoOrUser
        .replace(/^https?:\/\/github\.com\//i, "")
        .replace(/\/$/, "");
      const [repoRes, readmeRes] = await Promise.all([
        fetch(`https://api.github.com/repos/${cleanRepo}`, {
          headers,
          signal: AbortSignal.timeout(4500),
        }),
        fetch(`https://api.github.com/repos/${cleanRepo}/readme`, {
          headers,
          signal: AbortSignal.timeout(4500),
        }),
      ]);

      let summary = "";
      if (repoRes.ok) {
        const repo = await repoRes.json();
        summary += `Repo: ${repo.full_name} (${repo.language || "Mixed"})\nDescription: ${repo.description || "None"}\nStars: ${repo.stargazers_count}\n`;
      }
      if (readmeRes.ok) {
        const readme = await readmeRes.json();
        if (readme.content) {
          const decoded = Buffer.from(readme.content, "base64")
            .toString("utf8")
            .slice(0, 3000);
          summary += `\nREADME:\n${decoded}`;
        }
      }
      if (summary) {
        results.push({
          connectorName: connector.name,
          type: "github",
          title: `GitHub: ${cleanRepo}`,
          url: `https://github.com/${cleanRepo}`,
          content: summary,
        });
      }
    } else {
      // GitHub user repositories
      const endpoint = token
        ? "https://api.github.com/user/repos?sort=updated&per_page=8"
        : `https://api.github.com/users/${encodeURIComponent(repoOrUser)}/repos?sort=updated&per_page=8`;
      const res = await fetch(endpoint, {
        headers,
        signal: AbortSignal.timeout(4500),
      });
      if (res.ok) {
        const repos = await res.json();
        if (Array.isArray(repos) && repos.length > 0) {
          const lowerQ = query.toLowerCase();
          const sorted = [...repos].sort((a: any, b: any) => {
            const aMatch =
              lowerQ.includes(String(a.name).toLowerCase()) ? 1 : 0;
            const bMatch =
              lowerQ.includes(String(b.name).toLowerCase()) ? 1 : 0;
            return bMatch - aMatch;
          });

          const text = sorted
            .slice(0, 6)
            .map(
              (r: any) =>
                `- ${r.full_name} (${r.language || "N/A"}): ${r.description || "No description"} [${r.html_url}]`,
            )
            .join("\n");

          results.push({
            connectorName: connector.name,
            type: "github",
            title: `GitHub Repositories (${repoOrUser})`,
            url: `https://github.com/${repoOrUser}`,
            content: text,
          });
        }
      }
    }
  } catch {
    // Ignore transient GitHub fetch errors
  }

  return results;
}

async function fetchNotionContext(
  connector: WorkspaceConnector,
  query: string,
): Promise<ConnectorResult[]> {
  const { token } = connector.config;
  if (!token) return [];

  try {
    const res = await fetch("https://api.notion.com/v1/search", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Notion-Version": "2022-06-28",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        query: query.slice(0, 100),
        page_size: 5,
      }),
      signal: AbortSignal.timeout(5000),
    });

    if (!res.ok) return [];
    const data = await res.json();
    const pages = data?.results || [];
    if (pages.length === 0) return [];

    const summary = pages
      .map((p: any) => {
        const titleProp =
          p.properties?.title?.title?.[0]?.plain_text ||
          p.properties?.Name?.title?.[0]?.plain_text ||
          "Untitled Notion Page";
        return `- ${titleProp} (${p.url || p.id})`;
      })
      .join("\n");

    return [
      {
        connectorName: connector.name,
        type: "notion",
        title: `Notion Workspace (${pages.length} matches)`,
        content: summary,
      },
    ];
  } catch {
    return [];
  }
}

async function fetchGoogleDriveContext(
  connector: WorkspaceConnector,
): Promise<ConnectorResult[]> {
  const rawUrl = connector.config.url;
  if (!rawUrl) return [];

  try {
    const docMatch = rawUrl.match(/docs\.google\.com\/document\/d\/([a-zA-Z0-9_-]+)/i);
    const sheetMatch = rawUrl.match(/docs\.google\.com\/spreadsheets\/d\/([a-zA-Z0-9_-]+)/i);

    let exportUrl = rawUrl;
    if (docMatch?.[1]) {
      exportUrl = `https://docs.google.com/document/d/${docMatch[1]}/export?format=txt`;
    } else if (sheetMatch?.[1]) {
      exportUrl = `https://docs.google.com/spreadsheets/d/${sheetMatch[1]}/export?format=csv`;
    }

    const page = await fetchUrlContent(exportUrl, 3500);
    if (!page) return [];

    return [
      {
        connectorName: connector.name,
        type: "gdrive",
        title: page.title || connector.name,
        url: rawUrl,
        content: page.content,
      },
    ];
  } catch {
    return [];
  }
}

async function fetchMcpServerContext(
  connector: WorkspaceConnector,
  query: string,
): Promise<ConnectorResult[]> {
  const { mcpUrl, token } = connector.config;
  if (!mcpUrl || !/^https?:\/\//i.test(mcpUrl)) return [];

  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    Accept: "application/json",
  };
  if (token) {
    headers["Authorization"] = `Bearer ${token}`;
  }

  try {
    // 1. Discover available tools via MCP JSON-RPC 2.0 `tools/list`
    const listRes = await fetch(mcpUrl, {
      method: "POST",
      headers,
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "tools/list",
        params: {},
      }),
      signal: AbortSignal.timeout(4500),
    });

    if (!listRes.ok) return [];
    const listData = await listRes.json();
    const tools: Array<{ name: string; description?: string }> =
      listData?.result?.tools || [];

    if (tools.length === 0) return [];

    // 2. Pick a search/query/read tool if one exists and call it
    const preferredTool =
      tools.find((t) =>
        /search|query|find|fetch|read|list|get/i.test(t.name),
      ) || tools[0];

    const callRes = await fetch(mcpUrl, {
      method: "POST",
      headers,
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 2,
        method: "tools/call",
        params: {
          name: preferredTool.name,
          arguments: { query, q: query, input: query },
        },
      }),
      signal: AbortSignal.timeout(5000),
    });

    if (!callRes.ok) {
      return [
        {
          connectorName: connector.name,
          type: "mcp",
          title: `MCP: ${connector.name} (${tools.length} tools available)`,
          url: mcpUrl,
          content: tools.map((t) => `- ${t.name}: ${t.description || ""}`).join("\n"),
        },
      ];
    }

    const callData = await callRes.json();
    const contentBlocks = callData?.result?.content;
    const textOutput = Array.isArray(contentBlocks)
      ? contentBlocks
          .map((b: any) => b?.text || JSON.stringify(b))
          .join("\n")
          .slice(0, 3500)
      : JSON.stringify(callData?.result || callData).slice(0, 3500);

    return [
      {
        connectorName: connector.name,
        type: "mcp",
        title: `MCP (${preferredTool.name}) — ${connector.name}`,
        url: mcpUrl,
        content: textOutput,
      },
    ];
  } catch {
    return [];
  }
}

export async function queryConnectedWorkspaces(
  connectors: WorkspaceConnector[],
  query: string,
): Promise<ConnectorResult[]> {
  const active = connectors.filter((c) => c.enabled).slice(0, 5);
  if (active.length === 0) return [];

  const tasks = active.map(async (conn): Promise<ConnectorResult[]> => {
    switch (conn.type) {
      case "github":
        return fetchGitHubContext(conn, query);
      case "notion":
        return fetchNotionContext(conn, query);
      case "gdrive":
        return fetchGoogleDriveContext(conn);
      case "mcp":
        return fetchMcpServerContext(conn, query);
      case "web": {
        if (!conn.config.url) return [];
        const page = await fetchUrlContent(conn.config.url, 3000);
        return page
          ? [
              {
                connectorName: conn.name,
                type: "web",
                title: page.title || conn.name,
                url: conn.config.url,
                content: page.content,
              },
            ]
          : [];
      }
      default:
        return [];
    }
  });

  const nested = await Promise.all(tasks);
  return nested.flat().slice(0, 6);
}
