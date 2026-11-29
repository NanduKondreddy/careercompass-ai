import benchmarksJson from "../../data/benchmarks.json";
import type { BenchmarksData } from "@/types/career";

export const benchmarks: BenchmarksData = benchmarksJson;

export const LEVEL_LABELS: Record<number, string> = {
  0: benchmarks.levels["0"] ?? "None",
  1: benchmarks.levels["1"] ?? "Aware",
  2: benchmarks.levels["2"] ?? "Beginner",
  3: benchmarks.levels["3"] ?? "Intermediate",
  4: benchmarks.levels["4"] ?? "Job-ready",
};

export function getBenchmarkRoles(): string[] {
  return benchmarks.roles.map((r) => r.role);
}

export function getAllBenchmarkSkills(): string[] {
  const unique = new Set<string>();
  for (const role of benchmarks.roles) {
    for (const skill of role.skills) {
      unique.add(skill.name);
    }
  }
  return Array.from(unique);
}
