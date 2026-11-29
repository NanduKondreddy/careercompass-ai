import { NextResponse } from "next/server";
import { Type, type Schema } from "@google/genai";
import { z } from "zod";
import { generateStructuredJson, getAiErrorDetails } from "@/lib/gemini";
import { languagePromptInstruction } from "@/lib/language";

const RequestSchema = z.object({
  milestone: z.string().trim().min(1),
  missedConcepts: z.array(z.string()).min(1),
  spareHours: z.number().min(2).max(80),
  language: z.enum(["English", "Hindi", "Telugu"]).optional().default("English"),
});

const RemedialResponseSchema = z.object({
  remedial_tasks: z
    .array(
      z.object({
        title: z.string().min(1),
        hours: z.number().positive(),
        concept: z.string().min(1),
      })
    )
    .min(2)
    .max(3),
});

const geminiResponseSchema: Schema = {
  type: Type.OBJECT,
  properties: {
    remedial_tasks: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          title: { type: Type.STRING },
          hours: { type: Type.NUMBER },
          concept: { type: Type.STRING },
        },
        required: ["title", "hours", "concept"],
      },
    },
  },
  required: ["remedial_tasks"],
};

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const parsed = RequestSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid request payload for remedial tasks." },
        { status: 400 }
      );
    }

    const { milestone, missedConcepts, spareHours, language } = parsed.data;
    const conceptsText = missedConcepts.join(", ");

    const prompt = `The student failed the quiz for milestone ${milestone}. Wrong answers covered these concepts: ${conceptsText}. Return JSON only: {"remedial_tasks": [{"title": string, "hours": number, "concept": string}]}, 2 to 3 small tasks, total hours at most ${spareHours}. ${languagePromptInstruction(language)}`;

    const result = await generateStructuredJson({
      prompt,
      responseSchema: geminiResponseSchema,
      zodSchema: RemedialResponseSchema,
    });

    // Round remedial task hours to nearest 0.5 (minimum 0.5) and fit spareHours
    const total = result.remedial_tasks.reduce((s, t) => s + t.hours, 0);
    const scale = total > spareHours && total > 0 ? spareHours / total : 1;
    const tasks = result.remedial_tasks.map((t) => ({
      ...t,
      hours: Math.max(0.5, Math.round(t.hours * scale * 2) / 2),
    }));

    return NextResponse.json({ remedial_tasks: tasks });
  } catch (error) {
    const { status, message } = getAiErrorDetails(error);
    return NextResponse.json({ error: message }, { status });
  }
}
