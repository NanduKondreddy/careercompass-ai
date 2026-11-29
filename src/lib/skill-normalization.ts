import { getAllBenchmarkSkills } from "@/lib/benchmarks";
import type {
  ClaimedSkill,
  ExperienceLevel,
  GitHubAnalysisResult,
  SkillSource,
} from "@/types/career";

const BENCHMARK_SKILLS = getAllBenchmarkSkills();
const BENCHMARK_BY_LOWER = new Map<string, string>(
  BENCHMARK_SKILLS.map((name) => [name.toLowerCase(), name])
);

const SKILL_ALIASES: Record<string, string> = {
  html: "HTML/CSS",
  css: "HTML/CSS",
  html5: "HTML/CSS",
  css3: "HTML/CSS",
  js: "JavaScript",
  ts: "TypeScript",
  postgres: "SQL/PostgreSQL",
  postgresql: "SQL/PostgreSQL",
  mysql: "SQL/PostgreSQL",
  sql: "SQL/PostgreSQL",
  node: "Node.js/Express",
  "node.js": "Node.js/Express",
  nodejs: "Node.js/Express",
  express: "Node.js/Express",
  "express.js": "Node.js/Express",
  expressjs: "Node.js/Express",
};

const CONDITIONAL_MATH_ALIASES = new Set(["basic mathematics", "maths"]);

export function getExperienceCap(experienceLevel: ExperienceLevel): number {
  if (experienceLevel === "Advanced") return 4;
  if (experienceLevel === "Intermediate") return 3;
  return 2;
}

export function defaultLevelForExperience(exp: ExperienceLevel): number {
  if (exp === "Advanced") return 3;
  if (exp === "Intermediate") return 2;
  return 1;
}

export function normalizeSkillName(
  rawName: string,
  hasBetterMathMatch = false
): { name: string; isBenchmark: boolean } {
  const trimmed = rawName.trim();
  const lower = trimmed.toLowerCase();

  const exact = BENCHMARK_BY_LOWER.get(lower);
  if (exact) {
    return { name: exact, isBenchmark: true };
  }

  const alias = SKILL_ALIASES[lower];
  if (alias) {
    return { name: alias, isBenchmark: true };
  }

  if (CONDITIONAL_MATH_ALIASES.has(lower)) {
    if (!hasBetterMathMatch) {
      return { name: "Linear Algebra", isBenchmark: true };
    }
    return { name: trimmed, isBenchmark: false };
  }

  return { name: trimmed, isBenchmark: false };
}

interface RawSkillCandidate {
  rawName: string;
  level: number;
  evidence: string;
  sources: SkillSource[];
}

export function mergeAndNormalizeSkills(
  extracted: Array<{ name: string; claimed_level: number; evidence: string }>,
  typedSkills: string[],
  hasResume: boolean,
  githubResult: GitHubAnalysisResult | null,
  experienceLevel: ExperienceLevel
): { benchmarkSkills: ClaimedSkill[]; otherSkills: ClaimedSkill[] } {
  const expCap = getExperienceCap(experienceLevel);

  const candidates: RawSkillCandidate[] = [];
  const typedLowerSet = new Set(
    typedSkills.map((s) => s.trim().toLowerCase()).filter(Boolean)
  );

  for (const item of extracted) {
    const isTyped = typedLowerSet.has(item.name.trim().toLowerCase());
    const sources: SkillSource[] = [];
    if (isTyped) sources.push("typed");
    if (hasResume || !isTyped) sources.push("resume");
    candidates.push({
      rawName: item.name,
      level: item.claimed_level,
      evidence: item.evidence,
      sources,
    });
  }

  for (const rawTyped of typedSkills) {
    const clean = rawTyped.trim();
    if (!clean) continue;
    candidates.push({
      rawName: clean,
      level: defaultLevelForExperience(experienceLevel),
      evidence: "Listed in current skills",
      sources: ["typed"],
    });
  }

  if (githubResult) {
    for (const ghSkill of githubResult.mappedSkills) {
      candidates.push({
        rawName: ghSkill.name,
        level: ghSkill.claimed_level,
        evidence: ghSkill.evidence,
        sources: ["GitHub"],
      });
    }
  }

  // Check if any candidate already directly matches Linear Algebra or Statistics
  const hasBetterMathMatch = candidates.some((c) => {
    const lower = c.rawName.trim().toLowerCase();
    return lower === "linear algebra" || lower === "statistics";
  });

  const mergedMap = new Map<string, ClaimedSkill>();

  for (const candidate of candidates) {
    const trimmedRaw = candidate.rawName.trim();
    if (!trimmedRaw) continue;

    const normalized = normalizeSkillName(trimmedRaw, hasBetterMathMatch);
    const key = normalized.name.toLowerCase();

    let level = Math.max(0, Math.min(4, candidate.level));
    let evidence = candidate.evidence;

    // Apply GitHub-only < 3 repos cap if applicable
    const isGithubOnlyCandidate =
      candidate.sources.length === 1 && candidate.sources[0] === "GitHub";
    if (
      isGithubOnlyCandidate &&
      githubResult &&
      githubResult.repoCount < 3 &&
      level > 2
    ) {
      level = 2;
      if (!evidence.includes("fewer than 3")) {
        evidence = `${evidence} (capped at 2: fewer than 3 public repos)`;
      }
    }

    // Apply experience level cap
    if (level > expCap) {
      level = expCap;
      const capReason = `(capped at ${expCap} for ${experienceLevel} experience)`;
      if (!evidence.includes(capReason)) {
        evidence = `${evidence} ${capReason}`;
      }
    }

    const existing = mergedMap.get(key);
    if (!existing) {
      mergedMap.set(key, {
        name: normalized.name,
        claimed_level: level,
        evidence,
        sources: [...candidate.sources],
        isBenchmark: normalized.isBenchmark,
      });
      continue;
    }

    existing.claimed_level = Math.max(existing.claimed_level, level);
    existing.sources = Array.from(
      new Set([...existing.sources, ...candidate.sources])
    );

    if (!existing.evidence.includes(evidence)) {
      existing.evidence = `${existing.evidence}; ${evidence}`;
    }
  }

  // Re-check GitHub-only cap on final merged entries in case all sources were GitHub
  for (const skill of mergedMap.values()) {
    const isGithubOnly =
      skill.sources.length === 1 && skill.sources[0] === "GitHub";
    if (
      isGithubOnly &&
      githubResult &&
      githubResult.repoCount < 3 &&
      skill.claimed_level > 2
    ) {
      skill.claimed_level = 2;
      if (!skill.evidence.includes("fewer than 3")) {
        skill.evidence = `${skill.evidence} (capped at 2: fewer than 3 public repos)`;
      }
    }
  }

  const allMerged = Array.from(mergedMap.values()).sort(
    (a, b) => b.claimed_level - a.claimed_level
  );

  return {
    benchmarkSkills: allMerged.filter((s) => s.isBenchmark),
    otherSkills: allMerged.filter((s) => !s.isBenchmark),
  };
}
