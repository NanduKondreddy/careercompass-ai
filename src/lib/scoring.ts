import { benchmarks } from "@/lib/benchmarks";
import type {
  BenchmarkRole,
  RoleMatchResult,
  RoleSkillGap,
  SkillLevelRecord,
} from "@/types/career";

export function scoreRole(
  roleBenchmark: BenchmarkRole,
  skillLevels: SkillLevelRecord[]
): RoleMatchResult {
  const skillMap = new Map<string, SkillLevelRecord>();
  for (const record of skillLevels) {
    skillMap.set(record.name.trim().toLowerCase(), record);
  }

  let weightedSum = 0;
  let totalWeight = 0;
  const allSkills: RoleSkillGap[] = [];

  for (const reqSkill of roleBenchmark.skills) {
    const w = reqSkill.weight;
    const r = reqSkill.required;
    const record = skillMap.get(reqSkill.name.trim().toLowerCase());
    const v = record ? record.verified_level : 0;

    totalWeight += w;
    if (r > 0) {
      weightedSum += (w * Math.min(v, r)) / r;
    }

    const gapScore = v < r ? w * (r - v) : 0;
    const hasSource = Boolean(record && record.sources && record.sources.length > 0);
    const statusLabel: RoleSkillGap["statusLabel"] =
      record && record.verified
        ? "Verified"
        : hasSource || (record && v > 0)
          ? "Claimed, not verified"
          : "Not started";

    allSkills.push({
      name: reqSkill.name,
      weight: w,
      required: r,
      current: v,
      gapScore,
      verified: record ? record.verified : false,
      statusLabel,
    });
  }

  const matchPct =
    totalWeight > 0 ? Math.round((100 * weightedSum) / totalWeight) : 0;

  const gaps = allSkills
    .filter((s) => s.current < s.required)
    .sort((a, b) => b.gapScore - a.gapScore);

  const strengths = allSkills.filter((s) => s.current >= s.required);

  return {
    role: roleBenchmark.role,
    matchPct,
    gaps,
    strengths,
    allSkills,
  };
}

export function scoreAllRoles(
  skillLevels: SkillLevelRecord[]
): RoleMatchResult[] {
  return benchmarks.roles
    .map((roleBenchmark) => scoreRole(roleBenchmark, skillLevels))
    .sort((a, b) => b.matchPct - a.matchPct);
}

export function getTargetRoleResult(
  results: RoleMatchResult[],
  targetRole: string
): RoleMatchResult | undefined {
  if (!results.length) return undefined;
  if (!targetRole || targetRole === "Not sure") {
    return results[0];
  }
  return (
    results.find((r) => r.role.toLowerCase() === targetRole.toLowerCase()) ??
    results[0]
  );
}
