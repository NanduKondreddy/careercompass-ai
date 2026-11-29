import type {
  RoadmapTask,
  RoadmapWeek,
  RoleSkillGap,
  StoredRoadmap,
} from "@/types/career";

export function normalizeWeekHours(
  tasks: Array<{ title: string; hours: number; resource_hint: string }>,
  hoursPerWeek: number
): { tasks: RoadmapTask[]; scaledDown: boolean } {
  const totalHours = tasks.reduce((sum, t) => sum + Math.max(0, t.hours), 0);

  if (totalHours <= hoursPerWeek || totalHours === 0) {
    return {
      tasks: tasks.map((t) => ({
        title: t.title,
        hours: Math.round(Math.max(0.5, t.hours) * 10) / 10,
        resource_hint: t.resource_hint,
        done: false,
      })),
      scaledDown: false,
    };
  }

  const factor = hoursPerWeek / totalHours;
  const scaledTasks: RoadmapTask[] = tasks.map((t) => ({
    title: t.title,
    hours: Math.max(0.5, Math.floor(t.hours * factor * 10) / 10),
    resource_hint: t.resource_hint,
    done: false,
  }));

  // Ensure sum strictly <= hoursPerWeek after minimum floor
  let currentSum = scaledTasks.reduce((sum, t) => sum + t.hours, 0);
  if (currentSum > hoursPerWeek) {
    let idx = 0;
    while (currentSum > hoursPerWeek && idx < scaledTasks.length) {
      const excess = Math.round((currentSum - hoursPerWeek) * 10) / 10;
      const reducible = Math.max(0, scaledTasks[idx].hours - 0.5);
      const cut = Math.min(reducible, excess);
      if (cut > 0) {
        scaledTasks[idx].hours =
          Math.round((scaledTasks[idx].hours - cut) * 10) / 10;
        currentSum = Math.round((currentSum - cut) * 10) / 10;
      }
      idx += 1;
    }
  }

  return {
    tasks: scaledTasks,
    scaledDown: true,
  };
}

export function calculateGapHoursNeeded(gaps: RoleSkillGap[]): number {
  return gaps.reduce((sum, gap) => {
    const deficit = Math.max(0, gap.required - gap.current);
    return sum + deficit * 6;
  }, 0);
}

export function getTotalWeekHours(week: RoadmapWeek): number {
  const sum = week.tasks.reduce((acc, t) => acc + t.hours, 0);
  return Math.round(sum * 10) / 10;
}

export function getBaseWeekHours(week: RoadmapWeek): number {
  const sum = week.tasks
    .filter((t) => !t.remedial)
    .reduce((acc, t) => acc + t.hours, 0);
  return Math.round(sum * 10) / 10;
}

export function getRemedialWeekHours(week: RoadmapWeek): number {
  const sum = week.tasks
    .filter((t) => t.remedial)
    .reduce((acc, t) => acc + t.hours, 0);
  return Math.round(sum * 10) / 10;
}

export function countMilestonesDone(roadmap: StoredRoadmap | null): number {
  if (!roadmap || !Array.isArray(roadmap.weeks)) return 0;
  return roadmap.weeks.filter((w) => w.milestoneStatus === "passed").length;
}

export function getInterviewReadinessStats(roadmap: StoredRoadmap | null): {
  practisedCount: number;
  readinessPct: number | null;
} {
  if (!roadmap || !Array.isArray(roadmap.weeks)) {
    return { practisedCount: 0, readinessPct: null };
  }

  let practisedCount = 0;
  let totalBestScore = 0;

  for (const week of roadmap.weeks) {
    for (const iq of week.interviewQuestions ?? []) {
      if (iq.attempts && iq.attempts.length > 0) {
        const bestScore = Math.max(...iq.attempts.map((a) => a.score));
        practisedCount += 1;
        totalBestScore += bestScore;
      }
    }
  }

  if (practisedCount === 0) {
    return { practisedCount: 0, readinessPct: null };
  }

  const readinessPct = Math.round((totalBestScore / practisedCount) * 10);
  return { practisedCount, readinessPct };
}
