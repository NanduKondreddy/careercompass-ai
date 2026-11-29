import { NextResponse } from "next/server";
import { Type, type Schema } from "@google/genai";
import { z } from "zod";
import { getAllBenchmarkSkills } from "@/lib/benchmarks";
import { generateStructuredJson, getAiErrorDetails } from "@/lib/gemini";

const RequestSchema = z.object({
  jobDescription: z
    .string()
    .trim()
    .min(1, "Please paste a job description first.")
    .max(
      6000,
      "Job description is too long (max 6000 characters). Please shorten it."
    ),
});

const JobMatchResponseSchema = z.object({
  job_title: z.string().min(1),
  skills: z.array(
    z.object({
      name: z.string().min(1),
      in_list: z.boolean(),
      required_level: z.union([z.literal(2), z.literal(3), z.literal(4)]),
      must_have: z.boolean(),
    })
  ),
});

const geminiResponseSchema: Schema = {
  type: Type.OBJECT,
  properties: {
    job_title: { type: Type.STRING },
    skills: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          name: { type: Type.STRING },
          in_list: { type: Type.BOOLEAN },
          required_level: { type: Type.INTEGER },
          must_have: { type: Type.BOOLEAN },
        },
        required: ["name", "in_list", "required_level", "must_have"],
      },
    },
  },
  required: ["job_title", "skills"],
};

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const parsed = RequestSchema.safeParse(body);

    if (!parsed.success) {
      const firstIssue = parsed.error.issues[0]?.message;
      return NextResponse.json(
        { error: firstIssue || "Invalid job description." },
        { status: 400 }
      );
    }

    const benchmarkSkills = getAllBenchmarkSkills();
    const benchmarkMap = new Map(
      benchmarkSkills.map((s) => [s.toLowerCase(), s])
    );

    const prompt = `Extract the technical skills this job requires. Job description: ${parsed.data.jobDescription}. Map each skill to the closest name in this list if it matches: ${benchmarkSkills.join(", ")}. Return JSON only: {"job_title": string, "skills": [{"name": string, "in_list": boolean, "required_level": 2|3|4, "must_have": boolean}]}. required_level: 2 for basic/familiarity, 3 for working knowledge, 4 for strong/expert. Only include skills the post actually mentions. Do not invent skills.`;

    const result = await generateStructuredJson({
      prompt,
      responseSchema: geminiResponseSchema,
      zodSchema: JobMatchResponseSchema,
    });

    // Normalize benchmark skill names and verify in_list in code
    const seen = new Set<string>();
    const normalizedSkills = [];
    for (const skill of result.skills) {
      const exact = benchmarkMap.get(skill.name.trim().toLowerCase());
      const cleanName = exact ?? skill.name.trim();
      const key = cleanName.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);

      normalizedSkills.push({
        name: cleanName,
        in_list: Boolean(exact),
        required_level: skill.required_level,
        must_have: skill.must_have,
      });
    }

    return NextResponse.json({
      job_title: result.job_title.trim(),
      skills: normalizedSkills,
    });
  } catch (error) {
    const { status, message } = getAiErrorDetails(error);
    return NextResponse.json({ error: message }, { status });
  }
}
