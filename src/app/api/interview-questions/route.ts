import { NextResponse } from "next/server";
import { Type, type Schema } from "@google/genai";
import { z } from "zod";
import { generateStructuredJson, getAiErrorDetails } from "@/lib/gemini";
import { languagePromptInstruction } from "@/lib/language";

const RequestSchema = z.object({
  role: z.string().trim().min(1),
  milestone: z.string().trim().min(1),
  language: z.enum(["English", "Hindi", "Telugu"]).optional().default("English"),
});

const InterviewQuestionsResponseSchema = z.object({
  questions: z
    .array(
      z.object({
        type: z.enum(["technical", "behavioral"]),
        topic: z.string().min(1),
        question: z.string().min(1),
        what_a_good_answer_covers: z.string().min(1),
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
          type: {
            type: Type.STRING,
            enum: ["technical", "behavioral"],
          },
          topic: { type: Type.STRING },
          question: { type: Type.STRING },
          what_a_good_answer_covers: { type: Type.STRING },
        },
        required: [
          "type",
          "topic",
          "question",
          "what_a_good_answer_covers",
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
        { error: "Invalid request payload for interview questions." },
        { status: 400 }
      );
    }

    const { role, milestone, language } = parsed.data;
    const prompt = `Write interview questions for a ${role} candidate who just finished: ${milestone}. Return JSON only: {"questions": [{"type": "technical"|"behavioral", "topic": string, "question": string, "what_a_good_answer_covers": string}]}. Write 4 technical and 1 behavioral. Tag by topic only. Do not name any company or claim a company asks this. ${languagePromptInstruction(language)}`;

    const result = await generateStructuredJson({
      prompt,
      responseSchema: geminiResponseSchema,
      zodSchema: InterviewQuestionsResponseSchema,
    });

    return NextResponse.json(result);
  } catch (error) {
    const { status, message } = getAiErrorDetails(error);
    return NextResponse.json({ error: message }, { status });
  }
}
