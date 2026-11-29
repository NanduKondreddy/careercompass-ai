"use client";

import { useState, useEffect } from "react";
import {
  Loader2,
  CheckCircle2,
  AlertCircle,
  Sparkles,
  GitBranch,
  FileText,
  ArrowRight,
  RotateCcw,
  ShieldCheck,
  ShieldAlert,
  User,
  CalendarClock,
  Route,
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
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { AiLoadingCard } from "@/components/AiLoadingCard";
import { getBenchmarkRoles, LEVEL_LABELS } from "@/lib/benchmarks";
import { mergeAndNormalizeSkills } from "@/lib/skill-normalization";
import type {
  ClaimedSkill,
  DiagnosticQuestion,
  ExperienceLevel,
  GitHubAnalysisResult,
  SkillLevelRecord,
  UserProfile,
} from "@/types/career";

export const STORAGE_PROFILE_KEY = "careercompass_profile";
export const STORAGE_SKILLS_KEY = "careercompass_skill_levels";
export const STORAGE_OTHER_SKILLS_KEY = "careercompass_other_skills";

type Step = "form" | "claimed" | "quiz" | "summary";

interface OnboardingFlowProps {
  onProfileSaved: (saved: boolean) => void;
  onContinueToCareerMatch: () => void;
}

const EXPERIENCE_LEVELS: ExperienceLevel[] = [
  "Beginner",
  "Intermediate",
  "Advanced",
];

interface DemoPersona {
  label: string;
  name: string;
  education: string;
  year: string;
  interests: string;
  skills: string;
  experienceLevel: ExperienceLevel;
  targetRole: string;
  hoursPerWeek: string;
  targetWeeks: string;
  githubUsername: string;
  resumeText: string;
}

const DEMO_PERSONAS: Record<string, DemoPersona> = {
  undecided: {
    label: "Undecided student",
    name: "Aarav Mehta",
    education: "B.Tech Computer Science",
    year: "2nd Year",
    interests: "Artificial Intelligence, Problem Solving",
    skills: "Python, Basic Mathematics",
    experienceLevel: "Beginner",
    targetRole: "Not sure",
    hoursPerWeek: "8",
    targetWeeks: "8",
    githubUsername: "",
    resumeText:
      "Second year CSE student. Built a small Python script to analyse my exam marks with lists and loops. Completed a basic statistics course.",
  },
  fullstack: {
    label: "Aspiring Full Stack Developer",
    name: "Priya Nair",
    education: "B.Tech Information Technology",
    year: "3rd Year",
    interests: "Web Applications, System Architecture",
    skills: "HTML, CSS, JavaScript",
    experienceLevel: "Beginner",
    targetRole: "Full Stack Developer",
    hoursPerWeek: "10",
    targetWeeks: "12",
    githubUsername: "",
    resumeText:
      "Built a personal portfolio website with HTML, CSS and vanilla JavaScript. Made a weather widget that fetches data from a public API.",
  },
  tight: {
    label: "Tight timeline",
    name: "Priya Nair",
    education: "B.Tech Information Technology",
    year: "3rd Year",
    interests: "Web Applications, System Architecture",
    skills: "HTML, CSS, JavaScript",
    experienceLevel: "Beginner",
    targetRole: "Full Stack Developer",
    hoursPerWeek: "3",
    targetWeeks: "4",
    githubUsername: "",
    resumeText:
      "Built a personal portfolio website with HTML, CSS and vanilla JavaScript. Made a weather widget that fetches data from a public API.",
  },
};

export function OnboardingFlow({
  onProfileSaved,
  onContinueToCareerMatch,
}: OnboardingFlowProps) {
  const roles = getBenchmarkRoles();

  const [step, setStep] = useState<Step>("form");

  // Profile form state
  const [name, setName] = useState("");
  const [education, setEducation] = useState("");
  const [year, setYear] = useState("");
  const [interestsInput, setInterestsInput] = useState("");
  const [skillsInput, setSkillsInput] = useState("");
  const [experienceLevel, setExperienceLevel] =
    useState<ExperienceLevel>("Beginner");
  const [targetRole, setTargetRole] = useState("Not sure");
  const [hoursPerWeek, setHoursPerWeek] = useState("10");
  const [targetWeeks, setTargetWeeks] = useState("12");
  const [resumeText, setResumeText] = useState("");
  const [githubUsername, setGithubUsername] = useState("");

  // Extracted & diagnostic state
  const [claimedSkills, setClaimedSkills] = useState<ClaimedSkill[]>([]);
  const [otherSkills, setOtherSkills] = useState<ClaimedSkill[]>([]);
  const [githubData, setGithubData] = useState<GitHubAnalysisResult | null>(
    null
  );
  const [questions, setQuestions] = useState<DiagnosticQuestion[]>([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [selectedOption, setSelectedOption] = useState<number | null>(null);
  const [hasSubmittedAnswer, setHasSubmittedAnswer] = useState(false);
  const [answers, setAnswers] = useState<number[]>([]);
  const [skillLevels, setSkillLevels] = useState<SkillLevelRecord[]>([]);

  // Loading & error state
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [isGeneratingQuiz, setIsGeneratingQuiz] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [selectedPersona, setSelectedPersona] = useState<string>("");

  function handleLoadDemoPersona(key: string) {
    const persona = DEMO_PERSONAS[key];
    if (!persona) return;
    setSelectedPersona(key);
    setName(persona.name);
    setEducation(persona.education);
    setYear(persona.year);
    setInterestsInput(persona.interests);
    setSkillsInput(persona.skills);
    setExperienceLevel(persona.experienceLevel);
    setTargetRole(persona.targetRole);
    setHoursPerWeek(persona.hoursPerWeek);
    setTargetWeeks(persona.targetWeeks);
    setGithubUsername(persona.githubUsername);
    setResumeText(persona.resumeText);
    setErrorMessage(null);
  }

  // Hydrate from localStorage on mount
  useEffect(() => {
    let cancelled = false;
    queueMicrotask(() => {
      if (cancelled) return;
      try {
        const savedProfileRaw = localStorage.getItem(STORAGE_PROFILE_KEY);
        const savedSkillsRaw = localStorage.getItem(STORAGE_SKILLS_KEY);
        const savedOtherSkillsRaw = localStorage.getItem(
          STORAGE_OTHER_SKILLS_KEY
        );

        if (savedProfileRaw) {
          const parsed = JSON.parse(savedProfileRaw) as UserProfile;
          setName(parsed.name || "");
          setEducation(parsed.education || "");
          setYear(parsed.year || "");
          setInterestsInput((parsed.interests || []).join(", "));
          setSkillsInput((parsed.currentSkills || []).join(", "));
          setExperienceLevel(parsed.experienceLevel || "Beginner");
          setTargetRole(parsed.targetRole || "Not sure");
          setHoursPerWeek(String(parsed.hoursPerWeek ?? 10));
          setTargetWeeks(String(parsed.targetWeeks ?? 12));
          setResumeText(parsed.resumeText || "");
          setGithubUsername(parsed.githubUsername || "");
        }

        if (savedOtherSkillsRaw) {
          const parsedOther = JSON.parse(savedOtherSkillsRaw) as ClaimedSkill[];
          if (Array.isArray(parsedOther)) {
            setOtherSkills(parsedOther);
          }
        }

        if (savedSkillsRaw) {
          const parsedSkills = JSON.parse(savedSkillsRaw) as SkillLevelRecord[];
          if (Array.isArray(parsedSkills) && parsedSkills.length > 0) {
            setSkillLevels(parsedSkills);
            setStep("summary");
            onProfileSaved(true);
          }
        }
      } catch {
        // Ignore malformed localStorage entries
      }
    });
    return () => {
      cancelled = true;
    };
  }, [onProfileSaved]);

  function buildProfileObject(): UserProfile {
    return {
      name: name.trim(),
      education: education.trim(),
      year: year.trim(),
      interests: interestsInput
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean),
      currentSkills: skillsInput
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean),
      experienceLevel,
      targetRole,
      hoursPerWeek: Math.max(1, Number(hoursPerWeek) || 1),
      targetWeeks: Math.max(1, Number(targetWeeks) || 1),
      resumeText: resumeText.trim(),
      githubUsername: githubUsername.trim(),
    };
  }

  async function handleAnalyzeProfile(e: React.FormEvent) {
    e.preventDefault();
    setErrorMessage(null);

    const profile = buildProfileObject();
    if (!profile.name || !profile.education || !profile.year) {
      setErrorMessage("Please fill in your name, education, and year.");
      return;
    }

    if (
      profile.currentSkills.length === 0 &&
      !profile.resumeText &&
      !profile.githubUsername
    ) {
      setErrorMessage(
        "Please enter at least one skill, paste resume text, or provide a GitHub username."
      );
      return;
    }

    setIsAnalyzing(true);
    try {
      const extractPromise =
        profile.currentSkills.length > 0 || profile.resumeText
          ? fetch("/api/extract-skills", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                resumeText: profile.resumeText,
                typedSkills: profile.currentSkills,
                experienceLevel: profile.experienceLevel,
              }),
            }).then(async (res) => {
              const data = await res.json();
              if (!res.ok) {
                throw new Error(
                  data.error || "Failed to extract skills with AI."
                );
              }
              return data as {
                skills: Array<{
                  name: string;
                  claimed_level: number;
                  evidence: string;
                }>;
              };
            })
          : Promise.resolve({ skills: [] });

      const githubPromise = profile.githubUsername
        ? fetch("/api/github", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ username: profile.githubUsername }),
          }).then(async (res) => {
            const data = await res.json();
            if (!res.ok) {
              throw new Error(
                data.error || "Failed to fetch GitHub profile."
              );
            }
            return data as GitHubAnalysisResult;
          })
        : Promise.resolve(null);

      const [extractResult, ghResult] = await Promise.all([
        extractPromise,
        githubPromise,
      ]);

      const { benchmarkSkills, otherSkills: extraSkills } =
        mergeAndNormalizeSkills(
          extractResult.skills,
          profile.currentSkills,
          Boolean(profile.resumeText),
          ghResult,
          profile.experienceLevel
        );

      if (benchmarkSkills.length === 0 && extraSkills.length === 0) {
        setErrorMessage(
          "No technical skills were detected. Please add at least one skill or more detail in your resume."
        );
        return;
      }

      setGithubData(ghResult);
      setClaimedSkills(benchmarkSkills);
      setOtherSkills(extraSkills);
      setStep("claimed");
    } catch (err) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : "Something went wrong while analyzing your profile. Please try again."
      );
    } finally {
      setIsAnalyzing(false);
    }
  }

  async function handleStartQuiz() {
    setErrorMessage(null);
    const topSkills = claimedSkills.slice(0, 3).map((s) => s.name);

    if (topSkills.length === 0) {
      setErrorMessage("No skills available to quiz.");
      return;
    }

    setIsGeneratingQuiz(true);
    try {
      const res = await fetch("/api/diagnostic", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ skills: topSkills }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(
          data.error || "Failed to generate the diagnostic quiz."
        );
      }

      const quizQuestions = (data.questions || []) as DiagnosticQuestion[];
      if (quizQuestions.length === 0) {
        throw new Error("The AI did not return any quiz questions.");
      }

      setQuestions(quizQuestions);
      setCurrentIndex(0);
      setSelectedOption(null);
      setHasSubmittedAnswer(false);
      setAnswers([]);
      setStep("quiz");
    } catch (err) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : "Unable to generate diagnostic quiz. Please try again."
      );
    } finally {
      setIsGeneratingQuiz(false);
    }
  }

  function handleCheckAnswer() {
    if (selectedOption === null) return;
    setHasSubmittedAnswer(true);
  }

  function handleNextQuestion() {
    if (selectedOption === null) return;
    const updatedAnswers = [...answers, selectedOption];
    setAnswers(updatedAnswers);

    if (currentIndex + 1 < questions.length) {
      setCurrentIndex(currentIndex + 1);
      setSelectedOption(null);
      setHasSubmittedAnswer(false);
      return;
    }

    // Grade quiz in code
    const quizzedScores = new Map<
      string,
      { correct: number; total: number }
    >();

    questions.forEach((q, idx) => {
      const key = q.skill.trim().toLowerCase();
      const entry = quizzedScores.get(key) ?? { correct: 0, total: 0 };
      entry.total += 1;
      if (updatedAnswers[idx] === q.answer_index) {
        entry.correct += 1;
      }
      quizzedScores.set(key, entry);
    });

    const top3Keys = new Set(
      claimedSkills.slice(0, 3).map((s) => s.name.trim().toLowerCase())
    );

    const finalRecords: SkillLevelRecord[] = claimedSkills.map((skill) => {
      const key = skill.name.trim().toLowerCase();
      const score = quizzedScores.get(key);

      if (top3Keys.has(key) && score) {
        // 0 correct = 1, 1 correct = 2, 2 correct = 3
        const verifiedLevel =
          score.correct >= 2 ? 3 : score.correct === 1 ? 2 : 1;
        return {
          name: skill.name,
          claimed_level: skill.claimed_level,
          verified_level: verifiedLevel,
          sources: skill.sources,
          evidence: skill.evidence,
          verified: true,
          statusLabel: "Verified",
          correctCount: score.correct,
          totalQuestions: score.total,
        };
      }

      return {
        name: skill.name,
        claimed_level: skill.claimed_level,
        verified_level: Math.min(skill.claimed_level, 2),
        sources: skill.sources,
        evidence: skill.evidence,
        verified: false,
        statusLabel: "Claimed, not verified",
      };
    });

    const profile = buildProfileObject();
    localStorage.setItem(STORAGE_PROFILE_KEY, JSON.stringify(profile));
    localStorage.setItem(STORAGE_SKILLS_KEY, JSON.stringify(finalRecords));
    localStorage.setItem(STORAGE_OTHER_SKILLS_KEY, JSON.stringify(otherSkills));

    setSkillLevels(finalRecords);
    onProfileSaved(true);
    setStep("summary");
  }

  const currentQuestion = questions[currentIndex];
  const quizProgress =
    questions.length > 0 ? ((currentIndex + 1) / questions.length) * 100 : 0;

  return (
    <div className="max-w-4xl mx-auto space-y-8 animate-fade-slide-up">
      {step === "form" && skillLevels.length === 0 && (
        <section className="relative overflow-hidden rounded-2xl border border-indigo-100 bg-gradient-to-br from-indigo-50 via-violet-50/70 to-white p-7 sm:p-10 shadow-sm">
          <div className="pointer-events-none absolute -top-24 -right-24 h-64 w-64 rounded-full bg-violet-300/30 blur-3xl" />
          <div className="pointer-events-none absolute -bottom-24 -left-24 h-64 w-64 rounded-full bg-indigo-300/30 blur-3xl" />

          <div className="relative space-y-6">
            <div className="space-y-3 max-w-2xl">
              <Badge className="rounded-full bg-white/90 text-indigo-700 border border-indigo-200 px-3 py-1 text-xs font-medium shadow-2xs">
                CareerCompass AI
              </Badge>
              <h1 className="text-4xl sm:text-5xl font-bold tracking-tight text-slate-900 leading-tight">
                Know where you stand.{" "}
                <span className="text-brand-gradient">
                  Know what to do next.
                </span>
              </h1>
              <p className="text-base sm:text-lg text-slate-600 leading-relaxed">
                CareerCompass AI verifies your skills, predicts your job-ready
                date, and adapts your roadmap as you grow.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
              <div className="rounded-xl border border-indigo-100/80 bg-white/80 backdrop-blur-xs p-4 flex items-center gap-3 shadow-2xs">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-indigo-100 text-indigo-600">
                  <ShieldCheck className="h-5 w-5" />
                </div>
                <span className="text-sm font-semibold text-slate-800">
                  Verified skills
                </span>
              </div>
              <div className="rounded-xl border border-indigo-100/80 bg-white/80 backdrop-blur-xs p-4 flex items-center gap-3 shadow-2xs">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-violet-100 text-violet-600">
                  <CalendarClock className="h-5 w-5" />
                </div>
                <span className="text-sm font-semibold text-slate-800">
                  Job-ready date
                </span>
              </div>
              <div className="rounded-xl border border-indigo-100/80 bg-white/80 backdrop-blur-xs p-4 flex items-center gap-3 shadow-2xs">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-emerald-100 text-emerald-600">
                  <Route className="h-5 w-5" />
                </div>
                <span className="text-sm font-semibold text-slate-800">
                  Adaptive roadmap
                </span>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <Button
                type="button"
                onClick={() => {
                  document
                    .getElementById("profile-form-card")
                    ?.scrollIntoView({ behavior: "smooth" });
                }}
                className="bg-brand-gradient text-white border-0 shadow-md shadow-indigo-600/20 px-5"
              >
                Get started
                <ArrowRight className="ml-2 h-4 w-4" />
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  const card = document.getElementById("profile-form-card");
                  card?.scrollIntoView({ behavior: "smooth" });
                  setTimeout(() => {
                    document.getElementById("demo-persona-trigger")?.click();
                  }, 300);
                }}
                className="bg-white border-indigo-200 text-slate-800 hover:bg-indigo-50/50"
              >
                Try a demo persona
              </Button>
            </div>
          </div>
        </section>
      )}

      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="flex items-start gap-3.5">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-brand-gradient text-white shadow-sm">
            <User className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-3xl font-bold tracking-tight text-slate-900">
              Onboarding & Proof of Skill
            </h2>
            <p className="text-sm text-slate-600 mt-0.5">
              Build your skill profile and verify your top skills with a quick
              diagnostic quiz.
            </p>
          </div>
        </div>
        <Badge
          variant="secondary"
          className="w-fit rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200 px-3 py-1"
        >
          {step === "form" && "Step 1 of 4: Profile"}
          {step === "claimed" && "Step 2 of 4: Claimed Skills"}
          {step === "quiz" && "Step 3 of 4: Diagnostic Quiz"}
          {step === "summary" && "Step 4 of 4: Verified Summary"}
        </Badge>
      </div>

      {errorMessage && (
        <div className="flex items-start gap-3 rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-800">
          <AlertCircle className="h-5 w-5 shrink-0 text-red-600 mt-0.5" />
          <div className="space-y-1">
            <p className="font-medium">Something went wrong</p>
            <p>{errorMessage}</p>
          </div>
        </div>
      )}

      {step === "form" && (
        <Card
          id="profile-form-card"
          className="rounded-2xl border-slate-200 bg-white shadow-sm transition-all duration-200 hover:shadow-md"
        >
          <CardHeader className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 p-6">
            <div>
              <CardTitle className="text-xl font-semibold">
                Your Profile
              </CardTitle>
              <CardDescription className="text-slate-600">
                Tell us about your background, target role, and experience so we
                can extract and verify your skills.
              </CardDescription>
            </div>
            <div className="w-full sm:w-64 shrink-0 space-y-1">
              <Label className="text-xs text-slate-600">
                Load demo persona
              </Label>
              <Select
                value={selectedPersona}
                onValueChange={(val) => {
                  if (val) handleLoadDemoPersona(val);
                }}
              >
                <SelectTrigger id="demo-persona-trigger" className="w-full">
                  <SelectValue placeholder="Load demo persona..." />
                </SelectTrigger>
                <SelectContent>
                  {Object.entries(DEMO_PERSONAS).map(([key, p]) => (
                    <SelectItem key={key} value={key}>
                      {p.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </CardHeader>
          <form onSubmit={handleAnalyzeProfile}>
            <CardContent className="space-y-5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label htmlFor="name">Full Name *</Label>
                  <Input
                    id="name"
                    placeholder="e.g. Ananya Sharma"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    required
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="education">Education *</Label>
                  <Input
                    id="education"
                    placeholder="e.g. B.Tech Computer Science"
                    value={education}
                    onChange={(e) => setEducation(e.target.value)}
                    required
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="space-y-2">
                  <Label htmlFor="year">Year / Graduation *</Label>
                  <Input
                    id="year"
                    placeholder="e.g. 3rd Year"
                    value={year}
                    onChange={(e) => setYear(e.target.value)}
                    required
                  />
                </div>

                <div className="space-y-2">
                  <Label>Experience Level</Label>
                  <Select
                    value={experienceLevel}
                    onValueChange={(val) => {
                      if (val) setExperienceLevel(val as ExperienceLevel);
                    }}
                  >
                    <SelectTrigger className="w-full">
                      <SelectValue placeholder="Select level" />
                    </SelectTrigger>
                    <SelectContent>
                      {EXPERIENCE_LEVELS.map((lvl) => (
                        <SelectItem key={lvl} value={lvl}>
                          {lvl}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-2">
                  <Label>Target Role</Label>
                  <Select
                    value={targetRole}
                    onValueChange={(val) => {
                      if (val) setTargetRole(val);
                    }}
                  >
                    <SelectTrigger className="w-full">
                      <SelectValue placeholder="Select role" />
                    </SelectTrigger>
                    <SelectContent>
                      {roles.map((r) => (
                        <SelectItem key={r} value={r}>
                          {r}
                        </SelectItem>
                      ))}
                      <SelectItem value="Not sure">Not sure</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label htmlFor="hoursPerWeek">Hours per Week</Label>
                  <Input
                    id="hoursPerWeek"
                    type="number"
                    min={1}
                    max={80}
                    value={hoursPerWeek}
                    onChange={(e) => setHoursPerWeek(e.target.value)}
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="targetWeeks">Target Weeks</Label>
                  <Input
                    id="targetWeeks"
                    type="number"
                    min={1}
                    max={104}
                    value={targetWeeks}
                    onChange={(e) => setTargetWeeks(e.target.value)}
                  />
                </div>
              </div>

              <div className="space-y-2">
                <Label htmlFor="interests">Interests (comma separated)</Label>
                <Input
                  id="interests"
                  placeholder="e.g. Web Apps, AI Agents, Cloud Infrastructure"
                  value={interestsInput}
                  onChange={(e) => setInterestsInput(e.target.value)}
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="skills">
                  Current Skills (comma separated)
                </Label>
                <Input
                  id="skills"
                  placeholder="e.g. Python, JavaScript, React, SQL, Git"
                  value={skillsInput}
                  onChange={(e) => setSkillsInput(e.target.value)}
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="github">GitHub Username (optional)</Label>
                <Input
                  id="github"
                  placeholder="e.g. octocat"
                  value={githubUsername}
                  onChange={(e) => setGithubUsername(e.target.value)}
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="resume">Resume Text (optional)</Label>
                <Textarea
                  id="resume"
                  rows={5}
                  placeholder="Paste your resume summary, projects, or coursework here..."
                  value={resumeText}
                  onChange={(e) => setResumeText(e.target.value)}
                />
              </div>
            </CardContent>

            <CardFooter className="flex justify-end border-t border-border pt-4">
              <Button
                type="submit"
                disabled={isAnalyzing}
                className="bg-brand-gradient text-white border-0 shadow-sm"
              >
                {isAnalyzing ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    Analyzing Skills & GitHub...
                  </>
                ) : (
                  <>
                    <Sparkles className="mr-2 h-4 w-4" />
                    Extract Claimed Skills
                  </>
                )}
              </Button>
            </CardFooter>
          </form>
        </Card>
      )}

      {step === "form" && isAnalyzing && (
        <AiLoadingCard
          messages={[
            "Reading your resume...",
            "Checking your GitHub repos...",
            "Matching skills to industry benchmarks...",
          ]}
          skeletonCount={3}
        />
      )}

      {step === "claimed" && (
        <div className="space-y-5">
          {githubData && (
            <Card className="border-border bg-white shadow-xs">
              <CardHeader className="pb-3">
                <CardTitle className="text-base flex items-center gap-2">
                  <GitBranch className="h-4 w-4 text-indigo-600" />
                  GitHub Language Breakdown (@{githubData.username})
                </CardTitle>
                <CardDescription>
                  Analyzed {githubData.repoCount} public repositories.
                </CardDescription>
              </CardHeader>
              <CardContent>
                {githubData.languages.length === 0 ? (
                  <p className="text-sm text-muted-foreground">
                    No language bytes found across public repositories.
                  </p>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    {githubData.languages.map((lang) => (
                      <Badge
                        key={lang.language}
                        variant="secondary"
                        className="bg-slate-100 text-slate-800"
                      >
                        {lang.language}: {lang.share}%
                        {lang.mappedSkill ? ` → ${lang.mappedSkill}` : ""}
                      </Badge>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>
          )}

          <Card className="border-border bg-white shadow-xs">
            <CardHeader>
              <CardTitle>Claimed Skills ({claimedSkills.length})</CardTitle>
              <CardDescription>
                Merged from your typed skills, resume text, and GitHub. We will
                verify your top 3 skills with a short quiz (2 questions per
                skill).
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              {claimedSkills.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  No benchmark-matched skills were found to quiz. Go back and
                  add skills from your target domain (e.g. Python, JavaScript,
                  React, SQL).
                </p>
              ) : (
                claimedSkills.map((skill, idx) => (
                  <div
                    key={skill.name}
                    className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-lg border border-border p-3.5"
                  >
                    <div className="space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-medium text-foreground">
                          {skill.name}
                        </span>
                        {idx < 3 && (
                          <Badge className="bg-indigo-600 text-white text-xs">
                            Will Quiz
                          </Badge>
                        )}
                        {skill.sources.map((src) => (
                          <Badge
                            key={src}
                            variant="outline"
                            className="text-xs capitalize"
                          >
                            {src === "resume" && (
                              <FileText className="mr-1 h-3 w-3" />
                            )}
                            {src === "GitHub" && (
                              <GitBranch className="mr-1 h-3 w-3" />
                            )}
                            {src}
                          </Badge>
                        ))}
                      </div>
                      <p className="text-xs text-muted-foreground">
                        Evidence: {skill.evidence}
                      </p>
                    </div>
                    <Badge
                      variant="secondary"
                      className="w-fit shrink-0 bg-indigo-50 text-indigo-700"
                    >
                      Claimed: {skill.claimed_level}/4 (
                      {LEVEL_LABELS[skill.claimed_level]})
                    </Badge>
                  </div>
                ))
              )}

              {otherSkills.length > 0 && (
                <div className="pt-3 border-t border-border space-y-2">
                  <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                    Other skills (not used in role matching)
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {otherSkills.map((skill) => (
                      <Badge
                        key={skill.name}
                        variant="outline"
                        className="text-xs bg-slate-50 text-slate-700"
                        title={skill.evidence}
                      >
                        {skill.name} (Lvl {skill.claimed_level})
                      </Badge>
                    ))}
                  </div>
                </div>
              )}
            </CardContent>
            <CardFooter className="flex flex-wrap justify-between gap-3 border-t border-border pt-4">
              <Button
                type="button"
                variant="outline"
                onClick={() => setStep("form")}
                disabled={isGeneratingQuiz}
              >
                Back to Profile
              </Button>
              <Button
                type="button"
                onClick={handleStartQuiz}
                disabled={isGeneratingQuiz || claimedSkills.length === 0}
                className="bg-brand-gradient text-white border-0 shadow-sm"
              >
                {isGeneratingQuiz ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    Generating Diagnostic Quiz...
                  </>
                ) : (
                  <>
                    Start Diagnostic Quiz
                    <ArrowRight className="ml-2 h-4 w-4" />
                  </>
                )}
              </Button>
            </CardFooter>
          </Card>

          {isGeneratingQuiz && (
            <AiLoadingCard
              messages={[
                "Writing questions for your level...",
                "Checking difficulty...",
              ]}
              skeletonCount={2}
            />
          )}
        </div>
      )}

      {step === "quiz" && currentQuestion && (
        <Card className="border-border bg-white shadow-xs">
          <CardHeader className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Badge className="bg-indigo-600 text-white">
                  {currentQuestion.skill}
                </Badge>
                <Badge variant="outline" className="capitalize">
                  {currentQuestion.level}
                </Badge>
              </div>
              <span className="text-xs font-medium text-muted-foreground">
                Question {currentIndex + 1} of {questions.length}
              </span>
            </div>
            <Progress value={quizProgress} className="w-full" />
            <CardTitle className="text-lg leading-snug pt-1">
              {currentQuestion.question}
            </CardTitle>
          </CardHeader>

          <CardContent className="space-y-3">
            {currentQuestion.options.map((option, idx) => {
              const isSelected = selectedOption === idx;
              const isCorrect = idx === currentQuestion.answer_index;

              let optionStyle =
                "border-border hover:border-indigo-300 hover:bg-indigo-50/40";
              if (hasSubmittedAnswer) {
                if (isCorrect) {
                  optionStyle =
                    "border-emerald-500 bg-emerald-50 text-emerald-900";
                } else if (isSelected && !isCorrect) {
                  optionStyle = "border-red-400 bg-red-50 text-red-900";
                } else {
                  optionStyle = "border-border opacity-60";
                }
              } else if (isSelected) {
                optionStyle =
                  "border-indigo-600 bg-indigo-50 text-indigo-950 ring-1 ring-indigo-600";
              }

              return (
                <button
                  key={idx}
                  type="button"
                  disabled={hasSubmittedAnswer}
                  onClick={() => setSelectedOption(idx)}
                  className={`w-full text-left rounded-lg border p-3.5 text-sm transition-colors cursor-pointer disabled:cursor-default ${optionStyle}`}
                >
                  <span className="font-semibold mr-2">
                    {String.fromCharCode(65 + idx)}.
                  </span>
                  {option}
                </button>
              );
            })}

            {hasSubmittedAnswer && (
              <div
                className={`mt-4 rounded-lg border p-3.5 text-sm ${
                  selectedOption === currentQuestion.answer_index
                    ? "border-emerald-200 bg-emerald-50 text-emerald-900"
                    : "border-amber-200 bg-amber-50 text-amber-900"
                }`}
              >
                <p className="font-medium mb-1">
                  {selectedOption === currentQuestion.answer_index
                    ? "Correct!"
                    : "Not quite."}
                </p>
                <p>{currentQuestion.explanation}</p>
              </div>
            )}
          </CardContent>

          <CardFooter className="flex justify-end border-t border-border pt-4">
            {!hasSubmittedAnswer ? (
              <Button
                type="button"
                disabled={selectedOption === null}
                onClick={handleCheckAnswer}
                className="bg-indigo-600 hover:bg-indigo-700 text-white"
              >
                Submit Answer
              </Button>
            ) : (
              <Button
                type="button"
                onClick={handleNextQuestion}
                className="bg-indigo-600 hover:bg-indigo-700 text-white"
              >
                {currentIndex + 1 < questions.length
                  ? "Next Question"
                  : "Finish & Save Results"}
                <ArrowRight className="ml-2 h-4 w-4" />
              </Button>
            )}
          </CardFooter>
        </Card>
      )}

      {step === "summary" && (
        <div className="space-y-5">
          <Card className="border-border bg-white shadow-xs">
          <CardHeader>
            <div className="flex items-center gap-2 text-indigo-600 mb-1">
              <CheckCircle2 className="h-5 w-5" />
              <span className="text-sm font-medium">
                Profile & Skill Levels Saved
              </span>
            </div>
            <CardTitle>Skill Verification Summary</CardTitle>
            <CardDescription>
              Quizzed skills reflect your verified diagnostic score. Other
              skills are capped at level 2 until verified.
            </CardDescription>
          </CardHeader>

          <CardContent className="space-y-3">
            {skillLevels.map((skill) => (
              <div
                key={skill.name}
                className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-lg border border-border p-3.5"
              >
                <div className="space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-medium text-foreground">
                      {skill.name}
                    </span>
                    {skill.verified ? (
                      <Badge className="bg-emerald-50 text-emerald-700 border border-emerald-200">
                        <ShieldCheck className="mr-1 h-3.5 w-3.5" />
                        Verified ({skill.correctCount}/{skill.totalQuestions})
                      </Badge>
                    ) : (
                      <Badge
                        variant="secondary"
                        className="bg-amber-50 text-amber-800 border border-amber-200"
                      >
                        <ShieldAlert className="mr-1 h-3.5 w-3.5" />
                        Claimed, not verified
                      </Badge>
                    )}
                    {skill.sources.map((src) => (
                      <Badge
                        key={src}
                        variant="outline"
                        className="text-xs capitalize"
                      >
                        {src}
                      </Badge>
                    ))}
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {skill.evidence}
                  </p>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <Badge variant="outline">
                    Claimed: {skill.claimed_level} (
                    {LEVEL_LABELS[skill.claimed_level]})
                  </Badge>
                  <Badge className="bg-indigo-600 text-white">
                    Verified: {skill.verified_level} (
                    {LEVEL_LABELS[skill.verified_level]})
                  </Badge>
                </div>
              </div>
            ))}

            {otherSkills.length > 0 && (
              <div className="pt-3 border-t border-border space-y-2">
                <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                  Other skills (not used in role matching)
                </p>
                <div className="flex flex-wrap gap-2">
                  {otherSkills.map((skill) => (
                    <Badge
                      key={skill.name}
                      variant="outline"
                      className="text-xs bg-slate-50 text-slate-700"
                      title={skill.evidence}
                    >
                      {skill.name} (Lvl {skill.claimed_level})
                    </Badge>
                  ))}
                </div>
              </div>
            )}
          </CardContent>

          <CardFooter className="flex flex-wrap justify-between gap-3 border-t border-border pt-4">
            <Button
              type="button"
              variant="outline"
              onClick={() => setStep("form")}
            >
              <RotateCcw className="mr-2 h-4 w-4" />
              Edit Profile
            </Button>
            <Button
              type="button"
              onClick={onContinueToCareerMatch}
              className="bg-brand-gradient text-white border-0 shadow-sm"
            >
              Continue to Career Match
              <ArrowRight className="ml-2 h-4 w-4" />
            </Button>
          </CardFooter>
        </Card>

        <Card className="border-indigo-200 bg-indigo-50/40 shadow-xs">
          <CardContent className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 py-5">
            <div>
              <p className="text-sm font-semibold text-foreground">
                Next: see how you match 6 tech roles
              </p>
              <p className="text-xs text-slate-600 mt-0.5">
                View your readiness score, skill gaps, and tailored career
                recommendations.
              </p>
            </div>
            <Button
              type="button"
              onClick={onContinueToCareerMatch}
              className="bg-brand-gradient text-white border-0 shadow-sm shrink-0"
            >
              Go to Career Match
              <ArrowRight className="ml-2 h-4 w-4" />
            </Button>
          </CardContent>
        </Card>
        </div>
      )}
    </div>
  );
}
