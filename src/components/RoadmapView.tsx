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
  PartyPopper,
  MessageSquare,
  X,
  ArrowRight,
  Map as MapIcon,
  Languages,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { AiLoadingCard } from "@/components/AiLoadingCard";
import { InterviewPracticeBox } from "@/components/InterviewPracticeBox";
import {
  STORAGE_PROFILE_KEY,
  STORAGE_SKILLS_KEY,
} from "@/components/OnboardingFlow";
import { STORAGE_READINESS_HISTORY_KEY } from "@/components/CareerMatchView";
import { benchmarks, LEVEL_LABELS } from "@/lib/benchmarks";
import {
  scoreAllRoles,
  getTargetRoleResult,
  calculateJobReadyEstimate,
  getUntickedRemedialHours,
} from "@/lib/scoring";
import {
  GUIDANCE_LANGUAGES,
  type GuidanceLanguage,
} from "@/lib/language";
import {
  calculateGapHoursNeeded,
  getBaseWeekHours,
  getRemedialWeekHours,
  getTotalWeekHours,
} from "@/lib/roadmap";
import type {
  InterviewPracticeAttempt,
  InterviewQuestion,
  MilestoneQuizQuestion,
  ReadinessHistoryEntry,
  RoadmapTask,
  RoadmapWeek,
  SkillLevelRecord,
  StoredRoadmap,
  UserProfile,
} from "@/types/career";

export const STORAGE_ROADMAP_KEY = "careercompass_roadmap";

interface RoadmapViewProps {
  language: GuidanceLanguage;
  onLanguageChange: (language: GuidanceLanguage) => void;
  onGoToCareerMatch: () => void;
  onGoToProjects: () => void;
  onProgressChange?: () => void;
  regenerateTrigger?: number;
}

interface CelebrationState {
  week: number;
  oldReadiness: number;
  newReadiness: number;
  levelledUp: Array<{ name: string; from: number; to: number }>;
  jobReadyLabel?: string;
  daysEarlier?: number;
  replanNotice?: string;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function RoadmapView({
  language,
  onLanguageChange,
  onGoToCareerMatch,
  onGoToProjects,
  onProgressChange,
  regenerateTrigger = 0,
}: RoadmapViewProps) {
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [skillLevels, setSkillLevels] = useState<SkillLevelRecord[]>([]);
  const [roadmap, setRoadmap] = useState<StoredRoadmap | null>(null);
  const [expandedWeeks, setExpandedWeeks] = useState<Record<number, boolean>>(
    {}
  );
  const [isGenerating, setIsGenerating] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [hydrated, setHydrated] = useState(false);

  // Milestone quiz dialog state
  const [quizWeek, setQuizWeek] = useState<RoadmapWeek | null>(null);
  const [quizQuestions, setQuizQuestions] = useState<MilestoneQuizQuestion[]>(
    []
  );
  const [quizIndex, setQuizIndex] = useState(0);
  const [selectedOption, setSelectedOption] = useState<number | null>(null);
  const [hasSubmittedAnswer, setHasSubmittedAnswer] = useState(false);
  const [quizAnswers, setQuizAnswers] = useState<number[]>([]);
  const [isLoadingQuizForWeek, setIsLoadingQuizForWeek] = useState<
    number | null
  >(null);
  const [isGradingQuiz, setIsGradingQuiz] = useState(false);
  const [quizError, setQuizError] = useState<string | null>(null);

  // Fail toast & Pass celebration state
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [celebration, setCelebration] = useState<CelebrationState | null>(null);
  const [pendingReplanWeek, setPendingReplanWeek] = useState<number | null>(
    null
  );
  const [isReplanning, setIsReplanning] = useState(false);
  const [animatedReadiness, setAnimatedReadiness] = useState<number>(0);
  const [confirmingMissedWeek, setConfirmingMissedWeek] = useState<
    number | null
  >(null);
  const [rescheduleToast, setRescheduleToast] = useState<string | null>(null);

  // Animate readiness count-up over 1 second when celebration appears
  useEffect(() => {
    if (!celebration) return;
    const from = celebration.oldReadiness;
    const to = celebration.newReadiness;
    if (from === to) {
      let cancelled = false;
      queueMicrotask(() => {
        if (!cancelled) setAnimatedReadiness(to);
      });
      return () => {
        cancelled = true;
      };
    }

    let frameId: number;
    const duration = 1000;
    const start = performance.now();

    const tick = (now: number) => {
      const elapsed = now - start;
      const t = Math.min(1, elapsed / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      setAnimatedReadiness(Math.round(from + (to - from) * eased));
      if (t < 1) {
        frameId = requestAnimationFrame(tick);
      }
    };

    frameId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frameId);
  }, [celebration]);

  // Interview prep collapsible state per week
  const [openInterviewWeeks, setOpenInterviewWeeks] = useState<
    Record<number, boolean>
  >({});
  const [loadingInterviewWeek, setLoadingInterviewWeek] = useState<
    number | null
  >(null);
  const [interviewErrorByWeek, setInterviewErrorByWeek] = useState<
    Record<number, string>
  >({});
  const [shownAnswerKeys, setShownAnswerKeys] = useState<
    Record<string, boolean>
  >({});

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
            parsedRoadmap.weeks.find(
              (w) =>
                w.milestoneStatus !== "passed" || w.tasks.some((t) => !t.done)
            ) ?? parsedRoadmap.weeks[0];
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
            language,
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
    [skillLevels, language]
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

  // Trigger regenerate when navigated from What-if planner
  useEffect(() => {
    if (!hydrated || !profile || regenerateTrigger <= 0) return;
    if (profile.targetRole === "Not sure") return;
    let cancelled = false;
    queueMicrotask(() => {
      if (!cancelled) {
        generateRoadmap(profile);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [regenerateTrigger, hydrated, profile, generateRoadmap]);

  function saveRoadmap(next: StoredRoadmap) {
    localStorage.setItem(STORAGE_ROADMAP_KEY, JSON.stringify(next));
    setRoadmap(next);
    onProgressChange?.();
  }

  function handleToggleWeek(weekNum: number) {
    setExpandedWeeks((prev) => ({
      ...prev,
      [weekNum]: !prev[weekNum],
    }));
  }

  function handleMissWeek(currentWeekNum: number) {
    if (!roadmap || !profile) return;

    const updatedWeeks = roadmap.weeks.map((w) => {
      if (w.week >= currentWeekNum && w.milestoneStatus !== "passed") {
        return {
          ...w,
          week: w.week + 1,
          rescheduled: true,
        };
      }
      return w;
    });

    const nextMissedWeeks = (roadmap.missedWeeks ?? 0) + 1;
    const updatedRoadmap: StoredRoadmap = {
      ...roadmap,
      targetWeeks: roadmap.targetWeeks + 1,
      missedWeeks: nextMissedWeeks,
      weeks: updatedWeeks,
    };

    saveRoadmap(updatedRoadmap);
    setConfirmingMissedWeek(null);
    setExpandedWeeks({ [currentWeekNum + 1]: true });

    const newEstimate = calculateJobReadyEstimate(
      roleResult?.gaps ?? [],
      profile.hoursPerWeek,
      getUntickedRemedialHours(updatedRoadmap),
      nextMissedWeeks
    );
    setRescheduleToast(
      `No problem. Your plan moved by one week. Job-ready date is now ${newEstimate.jobReadyDateLabel}. Keep going!`
    );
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
        if (w.milestoneStatus === "failed") {
          nextStatus = "failed";
        } else {
          nextStatus = allDone ? "ready" : "locked";
        }
      }
      return {
        ...w,
        tasks: updatedTasks,
        milestoneStatus: nextStatus,
      };
    });

    saveRoadmap({ ...roadmap, weeks: updatedWeeks });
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

  async function handleStartMilestoneQuiz(week: RoadmapWeek) {
    setQuizError(null);
    setToastMessage(null);
    setCelebration(null);
    setIsLoadingQuizForWeek(week.week);

    try {
      const res = await fetch("/api/milestone-quiz", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          milestone: week.milestone,
          skills: week.skills,
          tasks: week.tasks.map((t) => t.title),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to generate milestone quiz.");
      }

      const qs = (data.questions || []) as MilestoneQuizQuestion[];
      if (qs.length === 0) {
        throw new Error("No quiz questions were returned.");
      }

      setQuizWeek(week);
      setQuizQuestions(qs);
      setQuizIndex(0);
      setSelectedOption(null);
      setHasSubmittedAnswer(false);
      setQuizAnswers([]);
    } catch (err) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : "Could not start the milestone quiz. Please try again."
      );
    } finally {
      setIsLoadingQuizForWeek(null);
    }
  }

  async function handleFinishQuiz(finalAnswers: number[]) {
    if (!quizWeek || !roadmap || !profile) return;
    setIsGradingQuiz(true);
    setQuizError(null);

    try {
      let correctCount = 0;
      const missedConcepts: string[] = [];

      quizQuestions.forEach((q, idx) => {
        if (finalAnswers[idx] === q.answer_index) {
          correctCount += 1;
        } else if (q.concept) {
          missedConcepts.push(q.concept);
        }
      });

      const uniqueMissed = Array.from(new Set(missedConcepts));

      // FAIL PATH (< 2 of 3)
      if (correctCount < 2) {
        const currentWeekHours = getTotalWeekHours(quizWeek);
        const spareHours = Math.max(2, roadmap.hoursPerWeek - currentWeekHours);

        const res = await fetch("/api/remedial", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            milestone: quizWeek.milestone,
            missedConcepts:
              uniqueMissed.length > 0 ? uniqueMissed : [quizWeek.focus],
            spareHours,
            language,
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error || "Failed to generate remedial tasks.");
        }

        const remedialItems = (data.remedial_tasks || []) as Array<{
          title: string;
          hours: number;
          concept: string;
        }>;

        const newRemedialTasks: RoadmapTask[] = remedialItems.map((item) => ({
          title: item.title,
          hours: item.hours,
          resource_hint: `Remedial practice: ${item.concept}`,
          done: false,
          remedial: true,
          concept: item.concept,
        }));

        const oldRemedial = getUntickedRemedialHours(roadmap);
        const oldEst = calculateJobReadyEstimate(
          roleResult?.gaps ?? [],
          profile.hoursPerWeek,
          oldRemedial,
          roadmap.missedWeeks ?? 0
        );

        const updatedWeeks = roadmap.weeks.map((w) => {
          if (w.week !== quizWeek.week) return w;
          return {
            ...w,
            tasks: [...w.tasks, ...newRemedialTasks],
            milestoneStatus: "failed" as const,
            quizScore: correctCount,
            attempts: w.attempts + 1,
          };
        });

        const updatedRoadmap: StoredRoadmap = { ...roadmap, weeks: updatedWeeks };
        const newRemedial = getUntickedRemedialHours(updatedRoadmap);
        const newEst = calculateJobReadyEstimate(
          roleResult?.gaps ?? [],
          profile.hoursPerWeek,
          newRemedial,
          roadmap.missedWeeks ?? 0
        );
        const daysLater = Math.max(
          0,
          Math.round(
            (new Date(newEst.jobReadyDateIso).getTime() -
              new Date(oldEst.jobReadyDateIso).getTime()) /
              86400000
          )
        );

        saveRoadmap(updatedRoadmap);
        setToastMessage(
          `Not yet. We added short tasks on ${(uniqueMissed.length > 0 ? uniqueMissed : [quizWeek.focus]).join(", ")} to help you. Job-ready date moved ${daysLater} days later. Finish the extra tasks to catch up.`
        );
        setQuizWeek(null);
        return;
      }

      // PASS PATH (2 or 3 of 3)
      const oldReadiness = roleResult?.matchPct ?? 0;

      const roleBenchmark = benchmarks.roles.find(
        (r) => r.role.toLowerCase() === profile.targetRole.toLowerCase()
      );
      const requiredBySkill = new Map<string, number>();
      if (roleBenchmark) {
        for (const s of roleBenchmark.skills) {
          requiredBySkill.set(s.name.toLowerCase(), s.required);
        }
      }

      const updatedSkills = [...skillLevels];
      const levelledUp: Array<{ name: string; from: number; to: number }> = [];

      for (const skillName of quizWeek.skills) {
        const key = skillName.trim().toLowerCase();
        const reqLevel = requiredBySkill.get(key) ?? 4;
        const existingIdx = updatedSkills.findIndex(
          (s) => s.name.trim().toLowerCase() === key
        );

        if (existingIdx >= 0) {
          const existing = updatedSkills[existingIdx];
          const from = existing.verified_level;
          const to = Math.min(reqLevel, from + 1);
          const nextSources = Array.from(
            new Set([...existing.sources, "milestone quiz" as const])
          );
          updatedSkills[existingIdx] = {
            ...existing,
            verified_level: to,
            verified: true,
            statusLabel: "Verified",
            sources: nextSources,
          };
          if (to > from) {
            levelledUp.push({ name: existing.name, from, to });
          }
        } else {
          const to = Math.min(reqLevel, 1);
          updatedSkills.push({
            name: skillName,
            claimed_level: to,
            verified_level: to,
            sources: ["milestone quiz"],
            evidence: `Passed Week ${quizWeek.week} milestone quiz`,
            verified: true,
            statusLabel: "Verified",
          });
          levelledUp.push({ name: skillName, from: 0, to });
        }
      }

      localStorage.setItem(STORAGE_SKILLS_KEY, JSON.stringify(updatedSkills));
      setSkillLevels(updatedSkills);

      const nextAllRoles = scoreAllRoles(updatedSkills);
      const nextTargetResult = getTargetRoleResult(
        nextAllRoles,
        profile.targetRole
      );
      const newReadiness = nextTargetResult?.matchPct ?? oldReadiness;
      const currentRemedial = getUntickedRemedialHours(roadmap);
      const oldEstimate = calculateJobReadyEstimate(
        roleResult?.gaps ?? [],
        profile.hoursPerWeek,
        currentRemedial,
        roadmap.missedWeeks ?? 0
      );
      const newEstimate = calculateJobReadyEstimate(
        nextTargetResult?.gaps ?? [],
        profile.hoursPerWeek,
        currentRemedial,
        roadmap.missedWeeks ?? 0
      );

      let daysEarlier = 0;

      // Push readiness history entry
      try {
        const rawHistory = localStorage.getItem(STORAGE_READINESS_HISTORY_KEY);
        const existingHistory: ReadinessHistoryEntry[] = rawHistory
          ? (JSON.parse(rawHistory) as ReadinessHistoryEntry[])
          : [];

        const prevRoleEntry = [...existingHistory]
          .reverse()
          .find(
            (h) =>
              h.role.toLowerCase() === profile.targetRole.toLowerCase() &&
              h.jobReadyDate
          );
        const prevDateMs = prevRoleEntry?.jobReadyDate
          ? new Date(prevRoleEntry.jobReadyDate).getTime()
          : new Date(oldEstimate.jobReadyDateIso).getTime();
        const nextDateMs = new Date(newEstimate.jobReadyDateIso).getTime();
        daysEarlier = Math.max(0, Math.round((prevDateMs - nextDateMs) / 86400000));

        const nextHistory: ReadinessHistoryEntry[] = [
          ...existingHistory,
          {
            role: profile.targetRole,
            matchPct: newReadiness,
            time: new Date().toISOString(),
            jobReadyDate: newEstimate.jobReadyDateIso,
          },
        ];
        localStorage.setItem(
          STORAGE_READINESS_HISTORY_KEY,
          JSON.stringify(nextHistory)
        );
      } catch {
        // Ignore history storage errors
      }

      // Mark current week passed
      const weeksWithPass = roadmap.weeks.map((w) => {
        if (w.week !== quizWeek.week) return w;
        return {
          ...w,
          milestoneStatus: "passed" as const,
          quizScore: correctCount,
          attempts: w.attempts + 1,
        };
      });

      const finishedOrEarlier = weeksWithPass.filter(
        (w) => w.week <= quizWeek.week || w.milestoneStatus === "passed"
      );
      const remainingUnfinished = weeksWithPass.filter(
        (w) => w.week > quizWeek.week && w.milestoneStatus !== "passed"
      );

      let finalWeeks = weeksWithPass;
      let replanNotice: string | undefined;

      if (remainingUnfinished.length > 0) {
        const callReplan = async (useFallbackModel: boolean) => {
          const res = await fetch("/api/roadmap", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              targetRole: profile.targetRole,
              skillLevels: updatedSkills.map((s) => ({
                name: s.name,
                verified_level: s.verified_level,
                verified: s.verified,
              })),
              gaps: (nextTargetResult?.gaps ?? []).map((g) => ({
                name: g.name,
                current: g.current,
                required: g.required,
                weight: g.weight,
              })),
              hoursPerWeek: roadmap.hoursPerWeek,
              targetWeeks: remainingUnfinished.length,
              startWeek: quizWeek.week + 1,
              metSkills: (nextTargetResult?.strengths ?? []).map((s) => s.name),
              completedFocuses: finishedOrEarlier.map((w) => w.focus),
              useFallbackModel,
              language,
            }),
          });
          const data = await res.json();
          if (!res.ok) {
            throw new Error(data.error || "Re-plan failed.");
          }
          return (data.weeks || []) as RoadmapWeek[];
        };

        try {
          await sleep(3000);
          let replannedRaw: RoadmapWeek[];
          try {
            replannedRaw = await callReplan(false);
          } catch {
            await sleep(5000);
            replannedRaw = await callReplan(true);
          }

          const replannedWeeks = replannedRaw.map((w) => ({
            ...w,
            replannedNote: `Re-planned after Week ${quizWeek.week}`,
          }));

          finalWeeks = [...finishedOrEarlier, ...replannedWeeks].sort(
            (a, b) => a.week - b.week
          );
          setPendingReplanWeek(null);
        } catch {
          replanNotice =
            "Could not re-plan remaining weeks right now; kept your existing plan.";
          setPendingReplanWeek(quizWeek.week);
        }
      } else {
        setPendingReplanWeek(null);
      }

      saveRoadmap({ ...roadmap, weeks: finalWeeks });
      const nextWeek = finalWeeks.find((w) => w.week === quizWeek.week + 1);
      if (nextWeek) {
        setExpandedWeeks({ [nextWeek.week]: true });
      }

      setCelebration({
        week: quizWeek.week,
        oldReadiness,
        newReadiness,
        levelledUp,
        jobReadyLabel:
          newEstimate.remainingHours === 0
            ? "Benchmark met"
            : newEstimate.jobReadyDateLabel,
        daysEarlier,
        replanNotice,
      });
      setQuizWeek(null);
    } catch (err) {
      setQuizError(
        err instanceof Error
          ? err.message
          : "Something went wrong while grading the quiz."
      );
    } finally {
      setIsGradingQuiz(false);
    }
  }

  async function handleManualReplan() {
    if (!roadmap || !profile || pendingReplanWeek === null) return;

    const finishedOrEarlier = roadmap.weeks.filter(
      (w) => w.week <= pendingReplanWeek || w.milestoneStatus === "passed"
    );
    const remainingUnfinished = roadmap.weeks.filter(
      (w) => w.week > pendingReplanWeek && w.milestoneStatus !== "passed"
    );

    if (remainingUnfinished.length === 0) {
      setPendingReplanWeek(null);
      return;
    }

    setIsReplanning(true);
    const nextAllRoles = scoreAllRoles(skillLevels);
    const nextTargetResult = getTargetRoleResult(
      nextAllRoles,
      profile.targetRole
    );

    const callReplan = async (useFallbackModel: boolean) => {
      const res = await fetch("/api/roadmap", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          targetRole: profile.targetRole,
          skillLevels: skillLevels.map((s) => ({
            name: s.name,
            verified_level: s.verified_level,
            verified: s.verified,
          })),
          gaps: (nextTargetResult?.gaps ?? []).map((g) => ({
            name: g.name,
            current: g.current,
            required: g.required,
            weight: g.weight,
          })),
          hoursPerWeek: roadmap.hoursPerWeek,
          targetWeeks: remainingUnfinished.length,
          startWeek: pendingReplanWeek + 1,
          metSkills: (nextTargetResult?.strengths ?? []).map((s) => s.name),
          completedFocuses: finishedOrEarlier.map((w) => w.focus),
          useFallbackModel,
          language,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Re-plan failed.");
      }
      return (data.weeks || []) as RoadmapWeek[];
    };

    try {
      let replannedRaw: RoadmapWeek[];
      try {
        replannedRaw = await callReplan(false);
      } catch {
        await sleep(5000);
        replannedRaw = await callReplan(true);
      }

      const replannedWeeks = replannedRaw.map((w) => ({
        ...w,
        replannedNote: `Re-planned after Week ${pendingReplanWeek}`,
      }));

      const finalWeeks = [...finishedOrEarlier, ...replannedWeeks].sort(
        (a, b) => a.week - b.week
      );
      saveRoadmap({ ...roadmap, weeks: finalWeeks });
      setPendingReplanWeek(null);
      setCelebration((prev) =>
        prev ? { ...prev, replanNotice: undefined } : null
      );
    } catch {
      setCelebration((prev) =>
        prev
          ? {
              ...prev,
              replanNotice:
                "Could not re-plan remaining weeks right now; kept your existing plan.",
            }
          : null
      );
    } finally {
      setIsReplanning(false);
    }
  }

  function handleNextQuizStep() {
    if (selectedOption === null) return;
    const updated = [...quizAnswers, selectedOption];
    setQuizAnswers(updated);

    if (quizIndex + 1 < quizQuestions.length) {
      setQuizIndex(quizIndex + 1);
      setSelectedOption(null);
      setHasSubmittedAnswer(false);
      return;
    }

    handleFinishQuiz(updated);
  }

  function handleSaveInterviewAttempt(
    weekNum: number,
    questionIdx: number,
    attempt: InterviewPracticeAttempt
  ) {
    if (!roadmap) return;
    const updatedWeeks = roadmap.weeks.map((w) => {
      if (w.week !== weekNum || !w.interviewQuestions) return w;
      const updatedQuestions = w.interviewQuestions.map((iq, idx) => {
        if (idx !== questionIdx) return iq;
        return {
          ...iq,
          attempts: [...(iq.attempts ?? []), attempt],
        };
      });
      return {
        ...w,
        interviewQuestions: updatedQuestions,
      };
    });
    saveRoadmap({ ...roadmap, weeks: updatedWeeks });
  }

  async function handleToggleInterviewPrep(week: RoadmapWeek) {
    const isCurrentlyOpen = Boolean(openInterviewWeeks[week.week]);
    if (isCurrentlyOpen) {
      setOpenInterviewWeeks((prev) => ({ ...prev, [week.week]: false }));
      return;
    }

    setOpenInterviewWeeks((prev) => ({ ...prev, [week.week]: true }));

    if (week.interviewQuestions && week.interviewQuestions.length > 0) {
      return;
    }

    if (!profile || !roadmap) return;
    setLoadingInterviewWeek(week.week);
    setInterviewErrorByWeek((prev) => {
      const next = { ...prev };
      delete next[week.week];
      return next;
    });

    try {
      const res = await fetch("/api/interview-questions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          role: profile.targetRole,
          milestone: week.milestone,
          language,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(
          data.error || "Failed to generate interview questions."
        );
      }

      const questions = (data.questions || []) as InterviewQuestion[];
      const updatedWeeks = roadmap.weeks.map((w) =>
        w.week === week.week ? { ...w, interviewQuestions: questions } : w
      );
      saveRoadmap({ ...roadmap, weeks: updatedWeeks });
    } catch (err) {
      setInterviewErrorByWeek((prev) => ({
        ...prev,
        [week.week]:
          err instanceof Error
            ? err.message
            : "Could not load interview questions.",
      }));
    } finally {
      setLoadingInterviewWeek(null);
    }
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
    roadmap?.weeks.find(
      (w) => w.milestoneStatus !== "passed" || w.tasks.some((t) => !t.done)
    )?.week ?? roadmap?.weeks[0]?.week;

  const activeQuizQuestion = quizQuestions[quizIndex];
  const quizProgress =
    quizQuestions.length > 0
      ? ((quizIndex + 1) / quizQuestions.length) * 100
      : 0;

  return (
    <div className="max-w-4xl mx-auto space-y-8 animate-fade-slide-up">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3.5">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-brand-gradient text-white shadow-sm">
            <MapIcon className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-3xl font-bold tracking-tight text-slate-900">
              Learning Roadmap
            </h2>
            <div className="flex flex-wrap items-center gap-2 mt-1 text-sm text-slate-600">
              <Badge className="rounded-full bg-brand-gradient text-white border-0">
                {profile.targetRole}
              </Badge>
              <span>·</span>
              <span className="font-semibold text-slate-900">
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
        </div>

        <div className="flex flex-col items-start sm:items-end gap-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <label className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 shadow-2xs">
              <Languages className="h-3.5 w-3.5 text-indigo-600" />
              <span className="sr-only">Guidance language</span>
              <select
                value={language}
                onChange={(e) =>
                  onLanguageChange(e.target.value as GuidanceLanguage)
                }
                className="bg-transparent text-xs font-medium text-slate-800 focus:outline-none cursor-pointer"
              >
                {GUIDANCE_LANGUAGES.map((lang) => (
                  <option key={lang} value={lang}>
                    {lang}
                  </option>
                ))}
              </select>
            </label>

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
                  Regenerate in {language}
                </>
              )}
            </Button>
          </div>
          <span className="text-xs text-slate-600">
            New guidance will be generated in {language}
          </span>
        </div>
      </div>

      {/* Reschedule Toast */}
      {rescheduleToast && (
        <div className="flex items-start justify-between gap-3 rounded-xl border border-indigo-200 bg-indigo-50 p-4 text-sm text-indigo-900">
          <div className="flex items-start gap-2.5">
            <Clock className="h-5 w-5 shrink-0 text-indigo-600 mt-0.5" />
            <p className="font-medium">{rescheduleToast}</p>
          </div>
          <button
            type="button"
            onClick={() => setRescheduleToast(null)}
            className="text-indigo-700 hover:text-indigo-900 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Remedial Toast */}
      {toastMessage && (
        <div className="flex items-start justify-between gap-3 rounded-lg border border-orange-300 bg-orange-50 p-4 text-sm text-orange-900">
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="h-5 w-5 shrink-0 text-orange-600 mt-0.5" />
            <p className="font-medium">{toastMessage}</p>
          </div>
          <button
            type="button"
            onClick={() => setToastMessage(null)}
            className="text-orange-700 hover:text-orange-900 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Celebration Card */}
      {celebration && (
        <Card className="border-emerald-300 bg-emerald-50/70 shadow-xs">
          <CardHeader className="pb-2">
            <div className="flex items-start justify-between gap-2">
              <CardTitle className="text-base flex items-center gap-2 text-emerald-900">
                <PartyPopper className="h-5 w-5 text-emerald-600" />
                Milestone passed! Readiness {celebration.oldReadiness}% →{" "}
                <span className="tabular-nums font-bold">
                  {animatedReadiness}%
                </span>
              </CardTitle>
              <button
                type="button"
                onClick={() => setCelebration(null)}
                className="text-emerald-700 hover:text-emerald-900 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <CardDescription className="text-emerald-800">
              Week {celebration.week} milestone verified and saved to your
              profile.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-2 text-sm">
            {celebration.jobReadyLabel && (
              <p className="text-sm font-medium text-emerald-800">
                {celebration.jobReadyLabel === "Benchmark met"
                  ? "Job-ready date: You meet the benchmark for this role!"
                  : `Job-ready date: ${celebration.jobReadyLabel}${
                      celebration.daysEarlier && celebration.daysEarlier > 0
                        ? `, ${celebration.daysEarlier} days earlier`
                        : ""
                    }`}
              </p>
            )}
            {celebration.levelledUp.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {celebration.levelledUp.map((s) => (
                  <Badge
                    key={s.name}
                    className="bg-emerald-600 text-white text-xs"
                  >
                    {s.name}: Level {s.from} ({LEVEL_LABELS[s.from]}) →{" "}
                    {s.to} ({LEVEL_LABELS[s.to]})
                  </Badge>
                ))}
              </div>
            )}
            {celebration.replanNotice && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-amber-200 bg-amber-50 p-2.5 text-xs text-amber-900">
                <span>{celebration.replanNotice}</span>
                {pendingReplanWeek !== null && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={isReplanning}
                    onClick={handleManualReplan}
                    className="h-7 bg-white text-xs"
                  >
                    {isReplanning ? (
                      <>
                        <Loader2 className="mr-1.5 h-3 w-3 animate-spin" />
                        Re-planning...
                      </>
                    ) : (
                      "Re-plan now"
                    )}
                  </Button>
                )}
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {!celebration && pendingReplanWeek !== null && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
          <span>
            Could not re-plan remaining weeks after Week {pendingReplanWeek};
            kept your existing plan.
          </span>
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={isReplanning}
            onClick={handleManualReplan}
            className="bg-white"
          >
            {isReplanning ? (
              <>
                <Loader2 className="mr-2 h-3.5 w-3.5 animate-spin" />
                Re-planning...
              </>
            ) : (
              "Re-plan now"
            )}
          </Button>
        </div>
      )}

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
              <p className="font-medium">Something went wrong</p>
              <p>{errorMessage}</p>
            </div>
          </div>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => setErrorMessage(null)}
          >
            Dismiss
          </Button>
        </div>
      )}

      {/* Loading State */}
      {isGenerating && (
        <AiLoadingCard
          messages={[
            "Ranking your skill gaps...",
            "Fitting tasks into your weekly hours...",
            "Planning your milestones...",
          ]}
          skeletonCount={roadmap ? 0 : 3}
        />
      )}

      {isLoadingQuizForWeek !== null && (
        <AiLoadingCard
          messages={[
            "Writing questions for your level...",
            "Checking difficulty...",
          ]}
          skeletonCount={1}
          compact
        />
      )}

      {isReplanning && (
        <AiLoadingCard
          messages={["Finding what you missed...", "Adjusting your plan..."]}
          skeletonCount={1}
          compact
        />
      )}

      {/* Vertical Timeline of Week Cards */}
      {roadmap && (
        <>
          <div className="relative space-y-4 pl-6 before:absolute before:left-2.5 before:top-3 before:bottom-3 before:w-0.5 before:bg-indigo-100">
          {roadmap.weeks.map((week) => {
            const isExpanded = Boolean(expandedWeeks[week.week]);
            const isCurrent = week.week === currentWeekNumber;
            const baseHours = getBaseWeekHours(week);
            const remedialHours = getRemedialWeekHours(week);
            const completedCount = week.tasks.filter((t) => t.done).length;
            const allTasksDone =
              week.tasks.length > 0 && completedCount === week.tasks.length;
            const canTakeQuiz =
              (week.milestoneStatus === "ready" ||
                week.milestoneStatus === "failed") &&
              allTasksDone;
            const isInterviewOpen = Boolean(openInterviewWeeks[week.week]);

            return (
              <div key={week.week} className="relative">
                {/* Timeline dot */}
                <span
                  className={`absolute -left-6 top-5 flex h-5 w-5 items-center justify-center rounded-full border-2 ${
                    week.milestoneStatus === "passed"
                      ? "border-emerald-600 bg-emerald-600 text-white"
                      : isCurrent
                        ? "border-indigo-600 bg-indigo-600 text-white"
                        : "border-indigo-200 bg-white"
                  }`}
                >
                  {week.milestoneStatus === "passed" && (
                    <CheckCircle2 className="h-3 w-3" />
                  )}
                </span>

                <Card
                  className={
                    isCurrent
                      ? "rounded-2xl border-indigo-300 ring-1 ring-indigo-100 bg-white shadow-sm transition-all duration-200 hover:shadow-md"
                      : "rounded-2xl border-slate-200 bg-white shadow-sm transition-all duration-200 hover:shadow-md"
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
                          {week.rescheduled && (
                            <Badge
                              variant="secondary"
                              className="bg-slate-100 text-slate-700 border border-slate-200 text-xs"
                            >
                              Rescheduled
                            </Badge>
                          )}
                          {week.replannedNote && (
                            <Badge
                              variant="secondary"
                              className="bg-indigo-50 text-indigo-700 border border-indigo-200 text-xs"
                            >
                              {week.replannedNote}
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
                            {baseHours} / {roadmap.hoursPerWeek} hrs
                            {remedialHours > 0
                              ? ` + ${remedialHours} hrs remedial`
                              : ""}
                          </Badge>
                          {week.scaledDown && (
                            <Badge
                              variant="secondary"
                              className="bg-amber-50 text-amber-800 border border-amber-200 text-xs"
                            >
                              Scaled to fit
                            </Badge>
                          )}
                          {week.milestoneStatus === "passed" && (
                            <Badge className="bg-emerald-600 text-white text-xs">
                              Passed ({week.quizScore ?? 0}/3)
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
                                : task.remedial
                                  ? "border-orange-200 bg-orange-50/30 hover:bg-orange-50/60"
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
                                <div className="flex items-center gap-2 flex-wrap">
                                  <span
                                    className={`text-sm font-medium ${
                                      task.done
                                        ? "line-through text-muted-foreground"
                                        : "text-foreground"
                                    }`}
                                  >
                                    {task.title}
                                  </span>
                                  {task.remedial && (
                                    <Badge className="bg-orange-100 text-orange-800 border border-orange-200 text-xs">
                                      Remedial
                                    </Badge>
                                  )}
                                </div>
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
                          <div className="flex items-center gap-2 flex-wrap">
                            <Sparkles className="h-4 w-4 text-indigo-600" />
                            <span className="text-xs font-semibold uppercase tracking-wide text-indigo-700">
                              Week {week.week} Milestone
                            </span>
                            {week.milestoneStatus === "passed" && (
                              <Badge className="bg-emerald-600 text-white text-xs">
                                Passed ({week.quizScore ?? 0}/3)
                              </Badge>
                            )}
                            {week.milestoneStatus === "ready" && (
                              <Badge className="bg-indigo-600 text-white text-xs">
                                Ready for quiz
                              </Badge>
                            )}
                            {week.milestoneStatus === "failed" && (
                              <Badge className="bg-orange-100 text-orange-800 border border-orange-200 text-xs">
                                Retry needed (attempts: {week.attempts})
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
                          {week.milestoneStatus === "failed" && !allTasksDone && (
                            <p className="text-xs text-orange-700">
                              Tick the remedial tasks above to unlock your quiz
                              retry.
                            </p>
                          )}
                        </div>

                        {week.milestoneStatus !== "passed" && (
                          <div className="flex flex-wrap items-center gap-2 shrink-0">
                            {isCurrent &&
                              (confirmingMissedWeek === week.week ? (
                                <div className="flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs">
                                  <span className="text-slate-700 font-medium">
                                    Shift +1 week?
                                  </span>
                                  <Button
                                    type="button"
                                    size="sm"
                                    onClick={() => handleMissWeek(week.week)}
                                    className="h-6 px-2 text-xs bg-indigo-600 hover:bg-indigo-700 text-white"
                                  >
                                    Confirm
                                  </Button>
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant="outline"
                                    onClick={() =>
                                      setConfirmingMissedWeek(null)
                                    }
                                    className="h-6 px-2 text-xs"
                                  >
                                    Cancel
                                  </Button>
                                </div>
                              ) : (
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="outline"
                                  onClick={() =>
                                    setConfirmingMissedWeek(week.week)
                                  }
                                  className="text-xs text-slate-700 bg-white"
                                >
                                  I missed this week
                                </Button>
                              ))}

                            <Button
                              type="button"
                              size="sm"
                              disabled={
                                !canTakeQuiz ||
                                isLoadingQuizForWeek === week.week
                              }
                              onClick={() => handleStartMilestoneQuiz(week)}
                              className="bg-brand-gradient text-white border-0 shadow-sm shrink-0"
                            >
                              {isLoadingQuizForWeek === week.week ? (
                                <>
                                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                                  Loading quiz...
                                </>
                              ) : (
                                "Take milestone quiz"
                              )}
                            </Button>
                          </div>
                        )}
                      </div>

                      {/* Interview Prep Collapsible */}
                      <div className="rounded-lg border border-border bg-slate-50/60">
                        <button
                          type="button"
                          onClick={() => handleToggleInterviewPrep(week)}
                          className="w-full flex items-center justify-between px-3.5 py-2.5 text-sm font-medium text-foreground hover:bg-slate-100/70 rounded-lg cursor-pointer"
                        >
                          <span className="flex items-center gap-2">
                            <MessageSquare className="h-4 w-4 text-indigo-600" />
                            Interview questions
                          </span>
                          {isInterviewOpen ? (
                            <ChevronDown className="h-4 w-4 text-muted-foreground" />
                          ) : (
                            <ChevronRight className="h-4 w-4 text-muted-foreground" />
                          )}
                        </button>

                        {isInterviewOpen && (
                          <div className="px-3.5 pb-3.5 pt-1 space-y-3 border-t border-border">
                            {loadingInterviewWeek === week.week && (
                              <div className="flex items-center gap-2 py-3 text-sm text-muted-foreground">
                                <Loader2 className="h-4 w-4 animate-spin text-indigo-600" />
                                Generating interview questions...
                              </div>
                            )}

                            {interviewErrorByWeek[week.week] && (
                              <p className="text-xs text-red-700 py-2">
                                {interviewErrorByWeek[week.week]}
                              </p>
                            )}

                            {week.interviewQuestions &&
                              week.interviewQuestions.map((iq, qIdx) => {
                                const ansKey = `${week.week}-${qIdx}`;
                                const isShown = Boolean(
                                  shownAnswerKeys[ansKey]
                                );
                                return (
                                  <div
                                    key={qIdx}
                                    className="rounded-md border border-border bg-white p-3 space-y-2"
                                  >
                                    <div className="flex items-center gap-2 flex-wrap">
                                      <Badge
                                        variant={
                                          iq.type === "technical"
                                            ? "default"
                                            : "secondary"
                                        }
                                        className={
                                          iq.type === "technical"
                                            ? "bg-indigo-600 text-white text-xs capitalize"
                                            : "bg-slate-200 text-slate-800 text-xs capitalize"
                                        }
                                      >
                                        {iq.type}
                                      </Badge>
                                      <Badge
                                        variant="outline"
                                        className="text-xs"
                                      >
                                        {iq.topic}
                                      </Badge>
                                    </div>
                                    <p className="text-sm font-medium text-foreground">
                                      {iq.question}
                                    </p>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setShownAnswerKeys((prev) => ({
                                          ...prev,
                                          [ansKey]: !prev[ansKey],
                                        }))
                                      }
                                      className="text-xs font-medium text-indigo-600 hover:text-indigo-800 cursor-pointer"
                                    >
                                      {isShown
                                        ? "Hide what a good answer covers"
                                        : "Show what a good answer covers"}
                                    </button>
                                    {isShown && (
                                      <p className="text-xs text-slate-600 rounded bg-indigo-50/50 border border-indigo-100 p-2.5">
                                        {iq.what_a_good_answer_covers}
                                      </p>
                                    )}
                                    <InterviewPracticeBox
                                      question={iq}
                                      language={language}
                                      onSaveAttempt={(attempt) =>
                                        handleSaveInterviewAttempt(
                                          week.week,
                                          qIdx,
                                          attempt
                                        )
                                      }
                                    />
                                  </div>
                                );
                              })}
                          </div>
                        )}
                      </div>
                    </CardContent>
                  )}
                </Card>
              </div>
            );
          })}
          </div>

          <Card className="rounded-2xl border-indigo-200 bg-indigo-50/40 shadow-sm transition-all duration-200 hover:shadow-md">
            <CardContent className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 py-5">
              <div>
                <p className="text-sm font-semibold text-foreground">
                  Next: pick a portfolio project that closes your gaps
                </p>
                <p className="text-xs text-slate-600 mt-0.5">
                  Generate a scoped PRD with database tables, API endpoints, and
                  build milestones.
                </p>
              </div>
              <Button
                type="button"
                onClick={onGoToProjects}
                className="bg-brand-gradient text-white border-0 shadow-sm shrink-0"
              >
                Go to Projects
                <ArrowRight className="ml-2 h-4 w-4" />
              </Button>
            </CardContent>
          </Card>
        </>
      )}

      {/* Milestone Quiz Dialog */}
      {quizWeek && activeQuizQuestion && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <Card className="w-full max-w-xl bg-white shadow-lg border-border">
            <CardHeader className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Badge className="bg-indigo-600 text-white">
                    Week {quizWeek.week} Quiz
                  </Badge>
                  <Badge variant="outline">{activeQuizQuestion.concept}</Badge>
                </div>
                <div className="flex items-center gap-3">
                  <span className="text-xs font-medium text-muted-foreground">
                    Question {quizIndex + 1} of {quizQuestions.length}
                  </span>
                  <button
                    type="button"
                    disabled={isGradingQuiz}
                    onClick={() => setQuizWeek(null)}
                    className="text-muted-foreground hover:text-foreground cursor-pointer"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              </div>
              <Progress value={quizProgress} className="w-full" />
              <CardTitle className="text-base leading-snug pt-1">
                {activeQuizQuestion.question}
              </CardTitle>
            </CardHeader>

            <CardContent className="space-y-2.5">
              {quizError && (
                <div className="rounded-md border border-red-200 bg-red-50 p-3 text-xs text-red-800">
                  {quizError}
                </div>
              )}

              {activeQuizQuestion.options.map((option, idx) => {
                const isSelected = selectedOption === idx;
                const isCorrect = idx === activeQuizQuestion.answer_index;

                let style =
                  "border-border hover:border-indigo-300 hover:bg-indigo-50/40";
                if (hasSubmittedAnswer) {
                  if (isCorrect) {
                    style =
                      "border-emerald-500 bg-emerald-50 text-emerald-900";
                  } else if (isSelected && !isCorrect) {
                    style = "border-red-400 bg-red-50 text-red-900";
                  } else {
                    style = "border-border opacity-60";
                  }
                } else if (isSelected) {
                  style =
                    "border-indigo-600 bg-indigo-50 text-indigo-950 ring-1 ring-indigo-600";
                }

                return (
                  <button
                    key={idx}
                    type="button"
                    disabled={hasSubmittedAnswer || isGradingQuiz}
                    onClick={() => setSelectedOption(idx)}
                    className={`w-full text-left rounded-lg border p-3 text-sm transition-colors cursor-pointer disabled:cursor-default ${style}`}
                  >
                    <span className="font-semibold mr-2">
                      {String.fromCharCode(65 + idx)}.
                    </span>
                    {option}
                  </button>
                );
              })}

              {isGradingQuiz && (
                <AiLoadingCard
                  messages={[
                    "Finding what you missed...",
                    "Adjusting your plan...",
                  ]}
                  skeletonCount={0}
                  compact
                />
              )}

              {hasSubmittedAnswer && (
                <div
                  className={`mt-3 rounded-lg border p-3 text-sm ${
                    selectedOption === activeQuizQuestion.answer_index
                      ? "border-emerald-200 bg-emerald-50 text-emerald-900"
                      : "border-amber-200 bg-amber-50 text-amber-900"
                  }`}
                >
                  <p className="font-medium mb-1">
                    {selectedOption === activeQuizQuestion.answer_index
                      ? "Correct!"
                      : "Not quite."}
                  </p>
                  <p className="text-xs">{activeQuizQuestion.explanation}</p>
                </div>
              )}
            </CardContent>

            <CardFooter className="flex justify-end border-t border-border pt-4">
              {!hasSubmittedAnswer ? (
                <Button
                  type="button"
                  disabled={selectedOption === null}
                  onClick={() => setHasSubmittedAnswer(true)}
                  className="bg-indigo-600 hover:bg-indigo-700 text-white"
                >
                  Submit Answer
                </Button>
              ) : (
                <Button
                  type="button"
                  disabled={isGradingQuiz}
                  onClick={handleNextQuizStep}
                  className="bg-indigo-600 hover:bg-indigo-700 text-white"
                >
                  {isGradingQuiz ? (
                    <>
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                      Saving & Updating Plan...
                    </>
                  ) : quizIndex + 1 < quizQuestions.length ? (
                    <>
                      Next Question
                      <ArrowRight className="ml-2 h-4 w-4" />
                    </>
                  ) : (
                    <>
                      Finish Quiz
                      <ArrowRight className="ml-2 h-4 w-4" />
                    </>
                  )}
                </Button>
              )}
            </CardFooter>
          </Card>
        </div>
      )}
    </div>
  );
}
