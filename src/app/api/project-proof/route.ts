import { NextResponse } from "next/server";
import { Type, type Schema } from "@google/genai";
import { z } from "zod";
import { generateStructuredJson, getAiErrorDetails } from "@/lib/gemini";

const RequestSchema = z.object({
  repoUrl: z.string().trim().min(1, "Please enter a GitHub repository URL."),
  prd: z.object({
    summary: z.string(),
    milestones: z.array(z.string()),
    api_endpoints: z.array(
      z.object({
        method: z.string(),
        path: z.string(),
        purpose: z.string(),
      })
    ),
    db_schema: z.array(
      z.object({
        table: z.string(),
      })
    ),
    skills_proven: z.array(z.string()),
  }),
});

const ProjectProofResponseSchema = z.object({
  milestones: z.array(
    z.object({
      milestone: z.string().min(1),
      status: z.enum(["found", "partial", "missing"]),
      evidence: z.string().min(1),
    })
  ),
  skills: z.array(
    z.object({
      skill: z.string().min(1),
      proven: z.boolean(),
      evidence: z.string().min(1),
    })
  ),
  summary: z.string().min(1),
});

const geminiResponseSchema: Schema = {
  type: Type.OBJECT,
  properties: {
    milestones: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          milestone: { type: Type.STRING },
          status: {
            type: Type.STRING,
            enum: ["found", "partial", "missing"],
          },
          evidence: { type: Type.STRING },
        },
        required: ["milestone", "status", "evidence"],
      },
    },
    skills: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          skill: { type: Type.STRING },
          proven: { type: Type.BOOLEAN },
          evidence: { type: Type.STRING },
        },
        required: ["skill", "proven", "evidence"],
      },
    },
    summary: { type: Type.STRING },
  },
  required: ["milestones", "skills", "summary"],
};

function parseGitHubRepoUrl(
  rawUrl: string
): { owner: string; repo: string } | null {
  const cleaned = rawUrl
    .trim()
    .replace(/^https?:\/\//i, "")
    .replace(/^www\./i, "")
    .replace(/\.git$/i, "")
    .replace(/\/+$/, "");

  const match = cleaned.match(/^github\.com\/([^/\s]+)\/([^/\s]+)$/i);
  if (!match) return null;
  return { owner: match[1], repo: match[2] };
}

function buildGitHubHeaders(accept = "application/vnd.github+json"): HeadersInit {
  const headers: Record<string, string> = {
    Accept: accept,
    "User-Agent": "CareerCompass-AI",
  };
  const token = process.env.GITHUB_TOKEN?.trim();
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  return headers;
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const parsed = RequestSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: "Please provide a valid GitHub repository URL and PRD." },
        { status: 400 }
      );
    }

    const coords = parseGitHubRepoUrl(parsed.data.repoUrl);
    if (!coords) {
      return NextResponse.json(
        {
          error:
            "Invalid repository URL. Please use the format github.com/owner/repo.",
        },
        { status: 400 }
      );
    }

    const { owner, repo } = coords;
    const baseApi = `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`;
    const headers = buildGitHubHeaders();

    // 1. Fetch repo info
    const repoRes = await fetch(baseApi, { headers, cache: "no-store" });
    if (repoRes.status === 404 || repoRes.status === 403) {
      return NextResponse.json(
        {
          error: `Repository "${owner}/${repo}" was not found or is private. Make sure it exists and is public.`,
        },
        { status: repoRes.status }
      );
    }
    if (!repoRes.ok) {
      return NextResponse.json(
        { error: `GitHub API error (${repoRes.status}) while loading repo.` },
        { status: repoRes.status }
      );
    }

    const repoInfo = (await repoRes.json()) as {
      private?: boolean;
      default_branch?: string;
    };
    if (repoInfo.private) {
      return NextResponse.json(
        { error: `Repository "${owner}/${repo}" is private.` },
        { status: 403 }
      );
    }

    const defaultBranch = repoInfo.default_branch || "main";

    // 2. Fetch languages, tree (top 2 levels, max 200 paths), README (first 3000 chars), commits (per_page=100)
    const [langRes, treeRes, readmeRes, commitsRes] = await Promise.all([
      fetch(`${baseApi}/languages`, { headers, cache: "no-store" }),
      fetch(
        `${baseApi}/git/trees/${encodeURIComponent(defaultBranch)}?recursive=1`,
        { headers, cache: "no-store" }
      ),
      fetch(`${baseApi}/readme`, {
        headers: buildGitHubHeaders("application/vnd.github.raw+json"),
        cache: "no-store",
      }),
      fetch(`${baseApi}/commits?per_page=100`, { headers, cache: "no-store" }),
    ]);

    const languagesObj = langRes.ok
      ? ((await langRes.json()) as Record<string, number>)
      : {};
    const languagesText =
      Object.keys(languagesObj).length > 0
        ? Object.keys(languagesObj).join(", ")
        : "(none detected)";

    let pathsText = "(no files found)";
    if (treeRes.ok) {
      const treeData = (await treeRes.json()) as {
        tree?: Array<{ path: string; type: string }>;
      };
      const top2LevelPaths = (treeData.tree ?? [])
        .map((item) => item.path)
        .filter((p) => p.split("/").length <= 2)
        .slice(0, 200);
      if (top2LevelPaths.length > 0) {
        pathsText = top2LevelPaths.join(", ");
      }
    }

    const readmeText = readmeRes.ok
      ? (await readmeRes.text()).slice(0, 3000)
      : "(No README found)";

    let commitCountText = "0";
    if (commitsRes.ok) {
      const commits = (await commitsRes.json()) as unknown[];
      commitCountText =
        Array.isArray(commits) && commits.length >= 100
          ? "100+"
          : String(Array.isArray(commits) ? commits.length : 0);
    }

    const { prd } = parsed.data;
    const endpointsText = prd.api_endpoints
      .map((e) => `${e.method.toUpperCase()} ${e.path}`)
      .join(", ");
    const tablesText = prd.db_schema.map((t) => t.table).join(", ");

    const prompt = `You are reviewing a student's portfolio repository against its PRD. PRD summary: ${prd.summary}. PRD milestones: ${prd.milestones.join("; ")}. PRD API endpoints: ${endpointsText}. PRD tables: ${tablesText}. Skills the PRD claims to prove: ${prd.skills_proven.join(", ")}. Repository languages: ${languagesText}. File paths: ${pathsText}. README: ${readmeText}. Commit count: ${commitCountText}. Return JSON only: {"milestones": [{"milestone": string, "status": "found"|"partial"|"missing", "evidence": string}], "skills": [{"skill": string, "proven": boolean, "evidence": string}], "summary": string}. Only mark found or proven when the file paths, languages or README clearly show it. Quote the file path or README line as evidence. Do not guess.`;

    const result = await generateStructuredJson({
      prompt,
      responseSchema: geminiResponseSchema,
      zodSchema: ProjectProofResponseSchema,
    });

    return NextResponse.json({
      repoKey: `${owner}/${repo}`.toLowerCase(),
      ...result,
    });
  } catch (error) {
    const { status, message } = getAiErrorDetails(error);
    return NextResponse.json({ error: message }, { status });
  }
}
