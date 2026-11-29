"use client";

import { useState, useCallback, useEffect } from "react";
import { Lock, Loader2 } from "lucide-react";
import {
  Sidebar,
  type NavTab,
  type SidebarProgress,
} from "@/components/Sidebar";
import {
  OnboardingFlow,
  STORAGE_PROFILE_KEY,
  STORAGE_SKILLS_KEY,
} from "@/components/OnboardingFlow";
import { CareerMatchView } from "@/components/CareerMatchView";
import {
  RoadmapView,
  STORAGE_ROADMAP_KEY,
} from "@/components/RoadmapView";
import {
  ProjectsView,
  STORAGE_PROJECTS_KEY,
} from "@/components/ProjectsView";
import {
  scoreAllRoles,
  getTargetRoleResult,
  calculateJobReadyEstimate,
  getUntickedRemedialHours,
} from "@/lib/scoring";
import {
  getSavedGuidanceLanguage,
  STORAGE_LANGUAGE_KEY,
  type GuidanceLanguage,
} from "@/lib/language";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import type {
  SkillLevelRecord,
  StoredProjectsData,
  StoredRoadmap,
  UserProfile,
} from "@/types/career";

export const STORAGE_ACTIVE_TAB_KEY = "careercompass_active_tab";
const VALID_TABS: NavTab[] = ["Profile", "Career Match", "Roadmap", "Projects"];

function isValidTab(value: string | null): value is NavTab {
  return Boolean(value && VALID_TABS.includes(value as NavTab));
}

function readSidebarProgress(): SidebarProgress {
  try {
    const rawProfile = localStorage.getItem(STORAGE_PROFILE_KEY);
    const rawSkills = localStorage.getItem(STORAGE_SKILLS_KEY);
    const rawRoadmap = localStorage.getItem(STORAGE_ROADMAP_KEY);
    const rawProjects = localStorage.getItem(STORAGE_PROJECTS_KEY);

    const profile = rawProfile
      ? (JSON.parse(rawProfile) as UserProfile)
      : null;
    const skills = rawSkills
      ? (JSON.parse(rawSkills) as SkillLevelRecord[])
      : [];
    const roadmap = rawRoadmap
      ? (JSON.parse(rawRoadmap) as StoredRoadmap)
      : null;
    const projects = rawProjects
      ? (JSON.parse(rawProjects) as StoredProjectsData)
      : null;

    const profileDone = Boolean(profile && skills.length > 0);
    const targetRoleSet = Boolean(
      profile?.targetRole && profile.targetRole !== "Not sure"
    );
    const roadmapExists = Boolean(roadmap && roadmap.weeks?.length > 0);
    const prdExists = Boolean(
      projects?.prds && Object.keys(projects.prds).length > 0
    );

    let readinessPct: number | null = null;
    let jobReadyLabel: string | null = null;
    if (profileDone && profile) {
      const results = scoreAllRoles(skills);
      const target = getTargetRoleResult(
        results,
        profile.targetRole ?? "Not sure"
      );
      if (target) {
        readinessPct = target.matchPct;
        const remedialHours = getUntickedRemedialHours(roadmap);
        const missedWeeks = roadmap?.missedWeeks ?? 0;
        const estimate = calculateJobReadyEstimate(
          target.gaps,
          profile.hoursPerWeek,
          remedialHours,
          missedWeeks
        );
        jobReadyLabel =
          estimate.remainingHours === 0
            ? "Benchmark met"
            : estimate.jobReadyDateLabel;
      }
    }

    return {
      profileDone,
      targetRoleSet,
      roadmapExists,
      prdExists,
      readinessPct,
      jobReadyLabel,
    };
  } catch {
    return {
      profileDone: false,
      targetRoleSet: false,
      roadmapExists: false,
      prdExists: false,
      readinessPct: null,
      jobReadyLabel: null,
    };
  }
}

export default function HomePage() {
  const [activeTab, setActiveTab] = useState<NavTab>("Profile");
  const [profileCompleted, setProfileCompleted] = useState(false);
  const [sidebarProgress, setSidebarProgress] = useState<SidebarProgress>({
    profileDone: false,
    targetRoleSet: false,
    roadmapExists: false,
    prdExists: false,
    readinessPct: null,
    jobReadyLabel: null,
  });
  const [hydrated, setHydrated] = useState(false);
  const [resetCounter, setResetCounter] = useState(0);
  const [regenerateRoadmapTrigger, setRegenerateRoadmapTrigger] = useState(0);
  const [language, setLanguage] = useState<GuidanceLanguage>("English");

  const handleLanguageChange = useCallback((nextLang: GuidanceLanguage) => {
    setLanguage(nextLang);
    try {
      localStorage.setItem(STORAGE_LANGUAGE_KEY, nextLang);
    } catch {
      // Ignore storage errors
    }
  }, []);

  const refreshSidebarProgress = useCallback(() => {
    setSidebarProgress(readSidebarProgress());
  }, []);

  const handleSelectTab = useCallback(
    (tab: NavTab) => {
      setActiveTab(tab);
      try {
        localStorage.setItem(STORAGE_ACTIVE_TAB_KEY, tab);
      } catch {
        // Ignore storage errors
      }
      refreshSidebarProgress();
    },
    [refreshSidebarProgress]
  );

  const handleResetAll = useCallback(() => {
    try {
      const keysToRemove = Object.keys(localStorage).filter((k) =>
        k.startsWith("careercompass_")
      );
      for (const key of keysToRemove) {
        localStorage.removeItem(key);
      }
    } catch {
      // Ignore storage errors
    }
    setProfileCompleted(false);
    setSidebarProgress({
      profileDone: false,
      targetRoleSet: false,
      roadmapExists: false,
      prdExists: false,
      readinessPct: null,
      jobReadyLabel: null,
    });
    setActiveTab("Profile");
    setLanguage("English");
    setResetCounter((c) => c + 1);
  }, []);

  useEffect(() => {
    let cancelled = false;
    queueMicrotask(() => {
      if (cancelled) return;
      try {
        const nextProgress = readSidebarProgress();
        setSidebarProgress(nextProgress);
        setProfileCompleted(nextProgress.profileDone);
        setLanguage(getSavedGuidanceLanguage());

        const savedTab = localStorage.getItem(STORAGE_ACTIVE_TAB_KEY);
        if (isValidTab(savedTab)) {
          setActiveTab(savedTab);
        } else if (nextProgress.profileDone) {
          setActiveTab("Career Match");
        }
      } catch {
        // Ignore storage errors
      } finally {
        setHydrated(true);
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const handleProfileSaved = useCallback(
    (saved: boolean) => {
      setProfileCompleted(saved);
      refreshSidebarProgress();
    },
    [refreshSidebarProgress]
  );

  const renderContent = () => {
    if (!hydrated) {
      return (
        <div className="flex items-center justify-center py-20 text-slate-600">
          <Loader2 className="h-5 w-5 animate-spin mr-2 text-indigo-600" />
          Loading...
        </div>
      );
    }

    if (activeTab === "Profile") {
      return (
        <OnboardingFlow
          key={resetCounter}
          onProfileSaved={handleProfileSaved}
          onContinueToCareerMatch={() => handleSelectTab("Career Match")}
        />
      );
    }

    if (!profileCompleted) {
      return (
        <div className="max-w-xl mx-auto mt-12">
          <Card className="border-border bg-white shadow-xs text-center">
            <CardHeader className="items-center">
              <div className="flex h-12 w-12 items-center justify-center rounded-full bg-indigo-50 text-indigo-600 mb-2">
                <Lock className="h-6 w-6" />
              </div>
              <CardTitle>{activeTab}</CardTitle>
              <CardDescription>Complete your profile first</CardDescription>
            </CardHeader>
            <CardContent>
              <Button
                type="button"
                onClick={() => handleSelectTab("Profile")}
                className="bg-indigo-600 hover:bg-indigo-700 text-white"
              >
                Go to Profile
              </Button>
            </CardContent>
          </Card>
        </div>
      );
    }

    if (activeTab === "Career Match") {
      return (
        <CareerMatchView
          language={language}
          onGoToRoadmap={() => handleSelectTab("Roadmap")}
          onGoToRoadmapAndRegenerate={() => {
            setRegenerateRoadmapTrigger((c) => c + 1);
            handleSelectTab("Roadmap");
          }}
          onProgressChange={refreshSidebarProgress}
        />
      );
    }

    if (activeTab === "Roadmap") {
      return (
        <RoadmapView
          language={language}
          onGoToCareerMatch={() => handleSelectTab("Career Match")}
          onGoToProjects={() => handleSelectTab("Projects")}
          onProgressChange={refreshSidebarProgress}
          regenerateTrigger={regenerateRoadmapTrigger}
        />
      );
    }

    return (
      <ProjectsView
        language={language}
        onGoToCareerMatch={() => handleSelectTab("Career Match")}
        onProgressChange={refreshSidebarProgress}
      />
    );
  };

  return (
    <div className="min-h-screen flex flex-col md:flex-row bg-slate-50/70 text-foreground">
      <Sidebar
        activeTab={activeTab}
        onSelectTab={handleSelectTab}
        progress={sidebarProgress}
        language={language}
        onLanguageChange={handleLanguageChange}
        onResetAll={handleResetAll}
      />

      <main className="flex-1 min-w-0 p-4 sm:p-6 md:p-10 overflow-y-auto overflow-x-hidden">
        {renderContent()}
      </main>
    </div>
  );
}
