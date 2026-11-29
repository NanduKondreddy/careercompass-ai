"use client";

import { useState, useEffect, useMemo, useCallback } from "react";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
  LineChart,
  Line,
} from "recharts";
import {
  Target,
  Sparkles,
  Loader2,
  AlertCircle,
  CheckCircle2,
  ArrowRight,
  ShieldCheck,
  ShieldAlert,
  TrendingUp,
  Award,
  BookOpen,
  Calendar,
  SlidersHorizontal,
  MessageSquare,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { AiLoadingCard } from "@/components/AiLoadingCard";
import { JobReadinessRadar } from "@/components/JobReadinessRadar";
import {
  STORAGE_PROFILE_KEY,
  STORAGE_SKILLS_KEY,
} from "@/components/OnboardingFlow";
import { STORAGE_ROADMAP_KEY } from "@/components/RoadmapView";
import { LEVEL_LABELS } from "@/lib/benchmarks";
import {
  countMilestonesDone,
  getInterviewReadinessStats,
} from "@/lib/roadmap";
import {
  scoreAllRoles,
  getTargetRoleResult,
  calculateJobReadyEstimate,
  getUntickedRemedialHours,
} from "@/lib/scoring";
import type { GuidanceLanguage } from "@/lib/language";
import type {
  CareerReason,
  ReadinessHistoryEntry,
  RoleMatchResult,
  SkillLevelRecord,
  StoredRoadmap,
  UserProfile,
} from "@/types/career";

export const STORAGE_CAREER_REASONS_KEY = "careercompass_career_reasons";
export const STORAGE_READINESS_HISTORY_KEY = "careercompass_readiness_history";

interface CareerMatchViewProps {
  language: GuidanceLanguage;
  onGoToRoadmap: () => void;
  onGoToRoadmapAndRegenerate?: () => void;
  onProgressChange?: () => void;
}

interface CachedReasons {
  version?: number;
  signature: string;
  roles: CareerReason[];
}

const CAREER_REASONS_CACHE_VERSION = 2;

function formatHistoryTime(iso: string): string {
  try {
    const date = new Date(iso);
    return date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  } catch {
    return iso;
  }
}

export function CareerMatchView({
  language,
  onGoToRoadmap,
  onGoToRoadmapAndRegenerate,
  onProgressChange,
}: CareerMatchViewProps) {
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [skillLevels, setSkillLevels] = useState<SkillLevelRecord[]>([]);
  const [careerReasons, setCareerReasons] = useState<CareerReason[]>([]);
  const [readinessHistory, setReadinessHistory] = useState<
    ReadinessHistoryEntry[]
  >([]);
  const [milestonesDone, setMilestonesDone] = useState(0);
  const [quizzesPassed, setQuizzesPassed] = useState(0);
  const [remedialHours, setRemedialHours] = useState(0);
  const [savedRoadmap, setSavedRoadmap] = useState<StoredRoadmap | null>(null);
  const [whatIfHours, setWhatIfHours] = useState(10);
  const [paceSavedPrompt, setPaceSavedPrompt] = useState(false);
  const [scoreBreakdownRole, setScoreBreakdownRole] =
    useState<RoleMatchResult | null>(null);
  const [isLoadingReasons, setIsLoadingReasons] = useState(false);
  const [reasonsError, setReasonsError] = useState<string | null>(null);
  const [expandedRecs, setExpandedRecs] = useState<Record<string, boolean>>({});
  const [hydrated, setHydrated] = useState(false);

  // Hydrate profile, skillLevels, and readiness history from localStorage
  useEffect(() => {
    let cancelled = false;
    queueMicrotask(() => {
      if (cancelled) return;
      try {
        const rawProfile = localStorage.getItem(STORAGE_PROFILE_KEY);
        const rawSkills = localStorage.getItem(STORAGE_SKILLS_KEY);
        const rawHistory = localStorage.getItem(STORAGE_READINESS_HISTORY_KEY);
        const rawRoadmap = localStorage.getItem(STORAGE_ROADMAP_KEY);

        if (rawProfile) {
          const parsedProfile = JSON.parse(rawProfile) as UserProfile;
          setProfile(parsedProfile);
          setWhatIfHours(
            Math.min(25, Math.max(5, parsedProfile.hoursPerWeek || 10))
          );
        }
        if (rawSkills) {
          setSkillLevels(JSON.parse(rawSkills) as SkillLevelRecord[]);
        }
        if (rawHistory) {
          const parsedHistory = JSON.parse(
            rawHistory
          ) as ReadinessHistoryEntry[];
          if (Array.isArray(parsedHistory)) {
            setReadinessHistory(parsedHistory);
          }
        }
        if (rawRoadmap) {
          const parsedRoadmap = JSON.parse(rawRoadmap) as StoredRoadmap;
          setSavedRoadmap(parsedRoadmap);
          const passedCount = countMilestonesDone(parsedRoadmap);
          setMilestonesDone(passedCount);
          setQuizzesPassed(passedCount);
          setRemedialHours(getUntickedRemedialHours(parsedRoadmap));
        }
      } catch {
        // Ignore malformed localStorage entries
      } finally {
        setHydrated(true);
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const roleResults = useMemo(
    () => scoreAllRoles(skillLevels),
    [skillLevels]
  );

  const activeRoleResult = useMemo(
    () =>
      profile
        ? getTargetRoleResult(roleResults, profile.targetRole)
        : roleResults[0],
    [roleResults, profile]
  );

  // Record readiness history on first load or when role / matchPct changes
  useEffect(() => {
    if (!hydrated || !profile || !activeRoleResult) return;

    let cancelled = false;
    queueMicrotask(() => {
      if (cancelled) return;
      try {
        const rawHistory = localStorage.getItem(STORAGE_READINESS_HISTORY_KEY);
        const existing: ReadinessHistoryEntry[] = rawHistory
          ? (JSON.parse(rawHistory) as ReadinessHistoryEntry[])
          : [];

        const latest = existing[existing.length - 1];
        const hasChanged =
          !latest ||
          latest.role !== activeRoleResult.role ||
          latest.matchPct !== activeRoleResult.matchPct;

        if (hasChanged) {
          const estimate = calculateJobReadyEstimate(
            activeRoleResult.gaps,
            profile.hoursPerWeek,
            remedialHours,
            savedRoadmap?.missedWeeks ?? 0
          );
          const nextEntry: ReadinessHistoryEntry = {
            role: activeRoleResult.role,
            matchPct: activeRoleResult.matchPct,
            time: new Date().toISOString(),
            jobReadyDate: estimate.jobReadyDateIso,
          };
          const updated = [...existing, nextEntry];
          localStorage.setItem(
            STORAGE_READINESS_HISTORY_KEY,
            JSON.stringify(updated)
          );
          setReadinessHistory(updated);
        }
      } catch {
        // Ignore storage errors
      }
    });

    return () => {
      cancelled = true;
    };
  }, [hydrated, profile, activeRoleResult, remedialHours, savedRoadmap]);

  // Fetch or load cached career reasons when targetRole === "Not sure"
  useEffect(() => {
    if (!hydrated || !profile || profile.targetRole !== "Not sure") return;
    if (roleResults.length === 0) return;

    const top3 = roleResults
      .slice(0, 3)
      .map((r) => ({ role: r.role, matchPct: r.matchPct }));
    const signature = JSON.stringify({
      top3,
      education: profile.education,
      interests: profile.interests,
    });

    let cancelled = false;

    async function loadReasons() {
      try {
        const cachedRaw = localStorage.getItem(STORAGE_CAREER_REASONS_KEY);
        if (cachedRaw) {
          const cached = JSON.parse(cachedRaw) as CachedReasons;
          if (
            cached.version === CAREER_REASONS_CACHE_VERSION &&
            cached.signature === signature &&
            Array.isArray(cached.roles)
          ) {
            if (!cancelled) setCareerReasons(cached.roles);
            return;
          }
          localStorage.removeItem(STORAGE_CAREER_REASONS_KEY);
        }
      } catch {
        // Ignore cache parse error
      }

      if (!cancelled) {
        setIsLoadingReasons(true);
        setReasonsError(null);
      }

      try {
        const res = await fetch("/api/career-reasons", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            education: profile?.education ?? "",
            interests: profile?.interests ?? [],
            skillLevels: skillLevels.map((s) => ({
              name: s.name,
              verified_level: s.verified_level,
              verified: s.verified,
            })),
            topRoles: top3,
            language,
          }),
        });

        const data = await res.json();
        if (!res.ok) {
          throw new Error(
            data.error || "Failed to generate career recommendations."
          );
        }

        const roles = (data.roles || []) as CareerReason[];
        if (!cancelled) {
          setCareerReasons(roles);
          localStorage.setItem(
            STORAGE_CAREER_REASONS_KEY,
            JSON.stringify({
              version: CAREER_REASONS_CACHE_VERSION,
              signature,
              roles,
            } satisfies CachedReasons)
          );
        }
      } catch (err) {
        if (!cancelled) {
          setReasonsError(
            err instanceof Error
              ? err.message
              : "Could not load career recommendations. Please try again."
          );
        }
      } finally {
        if (!cancelled) {
          setIsLoadingReasons(false);
        }
      }
    }

    loadReasons();

    return () => {
      cancelled = true;
    };
  }, [hydrated, profile, roleResults, skillLevels]);

  const handleRegenerateReasons = useCallback(async () => {
    if (!profile || roleResults.length === 0) return;
    const top3 = roleResults
      .slice(0, 3)
      .map((r) => ({ role: r.role, matchPct: r.matchPct }));
    const signature = JSON.stringify({
      top3,
      education: profile.education,
      interests: profile.interests,
    });

    setIsLoadingReasons(true);
    setReasonsError(null);
    try {
      const res = await fetch("/api/career-reasons", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          education: profile.education ?? "",
          interests: profile.interests ?? [],
          skillLevels: skillLevels.map((s) => ({
            name: s.name,
            verified_level: s.verified_level,
            verified: s.verified,
          })),
          topRoles: top3,
          language,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(
          data.error || "Failed to generate career recommendations."
        );
      }
      const roles = (data.roles || []) as CareerReason[];
      setCareerReasons(roles);
      localStorage.setItem(
        STORAGE_CAREER_REASONS_KEY,
        JSON.stringify({
          version: CAREER_REASONS_CACHE_VERSION,
          signature,
          roles,
        } satisfies CachedReasons)
      );
    } catch (err) {
      setReasonsError(
        err instanceof Error
          ? err.message
          : "Could not load career recommendations. Please try again."
      );
    } finally {
      setIsLoadingReasons(false);
    }
  }, [profile, roleResults, skillLevels, language]);

  const handleSetTargetRole = useCallback(
    (roleName: string) => {
      if (!profile) return;
      const updatedProfile: UserProfile = {
        ...profile,
        targetRole: roleName,
      };
      localStorage.setItem(STORAGE_PROFILE_KEY, JSON.stringify(updatedProfile));
      setProfile(updatedProfile);
      onProgressChange?.();
    },
    [profile, onProgressChange]
  );

  const handleUseWhatIfPace = useCallback(() => {
    if (!profile) return;
    const updatedProfile: UserProfile = {
      ...profile,
      hoursPerWeek: whatIfHours,
    };
    localStorage.setItem(STORAGE_PROFILE_KEY, JSON.stringify(updatedProfile));
    setProfile(updatedProfile);
    setPaceSavedPrompt(true);
    onProgressChange?.();
  }, [profile, whatIfHours, onProgressChange]);

  if (!hydrated || !profile) {
    return (
      <div className="max-w-4xl mx-auto flex items-center justify-center py-16 text-muted-foreground">
        <Loader2 className="h-5 w-5 animate-spin mr-2 text-indigo-600" />
        Loading Career Match...
      </div>
    );
  }

  const barChartData = (activeRoleResult?.allSkills ?? []).map((s) => ({
    name: s.name,
    "Your level": s.current,
    "Required level": s.required,
    statusLabel: s.statusLabel,
  }));

  const roleHistory = activeRoleResult
    ? readinessHistory.filter(
        (entry) =>
          entry.role.toLowerCase() === activeRoleResult.role.toLowerCase()
      )
    : [];

  const historyChartData = roleHistory.map((entry, idx) => ({
    label: formatHistoryTime(entry.time) || `#${idx + 1}`,
    matchPct: entry.matchPct,
    role: entry.role,
  }));

  return (
    <div className="max-w-5xl mx-auto space-y-8 animate-fade-slide-up">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3.5">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-brand-gradient text-white shadow-sm">
            <Target className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-3xl font-bold tracking-tight text-slate-900">
              Career Match & Skill Gap
            </h2>
            <p className="text-sm text-slate-600 mt-0.5">
              Match scores are calculated directly from your verified skill
              levels against industry benchmarks.
            </p>
          </div>
        </div>
        <Button
          type="button"
          onClick={onGoToRoadmap}
          className="bg-brand-gradient text-white border-0 shadow-sm w-fit shrink-0"
        >
          Generate my roadmap
          <ArrowRight className="ml-2 h-4 w-4" />
        </Button>
      </div>

      {/* Progress Panel: 4 Stat Tiles + What-if Planner + Readiness Over Time */}
      {activeRoleResult && (() => {
        const currentEstimate = calculateJobReadyEstimate(
          activeRoleResult.gaps,
          profile.hoursPerWeek,
          remedialHours,
          savedRoadmap?.missedWeeks ?? 0
        );
        const whatIfEstimate = calculateJobReadyEstimate(
          activeRoleResult.gaps,
          whatIfHours,
          remedialHours,
          savedRoadmap?.missedWeeks ?? 0
        );
        const weeksDiff =
          currentEstimate.weeksNeeded - whatIfEstimate.weeksNeeded;
        const interviewStats = getInterviewReadinessStats(savedRoadmap);

        return (
          <div className="space-y-5">
            {/* Stat Tiles */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
              {/* Tile 1: Readiness % */}
              <Card className="rounded-2xl border-slate-200 bg-white shadow-sm transition-all duration-200 hover:shadow-md hover:-translate-y-0.5">
                <CardContent className="p-5 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex h-10 w-10 items-center justify-center rounded-full bg-indigo-50 text-indigo-600">
                      <Target className="h-5 w-5" />
                    </div>
                    <button
                      type="button"
                      onClick={() => setScoreBreakdownRole(activeRoleResult)}
                      className="text-xs font-medium text-indigo-600 hover:text-indigo-800 underline underline-offset-2 cursor-pointer"
                    >
                      Why this score?
                    </button>
                  </div>
                  <div>
                    <p className="text-3xl font-bold text-brand-gradient">
                      {activeRoleResult.matchPct}%
                    </p>
                    <p className="text-xs text-slate-600 mt-0.5">
                      {profile.targetRole === "Not sure"
                        ? `Top match (${activeRoleResult.role})`
                        : `Readiness · ${activeRoleResult.role}`}
                    </p>
                  </div>
                </CardContent>
              </Card>

              {/* Tile 2: Job-ready date */}
              <Card className="rounded-2xl border-slate-200 bg-white shadow-sm transition-all duration-200 hover:shadow-md hover:-translate-y-0.5">
                <CardContent className="p-5 space-y-3">
                  <div className="flex h-10 w-10 items-center justify-center rounded-full bg-violet-50 text-violet-600">
                    <Calendar className="h-5 w-5" />
                  </div>
                  <div>
                    {currentEstimate.remainingHours === 0 ? (
                      <p className="text-base font-bold text-emerald-700 leading-snug">
                        You meet the benchmark for this role
                      </p>
                    ) : (
                      <>
                        <p className="text-xl font-bold text-brand-gradient leading-tight">
                          Job-ready by {currentEstimate.jobReadyDateLabel}
                        </p>
                        <p className="text-xs text-slate-600 mt-1">
                          {currentEstimate.weeksNeeded} weeks at{" "}
                          {profile.hoursPerWeek} hrs/week
                        </p>
                      </>
                    )}
                  </div>
                </CardContent>
              </Card>

              {/* Tile 3: Milestones done */}
              <Card className="rounded-2xl border-slate-200 bg-white shadow-sm transition-all duration-200 hover:shadow-md hover:-translate-y-0.5">
                <CardContent className="p-5 space-y-3">
                  <div className="flex h-10 w-10 items-center justify-center rounded-full bg-emerald-50 text-emerald-600">
                    <CheckCircle2 className="h-5 w-5" />
                  </div>
                  <div>
                    <p className="text-3xl font-bold text-slate-900">
                      {milestonesDone}
                    </p>
                    <p className="text-xs text-slate-600 mt-0.5">
                      Milestones done
                    </p>
                  </div>
                </CardContent>
              </Card>

              {/* Tile 4: Quizzes passed */}
              <Card className="rounded-2xl border-slate-200 bg-white shadow-sm transition-all duration-200 hover:shadow-md hover:-translate-y-0.5">
                <CardContent className="p-5 space-y-3">
                  <div className="flex h-10 w-10 items-center justify-center rounded-full bg-amber-50 text-amber-600">
                    <Award className="h-5 w-5" />
                  </div>
                  <div>
                    <p className="text-3xl font-bold text-slate-900">
                      {quizzesPassed}
                    </p>
                    <p className="text-xs text-slate-600 mt-0.5">
                      Quizzes passed
                    </p>
                  </div>
                </CardContent>
              </Card>

              {/* Tile 5: Interview readiness */}
              <Card className="rounded-2xl border-slate-200 bg-white shadow-sm transition-all duration-200 hover:shadow-md hover:-translate-y-0.5 sm:col-span-2 lg:col-span-1">
                <CardContent className="p-5 space-y-3">
                  <div className="flex h-10 w-10 items-center justify-center rounded-full bg-indigo-50 text-indigo-600">
                    <MessageSquare className="h-5 w-5" />
                  </div>
                  {interviewStats.readinessPct === null ? (
                    <div>
                      <p className="text-sm font-semibold text-slate-800 leading-snug">
                        Practise interview questions in your roadmap
                      </p>
                      <p className="text-xs text-slate-600 mt-0.5">
                        Interview readiness
                      </p>
                    </div>
                  ) : (
                    <div>
                      <p className="text-3xl font-bold text-brand-gradient">
                        {interviewStats.readinessPct}%
                      </p>
                      <p className="text-xs text-slate-600 mt-0.5">
                        Interview readiness · {interviewStats.practisedCount}{" "}
                        question{interviewStats.practisedCount === 1 ? "" : "s"}{" "}
                        practised
                      </p>
                    </div>
                  )}
                </CardContent>
              </Card>
            </div>

            {/* What-if Planner + Readiness Over Time */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
              <Card className="rounded-2xl border-slate-200 bg-white shadow-sm transition-all duration-200 hover:shadow-md">
                <CardHeader className="p-6 pb-3">
                  <CardTitle className="text-base font-semibold flex items-center gap-2">
                    <SlidersHorizontal className="h-4 w-4 text-indigo-600" />
                    What if I study...
                  </CardTitle>
                  <CardDescription className="text-slate-600">
                    Preview how changing your weekly pace affects your timeline.
                  </CardDescription>
                </CardHeader>
                <CardContent className="p-6 pt-0 space-y-3.5">
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-slate-700">
                        Weekly pace
                      </span>
                      <span className="font-semibold text-indigo-700">
                        {whatIfHours} hrs/week
                      </span>
                    </div>
                    <input
                      type="range"
                      min={5}
                      max={25}
                      step={1}
                      value={whatIfHours}
                      onChange={(e) => {
                        setWhatIfHours(Number(e.target.value));
                        setPaceSavedPrompt(false);
                      }}
                      className="w-full accent-indigo-600 cursor-pointer"
                    />
                  </div>

                  {currentEstimate.remainingHours > 0 && (
                    <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 text-xs space-y-1">
                      <p className="font-medium text-slate-900">
                        At {whatIfHours} hrs/week: job-ready by{" "}
                        {whatIfEstimate.jobReadyDateLabel}
                      </p>
                      {whatIfHours === profile.hoursPerWeek ? (
                        <p className="text-slate-600">
                          Same as your current pace
                        </p>
                      ) : weeksDiff > 0 ? (
                        <p className="font-medium text-emerald-700">
                          {weeksDiff} week{weeksDiff === 1 ? "" : "s"} earlier
                        </p>
                      ) : weeksDiff < 0 ? (
                        <p className="font-medium text-orange-700">
                          {Math.abs(weeksDiff)} week
                          {Math.abs(weeksDiff) === 1 ? "" : "s"} later
                        </p>
                      ) : (
                        <p
                          className={
                            whatIfHours > profile.hoursPerWeek
                              ? "font-medium text-emerald-700"
                              : "font-medium text-orange-700"
                          }
                        >
                          {whatIfHours > profile.hoursPerWeek
                            ? "0 weeks earlier"
                            : "0 weeks later"}
                        </p>
                      )}
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={whatIfHours === profile.hoursPerWeek}
                      onClick={handleUseWhatIfPace}
                    >
                      Use this pace
                    </Button>
                    {paceSavedPrompt && (
                      <div className="flex items-center gap-2 text-xs">
                        <span className="text-slate-700">
                          Regenerate your roadmap for the new pace?
                        </span>
                        <Button
                          type="button"
                          size="sm"
                          onClick={() =>
                            onGoToRoadmapAndRegenerate
                              ? onGoToRoadmapAndRegenerate()
                              : onGoToRoadmap()
                          }
                          className="h-7 bg-brand-gradient text-white border-0 text-xs"
                        >
                          Regenerate
                        </Button>
                      </div>
                    )}
                  </div>
                </CardContent>
              </Card>

              <Card className="lg:col-span-2 rounded-2xl border-slate-200 bg-white shadow-sm transition-all duration-200 hover:shadow-md">
                <CardHeader className="p-6 pb-2">
                  <CardTitle className="text-base font-semibold flex items-center gap-2">
                    <TrendingUp className="h-4 w-4 text-indigo-600" />
                    Readiness Over Time
                  </CardTitle>
                  <CardDescription className="text-slate-600">
                    Tracks how your target role readiness evolves as you verify
                    and level up skills.
                  </CardDescription>
                </CardHeader>
                <CardContent className="p-6 pt-2">
                  <div className="h-44 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <LineChart
                        data={historyChartData}
                        margin={{ top: 10, right: 16, left: -12, bottom: 0 }}
                      >
                        <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
                        <XAxis
                          dataKey="label"
                          tick={{ fontSize: 12, fill: "#475569" }}
                        />
                        <YAxis
                          domain={[0, 100]}
                          tick={{ fontSize: 12, fill: "#475569" }}
                          unit="%"
                        />
                        <Tooltip
                          formatter={(value) => [`${value}%`, "Readiness"]}
                        />
                        <Line
                          type="monotone"
                          dataKey="matchPct"
                          stroke="#4f46e5"
                          strokeWidth={2.5}
                          dot={{ r: 4, fill: "#7c3aed" }}
                          activeDot={{ r: 6, fill: "#4f46e5" }}
                        />
                      </LineChart>
                    </ResponsiveContainer>
                  </div>
                  {historyChartData.length <= 1 && (
                    <p className="text-xs text-slate-600 mt-2">
                      Pass milestone quizzes to see your progress here.
                    </p>
                  )}
                </CardContent>
              </Card>
            </div>
          </div>
        );
      })()}

      {/* Recommended for you (when targetRole === "Not sure") */}
      {profile.targetRole === "Not sure" && (
        <section className="space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Sparkles className="h-5 w-5 text-indigo-600" />
              <h3 className="text-lg font-semibold text-foreground">
                Recommended for you
              </h3>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs text-slate-600">
                New guidance will be generated in {language}
              </span>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={isLoadingReasons}
                onClick={handleRegenerateReasons}
                className="h-7 text-xs bg-white"
              >
                Regenerate in {language}
              </Button>
            </div>
          </div>

          {isLoadingReasons && (
            <AiLoadingCard
              messages={[
                "Matching your interests...",
                "Highlighting starter steps...",
              ]}
              skeletonCount={3}
              layout="grid"
            />
          )}

          {reasonsError && (
            <div className="flex items-start gap-3 rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-800">
              <AlertCircle className="h-5 w-5 shrink-0 text-red-600 mt-0.5" />
              <div>
                <p className="font-medium">Could not load recommendations</p>
                <p>{reasonsError}</p>
              </div>
            </div>
          )}

          {!isLoadingReasons && careerReasons.length > 0 && (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {careerReasons.map((rec) => {
                const scored = roleResults.find(
                  (r) => r.role.toLowerCase() === rec.role.toLowerCase()
                );
                const isDetailsOpen = Boolean(expandedRecs[rec.role]);
                return (
                  <Card
                    key={rec.role}
                    className="border-indigo-200 bg-indigo-50/30 shadow-xs flex flex-col justify-between"
                  >
                    <CardHeader className="pb-2">
                      <div className="flex items-center justify-between gap-2">
                        <CardTitle className="text-base">{rec.role}</CardTitle>
                        {scored && (
                          <Badge className="bg-indigo-600 text-white shrink-0">
                            {scored.matchPct}%
                          </Badge>
                        )}
                      </div>
                    </CardHeader>
                    <CardContent className="space-y-3 text-sm flex-1">
                      <div>
                        <p className="font-semibold text-slate-800 text-xs uppercase tracking-wide">
                          Why it fits
                        </p>
                        <p className="text-slate-600 mt-0.5 leading-relaxed">
                          {rec.why_it_fits}
                        </p>
                      </div>

                      <button
                        type="button"
                        onClick={() =>
                          setExpandedRecs((prev) => ({
                            ...prev,
                            [rec.role]: !prev[rec.role],
                          }))
                        }
                        className="text-xs font-medium text-indigo-600 hover:text-indigo-800 cursor-pointer"
                      >
                        {isDetailsOpen ? "Hide details" : "Show details"}
                      </button>

                      {isDetailsOpen && (
                        <div className="space-y-2.5 pt-1 border-t border-indigo-100">
                          <div>
                            <p className="font-semibold text-slate-800 text-xs uppercase tracking-wide">
                              First step
                            </p>
                            <p className="text-slate-600 mt-0.5">
                              {rec.first_step}
                            </p>
                          </div>
                          <div>
                            <p className="font-semibold text-slate-800 text-xs uppercase tracking-wide">
                              Starter project
                            </p>
                            <p className="text-slate-600 mt-0.5">
                              {rec.starter_project}
                            </p>
                          </div>
                        </div>
                      )}
                    </CardContent>
                    <div className="p-4 pt-0">
                      <Button
                        type="button"
                        onClick={() => handleSetTargetRole(rec.role)}
                        className="w-full bg-indigo-600 hover:bg-indigo-700 text-white"
                      >
                        Choose this path
                      </Button>
                    </div>
                  </Card>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* All 6 Role Match Cards */}
      <section className="space-y-4">
        <h3 className="text-xl font-semibold text-slate-900 flex items-center gap-2">
          <Target className="h-5 w-5 text-indigo-600" />
          All Career Roles
        </h3>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {roleResults.map((result) => {
            const isTarget =
              profile.targetRole.toLowerCase() === result.role.toLowerCase();
            return (
              <Card
                key={result.role}
                className={
                  isTarget
                    ? "rounded-2xl border-indigo-600 ring-1 ring-indigo-600 bg-white shadow-sm transition-all duration-200 hover:shadow-md hover:-translate-y-0.5"
                    : "rounded-2xl border-slate-200 bg-white shadow-sm transition-all duration-200 hover:shadow-md hover:-translate-y-0.5"
                }
              >
                <CardHeader className="pb-3">
                  <div className="flex items-start justify-between gap-2">
                    <CardTitle className="text-base">{result.role}</CardTitle>
                    <div className="text-right shrink-0">
                      <span className="text-lg font-bold text-indigo-600 block leading-tight">
                        {result.matchPct}%
                      </span>
                      <button
                        type="button"
                        onClick={() => setScoreBreakdownRole(result)}
                        className="text-[11px] font-medium text-indigo-600 hover:text-indigo-800 underline underline-offset-2 cursor-pointer"
                      >
                        Why this score?
                      </button>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 pt-1">
                    <Progress value={result.matchPct} className="w-full" />
                  </div>
                </CardHeader>
                <CardContent className="flex items-center justify-between gap-2 pt-0">
                  <span className="text-xs text-muted-foreground">
                    {result.strengths.length}/{result.allSkills.length} skills
                    met
                  </span>
                  {isTarget ? (
                    <Badge className="bg-indigo-50 text-indigo-700 border border-indigo-200">
                      Target Role
                    </Badge>
                  ) : (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => handleSetTargetRole(result.role)}
                    >
                      Set as target
                    </Button>
                  )}
                </CardContent>
              </Card>
            );
          })}
        </div>
      </section>

      <JobReadinessRadar
        skillLevels={skillLevels}
        hoursPerWeek={profile.hoursPerWeek}
        roadmap={savedRoadmap}
      />

      {/* Skill Gap Section for Target Role */}
      {activeRoleResult && (
        <section className="space-y-4">
          <div>
            <h3 className="text-lg font-semibold text-foreground">
              Skill Gap Analysis: {activeRoleResult.role}
            </h3>
            <p className="text-sm text-muted-foreground">
              Comparing your current verified levels against required levels
              (0: None, 1: Aware, 2: Beginner, 3: Intermediate, 4: Job-ready).
            </p>
          </div>

          <Card className="border-border bg-white shadow-xs">
            <CardContent className="pt-6">
              <div
                className="w-full"
                style={{
                  height: Math.max(
                    280,
                    activeRoleResult.allSkills.length * 46
                  ),
                }}
              >
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={barChartData}
                    layout="vertical"
                    margin={{ top: 8, right: 24, left: 20, bottom: 8 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
                    <XAxis
                      type="number"
                      domain={[0, 4]}
                      ticks={[0, 1, 2, 3, 4]}
                      tickFormatter={(v) => LEVEL_LABELS[Number(v)] ?? String(v)}
                      tick={{ fontSize: 11, fill: "#475569" }}
                    />
                    <YAxis
                      type="category"
                      dataKey="name"
                      width={165}
                      tick={{ fontSize: 12, fill: "#1e293b" }}
                    />
                    <Tooltip
                      formatter={(value, name, item) => {
                        const num = Number(value);
                        const status =
                          name === "Your level" && item?.payload?.statusLabel
                            ? ` — ${item.payload.statusLabel}`
                            : "";
                        return `${num} (${LEVEL_LABELS[num] ?? ""})${status}`;
                      }}
                    />
                    <Legend
                      formatter={(value) => (
                        <span className="text-slate-700 text-xs font-medium">
                          {value}
                        </span>
                      )}
                    />
                    <Bar
                      dataKey="Your level"
                      fill="#4f46e5"
                      radius={[0, 6, 6, 0]}
                      barSize={14}
                    />
                    <Bar
                      dataKey="Required level"
                      fill="#ddd6fe"
                      radius={[0, 6, 6, 0]}
                      barSize={14}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </CardContent>
          </Card>

          {activeRoleResult.strengths.length === 0 ? (
            <div className="space-y-4">
              <Card className="border-border bg-white shadow-xs">
                <CardContent className="flex items-center gap-2.5 py-3.5 text-sm text-slate-600">
                  <Award className="h-4 w-4 shrink-0 text-emerald-600" />
                  <span>
                    No strengths yet. Pass milestone quizzes to build them.
                  </span>
                </CardContent>
              </Card>

              <Card className="border-border bg-white shadow-xs">
                <CardHeader>
                  <CardTitle className="text-base flex items-center gap-2">
                    <BookOpen className="h-4 w-4 text-indigo-600" />
                    Top Gaps ({activeRoleResult.gaps.length})
                  </CardTitle>
                  <CardDescription className="text-slate-600">
                    Ranked by importance × skill deficit.
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-3">
                  {activeRoleResult.gaps.length === 0 ? (
                    <p className="text-sm text-emerald-700 flex items-center gap-2">
                      <CheckCircle2 className="h-4 w-4" />
                      You meet or exceed every skill required for this role!
                    </p>
                  ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      {activeRoleResult.gaps.map((gap) => (
                        <div
                          key={gap.name}
                          className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-lg border border-border p-3"
                        >
                          <div className="space-y-1">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="font-medium text-sm text-foreground">
                                {gap.name}
                              </span>
                              {gap.statusLabel === "Verified" && (
                                <Badge className="bg-emerald-50 text-emerald-700 border border-emerald-200 text-xs">
                                  <ShieldCheck className="mr-1 h-3 w-3" />
                                  Verified
                                </Badge>
                              )}
                              {gap.statusLabel === "Claimed, not verified" && (
                                <Badge
                                  variant="secondary"
                                  className="bg-amber-50 text-amber-800 border border-amber-200 text-xs"
                                >
                                  <ShieldAlert className="mr-1 h-3 w-3" />
                                  Claimed, not verified
                                </Badge>
                              )}
                              {gap.statusLabel === "Not started" && (
                                <Badge
                                  variant="secondary"
                                  className="bg-slate-100 text-slate-600 border border-slate-200 text-xs"
                                >
                                  Not started
                                </Badge>
                              )}
                            </div>
                            <p className="text-xs text-slate-600">
                              Your level: {gap.current} (
                              {LEVEL_LABELS[gap.current]})
                              {" · "}Required: {gap.required} (
                              {LEVEL_LABELS[gap.required]})
                            </p>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </CardContent>
              </Card>
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {/* Top Gaps */}
              <Card className="border-border bg-white shadow-xs">
                <CardHeader>
                  <CardTitle className="text-base flex items-center gap-2">
                    <BookOpen className="h-4 w-4 text-indigo-600" />
                    Top Gaps ({activeRoleResult.gaps.length})
                  </CardTitle>
                  <CardDescription className="text-slate-600">
                    Ranked by importance × skill deficit.
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-3">
                  {activeRoleResult.gaps.length === 0 ? (
                    <p className="text-sm text-emerald-700 flex items-center gap-2">
                      <CheckCircle2 className="h-4 w-4" />
                      You meet or exceed every skill required for this role!
                    </p>
                  ) : (
                    activeRoleResult.gaps.map((gap) => (
                      <div
                        key={gap.name}
                        className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-lg border border-border p-3"
                      >
                        <div className="space-y-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-medium text-sm text-foreground">
                              {gap.name}
                            </span>
                            {gap.statusLabel === "Verified" && (
                              <Badge className="bg-emerald-50 text-emerald-700 border border-emerald-200 text-xs">
                                <ShieldCheck className="mr-1 h-3 w-3" />
                                Verified
                              </Badge>
                            )}
                            {gap.statusLabel === "Claimed, not verified" && (
                              <Badge
                                variant="secondary"
                                className="bg-amber-50 text-amber-800 border border-amber-200 text-xs"
                              >
                                <ShieldAlert className="mr-1 h-3 w-3" />
                                Claimed, not verified
                              </Badge>
                            )}
                            {gap.statusLabel === "Not started" && (
                              <Badge
                                variant="secondary"
                                className="bg-slate-100 text-slate-600 border border-slate-200 text-xs"
                              >
                                Not started
                              </Badge>
                            )}
                          </div>
                          <p className="text-xs text-slate-600">
                            Your level: {gap.current} (
                            {LEVEL_LABELS[gap.current]})
                            {" · "}Required: {gap.required} (
                            {LEVEL_LABELS[gap.required]})
                          </p>
                        </div>
                      </div>
                    ))
                  )}
                </CardContent>
              </Card>

              {/* Strengths */}
              <Card className="border-border bg-white shadow-xs">
                <CardHeader>
                  <CardTitle className="text-base flex items-center gap-2">
                    <Award className="h-4 w-4 text-emerald-600" />
                    Strengths ({activeRoleResult.strengths.length})
                  </CardTitle>
                  <CardDescription className="text-slate-600">
                    Skills where you already meet or exceed the benchmark.
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-3">
                  {activeRoleResult.strengths.map((str) => (
                    <div
                      key={str.name}
                      className="flex items-center justify-between gap-2 rounded-lg border border-emerald-200 bg-emerald-50/40 p-3"
                    >
                      <span className="font-medium text-sm text-foreground">
                        {str.name}
                      </span>
                      <Badge className="bg-emerald-600 text-white text-xs">
                        Level {str.current} / {str.required} req
                      </Badge>
                    </div>
                  ))}
                </CardContent>
              </Card>
            </div>
          )}
        </section>
      )}

      {/* Next-step CTA Card */}
      <Card className="border-indigo-200 bg-indigo-50/40 shadow-xs">
        <CardContent className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 py-5">
          <div>
            <p className="text-sm font-semibold text-foreground">
              Next: get your week-by-week roadmap
            </p>
            <p className="text-xs text-slate-600 mt-0.5">
              Turn your skill gaps into concrete weekly tasks and milestones.
            </p>
          </div>
          <Button
            type="button"
            onClick={onGoToRoadmap}
            className="bg-indigo-600 hover:bg-indigo-700 text-white shrink-0"
          >
            Go to Roadmap
            <ArrowRight className="ml-2 h-4 w-4" />
          </Button>
        </CardContent>
      </Card>

      {/* Why This Score Dialog */}
      {scoreBreakdownRole && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <Card className="w-full max-w-2xl bg-white shadow-lg border-border max-h-[85vh] flex flex-col">
            <CardHeader className="border-b border-border pb-4 flex flex-row items-start justify-between gap-3">
              <div>
                <CardTitle className="text-lg">
                  Score Breakdown: {scoreBreakdownRole.role}
                </CardTitle>
                <CardDescription>
                  Weighted match formula: sum(weight × min(your, required) /
                  required) ÷ total weight × 100
                </CardDescription>
              </div>
              <button
                type="button"
                onClick={() => setScoreBreakdownRole(null)}
                className="text-slate-600 hover:text-foreground cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </CardHeader>
            <CardContent className="pt-4 overflow-y-auto space-y-4">
              <div className="rounded-lg border border-border overflow-x-auto">
                <table className="w-full text-left text-xs sm:text-sm">
                  <thead className="bg-slate-50 text-xs text-slate-600 border-b border-border">
                    <tr>
                      <th className="px-3 py-2.5 font-medium">Skill</th>
                      <th className="px-3 py-2.5 font-medium">Weight</th>
                      <th className="px-3 py-2.5 font-medium">Your level</th>
                      <th className="px-3 py-2.5 font-medium">
                        Required level
                      </th>
                      <th className="px-3 py-2.5 font-medium">
                        Points earned
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {scoreBreakdownRole.allSkills.map((s) => (
                      <tr key={s.name}>
                        <td className="px-3 py-2 font-medium text-foreground">
                          {s.name}
                        </td>
                        <td className="px-3 py-2 text-slate-700">{s.weight}</td>
                        <td className="px-3 py-2 text-slate-700">
                          {s.current} ({LEVEL_LABELS[s.current]})
                        </td>
                        <td className="px-3 py-2 text-slate-700">
                          {s.required} ({LEVEL_LABELS[s.required]})
                        </td>
                        <td className="px-3 py-2 font-mono text-xs text-foreground">
                          {s.pointsEarned.toFixed(2)} / {s.weight}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="rounded-lg border border-indigo-200 bg-indigo-50/50 px-4 py-3 text-sm font-semibold text-indigo-900 flex flex-wrap items-center justify-between gap-2">
                <span>
                  Total points / total weight × 100 ={" "}
                  {scoreBreakdownRole.totalPoints.toFixed(2)} /{" "}
                  {scoreBreakdownRole.totalWeight} × 100
                </span>
                <Badge className="bg-indigo-600 text-white">
                  {scoreBreakdownRole.matchPct}%
                </Badge>
              </div>
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}
