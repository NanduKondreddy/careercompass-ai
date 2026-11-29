import { NextResponse } from "next/server";
import { Type, type Schema } from "@google/genai";
import { z } from "zod";
import { benchmarks } from "@/lib/benchmarks";
import { generateStructuredJson, getAiErrorDetails } from "@/lib/gemini";
import { languagePromptInstruction } from "@/lib/language";

const RequestSchema = z.object({
  title: z.string().trim().min(1),
  problem: z.string().trim().min(1),
  estimatedHours: z.number().positive(),
  experienceLevel: z
    .enum(["Beginner", "Intermediate", "Advanced"])
    .default("Beginner"),
  targetRole: z.string().trim().min(1),
  language: z.enum(["English", "Hindi", "Telugu"]).optional().default("English"),
});

const PrdResponseSchema = z.object({
  summary: z.string().min(1),
  user_stories: z.array(z.string().min(1)).min(1),
  db_schema: z
    .array(
      z.object({
        table: z.string().min(1),
        columns: z
          .array(
            z.object({
              name: z.string().min(1),
              type: z.string().min(1),
              note: z.string(),
            })
          )
          .min(1),
      })
    )
    .min(1),
  api_endpoints: z
    .array(
      z.object({
        method: z.string().min(1),
        path: z.string().min(1),
        purpose: z.string().min(1),
      })
    )
    .min(1),
  edge_cases: z.array(z.string().min(1)).min(1),
  milestones: z.array(z.string().min(1)).min(1),
  skills_proven: z.array(z.string().min(1)).min(1),
});

const geminiResponseSchema: Schema = {
  type: Type.OBJECT,
  properties: {
    summary: { type: Type.STRING },
    user_stories: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
    },
    db_schema: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          table: { type: Type.STRING },
          columns: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                name: { type: Type.STRING },
                type: { type: Type.STRING },
                note: { type: Type.STRING },
              },
              required: ["name", "type", "note"],
            },
          },
        },
        required: ["table", "columns"],
      },
    },
    api_endpoints: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          method: { type: Type.STRING },
          path: { type: Type.STRING },
          purpose: { type: Type.STRING },
        },
        required: ["method", "path", "purpose"],
      },
    },
    edge_cases: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
    },
    milestones: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
    },
    skills_proven: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
    },
  },
  required: [
    "summary",
    "user_stories",
    "db_schema",
    "api_endpoints",
    "edge_cases",
    "milestones",
    "skills_proven",
  ],
};

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const parsed = RequestSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid request payload for PRD generation." },
        { status: 400 }
      );
    }

    const {
      title,
      problem,
      estimatedHours,
      experienceLevel,
      targetRole,
      language,
    } = parsed.data;

    const roleBenchmark = benchmarks.roles.find(
      (r) => r.role.toLowerCase() === targetRole.toLowerCase()
    );
    const roleSkillNames = roleBenchmark
      ? roleBenchmark.skills.map((s) => s.name)
      : [];
    const roleSkillMap = new Map(
      roleSkillNames.map((n) => [n.toLowerCase(), n])
    );

    const skillsConstraint =
      roleSkillNames.length > 0
        ? ` skills_proven must only use names from this list: ${roleSkillNames.join(", ")}.`
        : "";

    const prompt = `Write a PRD for this portfolio project: ${title} — ${problem}, for a ${experienceLevel} student targeting ${targetRole}. Return JSON only: {"summary": string, "user_stories": [string], "db_schema": [{"table": string, "columns": [{"name": string, "type": string, "note": string}]}], "api_endpoints": [{"method": string, "path": string, "purpose": string}], "edge_cases": [string], "milestones": [string], "skills_proven": [string]}. Keep it buildable by one student in ${estimatedHours} hours. 5 to 8 user stories, 2 to 4 tables, 5 to 8 endpoints, 5 edge cases, 4 milestones.${skillsConstraint} ${languagePromptInstruction(language)}`;

    const result = await generateStructuredJson({
      prompt,
      responseSchema: geminiResponseSchema,
      zodSchema: PrdResponseSchema,
    });

    const filteredSkills =
      roleSkillNames.length > 0
        ? Array.from(
            new Set(
              result.skills_proven
                .map((s) => roleSkillMap.get(s.trim().toLowerCase()))
                .filter((s): s is string => Boolean(s))
            )
          )
        : result.skills_proven;

    return NextResponse.json({
      ...result,
      skills_proven:
        filteredSkills.length > 0 ? filteredSkills : roleSkillNames.slice(0, 3),
      milestoneDone: result.milestones.map(() => false),
    });
  } catch (error) {
    const { status, message } = getAiErrorDetails(error);
    return NextResponse.json({ error: message }, { status });
  }
}
