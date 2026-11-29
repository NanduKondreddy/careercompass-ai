"use client";

import { Compass, User, Target, Map, FolderGit2 } from "lucide-react";
import { cn } from "@/lib/utils";

export type NavTab = "Profile" | "Career Match" | "Roadmap" | "Projects";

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
  profileCompleted: boolean;
}

export function Sidebar({
  activeTab,
  onSelectTab,
  profileCompleted,
}: SidebarProps) {
  return (
    <aside className="w-full md:w-64 shrink-0 border-b md:border-b-0 md:border-r border-border bg-white">
      <div className="p-5 border-b border-border flex items-center gap-2.5">
        <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-indigo-600 text-white shadow-xs">
          <Compass className="h-5 w-5" />
        </div>
        <div>
          <h1 className="text-base font-semibold tracking-tight text-foreground">
            CareerCompass AI
          </h1>
          <p className="text-xs text-muted-foreground">Skill & Career Navigator</p>
        </div>
      </div>

      <nav className="p-3 flex md:flex-col gap-1 overflow-x-auto">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectTab(item.id)}
              className={cn(
                "flex items-center justify-between gap-2.5 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors whitespace-nowrap text-left cursor-pointer",
                isActive
                  ? "bg-indigo-50 text-indigo-700"
                  : "text-muted-foreground hover:bg-muted/60 hover:text-foreground"
              )}
            >
              <span className="flex items-center gap-2.5">
                <Icon
                  className={cn(
                    "h-4 w-4 shrink-0",
                    isActive ? "text-indigo-600" : "text-muted-foreground"
                  )}
                />
                {item.label}
              </span>
              {item.id === "Profile" && profileCompleted && (
                <span className="h-2 w-2 rounded-full bg-indigo-600" />
              )}
            </button>
          );
        })}
      </nav>
    </aside>
  );
}
