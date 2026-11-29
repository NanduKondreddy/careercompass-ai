import { NextResponse } from "next/server";
import { Type, type Schema } from "@google/genai";
import { z } from "zod";
import { generateStructuredJson, getAiErrorDetails } from "@/lib/gemini";
import { languagePromptInstruction } from "@/lib/language";

const RequestSchema = z.object({
  question: z.string().trim().min(1),
  what_a_good_answer_covers: z.string().trim().min(1),
  answer: z
    .string()
    .trim()
    .min(20, "Please write at least 20 characters for your answer.")
    .max(2000, "Answer is too long (maximum 2000 characters)."),
  language: z.enum(["English", "Hindi", "Telugu"]).optional().default("English"),
});

const GradeAnswerResponseSchema = z.object({
  score: z.number().int().min(1).max(10),
  covered: z.array(z.string()),
  missing: z.array(z.string()),
  feedback: z.string().min(1),
  better_answer: z.string().min(1),
});

const geminiResponseSchema: Schema = {
  type: Type.OBJECT,
  properties: {
    score: { type: Type.INTEGER },
    covered: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
    },
    missing: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
    },
    feedback: { type: Type.STRING },
    better_answer: { type: Type.STRING },
  },
  required: ["score", "covered", "missing", "feedback", "better_answer"],
};

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const parsed = RequestSchema.safeParse(body);

    if (!parsed.success) {
      const firstIssue = parsed.error.issues[0]?.message;
      return NextResponse.json(
        { error: firstIssue || "Invalid answer submission." },
        { status: 400 }
      );
    }

    const { question, what_a_good_answer_covers, answer, language } =
      parsed.data;
    const prompt = `You are a friendly technical interviewer. Question: ${question}. What a good answer covers: ${what_a_good_answer_covers}. Candidate answer: ${answer}. Return JSON only: {"score": 1-10, "covered": [string], "missing": [string], "feedback": string, "better_answer": string}. Be fair and specific. Feedback max 60 words. better_answer max 90 words. ${languagePromptInstruction(language)}`;

    const result = await generateStructuredJson({
      prompt,
      responseSchema: geminiResponseSchema,
      zodSchema: GradeAnswerResponseSchema,
    });

    return NextResponse.json(result);
  } catch (error) {
    const { status, message } = getAiErrorDetails(error);
    return NextResponse.json({ error: message }, { status });
  }
}
