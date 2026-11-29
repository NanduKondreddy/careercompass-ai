"use client";

import { useState, useCallback } from "react";
import { Lock } from "lucide-react";
import { Sidebar, type NavTab } from "@/components/Sidebar";
import { OnboardingFlow } from "@/components/OnboardingFlow";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";

export default function HomePage() {
  const [activeTab, setActiveTab] = useState<NavTab>("Profile");
  const [profileCompleted, setProfileCompleted] = useState(false);

  const handleProfileSaved = useCallback((saved: boolean) => {
    setProfileCompleted(saved);
  }, []);

  return (
    <div className="min-h-screen flex flex-col md:flex-row bg-slate-50/70 text-foreground">
      <Sidebar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        profileCompleted={profileCompleted}
      />

      <main className="flex-1 p-6 md:p-10 overflow-y-auto">
        {activeTab === "Profile" ? (
          <OnboardingFlow
            onProfileSaved={handleProfileSaved}
            onContinueToCareerMatch={() => setActiveTab("Career Match")}
          />
        ) : (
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
                  onClick={() => setActiveTab("Profile")}
                  className="bg-indigo-600 hover:bg-indigo-700 text-white"
                >
                  Go to Profile
                </Button>
              </CardContent>
            </Card>
          </div>
        )}
      </main>
    </div>
  );
}
