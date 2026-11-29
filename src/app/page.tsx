"use client";

import { useState, useCallback, useEffect } from "react";
import { Lock, Clock, Loader2 } from "lucide-react";
import { Sidebar, type NavTab } from "@/components/Sidebar";
import {
  OnboardingFlow,
  STORAGE_PROFILE_KEY,
  STORAGE_SKILLS_KEY,
} from "@/components/OnboardingFlow";
import { CareerMatchView } from "@/components/CareerMatchView";
import { RoadmapView } from "@/components/RoadmapView";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";

export const STORAGE_ACTIVE_TAB_KEY = "careercompass_active_tab";
const VALID_TABS: NavTab[] = ["Profile", "Career Match", "Roadmap", "Projects"];

function isValidTab(value: string | null): value is NavTab {
  return Boolean(value && VALID_TABS.includes(value as NavTab));
}

export default function HomePage() {
  const [activeTab, setActiveTab] = useState<NavTab>("Profile");
  const [profileCompleted, setProfileCompleted] = useState(false);
  const [hydrated, setHydrated] = useState(false);

  const handleSelectTab = useCallback((tab: NavTab) => {
    setActiveTab(tab);
    try {
      localStorage.setItem(STORAGE_ACTIVE_TAB_KEY, tab);
    } catch {
      // Ignore storage errors
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    queueMicrotask(() => {
      if (cancelled) return;
      try {
        const hasProfile = Boolean(localStorage.getItem(STORAGE_PROFILE_KEY));
        const hasSkills = Boolean(localStorage.getItem(STORAGE_SKILLS_KEY));
        const isComplete = hasProfile && hasSkills;
        setProfileCompleted(isComplete);

        const savedTab = localStorage.getItem(STORAGE_ACTIVE_TAB_KEY);
        if (isValidTab(savedTab)) {
          setActiveTab(savedTab);
        } else if (isComplete) {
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

  const handleProfileSaved = useCallback((saved: boolean) => {
    setProfileCompleted(saved);
  }, []);

  const renderContent = () => {
    if (!hydrated) {
      return (
        <div className="flex items-center justify-center py-20 text-muted-foreground">
          <Loader2 className="h-5 w-5 animate-spin mr-2 text-indigo-600" />
          Loading...
        </div>
      );
    }

    if (activeTab === "Profile") {
      return (
        <OnboardingFlow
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
        <CareerMatchView onGoToRoadmap={() => handleSelectTab("Roadmap")} />
      );
    }

    if (activeTab === "Roadmap") {
      return (
        <RoadmapView
          onGoToCareerMatch={() => handleSelectTab("Career Match")}
        />
      );
    }

    return (
      <div className="max-w-xl mx-auto mt-12">
        <Card className="border-border bg-white shadow-xs text-center">
          <CardHeader className="items-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-full bg-indigo-50 text-indigo-600 mb-2">
              <Clock className="h-6 w-6" />
            </div>
            <CardTitle>{activeTab}</CardTitle>
            <CardDescription>Coming next</CardDescription>
          </CardHeader>
          <CardContent>
            <Button
              type="button"
              variant="outline"
              onClick={() => handleSelectTab("Career Match")}
            >
              Back to Career Match
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  };

  return (
    <div className="min-h-screen flex flex-col md:flex-row bg-slate-50/70 text-foreground">
      <Sidebar
        activeTab={activeTab}
        onSelectTab={handleSelectTab}
        profileCompleted={profileCompleted}
      />

      <main className="flex-1 p-6 md:p-10 overflow-y-auto">
        {renderContent()}
      </main>
    </div>
  );
}
