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
  Languages,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import {
  GUIDANCE_LANGUAGES,
  type GuidanceLanguage,
} from "@/lib/language";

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
  language: GuidanceLanguage;
  onLanguageChange: (language: GuidanceLanguage) => void;
  onResetAll: () => void;
}

export function Sidebar({
  activeTab,
  onSelectTab,
  progress,
  language,
  onLanguageChange,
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
    <nav className="p-3 flex flex-col gap-1.5">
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
              "flex items-center justify-between gap-2.5 rounded-xl px-3.5 py-2.5 text-sm font-medium transition-all whitespace-nowrap text-left cursor-pointer",
              isActive
                ? "bg-brand-gradient text-white shadow-lg shadow-indigo-600/25"
                : "text-slate-300 hover:bg-slate-900 hover:text-white"
            )}
          >
            <span className="flex items-center gap-2.5">
              <Icon
                className={cn(
                  "h-4 w-4 shrink-0",
                  isActive ? "text-white" : "text-slate-400"
                )}
              />
              {item.label}
            </span>
            {done && (
              <CheckCircle2
                className={cn(
                  "h-4 w-4 shrink-0",
                  isActive ? "text-emerald-300" : "text-emerald-400"
                )}
              />
            )}
          </button>
        );
      })}
    </nav>
  );

  const languageSelector = (
    <div className="px-3 pb-3">
      <label className="block space-y-1.5 rounded-xl border border-slate-800/80 bg-slate-900/70 p-2.5">
        <span className="flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wider text-slate-400">
          <Languages className="h-3.5 w-3.5 text-indigo-400" />
          Guidance language
        </span>
        <select
          value={language}
          onChange={(e) => onLanguageChange(e.target.value as GuidanceLanguage)}
          className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs font-medium text-slate-200 focus:border-indigo-500 focus:outline-none cursor-pointer"
        >
          {GUIDANCE_LANGUAGES.map((lang) => (
            <option key={lang} value={lang}>
              {lang}
            </option>
          ))}
        </select>
      </label>
    </div>
  );

  const resetFooter = (
    <div className="p-3 border-t border-slate-800/80">
      {!confirmingReset ? (
        <button
          type="button"
          onClick={() => setConfirmingReset(true)}
          className="w-full flex items-center gap-2 rounded-xl px-3 py-2 text-xs font-medium text-slate-400 hover:text-red-400 hover:bg-slate-900 transition-colors cursor-pointer"
        >
          <Trash2 className="h-3.5 w-3.5 shrink-0" />
          Reset all data
        </button>
      ) : (
        <div className="space-y-2 rounded-xl border border-red-900/60 bg-red-950/50 p-2.5">
          <p className="text-xs font-medium text-red-200">
            Clear all saved data?
          </p>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              size="sm"
              onClick={handleConfirmReset}
              className="h-7 flex-1 bg-red-600 hover:bg-red-700 text-white text-xs border-0"
            >
              Confirm
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => setConfirmingReset(false)}
              className="h-7 flex-1 text-xs bg-slate-900 border-slate-700 text-slate-200 hover:bg-slate-800"
            >
              Cancel
            </Button>
          </div>
        </div>
      )}
    </div>
  );

  return (
    <aside className="w-full md:w-68 shrink-0 border-b md:border-b-0 md:border-r border-slate-800/80 bg-slate-950 text-slate-300 flex flex-col justify-between">
      <div>
        <div className="p-4 md:p-5 border-b border-slate-800/80 space-y-3.5">
          <div className="flex items-center justify-between gap-2.5">
            <div className="flex items-center gap-3 min-w-0">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-brand-gradient text-white shadow-md shadow-indigo-600/30">
                <Compass className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <h1 className="text-base font-semibold tracking-tight text-white truncate">
                  CareerCompass AI
                </h1>
                <p className="text-xs text-slate-400 truncate">
                  Skill & Career Navigator
                </p>
              </div>
            </div>

            <button
              type="button"
              aria-label="Toggle navigation menu"
              onClick={() => setMobileOpen((prev) => !prev)}
              className="md:hidden inline-flex items-center justify-center rounded-lg p-2 text-slate-300 hover:bg-slate-900 hover:text-white cursor-pointer"
            >
              {mobileOpen ? (
                <X className="h-5 w-5" />
              ) : (
                <Menu className="h-5 w-5" />
              )}
            </button>
          </div>

          {progress.readinessPct !== null && (
            <div className="rounded-xl border border-slate-800 bg-slate-900/90 p-3 space-y-1.5">
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-[11px] uppercase tracking-wider font-medium text-slate-400">
                  Readiness
                </span>
                <span className="text-lg font-bold bg-gradient-to-r from-indigo-400 to-violet-400 bg-clip-text text-transparent">
                  {progress.readinessPct}%
                </span>
              </div>
              {progress.jobReadyLabel && (
                <div className="flex items-baseline justify-between gap-2 border-t border-slate-800/80 pt-1.5">
                  <span className="text-[11px] uppercase tracking-wider font-medium text-slate-400">
                    Job-ready
                  </span>
                  <span className="text-xs font-semibold bg-gradient-to-r from-indigo-300 to-violet-300 bg-clip-text text-transparent">
                    {progress.jobReadyLabel}
                  </span>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Mobile collapsible menu */}
        {mobileOpen && (
          <div className="md:hidden border-b border-slate-800/80 bg-slate-950">
            {navContent}
            {languageSelector}
            {resetFooter}
          </div>
        )}

        {/* Desktop navigation */}
        <div className="hidden md:block">{navContent}</div>
      </div>

      {/* Desktop footer */}
      <div className="hidden md:block">
        {languageSelector}
        {resetFooter}
      </div>
    </aside>
  );
}
