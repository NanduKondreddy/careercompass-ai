# CareerCompass AI

**Know where you stand. Know what to do next.**

An AI-powered career development platform that takes a student from career confusion to a verified, adaptive learning journey. Built for the UnsaidTalks AI-Powered Career Development Hackathon (Unstop, 29 November 2026).

## Demo Video

**Watch the working demo:** [Google Drive video link](https://drive.google.com/file/d/18ejHc30ocBtrE4ke1FkSZUVS_qVm2ahd/view?usp=drivesdk)

## Live App

**Try it here:** [careercompass-ai-blue.vercel.app](https://careercompass-ai-blue.vercel.app)

No sign-up needed. On the Profile page, use **Load demo persona** to fill the form with a sample student, or enter your own details. Use **Reset all data** in the sidebar to start again.

## The Problem

Students rely on scattered resources, generic roadmaps and unstructured advice. They spend time learning without knowing which career fits them, which skills they actually lack, or whether they are making progress.

## Our Solution

CareerCompass AI does not trust self-reported skills. It checks them first, scores the student against fixed role benchmarks, and builds a roadmap that changes as the student proves what they have learned.

1. **Verify:** skills are extracted from the resume, typed skills and GitHub repos, then checked with a short AI quiz.
2. **Match:** the student sees a match score for 6 tech roles and the exact skill gaps for their target role.
3. **Follow:** a week-by-week roadmap fits their weekly hours. Each week ends with a quiz. Fail it and the plan adds help. Pass it and readiness goes up and the plan re-adjusts.
4. **Build:** project ideas that close their gaps, each with a full PRD they can start building from.

## Features

| Feature | What it does | PDF capability covered |
|---|---|---|
| Smart Onboarding and Proof of Skill | Profile form with demo personas. AI extracts skills from resume text. GitHub repos are analysed for languages. Skills are normalised to benchmark names, capped by experience level, and checked with a 2-question-per-skill diagnostic quiz. | User Onboarding, Skill Assessment |
| Career Match and Skill Gap | Match % for 6 roles, computed in code from verified levels. "Not sure" students get 3 AI-explained role recommendations. Gap chart (your level vs required level), ranked top gaps, strengths, readiness % and readiness over time. | Career Exploration, AI Skill Gap Analysis, Progress Tracking |
| Adaptive Roadmap | Week-by-week plan within the student's hours per week, with a warning and suggested timeline when the goal does not fit. Each week ends with a 3-question milestone quiz. Fail: remedial tasks are added on the missed concepts. Pass: skill levels rise, readiness updates, and the remaining weeks are re-planned. Role and topic based interview questions for each week. | Personalised Roadmap, Progress Tracking, Interview Preparation |
| Project Ideas and PRD Generator | 3 project ideas that close the student's top gaps (no to-do apps or tutorial clones). A full PRD for any idea: user stories, database schema, API endpoints, edge cases, build milestones and skills proven. Copy as Markdown. | Project Recommendations |

## How the AI and the Code Work Together

The AI does the language work. Plain code does the scoring, so scores are consistent and explainable.

| Step | Done by |
|---|---|
| Skill extraction from resume | Gemini (JSON output, validated with Zod) |
| GitHub language analysis | Code (GitHub REST API) |
| Diagnostic and milestone quizzes | Gemini writes the questions, code grades them |
| Match %, gaps, readiness | Code, from fixed role benchmarks |
| Career reasons, roadmap, remedial tasks, re-planning | Gemini |
| Hours check and timeline warning | Code |
| Interview questions, project ideas, PRDs | Gemini |
| Saving progress | Browser localStorage |

**Match % formula** (for each role):

```
match % = 100 x sum(weight x min(your level, required level) / required level) / sum(weight)
```

Skill levels: 0 None, 1 Aware, 2 Beginner, 3 Intermediate, 4 Job-ready. Role benchmarks are in `data/benchmarks.json`.

## AI Tools, APIs and Third-Party Services Used

| Tool or service | Used for |
|---|---|
| Google Gemini API, model `gemini-3.5-flash-lite` (fallback `gemini-3.1-flash-lite`) via `@google/genai` | All AI features in the app |
| GitHub REST API | Reading public repo languages for skill evidence |
| Vercel | Hosting |
| Google Antigravity | AI coding assistant used to write the code |
| Claude (Anthropic) | Planning, problem analysis and prompt design |

## Tech Stack

- Next.js (App Router, TypeScript)
- Tailwind CSS and shadcn/ui
- Recharts for charts
- Zod for validating every AI response
- Browser localStorage for saving progress

## Setup Instructions

**Requirements:** Node.js 18 or later, a Gemini API key from [Google AI Studio](https://aistudio.google.com), and a GitHub personal access token (read-only, public repos).

```bash
git clone https://github.com/NanduKondreddy/careercompass-ai.git
cd careercompass-ai
npm install
```

Create a file named `.env.local` in the project root:

```
GEMINI_API_KEY=your_gemini_api_key
GEMINI_MODEL=gemini-3.5-flash-lite
GEMINI_FALLBACK_MODEL=gemini-3.1-flash-lite
GITHUB_TOKEN=your_github_token
```

Run the app:

```bash
npm run dev
```

Open http://localhost:3000.

## How to Test

1. On Profile, choose **Load demo persona → Aspiring Full Stack Developer** and click **Extract Claimed Skills**.
2. Take the diagnostic quiz, then open **Career Match** to see match scores and skill gaps.
3. Open **Roadmap**, tick the Week 1 tasks and take the milestone quiz. Answer wrongly once to see remedial tasks, then pass it to see readiness go up and the plan re-adjust.
4. Open **Projects**, pick an idea and generate its PRD.
5. Click **Reset all data**, load **Undecided student**, and see the AI recommend career paths.
6. Load **Tight timeline** to see the hours warning.

## Project Structure

```
data/benchmarks.json        Role skill benchmarks (6 roles)
src/app/api/                API routes for every AI and GitHub call
src/lib/gemini.ts           Shared Gemini helper (JSON schema, Zod, retry, fallback model)
src/lib/scoring.ts          Match %, gaps and readiness (pure code)
src/lib/roadmap.ts          Hours checks and roadmap helpers
src/lib/skill-normalization.ts  Skill name mapping and level caps
src/components/             Onboarding, Career Match, Roadmap and Projects views
```

## Limitations

- Progress is saved in the browser, so it does not move between devices.
- Uses the free tier of the Gemini API, so heavy use may hit rate limits. The app shows a friendly message and retries with a fallback model.

## Author

Kondreddy Nanda Kumar Reddy
