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
import { AiLoadingCard } from "@/components/AiLoadingCard";
import {
  STORAGE_PROFILE_KEY,
  STORAGE_SKILLS_KEY,
} from "@/components/OnboardingFlow";
import { scoreAllRoles, getTargetRoleResult } from "@/lib/scoring";
import type {
  ProjectIdea,
  ProjectPrd,
  SkillLevelRecord,
  StoredProjectsData,
  UserProfile,
} from "@/types/career";

export const STORAGE_PROJECTS_KEY = "careercompass_projects";

interface ProjectsViewProps {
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
    [skillLevels]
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
