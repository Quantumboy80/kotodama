export interface WebSearchResult {
  title: string;
  url: string;
  snippet: string;
}

export interface FetchedPage {
  url: string;
  title: string;
  content: string;
}

const PRIVATE_IP_PATTERNS = [
  /^localhost$/i,
  /^127\./,
  /^10\./,
  /^192\.168\./,
  /^172\.(1[6-9]|2\d|3[0-1])\./,
  /^169\.254\./,
  /^0\.0\.0\.0$/,
  /^::1$/,
  /^fc00:/i,
  /^fe80:/i,
];

function isSafeExternalUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return false;
    }
    const hostname = parsed.hostname.toLowerCase();
    return !PRIVATE_IP_PATTERNS.some((pattern) => pattern.test(hostname));
  } catch {
    return false;
  }
}

export function extractUrlsFromText(text: string): string[] {
  const matches = text.match(/https?:\/\/[^\s<>"{}|\\^`[\]]+/gi) || [];
  const unique = Array.from(new Set(matches.map((u) => u.replace(/[),.;!?]+$/, ""))));
  return unique.filter(isSafeExternalUrl).slice(0, 3);
}

function decodeHtmlEntities(str: string): string {
  return str
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, " ");
}

function stripHtmlToText(html: string): { title: string; text: string } {
  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const title = titleMatch ? decodeHtmlEntities(titleMatch[1].replace(/\s+/g, " ").trim()) : "";

  const cleaned = html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, " ")
    .replace(/<svg[\s\S]*?<\/svg>/gi, " ")
    .replace(/<(nav|footer|header|aside)[\s\S]*?<\/\1>/gi, " ")
    .replace(/<[^>]+>/g, " ");

  const text = decodeHtmlEntities(cleaned).replace(/\s+/g, " ").trim();
  return { title, text };
}

export async function fetchUrlContent(url: string, maxChars = 4000): Promise<FetchedPage | null> {
  if (!isSafeExternalUrl(url)) return null;

  try {
    const res = await fetch(url, {
      headers: {
        "User-Agent":
          "Mozilla/5.0 (compatible; KotodamaBot/1.0; +https://kotodama-tau.vercel.app)",
        Accept: "text/html,application/xhtml+xml,text/plain,application/json",
      },
      signal: AbortSignal.timeout(5000),
    });

    if (!res.ok) return null;

    const contentType = res.headers.get("content-type") || "";
    if (
      !contentType.includes("text/html") &&
      !contentType.includes("text/plain") &&
      !contentType.includes("application/json")
    ) {
      return null;
    }

    const raw = await res.text();
    const truncatedRaw = raw.slice(0, 300_000);

    if (contentType.includes("text/html")) {
      const { title, text } = stripHtmlToText(truncatedRaw);
      if (!text) return null;
      return {
        url,
        title: title || url,
        content: text.slice(0, maxChars),
      };
    }

    return {
      url,
      title: url,
      content: truncatedRaw.slice(0, maxChars),
    };
  } catch {
    return null;
  }
}

async function searchDuckDuckGoHtml(query: string, maxResults: number): Promise<WebSearchResult[]> {
  try {
    const res = await fetch(
      `https://html.duckduckgo.com/html/?q=${encodeURIComponent(query)}`,
      {
        method: "GET",
        headers: {
          "User-Agent":
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
          Accept: "text/html",
        },
        signal: AbortSignal.timeout(5000),
      },
    );

    if (!res.ok) return [];
    const html = await res.text();

    const results: WebSearchResult[] = [];
    // Parse result blocks from DuckDuckGo HTML
    const linkRegex =
      /<a[^>]*class="[^"]*result__a[^"]*"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi;
    const snippetRegex =
      /<a[^>]*class="[^"]*result__snippet[^"]*"[^>]*>([\s\S]*?)<\/a>|<div[^>]*class="[^"]*result__snippet[^"]*"[^>]*>([\s\S]*?)<\/div>/gi;

    const links: { url: string; title: string }[] = [];
    let match: RegExpExecArray | null;
    while ((match = linkRegex.exec(html)) !== null && links.length < maxResults) {
      let rawHref = decodeHtmlEntities(match[1]);
      // Extract actual target URL if wrapped in uddg=
      const uddgMatch = rawHref.match(/[?&]uddg=([^&]+)/);
      if (uddgMatch) {
        try {
          rawHref = decodeURIComponent(uddgMatch[1]);
        } catch {
          // keep rawHref
        }
      }
      const title = decodeHtmlEntities(match[2].replace(/<[^>]+>/g, "")).trim();
      if (rawHref.startsWith("http") && title) {
        links.push({ url: rawHref, title });
      }
    }

    const snippets: string[] = [];
    while ((match = snippetRegex.exec(html)) !== null && snippets.length < maxResults) {
      const rawSnippet = match[1] || match[2] || "";
      snippets.push(decodeHtmlEntities(rawSnippet.replace(/<[^>]+>/g, "")).replace(/\s+/g, " ").trim());
    }

    for (let i = 0; i < links.length; i++) {
      results.push({
        title: links[i].title,
        url: links[i].url,
        snippet: snippets[i] || "",
      });
    }

    return results;
  } catch {
    return [];
  }
}

async function searchWikipedia(query: string, maxResults: number): Promise<WebSearchResult[]> {
  try {
    const res = await fetch(
      `https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(query)}&srlimit=${maxResults}&format=json&origin=*`,
      { signal: AbortSignal.timeout(4000) },
    );
    if (!res.ok) return [];
    const data = await res.json();
    const items = data?.query?.search || [];
    return items.map((item: any) => ({
      title: `${item.title} - Wikipedia`,
      url: `https://en.wikipedia.org/wiki/${encodeURIComponent(String(item.title).replace(/\s+/g, "_"))}`,
      snippet: decodeHtmlEntities(String(item.snippet || "").replace(/<[^>]+>/g, "")).trim(),
    }));
  } catch {
    return [];
  }
}

export async function searchWeb(query: string, maxResults = 5): Promise<WebSearchResult[]> {
  const cleanQuery = query.trim().slice(0, 300);
  if (!cleanQuery) return [];

  const ddgResults = await searchDuckDuckGoHtml(cleanQuery, maxResults);
  if (ddgResults.length > 0) {
    return ddgResults;
  }

  return await searchWikipedia(cleanQuery, Math.min(maxResults, 3));
}

export function shouldTriggerWebSearch(message: string): boolean {
  const lower = message.toLowerCase();
  // Skip trivial greetings/short conversational turns
  if (lower.length < 8) return false;
  if (/^(hi|hello|hey|thanks|thank you|ok|okay|bye|cool|nice)[.!?\s]*$/i.test(lower)) {
    return false;
  }
  return true;
}
