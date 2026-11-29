"use client";

import { useState, useEffect, useMemo, useCallback } from "react";
import {
  Loader2,
  AlertCircle,
  Sparkles,
  RefreshCw,
  Clock,
  Target,
  FileText,
  ArrowLeft,
  Copy,
  Check,
  Database,
  Globe,
  AlertTriangle,
  ListChecks,
  Award,
  FolderGit2,
  GitBranch,
  ShieldCheck,
  CheckCircle2,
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
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { AiLoadingCard } from "@/components/AiLoadingCard";
import {
  STORAGE_PROFILE_KEY,
  STORAGE_SKILLS_KEY,
} from "@/components/OnboardingFlow";
import { STORAGE_READINESS_HISTORY_KEY } from "@/components/CareerMatchView";
import { STORAGE_ROADMAP_KEY } from "@/components/RoadmapView";
import { benchmarks } from "@/lib/benchmarks";
import {
  scoreAllRoles,
  getTargetRoleResult,
  calculateJobReadyEstimate,
  getUntickedRemedialHours,
} from "@/lib/scoring";
import type { GuidanceLanguage } from "@/lib/language";
import type {
  ProjectIdea,
  ProjectPrd,
  ProjectProofResult,
  ReadinessHistoryEntry,
  SkillLevelRecord,
  StoredProjectsData,
  StoredRoadmap,
  UserProfile,
} from "@/types/career";

export const STORAGE_PROJECTS_KEY = "careercompass_projects";

interface ProjectsViewProps {
  language: GuidanceLanguage;
  onGoToCareerMatch: () => void;
  onProgressChange?: () => void;
}

function getMethodBadgeClass(method: string): string {
  const upper = method.trim().toUpperCase();
  if (upper === "GET") {
    return "bg-emerald-50 text-emerald-700 border-emerald-200";
  }
  if (upper === "POST") {
    return "bg-indigo-50 text-indigo-700 border-indigo-200";
  }
  if (upper === "PUT" || upper === "PATCH") {
    return "bg-amber-50 text-amber-800 border-amber-200";
  }
  if (upper === "DELETE") {
    return "bg-red-50 text-red-700 border-red-200";
  }
  return "bg-slate-100 text-slate-700 border-slate-200";
}

function formatPrdAsMarkdown(project: ProjectIdea, prd: ProjectPrd): string {
  const lines: string[] = [];
  lines.push(`# ${project.title}`);
  lines.push("");
  lines.push(
    `**Difficulty:** ${project.difficulty} | **Estimated Time:** ${project.estimated_hours} hours`
  );
  lines.push("");
  lines.push(`## Summary`);
  lines.push(prd.summary);
  lines.push("");
  lines.push(`## User Stories`);
  prd.user_stories.forEach((story, idx) => {
    lines.push(`${idx + 1}. ${story}`);
  });
  lines.push("");
  lines.push(`## Database Schema`);
  prd.db_schema.forEach((table) => {
    lines.push(`### \`${table.table}\``);
    lines.push(`| Column | Type | Note |`);
    lines.push(`| --- | --- | --- |`);
    table.columns.forEach((col) => {
      lines.push(`| \`${col.name}\` | \`${col.type}\` | ${col.note || "-"} |`);
    });
    lines.push("");
  });
  lines.push(`## API Endpoints`);
  lines.push(`| Method | Path | Purpose |`);
  lines.push(`| --- | --- | --- |`);
  prd.api_endpoints.forEach((ep) => {
    lines.push(
      `| **${ep.method.toUpperCase()}** | \`${ep.path}\` | ${ep.purpose} |`
    );
  });
  lines.push("");
  lines.push(`## Edge Cases`);
  prd.edge_cases.forEach((ec) => {
    lines.push(`- ${ec}`);
  });
  lines.push("");
  lines.push(`## Build Milestones`);
  prd.milestones.forEach((m, idx) => {
    const checked = prd.milestoneDone?.[idx] ? "x" : " ";
    lines.push(`- [${checked}] ${m}`);
  });
  lines.push("");
  lines.push(`## Skills Proven`);
  lines.push(prd.skills_proven.map((s) => `- ${s}`).join("\n"));

  return lines.join("\n");
}

export function ProjectsView({
  language,
  onGoToCareerMatch,
  onProgressChange,
}: ProjectsViewProps) {
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [skillLevels, setSkillLevels] = useState<SkillLevelRecord[]>([]);
  const [projectsData, setProjectsData] = useState<StoredProjectsData | null>(
    null
  );
  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(
    null
  );
  const [isLoadingIdeas, setIsLoadingIdeas] = useState(false);
  const [generatingPrdForId, setGeneratingPrdForId] = useState<string | null>(
    null
  );
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [hydrated, setHydrated] = useState(false);
  const [repoUrlInput, setRepoUrlInput] = useState("");
  const [isVerifyingProof, setIsVerifyingProof] = useState(false);
  const [proofError, setProofError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    queueMicrotask(() => {
      if (cancelled) return;
      try {
        const rawProfile = localStorage.getItem(STORAGE_PROFILE_KEY);
        const rawSkills = localStorage.getItem(STORAGE_SKILLS_KEY);
        const rawProjects = localStorage.getItem(STORAGE_PROJECTS_KEY);

        const parsedProfile = rawProfile
          ? (JSON.parse(rawProfile) as UserProfile)
          : null;
        const parsedSkills = rawSkills
          ? (JSON.parse(rawSkills) as SkillLevelRecord[])
          : [];
        const parsedProjects = rawProjects
          ? (JSON.parse(rawProjects) as StoredProjectsData)
          : null;

        if (parsedProfile) setProfile(parsedProfile);
        if (Array.isArray(parsedSkills)) setSkillLevels(parsedSkills);
        if (
          parsedProjects &&
          parsedProfile &&
          parsedProjects.role === parsedProfile.targetRole
        ) {
          setProjectsData(parsedProjects);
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

  const gapSkillSet = useMemo(() => {
    return new Set(
      (roleResult?.gaps ?? []).map((g) => g.name.trim().toLowerCase())
    );
  }, [roleResult]);

  const fetchProjectIdeas = useCallback(
    async (activeProfile: UserProfile) => {
      if (!activeProfile.targetRole || activeProfile.targetRole === "Not sure") {
        return;
      }

      const all = scoreAllRoles(skillLevels);
      const target = getTargetRoleResult(all, activeProfile.targetRole);

      setIsLoadingIdeas(true);
      setErrorMessage(null);
      setSelectedProjectId(null);

      try {
        const res = await fetch("/api/project-ideas", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            targetRole: activeProfile.targetRole,
            experienceLevel: activeProfile.experienceLevel,
            topGaps: (target?.gaps ?? []).slice(0, 4).map((g) => ({
              name: g.name,
              current: g.current,
              required: g.required,
            })),
            language,
          }),
        });

        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error || "Failed to generate project ideas.");
        }

        const nextData: StoredProjectsData = {
          role: activeProfile.targetRole,
          projects: (data.projects || []) as ProjectIdea[],
          prds: {},
        };

        localStorage.setItem(STORAGE_PROJECTS_KEY, JSON.stringify(nextData));
        setProjectsData(nextData);
      } catch (err) {
        setErrorMessage(
          err instanceof Error
            ? err.message
            : "Could not generate project ideas. Please try again."
        );
      } finally {
        setIsLoadingIdeas(false);
      }
    },
    [skillLevels, language]
  );

  useEffect(() => {
    if (!hydrated || !profile) return;
    if (!profile.targetRole || profile.targetRole === "Not sure") return;
    if (projectsData || isLoadingIdeas || errorMessage) return;

    let cancelled = false;
    queueMicrotask(() => {
      if (!cancelled) {
        fetchProjectIdeas(profile);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [
    hydrated,
    profile,
    projectsData,
    isLoadingIdeas,
    errorMessage,
    fetchProjectIdeas,
  ]);

  async function handleGenerateOrViewPrd(project: ProjectIdea) {
    if (!profile || !projectsData) return;

    if (projectsData.prds[project.id]) {
      setSelectedProjectId(project.id);
      return;
    }

    setGeneratingPrdForId(project.id);
    setErrorMessage(null);

    try {
      const res = await fetch("/api/prd", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: project.title,
          problem: project.problem,
          estimatedHours: project.estimated_hours,
          experienceLevel: profile.experienceLevel,
          targetRole: profile.targetRole,
          language,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to generate PRD.");
      }

      const nextData: StoredProjectsData = {
        ...projectsData,
        prds: {
          ...projectsData.prds,
          [project.id]: data as ProjectPrd,
        },
      };

      localStorage.setItem(STORAGE_PROJECTS_KEY, JSON.stringify(nextData));
      setProjectsData(nextData);
      setSelectedProjectId(project.id);
      onProgressChange?.();
    } catch (err) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : "Could not generate PRD. Please try again."
      );
    } finally {
      setGeneratingPrdForId(null);
    }
  }

  function handleToggleMilestone(projectId: string, milestoneIdx: number) {
    if (!projectsData) return;
    const prd = projectsData.prds[projectId];
    if (!prd) return;

    const currentFlags =
      prd.milestoneDone && prd.milestoneDone.length === prd.milestones.length
        ? prd.milestoneDone
        : prd.milestones.map(() => false);

    const updatedFlags = currentFlags.map((val, idx) =>
      idx === milestoneIdx ? !val : val
    );

    const nextData: StoredProjectsData = {
      ...projectsData,
      prds: {
        ...projectsData.prds,
        [projectId]: {
          ...prd,
          milestoneDone: updatedFlags,
        },
      },
    };

    localStorage.setItem(STORAGE_PROJECTS_KEY, JSON.stringify(nextData));
    setProjectsData(nextData);
  }

  async function handleCopyMarkdown(project: ProjectIdea, prd: ProjectPrd) {
    try {
      const md = formatPrdAsMarkdown(project, prd);
      await navigator.clipboard.writeText(md);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setErrorMessage("Could not copy to clipboard. Please copy manually.");
    }
  }

  async function handleVerifyProject(
    e: React.FormEvent,
    project: ProjectIdea,
    prd: ProjectPrd
  ) {
    e.preventDefault();
    if (!profile || !projectsData) return;
    setProofError(null);

    const trimmedUrl = repoUrlInput.trim();
    if (!trimmedUrl) {
      setProofError("Please paste your GitHub repository URL.");
      return;
    }

    setIsVerifyingProof(true);
    try {
      const res = await fetch("/api/project-proof", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          repoUrl: trimmedUrl,
          prd: {
            summary: prd.summary,
            milestones: prd.milestones,
            api_endpoints: prd.api_endpoints,
            db_schema: prd.db_schema.map((t) => ({ table: t.table })),
            skills_proven: prd.skills_proven,
          },
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to verify repository.");
      }

      const repoKey = (data.repoKey as string).toLowerCase();
      const provenSkills = (
        data.skills as ProjectProofResult["skills"]
      ).filter((s) => s.proven);

      // Level up target role benchmark skills at most once per repo+skill
      const roleBenchmark = benchmarks.roles.find(
        (r) => r.role.toLowerCase() === profile.targetRole.toLowerCase()
      );
      const requiredBySkill = new Map<string, { name: string; req: number }>();
      if (roleBenchmark) {
        for (const s of roleBenchmark.skills) {
          requiredBySkill.set(s.name.toLowerCase(), {
            name: s.name,
            req: s.required,
          });
        }
      }

      const existingRepoSkillsMap = projectsData.verifiedRepoSkills ?? {};
      const alreadyVerifiedForRepo = new Set(
        (existingRepoSkillsMap[repoKey] ?? []).map((s) => s.toLowerCase())
      );

      let remedialHours = 0;
      try {
        const rawRoadmap = localStorage.getItem(STORAGE_ROADMAP_KEY);
        if (rawRoadmap) {
          remedialHours = getUntickedRemedialHours(
            JSON.parse(rawRoadmap) as StoredRoadmap
          );
        }
      } catch {
        // Ignore roadmap parse error
      }

      const oldAll = scoreAllRoles(skillLevels);
      const oldTarget = getTargetRoleResult(oldAll, profile.targetRole);
      const oldReadiness = oldTarget?.matchPct ?? 0;
      const oldEstimate = calculateJobReadyEstimate(
        oldTarget?.gaps ?? [],
        profile.hoursPerWeek,
        remedialHours
      );

      const updatedSkills = [...skillLevels];
      const newlyLevelledUp: string[] = [];

      for (const ps of provenSkills) {
        const key = ps.skill.trim().toLowerCase();
        const benchmarkInfo = requiredBySkill.get(key);
        if (!benchmarkInfo) continue;
        if (alreadyVerifiedForRepo.has(key)) continue;

        alreadyVerifiedForRepo.add(key);

        const existingIdx = updatedSkills.findIndex(
          (s) => s.name.trim().toLowerCase() === key
        );
        if (existingIdx >= 0) {
          const existing = updatedSkills[existingIdx];
          const from = existing.verified_level;
          const to = Math.min(benchmarkInfo.req, from + 1);
          const nextSources = Array.from(
            new Set([...existing.sources, "project proof" as const])
          );
          updatedSkills[existingIdx] = {
            ...existing,
            verified_level: to,
            verified: true,
            statusLabel: "Verified",
            sources: nextSources,
          };
          if (to > from) {
            newlyLevelledUp.push(benchmarkInfo.name);
          }
        } else {
          const to = Math.min(benchmarkInfo.req, 1);
          updatedSkills.push({
            name: benchmarkInfo.name,
            claimed_level: to,
            verified_level: to,
            sources: ["project proof"],
            evidence: `Proven by repository ${repoKey}`,
            verified: true,
            statusLabel: "Verified",
          });
          newlyLevelledUp.push(benchmarkInfo.name);
        }
      }

      let readinessDelta: ProjectProofResult["readinessDelta"];

      if (newlyLevelledUp.length > 0) {
        localStorage.setItem(STORAGE_SKILLS_KEY, JSON.stringify(updatedSkills));
        setSkillLevels(updatedSkills);

        const newAll = scoreAllRoles(updatedSkills);
        const newTarget = getTargetRoleResult(newAll, profile.targetRole);
        const newReadiness = newTarget?.matchPct ?? oldReadiness;
        const newEstimate = calculateJobReadyEstimate(
          newTarget?.gaps ?? [],
          profile.hoursPerWeek,
          remedialHours
        );
        const daysEarlier = Math.max(
          0,
          Math.round(
            (new Date(oldEstimate.jobReadyDateIso).getTime() -
              new Date(newEstimate.jobReadyDateIso).getTime()) /
              86400000
          )
        );

        try {
          const rawHistory = localStorage.getItem(
            STORAGE_READINESS_HISTORY_KEY
          );
          const existingHistory: ReadinessHistoryEntry[] = rawHistory
            ? (JSON.parse(rawHistory) as ReadinessHistoryEntry[])
            : [];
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

        readinessDelta = {
          oldReadiness,
          newReadiness,
          daysEarlier,
          levelledUp: newlyLevelledUp,
        };
      }

      const proofResult: ProjectProofResult = {
        repoUrl: trimmedUrl,
        repoKey,
        summary: data.summary as string,
        milestones: data.milestones as ProjectProofResult["milestones"],
        skills: data.skills as ProjectProofResult["skills"],
        verifiedAt: new Date().toISOString(),
        readinessDelta,
      };

      const nextData: StoredProjectsData = {
        ...projectsData,
        proofs: {
          ...(projectsData.proofs ?? {}),
          [project.id]: proofResult,
        },
        verifiedRepoSkills: {
          ...existingRepoSkillsMap,
          [repoKey]: Array.from(alreadyVerifiedForRepo),
        },
      };

      localStorage.setItem(STORAGE_PROJECTS_KEY, JSON.stringify(nextData));
      setProjectsData(nextData);
      onProgressChange?.();
    } catch (err) {
      setProofError(
        err instanceof Error
          ? err.message
          : "Could not verify your repository. Please try again."
      );
    } finally {
      setIsVerifyingProof(false);
    }
  }

  if (!hydrated || !profile) {
    return (
      <div className="max-w-4xl mx-auto flex items-center justify-center py-16 text-muted-foreground">
        <Loader2 className="h-5 w-5 animate-spin mr-2 text-indigo-600" />
        Loading Projects...
      </div>
    );
  }

  if (!profile.targetRole || profile.targetRole === "Not sure") {
    return (
      <div className="max-w-xl mx-auto mt-12">
        <Card className="border-border bg-white shadow-xs text-center">
          <CardHeader className="items-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-full bg-indigo-50 text-indigo-600 mb-2">
              <Target className="h-6 w-6" />
            </div>
            <CardTitle>Pick a Target Role First</CardTitle>
            <CardDescription>
              Choose a target role on Career Match so we can suggest tailored
              portfolio projects that close your skill gaps.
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

  const selectedProject = selectedProjectId
    ? projectsData?.projects.find((p) => p.id === selectedProjectId)
    : undefined;
  const selectedPrd =
    selectedProject && projectsData
      ? projectsData.prds[selectedProject.id]
      : undefined;

  // Full-panel PRD View
  if (selectedProject && selectedPrd) {
    return (
      <div className="max-w-4xl mx-auto space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Button
            type="button"
            variant="outline"
            onClick={() => setSelectedProjectId(null)}
          >
            <ArrowLeft className="mr-2 h-4 w-4" />
            Back to projects
          </Button>

          <Button
            type="button"
            onClick={() => handleCopyMarkdown(selectedProject, selectedPrd)}
            className="bg-indigo-600 hover:bg-indigo-700 text-white"
          >
            {copied ? (
              <>
                <Check className="mr-2 h-4 w-4" />
                Copied!
              </>
            ) : (
              <>
                <Copy className="mr-2 h-4 w-4" />
                Copy as Markdown
              </>
            )}
          </Button>
        </div>

        <Card className="rounded-2xl border-slate-200 bg-white shadow-sm">
          <CardHeader className="border-b border-border pb-5">
            <div className="flex flex-wrap items-center gap-2 mb-2">
              <Badge className="bg-indigo-600 text-white">
                {profile.targetRole}
              </Badge>
              <Badge variant="outline">{selectedProject.difficulty}</Badge>
              <Badge variant="secondary" className="bg-slate-100 text-slate-800">
                <Clock className="mr-1 h-3 w-3" />
                {selectedProject.estimated_hours} hours
              </Badge>
            </div>
            <CardTitle className="text-2xl">{selectedProject.title}</CardTitle>
            <CardDescription className="text-sm text-foreground/80">
              {selectedProject.problem}
            </CardDescription>
          </CardHeader>

          <CardContent className="space-y-8 pt-6">
            {/* Summary */}
            <section className="space-y-2">
              <h3 className="text-base font-semibold text-foreground">
                Summary
              </h3>
              <p className="text-sm text-slate-700 leading-relaxed">
                {selectedPrd.summary}
              </p>
            </section>

            {/* User Stories */}
            <section className="space-y-2.5">
              <h3 className="text-base font-semibold text-foreground">
                User Stories
              </h3>
              <ol className="list-decimal list-inside space-y-1.5 text-sm text-foreground/90">
                {selectedPrd.user_stories.map((story, idx) => (
                  <li key={idx} className="leading-relaxed">
                    {story}
                  </li>
                ))}
              </ol>
            </section>

            {/* Database Schema */}
            <section className="space-y-3">
              <h3 className="text-base font-semibold text-foreground flex items-center gap-2">
                <Database className="h-4 w-4 text-indigo-600" />
                Database Schema
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {selectedPrd.db_schema.map((table) => (
                  <div
                    key={table.table}
                    className="rounded-lg border border-border overflow-x-auto"
                  >
                    <div className="bg-slate-50 px-3.5 py-2 border-b border-border font-mono text-xs font-semibold text-indigo-700">
                      {table.table}
                    </div>
                    <table className="w-full text-left text-xs">
                      <thead className="bg-slate-50/50 text-muted-foreground border-b border-border">
                        <tr>
                          <th className="px-3 py-2 font-medium">Column</th>
                          <th className="px-3 py-2 font-medium">Type</th>
                          <th className="px-3 py-2 font-medium">Note</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border">
                        {table.columns.map((col, cIdx) => (
                          <tr key={cIdx}>
                            <td className="px-3 py-2 font-mono text-foreground">
                              {col.name}
                            </td>
                            <td className="px-3 py-2 font-mono text-muted-foreground">
                              {col.type}
                            </td>
                            <td className="px-3 py-2 text-muted-foreground">
                              {col.note || "—"}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ))}
              </div>
            </section>

            {/* API Endpoints */}
            <section className="space-y-3">
              <h3 className="text-base font-semibold text-foreground flex items-center gap-2">
                <Globe className="h-4 w-4 text-indigo-600" />
                API Endpoints
              </h3>
              <div className="rounded-lg border border-border overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="bg-slate-50 text-xs text-muted-foreground border-b border-border">
                    <tr>
                      <th className="px-3.5 py-2.5 font-medium">Method</th>
                      <th className="px-3.5 py-2.5 font-medium">Path</th>
                      <th className="px-3.5 py-2.5 font-medium">Purpose</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {selectedPrd.api_endpoints.map((ep, idx) => (
                      <tr key={idx}>
                        <td className="px-3.5 py-2.5">
                          <Badge
                            variant="outline"
                            className={`font-mono text-xs ${getMethodBadgeClass(ep.method)}`}
                          >
                            {ep.method.toUpperCase()}
                          </Badge>
                        </td>
                        <td className="px-3.5 py-2.5 font-mono text-xs text-foreground">
                          {ep.path}
                        </td>
                        <td className="px-3.5 py-2.5 text-xs text-muted-foreground">
                          {ep.purpose}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>

            {/* Edge Cases */}
            <section className="space-y-2.5">
              <h3 className="text-base font-semibold text-foreground flex items-center gap-2">
                <AlertTriangle className="h-4 w-4 text-amber-600" />
                Edge Cases
              </h3>
              <ul className="list-disc list-inside space-y-1.5 text-sm text-muted-foreground">
                {selectedPrd.edge_cases.map((ec, idx) => (
                  <li key={idx}>{ec}</li>
                ))}
              </ul>
            </section>

            {/* Build Milestones */}
            <section className="space-y-2.5">
              <h3 className="text-base font-semibold text-foreground flex items-center gap-2">
                <ListChecks className="h-4 w-4 text-indigo-600" />
                Build Milestones
              </h3>
              <div className="space-y-2">
                {selectedPrd.milestones.map((m, idx) => {
                  const isDone = Boolean(selectedPrd.milestoneDone?.[idx]);
                  return (
                    <label
                      key={idx}
                      className={`flex items-start gap-3 rounded-lg border p-3 cursor-pointer transition-colors ${
                        isDone
                          ? "border-emerald-200 bg-emerald-50/40"
                          : "border-border hover:bg-slate-50"
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={isDone}
                        onChange={() =>
                          handleToggleMilestone(selectedProject.id, idx)
                        }
                        className="mt-0.5 h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-600 cursor-pointer"
                      />
                      <span
                        className={`text-sm ${
                          isDone
                            ? "line-through text-muted-foreground"
                            : "text-foreground"
                        }`}
                      >
                        {m}
                      </span>
                    </label>
                  );
                })}
              </div>
            </section>

            {/* Skills Proven */}
            <section className="space-y-2.5">
              <h3 className="text-base font-semibold text-foreground flex items-center gap-2">
                <Award className="h-4 w-4 text-indigo-600" />
                Skills Proven
              </h3>
              <div className="flex flex-wrap gap-2">
                {selectedPrd.skills_proven.map((skill) => {
                  const closesGap = gapSkillSet.has(skill.trim().toLowerCase());
                  return (
                    <Badge
                      key={skill}
                      variant={closesGap ? "default" : "secondary"}
                      className={
                        closesGap
                          ? "bg-indigo-600 text-white"
                          : "bg-slate-100 text-slate-800"
                      }
                    >
                      {skill}
                      {closesGap ? " · Closes gap" : ""}
                    </Badge>
                  );
                })}
              </div>
            </section>
          </CardContent>
        </Card>

        {/* Built it? Prove it. */}
        <Card className="rounded-2xl border-slate-200 bg-white shadow-sm">
          <CardHeader>
            <CardTitle className="text-lg font-semibold flex items-center gap-2">
              <GitBranch className="h-5 w-5 text-indigo-600" />
              Built it? Prove it.
            </CardTitle>
            <CardDescription className="text-slate-600">
              Submit your public GitHub repository to verify your milestones and
              level up proven skills.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <form
              onSubmit={(e) =>
                handleVerifyProject(e, selectedProject, selectedPrd)
              }
              className="flex flex-col sm:flex-row gap-3"
            >
              <div className="flex-1 space-y-1">
                <Label htmlFor="repo-proof-url" className="sr-only">
                  Paste your GitHub repo URL
                </Label>
                <Input
                  id="repo-proof-url"
                  placeholder="Paste your GitHub repo URL (e.g. github.com/owner/repo)"
                  value={repoUrlInput}
                  onChange={(e) => {
                    setRepoUrlInput(e.target.value);
                    if (proofError) setProofError(null);
                  }}
                />
              </div>
              <Button
                type="submit"
                disabled={isVerifyingProof}
                className="bg-brand-gradient text-white border-0 shadow-sm shrink-0"
              >
                Verify my project
              </Button>
            </form>

            {proofError && (
              <div className="flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-800">
                <AlertCircle className="h-4 w-4 shrink-0 text-red-600 mt-0.5" />
                <span>{proofError}</span>
              </div>
            )}

            {isVerifyingProof && (
              <AiLoadingCard
                messages={[
                  "Reading your repository...",
                  "Checking files and languages...",
                  "Matching your code to the PRD...",
                ]}
                skeletonCount={2}
                compact
              />
            )}

            {!isVerifyingProof && projectsData?.proofs?.[selectedProject.id] && (() => {
              const proof = projectsData.proofs[selectedProject.id];
              return (
                <div className="space-y-5 pt-3 border-t border-slate-200">
                  {proof.readinessDelta && (
                    <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3.5 text-sm text-emerald-900 space-y-1">
                      <p className="font-semibold flex items-center gap-2">
                        <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                        Readiness {proof.readinessDelta.oldReadiness}% →{" "}
                        {proof.readinessDelta.newReadiness}%, job-ready date{" "}
                        {proof.readinessDelta.daysEarlier} days earlier
                      </p>
                      <p className="text-xs text-emerald-800">
                        Levelled up: {proof.readinessDelta.levelledUp.join(", ")}
                      </p>
                    </div>
                  )}

                  <div className="space-y-1.5">
                    <p className="text-xs font-semibold uppercase tracking-wide text-slate-700">
                      Verification Summary ({proof.repoKey})
                    </p>
                    <p className="text-sm text-slate-700 leading-relaxed">
                      {proof.summary}
                    </p>
                  </div>

                  {/* Milestones */}
                  <div className="space-y-2">
                    <p className="text-xs font-semibold uppercase tracking-wide text-slate-700">
                      Milestones Checked
                    </p>
                    <div className="space-y-2">
                      {proof.milestones.map((m, idx) => (
                        <div
                          key={idx}
                          className="rounded-xl border border-slate-200 p-3 space-y-1"
                        >
                          <div className="flex items-center justify-between gap-2 flex-wrap">
                            <span className="text-sm font-medium text-slate-900">
                              {m.milestone}
                            </span>
                            <Badge
                              variant="secondary"
                              className={
                                m.status === "found"
                                  ? "bg-emerald-50 text-emerald-800 border border-emerald-200 text-xs capitalize"
                                  : m.status === "partial"
                                    ? "bg-amber-50 text-amber-800 border border-amber-200 text-xs capitalize"
                                    : "bg-slate-100 text-slate-600 border border-slate-200 text-xs capitalize"
                              }
                            >
                              {m.status}
                            </Badge>
                          </div>
                          <p className="text-xs text-slate-600">{m.evidence}</p>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Skills */}
                  <div className="space-y-2">
                    <p className="text-xs font-semibold uppercase tracking-wide text-slate-700">
                      Skills Checked
                    </p>
                    <div className="space-y-2">
                      {proof.skills.map((s, idx) => (
                        <div
                          key={idx}
                          className="rounded-xl border border-slate-200 p-3 space-y-1"
                        >
                          <div className="flex items-center justify-between gap-2 flex-wrap">
                            <span className="text-sm font-medium text-slate-900">
                              {s.skill}
                            </span>
                            {s.proven ? (
                              <Badge className="bg-emerald-600 text-white text-xs">
                                <ShieldCheck className="mr-1 h-3 w-3" />
                                Proven by project
                              </Badge>
                            ) : (
                              <Badge
                                variant="secondary"
                                className="bg-slate-100 text-slate-600 border border-slate-200 text-xs"
                              >
                                Not yet proven
                              </Badge>
                            )}
                          </div>
                          <p className="text-xs text-slate-600">{s.evidence}</p>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              );
            })()}
          </CardContent>
        </Card>
      </div>
    );
  }

  // Ideas Grid View
  return (
    <div className="max-w-5xl mx-auto space-y-8 animate-fade-slide-up">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3.5">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-brand-gradient text-white shadow-sm">
            <FolderGit2 className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-3xl font-bold tracking-tight text-slate-900">
              Portfolio Projects
            </h2>
            <p className="text-sm text-slate-600 mt-0.5">
              Real-world project ideas for{" "}
              <span className="font-semibold text-slate-900">
                {profile.targetRole}
              </span>{" "}
              designed to close your top skill gaps.
            </p>
          </div>
        </div>

        <Button
          type="button"
          variant="outline"
          disabled={isLoadingIdeas}
          onClick={() => fetchProjectIdeas(profile)}
        >
          {isLoadingIdeas ? (
            <>
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              Suggesting...
            </>
          ) : (
            <>
              <RefreshCw className="mr-2 h-4 w-4" />
              Suggest new ideas
            </>
          )}
        </Button>
      </div>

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

      {isLoadingIdeas && (
        <AiLoadingCard
          messages={[
            "Finding projects that close your gaps...",
            "Designing the database...",
            "Writing API endpoints...",
          ]}
          skeletonCount={3}
          layout="grid"
        />
      )}

      {generatingPrdForId && (
        <AiLoadingCard
          messages={[
            "Finding projects that close your gaps...",
            "Designing the database...",
            "Writing API endpoints...",
          ]}
          skeletonCount={2}
          compact
        />
      )}

      {!isLoadingIdeas && projectsData && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          {projectsData.projects.map((project) => {
            const hasCachedPrd = Boolean(projectsData.prds[project.id]);
            const isGeneratingThis = generatingPrdForId === project.id;

            return (
              <Card
                key={project.id}
                className="rounded-2xl border-slate-200 bg-white shadow-sm transition-all duration-200 hover:shadow-md hover:-translate-y-0.5 flex flex-col justify-between"
              >
                <CardHeader className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <Badge variant="outline" className="text-xs">
                      {project.difficulty}
                    </Badge>
                    <Badge
                      variant="secondary"
                      className="text-xs bg-slate-100 text-slate-700"
                    >
                      <Clock className="mr-1 h-3 w-3" />
                      {project.estimated_hours}h
                    </Badge>
                  </div>
                  <CardTitle className="text-lg leading-snug">
                    {project.title}
                  </CardTitle>
                  <CardDescription className="text-sm text-muted-foreground leading-relaxed">
                    {project.problem}
                  </CardDescription>
                </CardHeader>

                <CardContent className="space-y-2">
                  <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                    Skills proven
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {project.skills_proven.map((skill) => {
                      const closesGap = gapSkillSet.has(
                        skill.trim().toLowerCase()
                      );
                      return (
                        <Badge
                          key={skill}
                          variant={closesGap ? "default" : "secondary"}
                          className={
                            closesGap
                              ? "bg-indigo-600 text-white text-xs"
                              : "bg-slate-100 text-slate-700 text-xs"
                          }
                        >
                          {closesGap && <Sparkles className="mr-1 h-3 w-3" />}
                          {skill}
                          {closesGap ? " · Closes gap" : ""}
                        </Badge>
                      );
                    })}
                  </div>
                </CardContent>

                <CardFooter className="border-t border-border pt-4">
                  <Button
                    type="button"
                    disabled={isGeneratingThis}
                    onClick={() => handleGenerateOrViewPrd(project)}
                    className="w-full bg-brand-gradient text-white border-0 shadow-sm"
                  >
                    {isGeneratingThis ? (
                      <>
                        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                        Generating PRD...
                      </>
                    ) : hasCachedPrd ? (
                      <>
                        <FileText className="mr-2 h-4 w-4" />
                        View PRD
                      </>
                    ) : (
                      <>
                        <FileText className="mr-2 h-4 w-4" />
                        Generate PRD
                      </>
                    )}
                  </Button>
                </CardFooter>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
