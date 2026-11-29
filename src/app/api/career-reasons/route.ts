import { NextResponse } from "next/server";
import { Type, type Schema } from "@google/genai";
import { z } from "zod";
import { generateStructuredJson, getAiErrorDetails } from "@/lib/gemini";
import { languagePromptInstruction } from "@/lib/language";

const RequestSchema = z.object({
  education: z.string().default(""),
  interests: z.array(z.string()).default([]),
  skillLevels: z
    .array(
      z.object({
        name: z.string(),
        verified_level: z.number(),
        verified: z.boolean().optional(),
      })
    )
    .default([]),
  topRoles: z
    .array(
      z.object({
        role: z.string(),
        matchPct: z.number(),
      })
    )
    .min(1)
    .max(3),
  language: z.enum(["English", "Hindi", "Telugu"]).optional().default("English"),
});

const CareerReasonsResponseSchema = z.object({
  roles: z
    .array(
      z.object({
        role: z.string().min(1),
        why_it_fits: z.string().min(1),
        first_step: z.string().min(1),
        starter_project: z.string().min(1),
      })
    )
    .min(1),
});

const geminiResponseSchema: Schema = {
  type: Type.OBJECT,
  properties: {
    roles: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          role: { type: Type.STRING },
          why_it_fits: { type: Type.STRING },
          first_step: { type: Type.STRING },
          starter_project: { type: Type.STRING },
        },
        required: ["role", "why_it_fits", "first_step", "starter_project"],
      },
    },
  },
  required: ["roles"],
};

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const parsed = RequestSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid request payload for career recommendations." },
        { status: 400 }
      );
    }

    const { education, interests, skillLevels, topRoles, language } = parsed.data;
    const interestsText =
      interests.length > 0 ? interests.join(", ") : "None specified";
    const skillsText =
      skillLevels.length > 0
        ? skillLevels
            .map(
              (s) =>
                `${s.name}: level ${s.verified_level}/4 (${s.verified ? "verified" : "claimed"})`
            )
            .join(", ")
        : "None yet";
    const topRolesText = topRoles
      .map((r) => `${r.role} (${r.matchPct}%)`)
      .join(", ");

    const prompt = `A student is not sure which tech career to pick. Profile: ${education || "Student"}, interests: ${interestsText}, verified skills: ${skillsText}. Top roles by match score (already computed): ${topRolesText}. For each role, return JSON only: {"roles": [{"role": string, "why_it_fits": string, "first_step": string, "starter_project": string}]}. Base each reason on the student's interests and skills. Do not change or invent match scores. Starter projects must not be to-do apps, calculators or tutorial clones; suggest something with a real user problem. ${languagePromptInstruction(language)}`;

    const result = await generateStructuredJson({
      prompt,
      responseSchema: geminiResponseSchema,
      zodSchema: CareerReasonsResponseSchema,
    });

    return NextResponse.json(result);
  } catch (error) {
    const { status, message } = getAiErrorDetails(error);
    return NextResponse.json({ error: message }, { status });
  }
}
