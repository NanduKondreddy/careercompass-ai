import { NextResponse } from "next/server";
import { Type, type Schema } from "@google/genai";
import { z } from "zod";
import { generateStructuredJson } from "@/lib/gemini";

const RequestSchema = z.object({
  milestone: z.string().trim().min(1),
  skills: z.array(z.string()).default([]),
  tasks: z.array(z.string()).default([]),
});

const MilestoneQuizResponseSchema = z.object({
  questions: z
    .array(
      z.object({
        question: z.string().min(1),
        options: z.array(z.string().min(1)).length(4),
        answer_index: z.number().int().min(0).max(3),
        explanation: z.string().min(1),
        concept: z.string().min(1),
      })
    )
    .length(3),
});

const geminiResponseSchema: Schema = {
  type: Type.OBJECT,
  properties: {
    questions: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          question: { type: Type.STRING },
          options: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
          answer_index: { type: Type.INTEGER },
          explanation: { type: Type.STRING },
          concept: { type: Type.STRING },
        },
        required: [
          "question",
          "options",
          "answer_index",
          "explanation",
          "concept",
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
        { error: "Invalid request payload for milestone quiz." },
        { status: 400 }
      );
    }

    const { milestone, skills, tasks } = parsed.data;
    const skillsText = skills.length > 0 ? skills.join(", ") : "General";
    const tasksText = tasks.length > 0 ? tasks.join("; ") : "Completed week tasks";

    const prompt = `Write 3 multiple-choice questions to check if a student has completed this milestone: ${milestone}, skills: ${skillsText}, tasks done: ${tasksText}. Return JSON only: {"questions": [{"question": string, "options": [4 strings], "answer_index": 0-3, "explanation": string, "concept": string}]}. One question on the core concept, one on applying it, one on a common mistake.`;

    const result = await generateStructuredJson({
      prompt,
      responseSchema: geminiResponseSchema,
      zodSchema: MilestoneQuizResponseSchema,
    });

    return NextResponse.json(result);
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message
        : "Failed to generate milestone quiz.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
