import { NextResponse } from "next/server";
import { Type, type Schema } from "@google/genai";
import { z } from "zod";
import { benchmarks } from "@/lib/benchmarks";
import { generateStructuredJson, getAiErrorDetails } from "@/lib/gemini";
import { languagePromptInstruction } from "@/lib/language";

const RequestSchema = z.object({
  targetRole: z.string().trim().min(1),
  experienceLevel: z
    .enum(["Beginner", "Intermediate", "Advanced"])
    .default("Beginner"),
  topGaps: z
    .array(
      z.object({
        name: z.string(),
        current: z.number(),
        required: z.number(),
      })
    )
    .default([]),
  language: z.enum(["English", "Hindi", "Telugu"]).optional().default("English"),
});

const ProjectIdeasResponseSchema = z.object({
  projects: z
    .array(
      z.object({
        title: z.string().min(1),
        problem: z.string().min(1),
        skills_proven: z.array(z.string()).min(1),
        estimated_hours: z.number().positive(),
        difficulty: z.enum(["Beginner", "Intermediate", "Advanced"]),
      })
    )
    .length(3),
});

const geminiResponseSchema: Schema = {
  type: Type.OBJECT,
  properties: {
    projects: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          title: { type: Type.STRING },
          problem: { type: Type.STRING },
          skills_proven: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
          estimated_hours: { type: Type.NUMBER },
          difficulty: {
            type: Type.STRING,
            enum: ["Beginner", "Intermediate", "Advanced"],
          },
        },
        required: [
          "title",
          "problem",
          "skills_proven",
          "estimated_hours",
          "difficulty",
        ],
      },
    },
  },
  required: ["projects"],
};

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const parsed = RequestSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid request payload for project ideas." },
        { status: 400 }
      );
    }

    const { targetRole, experienceLevel, topGaps, language } = parsed.data;
    const roleBenchmark = benchmarks.roles.find(
      (r) => r.role.toLowerCase() === targetRole.toLowerCase()
    );

    if (!roleBenchmark) {
      return NextResponse.json(
        { error: `Unknown target role: "${targetRole}".` },
        { status: 400 }
      );
    }

    const roleSkillNames = roleBenchmark.skills.map((s) => s.name);
    const roleSkillMap = new Map(
      roleSkillNames.map((n) => [n.toLowerCase(), n])
    );

    const gapsText =
      topGaps.length > 0
        ? topGaps
            .slice(0, 4)
            .map((g) => `${g.name} (current ${g.current}/4, required ${g.required}/4)`)
            .join(", ")
        : roleSkillNames.slice(0, 4).join(", ");

    const prompt = `Suggest 3 portfolio projects for a ${experienceLevel} student targeting ${roleBenchmark.role} that close these gaps: ${gapsText}. Avoid to-do apps, calculators and tutorial clones; each must solve a real user problem. Return JSON only: {"projects": [{"title": string, "problem": string, "skills_proven": [string], "estimated_hours": number, "difficulty": "Beginner"|"Intermediate"|"Advanced"}]}. Only use skill names from this list in skills_proven: ${roleSkillNames.join(", ")}. ${languagePromptInstruction(language)}`;

    const aiResult = await generateStructuredJson({
      prompt,
      responseSchema: geminiResponseSchema,
      zodSchema: ProjectIdeasResponseSchema,
    });

    const projects = aiResult.projects.map((p, idx) => {
      const validSkills = Array.from(
        new Set(
          p.skills_proven
            .map((s) => roleSkillMap.get(s.trim().toLowerCase()))
            .filter((s): s is string => Boolean(s))
        )
      );
      return {
        id: `proj-${Date.now()}-${idx}`,
        title: p.title,
        problem: p.problem,
        skills_proven:
          validSkills.length > 0 ? validSkills : roleSkillNames.slice(0, 2),
        estimated_hours: Math.round(p.estimated_hours),
        difficulty: p.difficulty,
      };
    });

    return NextResponse.json({ projects });
  } catch (error) {
    const { status, message } = getAiErrorDetails(error);
    return NextResponse.json({ error: message }, { status });
  }
}
