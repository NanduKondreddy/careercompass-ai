import { NextResponse } from "next/server";
import { z } from "zod";

const RequestSchema = z.object({
  username: z.string().trim().min(1, "GitHub username is required."),
});

interface GitHubRepo {
  name: string;
  fork: boolean;
  languages_url: string;
}

const LANGUAGE_TO_SKILL: Record<string, string> = {
  JavaScript: "JavaScript",
  TypeScript: "TypeScript",
  Python: "Python",
  HTML: "HTML/CSS",
  CSS: "HTML/CSS",
  SCSS: "HTML/CSS",
};

function buildGitHubHeaders(): HeadersInit {
  const headers: Record<string, string> = {
    Accept: "application/vnd.github+json",
    "User-Agent": "CareerCompass-AI",
  };
  const token = process.env.GITHUB_TOKEN?.trim();
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  return headers;
}

function estimateLevelFromShare(sharePercent: number): number {
  if (sharePercent >= 25) return 3;
  if (sharePercent >= 5) return 2;
  return 1;
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const parsed = RequestSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: "Please provide a valid GitHub username." },
        { status: 400 }
      );
    }

    const username = parsed.data.username;
    const headers = buildGitHubHeaders();

    const userRes = await fetch(
      `https://api.github.com/users/${encodeURIComponent(username)}`,
      { headers, cache: "no-store" }
    );

    if (userRes.status === 404) {
      return NextResponse.json(
        { error: `GitHub user "${username}" does not exist.` },
        { status: 404 }
      );
    }

    if (!userRes.ok) {
      return NextResponse.json(
        {
          error: `GitHub API error (${userRes.status}). Check your GITHUB_TOKEN or try again later.`,
        },
        { status: userRes.status }
      );
    }

    const reposRes = await fetch(
      `https://api.github.com/users/${encodeURIComponent(username)}/repos?type=public&sort=updated&per_page=100`,
      { headers, cache: "no-store" }
    );

    if (!reposRes.ok) {
      return NextResponse.json(
        { error: `Failed to fetch public repositories for "${username}".` },
        { status: reposRes.status }
      );
    }

    const repos = (await reposRes.json()) as GitHubRepo[];
    const ownedRepos = repos.filter((repo) => !repo.fork).slice(0, 30);

    const languageTotals = new Map<string, number>();

    const languageResponses = await Promise.all(
      ownedRepos.map(async (repo) => {
        const res = await fetch(repo.languages_url, {
          headers,
          cache: "no-store",
        });
        if (!res.ok) return null;
        return (await res.json()) as Record<string, number>;
      })
    );

    for (const langMap of languageResponses) {
      if (!langMap) continue;
      for (const [lang, bytes] of Object.entries(langMap)) {
        languageTotals.set(lang, (languageTotals.get(lang) ?? 0) + bytes);
      }
    }

    const totalBytes = Array.from(languageTotals.values()).reduce(
      (sum, b) => sum + b,
      0
    );

    const languages = Array.from(languageTotals.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 8)
      .map(([language, bytes]) => ({
        language,
        bytes,
        share:
          totalBytes > 0 ? Math.round((bytes / totalBytes) * 1000) / 10 : 0,
        mappedSkill: LANGUAGE_TO_SKILL[language] ?? null,
      }));

    // Aggregate mapped benchmark skills (e.g. HTML + CSS -> HTML/CSS)
    const mappedTotals = new Map<string, number>();
    for (const [language, bytes] of languageTotals.entries()) {
      const skill = LANGUAGE_TO_SKILL[language];
      if (skill) {
        mappedTotals.set(skill, (mappedTotals.get(skill) ?? 0) + bytes);
      }
    }

    const mappedSkills = Array.from(mappedTotals.entries())
      .sort((a, b) => b[1] - a[1])
      .map(([name, bytes]) => {
        const share =
          totalBytes > 0 ? Math.round((bytes / totalBytes) * 1000) / 10 : 0;
        const rawLevel = estimateLevelFromShare(share);
        const isSmallPortfolio = ownedRepos.length < 3;
        const cappedLevel = isSmallPortfolio
          ? Math.min(rawLevel, 2)
          : rawLevel;
        const baseEvidence = `${share}% of GitHub code across ${ownedRepos.length} public repo${ownedRepos.length === 1 ? "" : "s"}`;
        const evidence =
          isSmallPortfolio && rawLevel > 2
            ? `${baseEvidence} (capped at 2: fewer than 3 public repos)`
            : baseEvidence;
        return {
          name,
          claimed_level: cappedLevel,
          evidence,
        };
      });

    return NextResponse.json({
      username,
      repoCount: ownedRepos.length,
      languages,
      mappedSkills,
    });
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message
        : "Failed to fetch GitHub profile.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
