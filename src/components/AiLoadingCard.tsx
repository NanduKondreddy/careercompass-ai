"use client";

import { useState, useEffect } from "react";
import { Loader2 } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";

interface AiLoadingCardProps {
  messages: string[];
  skeletonCount?: number;
  layout?: "list" | "grid";
  compact?: boolean;
}

export function AiLoadingCard({
  messages,
  skeletonCount = 3,
  layout = "list",
  compact = false,
}: AiLoadingCardProps) {
  const [messageIndex, setMessageIndex] = useState(0);

  useEffect(() => {
    if (messages.length <= 1) return;
    const interval = setInterval(() => {
      setMessageIndex((prev) => (prev + 1) % messages.length);
    }, 2000);
    return () => clearInterval(interval);
  }, [messages]);

  const currentMessage = messages[messageIndex % messages.length] ?? "Working...";

  return (
    <Card className="border-indigo-200 bg-white shadow-xs">
      <CardContent className={compact ? "py-4 space-y-3" : "py-6 space-y-5"}>
        <div className="flex items-center gap-2.5 text-sm font-medium text-indigo-700">
          <Loader2 className="h-4 w-4 animate-spin shrink-0 text-indigo-600" />
          <span>{currentMessage}</span>
        </div>

        {skeletonCount > 0 && (
          <div
            className={
              layout === "grid"
                ? "grid grid-cols-1 md:grid-cols-3 gap-4"
                : "space-y-3"
            }
          >
            {Array.from({ length: skeletonCount }).map((_, idx) => (
              <div
                key={idx}
                className="rounded-lg border border-slate-200 bg-slate-50/70 p-3.5 space-y-2 animate-pulse"
              >
                <div className="h-4 w-2/3 rounded bg-slate-200" />
                <div className="h-3 w-full rounded bg-slate-200/80" />
                <div className="h-3 w-4/5 rounded bg-slate-200/60" />
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
