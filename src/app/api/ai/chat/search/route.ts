import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/db/prisma";
import { getUserId } from "@/lib/db/user";

export async function GET(request: NextRequest) {
  try {
    const userId = await getUserId();
    if (!userId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const q = (searchParams.get("q") || "").trim();

    if (!q) {
      const recentChats = await prisma.chat.findMany({
        where: { userId },
        orderBy: { updatedAt: "desc" },
        take: 15,
        select: {
          id: true,
          name: true,
          subject: true,
          updatedAt: true,
          messages: {
            take: 1,
            orderBy: { createdAt: "desc" },
            select: { content: true },
          },
        },
      });

      return NextResponse.json({
        results: recentChats.map((c) => ({
          id: c.id,
          name: c.name,
          subject: c.subject,
          updatedAt: c.updatedAt,
          snippet: c.messages[0]?.content?.slice(0, 120) || "",
        })),
      });
    }

    const matchingChats = await prisma.chat.findMany({
      where: {
        userId,
        OR: [
          { name: { contains: q, mode: "insensitive" } },
          { subject: { contains: q, mode: "insensitive" } },
          {
            messages: {
              some: {
                content: { contains: q, mode: "insensitive" },
              },
            },
          },
        ],
      },
      orderBy: { updatedAt: "desc" },
      take: 25,
      select: {
        id: true,
        name: true,
        subject: true,
        updatedAt: true,
        messages: {
          where: {
            content: { contains: q, mode: "insensitive" },
          },
          take: 1,
          orderBy: { createdAt: "desc" },
          select: { content: true },
        },
      },
    });

    const results = matchingChats.map((chat) => {
      const matchedContent = chat.messages[0]?.content || "";
      let snippet = "";
      if (matchedContent) {
        const lower = matchedContent.toLowerCase();
        const idx = lower.indexOf(q.toLowerCase());
        const start = Math.max(0, idx - 35);
        const end = Math.min(matchedContent.length, idx + q.length + 75);
        snippet =
          (start > 0 ? "..." : "") +
          matchedContent.slice(start, end).replace(/\s+/g, " ") +
          (end < matchedContent.length ? "..." : "");
      }

      return {
        id: chat.id,
        name: chat.name,
        subject: chat.subject,
        updatedAt: chat.updatedAt,
        snippet,
      };
    });

    return NextResponse.json({ results });
  } catch (error) {
    console.error("Error searching chats:", error);
    return NextResponse.json(
      { error: "Failed to search chats" },
      { status: 500 },
    );
  }
}
