export type ExperienceLevel = "Beginner" | "Intermediate" | "Advanced";

export type SkillSource =
  | "resume"
  | "GitHub"
  | "typed"
  | "milestone quiz"
  | "project proof";

export interface UserProfile {
  name: string;
  education: string;
  year: string;
  interests: string[];
  currentSkills: string[];
  experienceLevel: ExperienceLevel;
  targetRole: string;
  hoursPerWeek: number;
  targetWeeks: number;
  resumeText: string;
  githubUsername: string;
}

export interface ClaimedSkill {
  name: string;
  claimed_level: number;
  evidence: string;
  sources: SkillSource[];
  isBenchmark: boolean;
}

export interface GitHubLanguageShare {
  language: string;
  bytes: number;
  share: number;
  mappedSkill: string | null;
}

export interface GitHubAnalysisResult {
  username: string;
  repoCount: number;
  languages: GitHubLanguageShare[];
  mappedSkills: Array<{
    name: string;
    claimed_level: number;
    evidence: string;
  }>;
}

export interface DiagnosticQuestion {
  skill: string;
  level: "beginner" | "intermediate";
  question: string;
  options: string[];
  answer_index: number;
  explanation: string;
}

export interface SkillLevelRecord {
  name: string;
  claimed_level: number;
  verified_level: number;
  sources: SkillSource[];
  evidence: string;
  verified: boolean;
  statusLabel: "Verified" | "Claimed, not verified";
  correctCount?: number;
  totalQuestions?: number;
  isBenchmark?: boolean;
}

export interface BenchmarkSkill {
  name: string;
  weight: number;
  required: number;
}

export interface BenchmarkRole {
  role: string;
  skills: BenchmarkSkill[];
}

export interface BenchmarksData {
  levels: Record<string, string>;
  roles: BenchmarkRole[];
}

export interface RoleSkillGap {
  name: string;
  weight: number;
  required: number;
  current: number;
  gapScore: number;
  pointsEarned: number;
  verified: boolean;
  statusLabel: "Verified" | "Claimed, not verified" | "Not started";
}

export interface RoleMatchResult {
  role: string;
  matchPct: number;
  totalPoints: number;
  totalWeight: number;
  gaps: RoleSkillGap[];
  strengths: RoleSkillGap[];
  allSkills: RoleSkillGap[];
}

export interface CareerReason {
  role: string;
  why_it_fits: string;
  first_step: string;
  starter_project: string;
}

export interface ReadinessHistoryEntry {
  role: string;
  matchPct: number;
  time: string;
  jobReadyDate?: string;
}

export type MilestoneStatus = "locked" | "ready" | "passed" | "failed";

export interface RoadmapTask {
  title: string;
  hours: number;
  resource_hint: string;
  done: boolean;
  remedial?: boolean;
  concept?: string;
}

export interface MilestoneQuizQuestion {
  question: string;
  options: string[];
  answer_index: number;
  explanation: string;
  concept: string;
}

export interface InterviewPracticeAttempt {
  answer: string;
  score: number;
  covered: string[];
  missing: string[];
  feedback: string;
  better_answer: string;
  createdAt: string;
}

export interface InterviewQuestion {
  type: "technical" | "behavioral";
  topic: string;
  question: string;
  what_a_good_answer_covers: string;
  attempts?: InterviewPracticeAttempt[];
}

export interface RoadmapWeek {
  week: number;
  focus: string;
  skills: string[];
  tasks: RoadmapTask[];
  milestone: string;
  milestoneStatus: MilestoneStatus;
  scaledDown?: boolean;
  rescheduled?: boolean;
  replannedNote?: string;
  quizScore?: number;
  attempts: number;
  interviewQuestions?: InterviewQuestion[];
}

export interface StoredRoadmap {
  role: string;
  hoursPerWeek: number;
  targetWeeks: number;
  missedWeeks?: number;
  weeks: RoadmapWeek[];
  createdAt: string;
}

export interface ProjectIdea {
  id: string;
  title: string;
  problem: string;
  skills_proven: string[];
  estimated_hours: number;
  difficulty: ExperienceLevel;
}

export interface PrdDbColumn {
  name: string;
  type: string;
  note: string;
}

export interface PrdDbTable {
  table: string;
  columns: PrdDbColumn[];
}

export interface PrdApiEndpoint {
  method: string;
  path: string;
  purpose: string;
}

export interface ProjectPrd {
  summary: string;
  user_stories: string[];
  db_schema: PrdDbTable[];
  api_endpoints: PrdApiEndpoint[];
  edge_cases: string[];
  milestones: string[];
  milestoneDone?: boolean[];
  skills_proven: string[];
}

export interface ProjectProofMilestone {
  milestone: string;
  status: "found" | "partial" | "missing";
  evidence: string;
}

export interface ProjectProofSkill {
  skill: string;
  proven: boolean;
  evidence: string;
}

export interface ProjectProofResult {
  repoUrl: string;
  repoKey: string;
  summary: string;
  milestones: ProjectProofMilestone[];
  skills: ProjectProofSkill[];
  verifiedAt: string;
  readinessDelta?: {
    oldReadiness: number;
    newReadiness: number;
    daysEarlier: number;
    levelledUp: string[];
  };
}

export interface StoredProjectsData {
  role: string;
  projects: ProjectIdea[];
  prds: Record<string, ProjectPrd>;
  proofs?: Record<string, ProjectProofResult>;
  verifiedRepoSkills?: Record<string, string[]>;
}

export interface ExtractedJobSkill {
  name: string;
  in_list: boolean;
  required_level: 2 | 3 | 4;
  must_have: boolean;
}

export interface SavedJobCheck {
  id: string;
  job_title: string;
  skills: ExtractedJobSkill[];
  createdAt: string;
}
