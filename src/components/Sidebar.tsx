"use client";

import { useState } from "react";
import {
  Compass,
  User,
  Target,
  Map,
  FolderGit2,
  Menu,
  X,
  Trash2,
  CheckCircle2,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";

export type NavTab = "Profile" | "Career Match" | "Roadmap" | "Projects";

export interface SidebarProgress {
  profileDone: boolean;
  targetRoleSet: boolean;
  roadmapExists: boolean;
  prdExists: boolean;
  readinessPct: number | null;
  jobReadyLabel: string | null;
}

const NAV_ITEMS: Array<{
  id: NavTab;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: "Profile", label: "Profile", icon: User },
  { id: "Career Match", label: "Career Match", icon: Target },
  { id: "Roadmap", label: "Roadmap", icon: Map },
  { id: "Projects", label: "Projects", icon: FolderGit2 },
];

interface SidebarProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  progress: SidebarProgress;
  onResetAll: () => void;
}

export function Sidebar({
  activeTab,
  onSelectTab,
  progress,
  onResetAll,
}: SidebarProps) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [confirmingReset, setConfirmingReset] = useState(false);

  function handleNavClick(tab: NavTab) {
    onSelectTab(tab);
    setMobileOpen(false);
  }

  function handleConfirmReset() {
    setConfirmingReset(false);
    setMobileOpen(false);
    onResetAll();
  }

  function isStepDone(tab: NavTab): boolean {
    if (tab === "Profile") return progress.profileDone;
    if (tab === "Career Match") return progress.targetRoleSet;
    if (tab === "Roadmap") return progress.roadmapExists;
    if (tab === "Projects") return progress.prdExists;
    return false;
  }

  const navContent = (
    <nav className="p-3 flex flex-col gap-1">
      {NAV_ITEMS.map((item) => {
        const Icon = item.icon;
        const isActive = activeTab === item.id;
        const done = isStepDone(item.id);
        return (
          <button
            key={item.id}
            type="button"
            onClick={() => handleNavClick(item.id)}
            className={cn(
              "flex items-center justify-between gap-2.5 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors whitespace-nowrap text-left cursor-pointer",
              isActive
                ? "bg-indigo-50 text-indigo-700"
                : "text-slate-600 hover:bg-muted/60 hover:text-foreground"
            )}
          >
            <span className="flex items-center gap-2.5">
              <Icon
                className={cn(
                  "h-4 w-4 shrink-0",
                  isActive ? "text-indigo-600" : "text-slate-500"
                )}
              />
              {item.label}
            </span>
            {done && (
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
            )}
          </button>
        );
      })}
    </nav>
  );

  const resetFooter = (
    <div className="p-3 border-t border-border">
      {!confirmingReset ? (
        <button
          type="button"
          onClick={() => setConfirmingReset(true)}
          className="w-full flex items-center gap-2 rounded-lg px-3 py-2 text-xs font-medium text-slate-600 hover:text-red-600 hover:bg-red-50/70 transition-colors cursor-pointer"
        >
          <Trash2 className="h-3.5 w-3.5 shrink-0" />
          Reset all data
        </button>
      ) : (
        <div className="space-y-2 rounded-lg border border-red-200 bg-red-50 p-2.5">
          <p className="text-xs font-medium text-red-900">
            Clear all saved data?
          </p>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              size="sm"
              onClick={handleConfirmReset}
              className="h-7 flex-1 bg-red-600 hover:bg-red-700 text-white text-xs"
            >
              Confirm
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => setConfirmingReset(false)}
              className="h-7 flex-1 text-xs"
            >
              Cancel
            </Button>
          </div>
        </div>
      )}
    </div>
  );

  return (
    <aside className="w-full md:w-64 shrink-0 border-b md:border-b-0 md:border-r border-border bg-white flex flex-col justify-between">
      <div>
        <div className="p-4 md:p-5 border-b border-border flex items-center justify-between gap-2.5">
          <div className="space-y-2 min-w-0">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-indigo-600 text-white shadow-xs">
                <Compass className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <h1 className="text-base font-semibold tracking-tight text-foreground truncate">
                  CareerCompass AI
                </h1>
                <p className="text-xs text-slate-600 truncate">
                  Skill & Career Navigator
                </p>
              </div>
            </div>

            {progress.readinessPct !== null && (
              <div className="space-y-1">
                <Badge className="bg-indigo-50 text-indigo-700 border border-indigo-200 text-xs font-medium">
                  Readiness: {progress.readinessPct}%
                </Badge>
                {progress.jobReadyLabel && (
                  <p className="text-xs text-slate-600 font-medium">
                    Job-ready: {progress.jobReadyLabel}
                  </p>
                )}
              </div>
            )}
          </div>

          <button
            type="button"
            aria-label="Toggle navigation menu"
            onClick={() => setMobileOpen((prev) => !prev)}
            className="md:hidden inline-flex items-center justify-center rounded-lg p-2 text-slate-600 hover:bg-muted/60 hover:text-foreground cursor-pointer"
          >
            {mobileOpen ? (
              <X className="h-5 w-5" />
            ) : (
              <Menu className="h-5 w-5" />
            )}
          </button>
        </div>

        {/* Mobile collapsible menu */}
        {mobileOpen && (
          <div className="md:hidden border-b border-border">
            {navContent}
            {resetFooter}
          </div>
        )}

        {/* Desktop navigation */}
        <div className="hidden md:block">{navContent}</div>
      </div>

      {/* Desktop footer */}
      <div className="hidden md:block">{resetFooter}</div>
    </aside>
  );
}
