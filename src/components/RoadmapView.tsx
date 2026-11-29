"use client";

import { useState, useEffect, useMemo, useCallback } from "react";
import {
  Loader2,
  AlertCircle,
  AlertTriangle,
  RefreshCw,
  ChevronDown,
  ChevronRight,
  CheckCircle2,
  Clock,
  Target,
  Lock,
  Sparkles,
  BookOpen,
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
import {
  STORAGE_PROFILE_KEY,
  STORAGE_SKILLS_KEY,
} from "@/components/OnboardingFlow";
import { scoreAllRoles, getTargetRoleResult } from "@/lib/scoring";
import {
  calculateGapHoursNeeded,
  getTotalWeekHours,
} from "@/lib/roadmap";
import type {
  SkillLevelRecord,
  StoredRoadmap,
  UserProfile,
} from "@/types/career";

export const STORAGE_ROADMAP_KEY = "careercompass_roadmap";

interface RoadmapViewProps {
  onGoToCareerMatch: () => void;
}

export function RoadmapView({ onGoToCareerMatch }: RoadmapViewProps) {
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [skillLevels, setSkillLevels] = useState<SkillLevelRecord[]>([]);
  const [roadmap, setRoadmap] = useState<StoredRoadmap | null>(null);
  const [expandedWeeks, setExpandedWeeks] = useState<Record<number, boolean>>(
    {}
  );
  const [isGenerating, setIsGenerating] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [hydrated, setHydrated] = useState(false);

  // Hydrate profile, skillLevels, and saved roadmap from localStorage
  useEffect(() => {
    let cancelled = false;
    queueMicrotask(() => {
      if (cancelled) return;
      try {
        const rawProfile = localStorage.getItem(STORAGE_PROFILE_KEY);
        const rawSkills = localStorage.getItem(STORAGE_SKILLS_KEY);
        const rawRoadmap = localStorage.getItem(STORAGE_ROADMAP_KEY);

        const parsedProfile = rawProfile
          ? (JSON.parse(rawProfile) as UserProfile)
          : null;
        const parsedSkills = rawSkills
          ? (JSON.parse(rawSkills) as SkillLevelRecord[])
          : [];
        const parsedRoadmap = rawRoadmap
          ? (JSON.parse(rawRoadmap) as StoredRoadmap)
          : null;

        if (parsedProfile) setProfile(parsedProfile);
        if (Array.isArray(parsedSkills)) setSkillLevels(parsedSkills);
        if (
          parsedRoadmap &&
          parsedProfile &&
          parsedRoadmap.role === parsedProfile.targetRole
        ) {
          setRoadmap(parsedRoadmap);
          const firstIncomplete =
            parsedRoadmap.weeks.find((w) => w.tasks.some((t) => !t.done)) ??
            parsedRoadmap.weeks[0];
          if (firstIncomplete) {
            setExpandedWeeks({ [firstIncomplete.week]: true });
          }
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

  const roleResult = useMemo(() => {
    if (!profile) return undefined;
    const all = scoreAllRoles(skillLevels);
    return getTargetRoleResult(all, profile.targetRole);
  }, [profile, skillLevels]);

  const generateRoadmap = useCallback(
    async (activeProfile: UserProfile) => {
      if (activeProfile.targetRole === "Not sure") return;
      const all = scoreAllRoles(skillLevels);
      const target = getTargetRoleResult(all, activeProfile.targetRole);

      setIsGenerating(true);
      setErrorMessage(null);

      try {
        const res = await fetch("/api/roadmap", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            targetRole: activeProfile.targetRole,
            skillLevels: skillLevels.map((s) => ({
              name: s.name,
              verified_level: s.verified_level,
              verified: s.verified,
            })),
            gaps: (target?.gaps ?? []).map((g) => ({
              name: g.name,
              current: g.current,
              required: g.required,
              weight: g.weight,
            })),
            hoursPerWeek: activeProfile.hoursPerWeek,
            targetWeeks: activeProfile.targetWeeks,
          }),
        });

        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error || "Failed to generate roadmap.");
        }

        const nextRoadmap = data as StoredRoadmap;
        localStorage.setItem(STORAGE_ROADMAP_KEY, JSON.stringify(nextRoadmap));
        setRoadmap(nextRoadmap);

        const firstWeek = nextRoadmap.weeks[0];
        if (firstWeek) {
          setExpandedWeeks({ [firstWeek.week]: true });
        }
      } catch (err) {
        setErrorMessage(
          err instanceof Error
            ? err.message
            : "Could not generate your roadmap. Please try again."
        );
      } finally {
        setIsGenerating(false);
      }
    },
    [skillLevels]
  );

  // Auto-generate once if hydrated, target role is selected, and no saved roadmap exists
  useEffect(() => {
    if (!hydrated || !profile) return;
    if (profile.targetRole === "Not sure") return;
    if (roadmap || isGenerating || errorMessage) return;

    let cancelled = false;
    queueMicrotask(() => {
      if (!cancelled) {
        generateRoadmap(profile);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [hydrated, profile, roadmap, isGenerating, errorMessage, generateRoadmap]);

  function handleToggleWeek(weekNum: number) {
    setExpandedWeeks((prev) => ({
      ...prev,
      [weekNum]: !prev[weekNum],
    }));
  }

  function handleToggleTask(weekNum: number, taskIdx: number) {
    if (!roadmap) return;

    const updatedWeeks = roadmap.weeks.map((w) => {
      if (w.week !== weekNum) return w;
      const updatedTasks = w.tasks.map((t, idx) =>
        idx === taskIdx ? { ...t, done: !t.done } : t
      );
      const allDone = updatedTasks.every((t) => t.done);
      let nextStatus = w.milestoneStatus;
      if (w.milestoneStatus !== "passed") {
        nextStatus = allDone ? "ready" : "locked";
      }
      return {
        ...w,
        tasks: updatedTasks,
        milestoneStatus: nextStatus,
      };
    });

    const updatedRoadmap: StoredRoadmap = {
      ...roadmap,
      weeks: updatedWeeks,
    };

    localStorage.setItem(STORAGE_ROADMAP_KEY, JSON.stringify(updatedRoadmap));
    setRoadmap(updatedRoadmap);
  }

  function handleUpdateWeeksAndRegenerate(recommendedWeeks: number) {
    if (!profile) return;
    const updatedProfile: UserProfile = {
      ...profile,
      targetWeeks: recommendedWeeks,
    };
    localStorage.setItem(STORAGE_PROFILE_KEY, JSON.stringify(updatedProfile));
    setProfile(updatedProfile);
    generateRoadmap(updatedProfile);
  }

  if (!hydrated || !profile) {
    return (
      <div className="max-w-4xl mx-auto flex items-center justify-center py-16 text-muted-foreground">
        <Loader2 className="h-5 w-5 animate-spin mr-2 text-indigo-600" />
        Loading Roadmap...
      </div>
    );
  }

  if (profile.targetRole === "Not sure") {
    return (
      <div className="max-w-xl mx-auto mt-12">
        <Card className="border-border bg-white shadow-xs text-center">
          <CardHeader className="items-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-full bg-indigo-50 text-indigo-600 mb-2">
              <Target className="h-6 w-6" />
            </div>
            <CardTitle>Pick a Target Role First</CardTitle>
            <CardDescription>
              Your target role is currently set to &ldquo;Not sure&rdquo;.
              Choose a role on Career Match so we can build a tailored learning
              roadmap.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Button
              type="button"
              onClick={onGoToCareerMatch}
              className="bg-indigo-600 hover:bg-indigo-700 text-white"
            >
              Go to Career Match
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  const neededHours = calculateGapHoursNeeded(roleResult?.gaps ?? []);
  const plannedHours = profile.hoursPerWeek * profile.targetWeeks;
  const showHoursWarning = neededHours > plannedHours;
  const recommendedWeeks = Math.ceil(neededHours / profile.hoursPerWeek);

  const currentWeekNumber =
    roadmap?.weeks.find((w) => w.tasks.some((t) => !t.done))?.week ??
    roadmap?.weeks[0]?.week;

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-semibold tracking-tight text-foreground">
            Learning Roadmap
          </h2>
          <div className="flex flex-wrap items-center gap-2 mt-1.5 text-sm text-muted-foreground">
            <Badge className="bg-indigo-600 text-white">
              {profile.targetRole}
            </Badge>
            <span>·</span>
            <span className="font-medium text-foreground">
              {roleResult?.matchPct ?? 0}% Readiness
            </span>
            <span>·</span>
            <span>
              {roadmap?.weeks.length ?? profile.targetWeeks} weeks
            </span>
            <span>·</span>
            <span>{profile.hoursPerWeek} hrs/week</span>
          </div>
        </div>

        <Button
          type="button"
          variant="outline"
          disabled={isGenerating}
          onClick={() => generateRoadmap(profile)}
        >
          {isGenerating ? (
            <>
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              Regenerating...
            </>
          ) : (
            <>
              <RefreshCw className="mr-2 h-4 w-4" />
              Regenerate roadmap
            </>
          )}
        </Button>
      </div>

      {/* Hours Warning Card */}
      {showHoursWarning && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
          <div className="flex items-start gap-3">
            <AlertTriangle className="h-5 w-5 shrink-0 text-amber-600 mt-0.5" />
            <div>
              <p className="font-medium">Timeline may be tight</p>
              <p>
                Your goal needs about {neededHours} hours but your plan has{" "}
                {plannedHours}. Consider {recommendedWeeks} weeks.
              </p>
            </div>
          </div>
          <Button
            type="button"
            size="sm"
            disabled={isGenerating}
            onClick={() => handleUpdateWeeksAndRegenerate(recommendedWeeks)}
            className="bg-amber-600 hover:bg-amber-700 text-white shrink-0"
          >
            Update to {recommendedWeeks} weeks & regenerate
          </Button>
        </div>
      )}

      {/* Error Message */}
      {errorMessage && (
        <div className="flex items-start justify-between gap-3 rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-800">
          <div className="flex items-start gap-3">
            <AlertCircle className="h-5 w-5 shrink-0 text-red-600 mt-0.5" />
            <div>
              <p className="font-medium">Could not generate roadmap</p>
              <p>{errorMessage}</p>
            </div>
          </div>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => generateRoadmap(profile)}
          >
            Retry
          </Button>
        </div>
      )}

      {/* Loading State */}
      {isGenerating && !roadmap && (
        <Card className="border-border bg-white shadow-xs">
          <CardContent className="flex flex-col items-center justify-center py-14 text-center space-y-3">
            <Loader2 className="h-8 w-8 animate-spin text-indigo-600" />
            <div>
              <p className="font-medium text-foreground">
                Building your {profile.targetWeeks}-week roadmap...
              </p>
              <p className="text-sm text-muted-foreground">
                Prioritizing your top skill gaps within {profile.hoursPerWeek}{" "}
                hours/week.
              </p>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Vertical Timeline of Week Cards */}
      {roadmap && (
        <div className="relative space-y-4 pl-6 before:absolute before:left-2.5 before:top-3 before:bottom-3 before:w-0.5 before:bg-indigo-100">
          {roadmap.weeks.map((week) => {
            const isExpanded = Boolean(expandedWeeks[week.week]);
            const isCurrent = week.week === currentWeekNumber;
            const totalHours = getTotalWeekHours(week);
            const completedCount = week.tasks.filter((t) => t.done).length;
            const allTasksDone =
              week.tasks.length > 0 && completedCount === week.tasks.length;

            return (
              <div key={week.week} className="relative">
                {/* Timeline dot */}
                <span
                  className={`absolute -left-6 top-5 flex h-5 w-5 items-center justify-center rounded-full border-2 ${
                    week.milestoneStatus === "passed" || allTasksDone
                      ? "border-emerald-600 bg-emerald-600 text-white"
                      : isCurrent
                        ? "border-indigo-600 bg-indigo-600 text-white"
                        : "border-indigo-200 bg-white"
                  }`}
                >
                  {(week.milestoneStatus === "passed" || allTasksDone) && (
                    <CheckCircle2 className="h-3 w-3" />
                  )}
                </span>

                <Card
                  className={
                    isCurrent
                      ? "border-indigo-300 ring-1 ring-indigo-100 bg-white shadow-xs"
                      : "border-border bg-white shadow-xs"
                  }
                >
                  <button
                    type="button"
                    onClick={() => handleToggleWeek(week.week)}
                    className="w-full text-left cursor-pointer"
                  >
                    <CardHeader className="pb-3">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        <div className="flex items-center gap-2 flex-wrap">
                          {isExpanded ? (
                            <ChevronDown className="h-4 w-4 text-muted-foreground shrink-0" />
                          ) : (
                            <ChevronRight className="h-4 w-4 text-muted-foreground shrink-0" />
                          )}
                          <span className="text-xs font-semibold uppercase tracking-wide text-indigo-600">
                            Week {week.week}
                          </span>
                          {isCurrent && (
                            <Badge className="bg-indigo-50 text-indigo-700 border border-indigo-200 text-xs">
                              Current
                            </Badge>
                          )}
                          <CardTitle className="text-base">
                            {week.focus}
                          </CardTitle>
                        </div>

                        <div className="flex items-center gap-2 flex-wrap pl-6 sm:pl-0">
                          <Badge
                            variant="outline"
                            className="text-xs font-normal"
                          >
                            <Clock className="mr-1 h-3 w-3" />
                            {totalHours} / {roadmap.hoursPerWeek} hrs
                          </Badge>
                          {week.scaledDown && (
                            <Badge
                              variant="secondary"
                              className="bg-amber-50 text-amber-800 border border-amber-200 text-xs"
                            >
                              Scaled to fit
                            </Badge>
                          )}
                          <Badge
                            variant="secondary"
                            className="text-xs bg-slate-100 text-slate-700"
                          >
                            {completedCount}/{week.tasks.length} tasks
                          </Badge>
                        </div>
                      </div>

                      {week.skills.length > 0 && (
                        <div className="flex flex-wrap gap-1.5 pl-6 pt-1">
                          {week.skills.map((skill) => (
                            <Badge
                              key={skill}
                              variant="secondary"
                              className="bg-indigo-50/70 text-indigo-700 text-xs"
                            >
                              {skill}
                            </Badge>
                          ))}
                        </div>
                      )}
                    </CardHeader>
                  </button>

                  {isExpanded && (
                    <CardContent className="pt-0 space-y-4">
                      {/* Task Checklist */}
                      <div className="space-y-2.5 border-t border-border pt-4">
                        {week.tasks.map((task, idx) => (
                          <label
                            key={idx}
                            className={`flex items-start gap-3 rounded-lg border p-3 cursor-pointer transition-colors ${
                              task.done
                                ? "border-emerald-200 bg-emerald-50/40"
                                : "border-border hover:bg-slate-50"
                            }`}
                          >
                            <input
                              type="checkbox"
                              checked={task.done}
                              onChange={() => handleToggleTask(week.week, idx)}
                              className="mt-1 h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-600 cursor-pointer"
                            />
                            <div className="flex-1 space-y-1">
                              <div className="flex items-start justify-between gap-2">
                                <span
                                  className={`text-sm font-medium ${
                                    task.done
                                      ? "line-through text-muted-foreground"
                                      : "text-foreground"
                                  }`}
                                >
                                  {task.title}
                                </span>
                                <Badge
                                  variant="outline"
                                  className="text-xs shrink-0"
                                >
                                  {task.hours}h
                                </Badge>
                              </div>
                              <p className="text-xs text-muted-foreground flex items-center gap-1.5">
                                <BookOpen className="h-3.5 w-3.5 shrink-0 text-indigo-500" />
                                {task.resource_hint}
                              </p>
                            </div>
                          </label>
                        ))}
                      </div>

                      {/* Milestone */}
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-lg border border-indigo-100 bg-indigo-50/40 p-3.5">
                        <div className="space-y-1">
                          <div className="flex items-center gap-2">
                            <Sparkles className="h-4 w-4 text-indigo-600" />
                            <span className="text-xs font-semibold uppercase tracking-wide text-indigo-700">
                              Week {week.week} Milestone
                            </span>
                            {week.milestoneStatus === "ready" && (
                              <Badge className="bg-emerald-600 text-white text-xs">
                                Ready for quiz
                              </Badge>
                            )}
                            {week.milestoneStatus === "locked" && (
                              <Badge
                                variant="secondary"
                                className="bg-slate-200 text-slate-700 text-xs"
                              >
                                <Lock className="mr-1 h-3 w-3" />
                                Locked
                              </Badge>
                            )}
                          </div>
                          <p className="text-sm text-foreground">
                            {week.milestone}
                          </p>
                        </div>

                        <Button
                          type="button"
                          size="sm"
                          disabled
                          variant="outline"
                          className="shrink-0"
                          title="Milestone quizzes are coming next"
                        >
                          Take milestone quiz (Coming next)
                        </Button>
                      </div>
                    </CardContent>
                  )}
                </Card>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
