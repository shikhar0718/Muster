import { Layers } from "lucide-react";
import { formatActivitySummary, shiftIsoDate } from "../../lib/date";
import type { ActivityDay } from "../../types";

export interface ActivityHeatmapProps {
  today: string;
  anchorDate?: string;
  isOfflinePreview?: boolean;
  activityDays: Record<string, ActivityDay>;
  onSelectDate: (date: string) => void;
}

export default function ActivityHeatmap({
  today,
  anchorDate,
  isOfflinePreview = false,
  activityDays,
  onSelectDate,
}: ActivityHeatmapProps) {
  const effectiveAnchor = today || anchorDate || "";
  if (!effectiveAnchor) return null;
  const heatmapDates = Array.from({ length: 28 }, (_, i) => shiftIsoDate(effectiveAnchor, i - 27));

  return (
    <div className="rounded-2xl border border-sand-200 bg-white p-5 shadow-xs dark:border-obsidian-700 dark:bg-obsidian-900">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Layers className="h-4 w-4 text-sage-600 dark:text-sage-400" />
          <h2 className="text-sm font-bold text-stone-900 dark:text-[#f3f1ec]">
            Last 28 Days Activity
          </h2>
        </div>
        <span className="text-xs text-stone-400">
          {isOfflinePreview
            ? "Offline preview anchored to last active day"
            : "Click any day to inspect what you learned"}
        </span>
      </div>
      <div className="grid grid-cols-14 gap-1.5 sm:grid-cols-28">
        {heatmapDates.map((d) => {
          const info = activityDays[d];
          const count = info?.entry_count || 0;
          const tone =
            count >= 3
              ? "bg-sage-600 text-white"
              : count === 2
              ? "bg-sage-400 text-white dark:bg-sage-500"
              : count === 1
              ? "bg-sage-200 text-sage-900 dark:bg-sage-600/45 dark:text-sage-100"
              : "bg-sand-100 text-stone-400 dark:bg-obsidian-800 dark:text-stone-400";
          return (
            <button
              key={d}
              type="button"
              onClick={() => onSelectDate(d)}
              title={
                info
                  ? `${d}: ${formatActivitySummary(info)} — ${info.topic_names || ""}`
                  : `${d}: No activity`
              }
              className={`flex h-8 items-center justify-center rounded-lg text-[10px] font-bold transition hover:ring-2 hover:ring-sage-400 ${tone} ${
                d === today ? "ring-2 ring-sage-700 dark:ring-sage-300" : ""
              }`}
            >
              {d.slice(8)}
            </button>
          );
        })}
      </div>
    </div>
  );
}
