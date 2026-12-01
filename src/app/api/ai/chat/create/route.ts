import { NextRequest, NextResponse } from "next/server";
import * as z from "zod";
import { createChat } from "@/dal/ai/chat";
import { University, Degree, Year, Semester } from "@prisma/client";

const createChatSchema = z.object({
  userId: z.string().min(1),
  university: z.nativeEnum(University).optional().default(University.MEDICAPS),
  degree: z.nativeEnum(Degree).optional().default(Degree.BTECH_CSE),
  year: z.nativeEnum(Year).optional().default(Year.FIRST_YEAR),
  semester: z.nativeEnum(Semester).optional().default(Semester.FIRST_SEMESTER),
  subject: z.string().optional().default("General"),
  name: z.string().optional(),
});

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const validatedData = createChatSchema.parse(body);

    const chat = await createChat(validatedData);

    return NextResponse.json(chat);
  } catch (error) {
    console.error("Error creating chat:", error);

    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { error: "Invalid request data", details: error.issues },
        { status: 400 },
      );
    }

    return NextResponse.json(
      { error: "Failed to create chat" },
      { status: 500 },
    );
  }
}
