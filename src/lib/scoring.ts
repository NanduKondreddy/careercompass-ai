import { benchmarks } from "@/lib/benchmarks";
import type {
  BenchmarkRole,
  RoleMatchResult,
  RoleSkillGap,
  SkillLevelRecord,
  StoredRoadmap,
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
    const pointsEarned = r > 0 ? (w * Math.min(v, r)) / r : 0;
    weightedSum += pointsEarned;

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
      pointsEarned,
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
    totalPoints: weightedSum,
    totalWeight,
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

export function getUntickedRemedialHours(
  roadmap: StoredRoadmap | null
): number {
  if (!roadmap || !Array.isArray(roadmap.weeks)) return 0;
  let total = 0;
  for (const week of roadmap.weeks) {
    for (const task of week.tasks) {
      if (task.remedial && !task.done) {
        total += task.hours;
      }
    }
  }
  return Math.round(total * 10) / 10;
}

const SHORT_MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

export function formatJobReadyDate(input: Date | string): string {
  const date = typeof input === "string" ? new Date(input) : input;
  if (Number.isNaN(date.getTime())) return "";
  const day = date.getDate();
  const month = SHORT_MONTHS[date.getMonth()];
  const year = date.getFullYear();
  return `${day} ${month} ${year}`;
}

export interface JobReadyEstimate {
  remainingHours: number;
  weeksNeeded: number;
  jobReadyDateIso: string;
  jobReadyDateLabel: string;
}

export function calculateJobReadyEstimate(
  gaps: RoleSkillGap[],
  hoursPerWeek: number,
  remedialHours = 0,
  baseDate: Date = new Date()
): JobReadyEstimate {
  const gapHours = gaps.reduce((sum, gap) => {
    const deficit = Math.max(0, gap.required - gap.current);
    return sum + deficit * 6;
  }, 0);

  const remainingHours = Math.max(
    0,
    Math.round((gapHours + remedialHours) * 10) / 10
  );
  const safeHours = Math.max(1, hoursPerWeek);
  const weeksNeeded =
    remainingHours === 0 ? 0 : Math.ceil(remainingHours / safeHours);
  const readyDate = new Date(baseDate.getTime() + weeksNeeded * 7 * 86400000);

  return {
    remainingHours,
    weeksNeeded,
    jobReadyDateIso: readyDate.toISOString(),
    jobReadyDateLabel: formatJobReadyDate(readyDate),
  };
}
