import prisma from "@/lib/db/prisma";
import { client as sanityClient } from "@/sanity/lib/client";
import { NOTES_QUERY } from "@/sanity/lib/queries";
import { fetchUrlContent } from "./web-search";

export interface RetrievedNote {
  id: string;
  title: string;
  slug: string;
  scope: string; // e.g. "Personal Note" or "Community: B.Tech CSE"
  subject: string | null;
  syllabus: string | null;
  excerpt: string;
  pdfUrl: string | null;
  score: number;
  relatedTitles: string[];
}

export interface MemoryGraphContext {
  userProfileSummary: string;
  pastChatMemory: string;
  matchedNotes: RetrievedNote[];
  attachedResourceText: Array<{ noteTitle: string; url: string; content: string }>;
}

const STOPWORDS = new Set([
  "the", "is", "at", "which", "on", "a", "an", "and", "or", "but", "in", "with",
  "to", "for", "of", "as", "by", "from", "this", "that", "it", "be", "are", "was",
  "were", "can", "could", "would", "should", "what", "how", "why", "when", "where",
  "who", "tell", "me", "about", "explain", "please", "help", "my", "your", "i", "you",
  "do", "does", "did", "have", "has", "had", "notes", "note", "summarize", "summary",
]);

function extractKeywords(query: string): string[] {
  const words = query
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length >= 2 && !STOPWORDS.has(w));
  return Array.from(new Set(words)).slice(0, 12);
}

function scoreText(text: string, keywords: string[], fullQueryLower: string): number {
  if (!text) return 0;
  const lower = text.toLowerCase();
  let score = 0;
  if (fullQueryLower.length > 4 && lower.includes(fullQueryLower)) {
    score += 10;
  }
  for (const kw of keywords) {
    if (lower.includes(kw)) {
      score += 2;
    }
  }
  return score;
}

function extractRelevantExcerpt(content: string, keywords: string[], maxLen = 1400): string {
  if (!content) return "";
  const clean = content.replace(/\s+/g, " ").trim();
  if (clean.length <= maxLen) return clean;

  const lower = clean.toLowerCase();
  let bestIdx = 0;
  for (const kw of keywords) {
    const idx = lower.indexOf(kw);
    if (idx !== -1) {
      bestIdx = Math.max(0, idx - 200);
      break;
    }
  }
  const slice = clean.slice(bestIdx, bestIdx + maxLen);
  return (bestIdx > 0 ? "..." : "") + slice + (bestIdx + maxLen < clean.length ? "..." : "");
}

export async function loadChatHistoryFromDb(chatId: string, userId: string, limit = 30) {
  try {
    const chat = await prisma.chat.findFirst({
      where: { id: chatId, userId },
      select: {
        id: true,
        messages: {
          orderBy: { createdAt: "desc" },
          take: limit,
          select: {
            role: true,
            content: true,
          },
        },
      },
    });
    if (!chat) return [];
    return chat.messages.reverse().map((m) => ({
      role: m.role === "USER" ? ("user" as const) : ("model" as const),
      parts: [{ text: m.content }],
    }));
  } catch {
    return [];
  }
}

export async function retrievePlatformKnowledge(
  userId: string,
  query: string,
  currentChatId?: string,
): Promise<MemoryGraphContext> {
  const keywords = extractKeywords(query);
  const fullQueryLower = query.trim().toLowerCase();
  const asksAboutPersonalNotes =
    /\b(my notes?|uploaded|personal|workspace|community|notes?|pdf|book|resource)\b/i.test(query);

  // 1. Fetch User Profile + Communities + Past Chats + Accessible Notes in parallel
  const [userProfile, memberships, recentChats, dbNotes, sanityNotes] = await Promise.all([
    prisma.userProfile
      .findUnique({
        where: { userId },
        select: {
          university: true,
          degree: true,
          year: true,
          semester: true,
          phoneNumber: true,
        },
      })
      .catch(() => null),
    prisma.communityMember
      .findMany({
        where: { userId },
        select: { communityId: true, community: { select: { name: true } } },
      })
      .catch(() => []),
    prisma.chat
      .findMany({
        where: {
          userId,
          ...(currentChatId ? { NOT: { id: currentChatId } } : {}),
        },
        orderBy: { updatedAt: "desc" },
        take: 4,
        select: {
          name: true,
          subject: true,
          messages: {
            orderBy: { createdAt: "desc" },
            take: 2,
            select: { role: true, content: true },
          },
        },
      })
      .catch(() => []),
    prisma.noteEntity
      .findMany({
        where: {
          OR: [
            { authorId: userId },
            { community: { members: { some: { userId } } } },
            { isPremium: false },
          ],
        },
        include: {
          community: { select: { id: true, name: true } },
          author: { select: { name: true } },
        },
        orderBy: { updatedAt: "desc" },
        take: 50,
      })
      .catch(() => []),
    sanityClient
      .fetch(NOTES_QUERY, {
        search: null,
        university: null,
        degree: null,
        year: null,
        semester: null,
        subject: null,
        premium: null,
        type: null,
        lastTitle: null,
        lastId: null,
      })
      .catch(() => []),
  ]);

  // Build User Profile & Graph Summary
  const communityNames = memberships.map((m) => m.community.name).filter(Boolean);
  const profileParts: string[] = [];
  if (userProfile?.university) profileParts.push(`University: ${userProfile.university}`);
  if (userProfile?.degree) profileParts.push(`Degree: ${userProfile.degree}`);
  if (userProfile?.year) profileParts.push(`Year: ${userProfile.year}`);
  if (userProfile?.semester) profileParts.push(`Semester: ${userProfile.semester}`);
  if (communityNames.length > 0) {
    profileParts.push(`Joined Communities: ${communityNames.join(", ")}`);
  }
  const userProfileSummary = profileParts.join(" | ");

  // Cross-session memory summary
  const pastChatMemory = recentChats
    .filter((c) => c.messages.length > 0)
    .map((c) => {
      const snippet = c.messages
        .slice()
        .reverse()
        .map((m) => `${m.role === "USER" ? "User" : "Assistant"}: ${m.content.slice(0, 140)}`)
        .join(" | ");
      return `- [${c.name}] ${snippet}`;
    })
    .join("\n");

  // Score & rank PostgreSQL notes + GraphMem subject/community connections
  const subjectIndex = new Map<string, string[]>();
  for (const n of dbNotes) {
    if (n.subject) {
      const key = n.subject.toLowerCase();
      const list = subjectIndex.get(key) || [];
      list.push(n.title);
      subjectIndex.set(key, list);
    }
  }

  const scoredNotes: RetrievedNote[] = [];

  for (const n of dbNotes) {
    const isPersonal = n.authorId === userId && !n.communityId;
    const isJoinedCommunity = Boolean(n.communityId);
    let score = 0;

    score += scoreText(n.title, keywords, fullQueryLower) * 3;
    score += scoreText(n.subject || "", keywords, fullQueryLower) * 2.5;
    score += scoreText(n.syllabus || "", keywords, fullQueryLower) * 2;
    score += scoreText(n.content || "", keywords, fullQueryLower);

    if (asksAboutPersonalNotes && n.authorId === userId) {
      score += 3;
    }

    if (score > 0 || (asksAboutPersonalNotes && scoredNotes.length < 3)) {
      const related = n.subject
        ? (subjectIndex.get(n.subject.toLowerCase()) || []).filter((t) => t !== n.title).slice(0, 3)
        : [];

      scoredNotes.push({
        id: n.id,
        title: n.title,
        slug: n.slug,
        scope: isPersonal
          ? "Personal Note (Your Workspace)"
          : isJoinedCommunity
            ? `Community: ${n.community?.name || "Shared"}`
            : `Public Note${n.author?.name ? ` by ${n.author.name}` : ""}`,
        subject: n.subject,
        syllabus: n.syllabus,
        excerpt: extractRelevantExcerpt(n.content, keywords),
        pdfUrl: n.pdfUrl,
        score,
        relatedTitles: related,
      });
    }
  }

  // Also include matching Sanity catalog notes
  if (Array.isArray(sanityNotes)) {
    for (const sn of sanityNotes.slice(0, 30)) {
      const textBody = Array.isArray(sn.content)
        ? sn.content
            .map((b: any) => b?.children?.map((c: any) => c?.text || "").join(" ") || "")
            .join("\n")
        : "";
      const score =
        scoreText(sn.title || "", keywords, fullQueryLower) * 3 +
        scoreText(sn.subject || "", keywords, fullQueryLower) * 2.5 +
        scoreText(sn.syllabus || "", keywords, fullQueryLower) * 2 +
        scoreText(textBody, keywords, fullQueryLower);

      if (score > 0) {
        scoredNotes.push({
          id: sn._id,
          title: sn.title || "Catalog Note",
          slug: sn.slug?.current || "",
          scope: "Kotodama Catalog",
          subject: sn.subject || null,
          syllabus: sn.syllabus || null,
          excerpt: extractRelevantExcerpt(textBody || sn.syllabus || "", keywords),
          pdfUrl: null,
          score,
          relatedTitles: [],
        });
      }
    }
  }

  scoredNotes.sort((a, b) => b.score - a.score);
  const topNotes = scoredNotes.slice(0, 5);

  // If a top-matched note has an attached non-PDF web URL and user is asking about it, fetch its readable content
  const attachedResourceText: Array<{ noteTitle: string; url: string; content: string }> = [];
  const urlsToFetch = topNotes
    .filter((n) => n.pdfUrl && /^https?:\/\//i.test(n.pdfUrl) && !/\.pdf(\?|$)/i.test(n.pdfUrl))
    .slice(0, 2);

  if (urlsToFetch.length > 0 && (asksAboutPersonalNotes || topNotes[0]?.score >= 4)) {
    const fetched = await Promise.all(
      urlsToFetch.map(async (n) => {
        const page = await fetchUrlContent(n.pdfUrl!, 2000);
        return page ? { noteTitle: n.title, url: n.pdfUrl!, content: page.content } : null;
      }),
    );
    for (const item of fetched) {
      if (item) attachedResourceText.push(item);
    }
  }

  return {
    userProfileSummary,
    pastChatMemory,
    matchedNotes: topNotes,
    attachedResourceText,
  };
}
