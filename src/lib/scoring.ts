import { benchmarks } from "@/lib/benchmarks";
import type {
  BenchmarkRole,
  ExtractedJobSkill,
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
  missedWeeks = 0,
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
  const baseWeeksNeeded =
    remainingHours === 0 ? 0 : Math.ceil(remainingHours / safeHours);
  const weeksNeeded =
    remainingHours === 0 ? 0 : baseWeeksNeeded + Math.max(0, missedWeeks);
  const readyDate = new Date(baseDate.getTime() + weeksNeeded * 7 * 86400000);

  return {
    remainingHours,
    weeksNeeded,
    jobReadyDateIso: readyDate.toISOString(),
    jobReadyDateLabel: formatJobReadyDate(readyDate),
  };
}

export interface JobMissingSkill {
  name: string;
  weight: number;
  required: number;
  current: number;
  must_have: boolean;
  gapScore: number;
  roadmapStatus: "unfinished" | "finished" | "none";
  roadmapLabel: string;
}

export interface JobMatchScoreResult {
  matchPct: number;
  gapHours: number;
  weeksAway: number;
  youHave: Array<{ name: string; current: number; required: number }>;
  notInBenchmarks: string[];
  missing: JobMissingSkill[];
  coveredMissingCount: number;
}

export function scoreJobMatch(
  skills: ExtractedJobSkill[],
  skillLevels: SkillLevelRecord[],
  hoursPerWeek: number,
  roadmap: StoredRoadmap | null
): JobMatchScoreResult {
  const skillMap = new Map<string, number>();
  for (const record of skillLevels) {
    skillMap.set(record.name.trim().toLowerCase(), record.verified_level);
  }

  const benchmarkSkills = skills.filter((s) => s.in_list);
  const notInBenchmarks = skills.filter((s) => !s.in_list).map((s) => s.name);

  let weightedSum = 0;
  let totalWeight = 0;
  let gapHours = 0;
  const youHave: Array<{ name: string; current: number; required: number }> =
    [];
  const missing: JobMissingSkill[] = [];

  for (const req of benchmarkSkills) {
    const w = req.must_have ? 2 : 1;
    const r = req.required_level;
    const v = skillMap.get(req.name.trim().toLowerCase()) ?? 0;

    totalWeight += w;
    weightedSum += (w * Math.min(v, r)) / r;

    if (v >= r) {
      youHave.push({ name: req.name, current: v, required: r });
    } else {
      const deficit = r - v;
      const extraHours = deficit * 6;
      gapHours += extraHours;

      // Check roadmap coverage
      const key = req.name.trim().toLowerCase();
      const unfinishedWeek = roadmap?.weeks.find(
        (wk) =>
          wk.milestoneStatus !== "passed" &&
          wk.skills.some((sk) => sk.trim().toLowerCase() === key)
      );
      const finishedWeek = roadmap?.weeks.find(
        (wk) =>
          wk.milestoneStatus === "passed" &&
          wk.skills.some((sk) => sk.trim().toLowerCase() === key)
      );

      let roadmapStatus: JobMissingSkill["roadmapStatus"] = "none";
      let roadmapLabel = `Not in your plan, about ${extraHours} extra hours`;

      if (unfinishedWeek) {
        roadmapStatus = "unfinished";
        roadmapLabel = `Covered in Week ${unfinishedWeek.week} of your roadmap`;
      } else if (finishedWeek) {
        roadmapStatus = "finished";
        roadmapLabel = `Practised in Week ${finishedWeek.week}, retake the quiz to level up`;
      }

      missing.push({
        name: req.name,
        weight: w,
        required: r,
        current: v,
        must_have: req.must_have,
        gapScore: w * deficit,
        roadmapStatus,
        roadmapLabel,
      });
    }
  }

  missing.sort((a, b) => b.gapScore - a.gapScore);

  const matchPct =
    totalWeight > 0 ? Math.round((100 * weightedSum) / totalWeight) : 0;
  const weeksAway =
    gapHours === 0 ? 0 : Math.ceil(gapHours / Math.max(1, hoursPerWeek));
  const coveredMissingCount = missing.filter(
    (m) => m.roadmapStatus !== "none"
  ).length;

  return {
    matchPct,
    gapHours,
    weeksAway,
    youHave,
    notInBenchmarks,
    missing,
    coveredMissingCount,
  };
}
