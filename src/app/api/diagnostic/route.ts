import { NextResponse } from "next/server";
import { Type, type Schema } from "@google/genai";
import { z } from "zod";
import { generateStructuredJson } from "@/lib/gemini";

const RequestSchema = z.object({
  skills: z.array(z.string().trim().min(1)).min(1).max(3),
});

const DiagnosticResponseSchema = z.object({
  questions: z
    .array(
      z.object({
        skill: z.string().min(1),
        level: z.enum(["beginner", "intermediate"]),
        question: z.string().min(1),
        options: z.array(z.string().min(1)).length(4),
        answer_index: z.number().int().min(0).max(3),
        explanation: z.string().min(1),
      })
    )
    .min(1),
});

const geminiResponseSchema: Schema = {
  type: Type.OBJECT,
  properties: {
    questions: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          skill: { type: Type.STRING },
          level: {
            type: Type.STRING,
            enum: ["beginner", "intermediate"],
          },
          question: { type: Type.STRING },
          options: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
          answer_index: { type: Type.INTEGER },
          explanation: { type: Type.STRING },
        },
        required: [
          "skill",
          "level",
          "question",
          "options",
          "answer_index",
          "explanation",
        ],
      },
    },
  },
  required: ["questions"],
};

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const parsed = RequestSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: "Please provide 1 to 3 skills for the diagnostic quiz." },
        { status: 400 }
      );
    }

    const skillsList = parsed.data.skills.slice(0, 3).join(", ");
    const prompt = `Write a short diagnostic quiz to check a student's real level in: ${skillsList}. For each skill write 2 multiple-choice questions: one at beginner level, one at intermediate level. Return JSON only: {"questions": [{"skill": string, "level": "beginner"|"intermediate", "question": string, "options": [4 strings], "answer_index": 0-3, "explanation": string}]}. Questions test understanding, not trivia. One correct answer each.`;

    const result = await generateStructuredJson({
      prompt,
      responseSchema: geminiResponseSchema,
      zodSchema: DiagnosticResponseSchema,
    });

    return NextResponse.json(result);
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message
        : "Failed to generate diagnostic quiz.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
