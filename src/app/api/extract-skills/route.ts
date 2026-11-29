import { NextResponse } from "next/server";
import { Type, type Schema } from "@google/genai";
import { z } from "zod";
import { getAllBenchmarkSkills } from "@/lib/benchmarks";
import { generateStructuredJson } from "@/lib/gemini";

const RequestSchema = z.object({
  resumeText: z.string().optional().default(""),
  typedSkills: z.array(z.string()).optional().default([]),
  experienceLevel: z
    .enum(["Beginner", "Intermediate", "Advanced"])
    .optional()
    .default("Beginner"),
});

const ExtractSkillsResponseSchema = z.object({
  skills: z.array(
    z.object({
      name: z.string().min(1),
      claimed_level: z.number().int().min(0).max(4),
      evidence: z.string().min(1),
    })
  ),
});

const geminiResponseSchema: Schema = {
  type: Type.OBJECT,
  properties: {
    skills: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          name: { type: Type.STRING },
          claimed_level: { type: Type.INTEGER },
          evidence: { type: Type.STRING },
        },
        required: ["name", "claimed_level", "evidence"],
      },
    },
  },
  required: ["skills"],
};

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const parsedInput = RequestSchema.safeParse(body);

    if (!parsedInput.success) {
      return NextResponse.json(
        { error: "Invalid request payload for skill extraction." },
        { status: 400 }
      );
    }

    const { resumeText, typedSkills, experienceLevel } = parsedInput.data;
    const cleanResume = resumeText.trim();
    const cleanTyped = typedSkills.map((s) => s.trim()).filter(Boolean);

    if (!cleanResume && cleanTyped.length === 0) {
      return NextResponse.json({ skills: [] });
    }

    const benchmarkSkills = getAllBenchmarkSkills().join(", ");
    const systemPrompt = `You extract technical skills from a student's resume text and typed skills. Return JSON only: {"skills": [{"name": string, "claimed_level": 0-4, "evidence": string}]}. Use only skills named or clearly shown in the text. The evidence is a short phrase from the input. Do not guess skills that are not there. Map names to this list when they match: ${benchmarkSkills}.`;

    const userPrompt = [
      `Self-reported overall experience level: ${experienceLevel}`,
      cleanTyped.length > 0
        ? `Typed skills: ${cleanTyped.join(", ")}`
        : "Typed skills: (none)",
      cleanResume ? `Resume text:\n${cleanResume}` : "Resume text: (none)",
    ].join("\n\n");

    const result = await generateStructuredJson({
      systemInstruction: systemPrompt,
      prompt: userPrompt,
      responseSchema: geminiResponseSchema,
      zodSchema: ExtractSkillsResponseSchema,
    });

    return NextResponse.json(result);
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message
        : "Failed to extract skills from your profile.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
