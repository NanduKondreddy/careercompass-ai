"use client";

import { useState, useEffect, useMemo } from "react";
import {
  Radar,
  AlertCircle,
  CheckCircle2,
  Trash2,
  Clock,
  Sparkles,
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
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { AiLoadingCard } from "@/components/AiLoadingCard";
import { LEVEL_LABELS } from "@/lib/benchmarks";
import { scoreJobMatch } from "@/lib/scoring";
import type {
  ExtractedJobSkill,
  SavedJobCheck,
  SkillLevelRecord,
  StoredRoadmap,
} from "@/types/career";

export const STORAGE_JOB_CHECKS_KEY = "careercompass_job_checks";
const MAX_JOB_CHARS = 6000;

interface JobReadinessRadarProps {
  skillLevels: SkillLevelRecord[];
  hoursPerWeek: number;
  roadmap: StoredRoadmap | null;
}

export function JobReadinessRadar({
  skillLevels,
  hoursPerWeek,
  roadmap,
}: JobReadinessRadarProps) {
  const [jobText, setJobText] = useState("");
  const [savedChecks, setSavedChecks] = useState<SavedJobCheck[]>([]);
  const [selectedJobId, setSelectedJobId] = useState<string | null>(null);
  const [isChecking, setIsChecking] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    queueMicrotask(() => {
      if (cancelled) return;
      try {
        const raw = localStorage.getItem(STORAGE_JOB_CHECKS_KEY);
        if (raw) {
          const parsed = JSON.parse(raw) as SavedJobCheck[];
          if (Array.isArray(parsed) && parsed.length > 0) {
            setSavedChecks(parsed.slice(0, 3));
            setSelectedJobId(parsed[0].id);
          }
        }
      } catch {
        // Ignore malformed localStorage entries
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const scoredChecks = useMemo(() => {
    return savedChecks.map((check) => ({
      check,
      score: scoreJobMatch(check.skills, skillLevels, hoursPerWeek, roadmap),
    }));
  }, [savedChecks, skillLevels, hoursPerWeek, roadmap]);

  const rankedChecks = useMemo(() => {
    return [...scoredChecks].sort((a, b) => {
      if (b.score.matchPct !== a.score.matchPct) {
        return b.score.matchPct - a.score.matchPct;
      }
      return a.score.weeksAway - b.score.weeksAway;
    });
  }, [scoredChecks]);

  const activeItem =
    scoredChecks.find((item) => item.check.id === selectedJobId) ??
    rankedChecks[0] ??
    null;

  async function handleCheckJob(e: React.FormEvent) {
    e.preventDefault();
    setErrorMessage(null);

    const trimmed = jobText.trim();
    if (!trimmed) {
      setErrorMessage("Please paste a job description first.");
      return;
    }

    if (trimmed.length > MAX_JOB_CHARS) {
      setErrorMessage(
        `Your job description is ${trimmed.length} characters. Please keep it under ${MAX_JOB_CHARS} characters.`
      );
      return;
    }

    setIsChecking(true);
    try {
      const res = await fetch("/api/job-match", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ jobDescription: trimmed }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Could not analyze this job post.");
      }

      const newCheck: SavedJobCheck = {
        id: `job-${Date.now()}`,
        job_title: data.job_title as string,
        skills: (data.skills || []) as ExtractedJobSkill[],
        createdAt: new Date().toISOString(),
      };

      const nextChecks = [newCheck, ...savedChecks].slice(0, 3);
      localStorage.setItem(STORAGE_JOB_CHECKS_KEY, JSON.stringify(nextChecks));
      setSavedChecks(nextChecks);
      setSelectedJobId(newCheck.id);
      setJobText("");
    } catch (err) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : "Something went wrong while checking the job post."
      );
    } finally {
      setIsChecking(false);
    }
  }

  function handleRemoveCheck(id: string) {
    const next = savedChecks.filter((c) => c.id !== id);
    localStorage.setItem(STORAGE_JOB_CHECKS_KEY, JSON.stringify(next));
    setSavedChecks(next);
    if (selectedJobId === id) {
      setSelectedJobId(next[0]?.id ?? null);
    }
  }

  const isTooLong = jobText.trim().length > MAX_JOB_CHARS;

  return (
    <section className="space-y-4">
      <div className="flex items-center gap-2">
        <Radar className="h-5 w-5 text-indigo-600" />
        <h3 className="text-xl font-semibold text-slate-900">
          Job Readiness Radar: check a real job
        </h3>
      </div>

      <Card className="rounded-2xl border-slate-200 bg-white shadow-sm transition-all duration-200 hover:shadow-md">
        <form onSubmit={handleCheckJob}>
          <CardContent className="pt-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <Label htmlFor="job-description">Paste a job description</Label>
              <span
                className={`text-xs ${
                  isTooLong ? "text-red-600 font-medium" : "text-slate-600"
                }`}
              >
                {jobText.trim().length} / {MAX_JOB_CHARS}
              </span>
            </div>
            <Textarea
              id="job-description"
              rows={4}
              placeholder="Paste a real job posting here to see how ready you are and how your roadmap covers the gaps..."
              value={jobText}
              onChange={(e) => {
                setJobText(e.target.value);
                if (errorMessage) setErrorMessage(null);
              }}
            />
            {isTooLong && (
              <p className="text-xs text-red-600">
                Job description exceeds {MAX_JOB_CHARS} characters. Please trim
                it down before checking.
              </p>
            )}
            {errorMessage && (
              <div className="flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-800">
                <AlertCircle className="h-4 w-4 shrink-0 text-red-600 mt-0.5" />
                <span>{errorMessage}</span>
              </div>
            )}
            <div className="flex justify-end">
              <Button
                type="submit"
                disabled={isChecking || isTooLong}
                className="bg-brand-gradient text-white border-0 shadow-sm"
              >
                Check my readiness
              </Button>
            </div>
          </CardContent>
        </form>
      </Card>

      {isChecking && (
        <AiLoadingCard
          messages={[
            "Reading the job post...",
            "Extracting required skills...",
            "Comparing with your verified skills and roadmap...",
          ]}
          skeletonCount={2}
          compact
        />
      )}

      {/* Your jobs comparison list */}
      {rankedChecks.length > 0 && (
        <Card className="rounded-2xl border-slate-200 bg-white shadow-sm transition-all duration-200 hover:shadow-md">
          <CardHeader className="pb-3">
            <CardTitle className="text-base">
              Your jobs ({rankedChecks.length}/3)
            </CardTitle>
            <CardDescription>
              Ranked by readiness % and weeks away. Click a job to view its
              breakdown.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-2">
            {rankedChecks.map(({ check, score }, idx) => {
              const isSelected = activeItem?.check.id === check.id;
              return (
                <div
                  key={check.id}
                  role="button"
                  tabIndex={0}
                  onClick={() => setSelectedJobId(check.id)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      setSelectedJobId(check.id);
                    }
                  }}
                  className={`flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-lg border p-3 transition-colors cursor-pointer ${
                    isSelected
                      ? "border-indigo-600 bg-indigo-50/40 ring-1 ring-indigo-600"
                      : "border-border hover:bg-slate-50"
                  }`}
                >
                  <div className="flex items-center gap-2 flex-wrap min-w-0">
                    <span className="font-medium text-sm text-foreground truncate">
                      {check.job_title}
                    </span>
                    {idx === 0 && (
                      <Badge className="bg-emerald-600 text-white text-xs">
                        <Sparkles className="mr-1 h-3 w-3" />
                        Apply first
                      </Badge>
                    )}
                  </div>

                  <div className="flex items-center gap-3 shrink-0">
                    <Badge className="bg-indigo-50 text-indigo-700 border border-indigo-200 text-xs">
                      {score.matchPct}% ready
                    </Badge>
                    <span className="text-xs text-slate-600 flex items-center gap-1">
                      <Clock className="h-3.5 w-3.5" />
                      {score.weeksAway === 0
                        ? "Ready now"
                        : `${score.weeksAway} weeks away`}
                    </span>
                    <button
                      type="button"
                      aria-label={`Remove ${check.job_title}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        handleRemoveCheck(check.id);
                      }}
                      className="p-1 rounded text-slate-500 hover:text-red-600 hover:bg-red-50 cursor-pointer"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </CardContent>
        </Card>
      )}

      {/* Selected Job Result Card */}
      {activeItem && (
        <Card className="rounded-2xl border-indigo-200 bg-white shadow-sm transition-all duration-200 hover:shadow-md">
          <CardHeader className="border-b border-border pb-4">
            <CardDescription className="text-xs uppercase tracking-wide font-semibold text-indigo-700">
              {activeItem.check.job_title}
            </CardDescription>
            <CardTitle className="text-2xl font-bold text-foreground">
              You are{" "}
              <span className="text-brand-gradient">
                {activeItem.score.matchPct}%
              </span>{" "}
              ready for this job
            </CardTitle>
            <p className="text-sm text-slate-600">
              {activeItem.score.weeksAway === 0
                ? "You meet the benchmark requirements at your current pace."
                : `About ${activeItem.score.weeksAway} week${activeItem.score.weeksAway === 1 ? "" : "s"} away at your pace (${hoursPerWeek} hrs/week)`}
            </p>
          </CardHeader>

          <CardContent className="pt-5 space-y-5">
            {/* You have */}
            <div className="space-y-2">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-700">
                You have ({activeItem.score.youHave.length})
              </p>
              {activeItem.score.youHave.length === 0 ? (
                <p className="text-xs text-slate-600">
                  No required benchmark skills met yet for this posting.
                </p>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {activeItem.score.youHave.map((s) => (
                    <Badge
                      key={s.name}
                      className="bg-emerald-50 text-emerald-800 border border-emerald-200 text-xs"
                    >
                      <CheckCircle2 className="mr-1 h-3 w-3 text-emerald-600" />
                      {s.name} (Lvl {s.current}/{s.required})
                    </Badge>
                  ))}
                </div>
              )}
            </div>

            {/* Not in our benchmarks yet */}
            {activeItem.score.notInBenchmarks.length > 0 && (
              <div className="space-y-2">
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-700">
                  Not in our benchmarks yet (not scored)
                </p>
                <div className="flex flex-wrap gap-2">
                  {activeItem.score.notInBenchmarks.map((name) => (
                    <Badge
                      key={name}
                      variant="secondary"
                      className="bg-slate-100 text-slate-700 border border-slate-200 text-xs"
                    >
                      {name}
                    </Badge>
                  ))}
                </div>
              </div>
            )}

            {/* Missing */}
            <div className="space-y-2.5">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-700">
                Missing ({activeItem.score.missing.length})
              </p>
              {activeItem.score.missing.length === 0 ? (
                <p className="text-sm text-emerald-700">
                  No missing benchmark skills for this job!
                </p>
              ) : (
                <div className="space-y-2">
                  {activeItem.score.missing.map((m) => (
                    <div
                      key={m.name}
                      className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-lg border border-border p-3"
                    >
                      <div className="space-y-0.5">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-medium text-sm text-foreground">
                            {m.name}
                          </span>
                          {m.must_have && (
                            <Badge
                              variant="outline"
                              className="text-[11px] border-indigo-200 text-indigo-700"
                            >
                              Must-have
                            </Badge>
                          )}
                        </div>
                        <p className="text-xs text-slate-600">
                          Your level: {m.current} ({LEVEL_LABELS[m.current]}) ·
                          Required: {m.required} ({LEVEL_LABELS[m.required]})
                        </p>
                      </div>

                      <Badge
                        variant="secondary"
                        className={
                          m.roadmapStatus === "unfinished"
                            ? "bg-emerald-50 text-emerald-800 border border-emerald-200 text-xs w-fit"
                            : m.roadmapStatus === "finished"
                              ? "bg-blue-50 text-blue-800 border border-blue-200 text-xs w-fit"
                              : "bg-orange-50 text-orange-800 border border-orange-200 text-xs w-fit"
                        }
                      >
                        {m.roadmapLabel}
                      </Badge>
                    </div>
                  ))}
                  <p className="text-xs font-medium text-slate-700 pt-1">
                    Your current roadmap covers{" "}
                    {activeItem.score.coveredMissingCount} of{" "}
                    {activeItem.score.missing.length} missing skills.
                  </p>
                </div>
              )}
            </div>
          </CardContent>
        </Card>
      )}
    </section>
  );
}
