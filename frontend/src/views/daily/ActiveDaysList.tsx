import { formatActivitySummary } from "../../lib/date";
import type { ActivityDay } from "../../types";

export interface ActiveDaysListProps {
  activeDate: string;
  recentDays: ActivityDay[];
  onSelectDate: (date: string) => void;
}

export default function ActiveDaysList({
  activeDate,
  recentDays,
  onSelectDate,
}: ActiveDaysListProps) {
  return (
    <div className="rounded-2xl border border-sand-200 bg-white p-4 shadow-xs dark:border-obsidian-700 dark:bg-obsidian-900">
      <h3 className="mb-3 text-sm font-bold text-stone-900 dark:text-[#f3f1ec]">Active Days</h3>
      {recentDays.length === 0 ? (
        <p className="text-xs text-stone-400">No active days yet.</p>
      ) : (
        <div className="space-y-1.5">
          {recentDays.map((d) => (
            <button
              key={d.date}
              type="button"
              onClick={() => onSelectDate(d.date)}
              title={formatActivitySummary(d)}
              className={`flex w-full items-center justify-between rounded-xl border px-3 py-2 text-left transition ${
                d.date === activeDate
                  ? "border-sage-400 bg-sage-100/70 dark:border-sage-500/60 dark:bg-sage-500/18"
                  : "border-sand-200 bg-sand-50/70 hover:border-sage-400 dark:border-obsidian-700 dark:bg-obsidian-800/80 dark:hover:border-sage-500/60 dark:hover:bg-obsidian-800"
              }`}
            >
              <div className="min-w-0">
                <div className="font-mono text-xs font-bold text-stone-900 dark:text-[#f3f1ec]">
                  {d.date}
                </div>
                <div className="truncate text-[11px] text-stone-500 dark:text-stone-400">
                  {d.topic_names}
                </div>
              </div>
              <span className="ml-2 rounded-full bg-white px-2 py-0.5 text-[11px] font-semibold text-stone-600 dark:bg-obsidian-900 dark:text-stone-300">
                {d.entry_count}
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
