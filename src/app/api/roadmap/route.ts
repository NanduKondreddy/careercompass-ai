import { NextResponse } from "next/server";
import { Type, type Schema } from "@google/genai";
import { z } from "zod";
import { benchmarks } from "@/lib/benchmarks";
import { generateStructuredJson, getAiErrorDetails } from "@/lib/gemini";
import { languagePromptInstruction } from "@/lib/language";
import { normalizeWeekHours } from "@/lib/roadmap";
import type { RoadmapWeek } from "@/types/career";

const RequestSchema = z.object({
  targetRole: z.string().trim().min(1),
  skillLevels: z
    .array(
      z.object({
        name: z.string(),
        verified_level: z.number(),
        verified: z.boolean().optional(),
      })
    )
    .default([]),
  gaps: z
    .array(
      z.object({
        name: z.string(),
        current: z.number(),
        required: z.number(),
        weight: z.number(),
      })
    )
    .default([]),
  hoursPerWeek: z.number().min(1).max(80),
  targetWeeks: z.number().int().min(1).max(104),
  startWeek: z.number().int().min(1).optional().default(1),
  metSkills: z.array(z.string()).optional().default([]),
  completedFocuses: z.array(z.string()).optional().default([]),
  useFallbackModel: z.boolean().optional().default(false),
  language: z.enum(["English", "Hindi", "Telugu"]).optional().default("English"),
});

const RoadmapResponseSchema = z.object({
  weeks: z
    .array(
      z.object({
        week: z.number().int().min(1),
        focus: z.string().min(1),
        skills: z.array(z.string()),
        tasks: z
          .array(
            z.object({
              title: z.string().min(1),
              hours: z.number().positive(),
              resource_hint: z.string().min(1),
            })
          )
          .min(1),
        milestone: z.string().min(1),
      })
    )
    .min(1),
});

const geminiResponseSchema: Schema = {
  type: Type.OBJECT,
  properties: {
    weeks: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          week: { type: Type.INTEGER },
          focus: { type: Type.STRING },
          skills: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
          tasks: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                title: { type: Type.STRING },
                hours: { type: Type.NUMBER },
                resource_hint: { type: Type.STRING },
              },
              required: ["title", "hours", "resource_hint"],
            },
          },
          milestone: { type: Type.STRING },
        },
        required: ["week", "focus", "skills", "tasks", "milestone"],
      },
    },
  },
  required: ["weeks"],
};

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const parsed = RequestSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid request payload for roadmap generation." },
        { status: 400 }
      );
    }

    const {
      targetRole,
      skillLevels,
      gaps,
      hoursPerWeek,
      targetWeeks,
      startWeek,
      metSkills,
      completedFocuses,
      useFallbackModel,
      language,
    } = parsed.data;

    if (targetRole === "Not sure") {
      return NextResponse.json(
        { error: "Please select a target role before generating a roadmap." },
        { status: 400 }
      );
    }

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

    const skillLevelsText =
      skillLevels.length > 0
        ? skillLevels
          .map(
            (s) =>
              `${s.name}: level ${s.verified_level}/4 (${s.verified ? "verified" : "claimed"})`
          )
          .join(", ")
        : "None yet";

    const gapsText =
      gaps.length > 0
        ? gaps
          .map(
            (g) =>
              `${g.name} (current ${g.current}/4, required ${g.required}/4, weight ${g.weight})`
          )
          .join(", ")
        : "All required skills already met — focus on portfolio projects and mastery";

    const replanAdditions = [
      metSkills.length > 0
        ? `These skills are already at the required level, do not plan more work on them: ${metSkills.join(", ")}.`
        : "",
      completedFocuses.length > 0
        ? `These topics were already completed, do not repeat them: ${completedFocuses.join(", ")}.`
        : "",
    ]
      .filter(Boolean)
      .join(" ");

    const prompt = `Create a week-by-week learning roadmap. Target role: ${roleBenchmark.role}. Current verified levels: ${skillLevelsText}. Ranked gaps: ${gapsText}. Hours per week: ${hoursPerWeek}. Weeks: ${targetWeeks}. Return JSON only: {"weeks": [{"week": int, "focus": string, "skills": [string], "tasks": [{"title": string, "hours": number, "resource_hint": string}], "milestone": string}]}. Rules: total task hours each week must not exceed ${hoursPerWeek}. Start with the biggest gaps that other skills depend on. Group weeks into phases like foundations, core skills, applied project. The last week or weeks are an end-to-end portfolio project. Tasks must be concrete actions a student can finish. Only use skill names from this list in the skills field: ${roleSkillNames.join(", ")}.${replanAdditions ? ` ${replanAdditions}` : ""} ${languagePromptInstruction(language)}`;

    const aiResult = await generateStructuredJson({
      prompt,
      responseSchema: geminiResponseSchema,
      zodSchema: RoadmapResponseSchema,
      useFallbackModel,
    });

    const normalizedWeeks: RoadmapWeek[] = aiResult.weeks.map((w, idx) => {
      const { tasks, scaledDown } = normalizeWeekHours(w.tasks, hoursPerWeek);
      const validSkills = Array.from(
        new Set(
          w.skills
            .map((s) => roleSkillMap.get(s.trim().toLowerCase()))
            .filter((s): s is string => Boolean(s))
        )
      );

      return {
        week: startWeek + idx,
        focus: w.focus,
        skills: validSkills,
        tasks,
        milestone: w.milestone,
        milestoneStatus: "locked",
        scaledDown,
        attempts: 0,
      };
    });

    return NextResponse.json({
      role: roleBenchmark.role,
      hoursPerWeek,
      targetWeeks,
      weeks: normalizedWeeks,
      createdAt: new Date().toISOString(),
    });
  } catch (error) {
    console.error("[/api/roadmap] Error:", error);
    const { status, message } = getAiErrorDetails(error);
    return NextResponse.json({ error: message }, { status });
  }
}
