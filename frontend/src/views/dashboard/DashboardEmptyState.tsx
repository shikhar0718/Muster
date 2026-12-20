import { BookOpen, Plus } from "lucide-react";

export interface DashboardEmptyStateProps {
  today: string;
  onLogToday: () => void;
  onCreateSubject: () => void;
  onSeedSample: () => void;
}

export default function DashboardEmptyState({
  today,
  onLogToday,
  onCreateSubject,
  onSeedSample,
}: DashboardEmptyStateProps) {
  return (
    <div className="space-y-6">
      <div className="rounded-3xl border border-sage-200 bg-gradient-to-br from-sage-100 via-sage-50 to-sand-100 p-8 shadow-sm dark:border-obsidian-700 dark:from-[#17231e] dark:via-obsidian-900 dark:to-[#1d1b17]">
        <div className="inline-flex items-center gap-1.5 rounded-full border border-sage-200 bg-white/80 px-3 py-1 text-xs font-semibold text-sage-800 dark:border-sage-500/30 dark:bg-sage-500/15 dark:text-sage-200">
          <BookOpen className="h-3.5 w-3.5" />
          Personal Knowledge Base
        </div>
        <h1 className="mt-3 text-3xl font-extrabold tracking-tight text-stone-900 dark:text-[#f3f1ec]">
          Build your second brain, one day at a time.
        </h1>
        <p className="mt-2 max-w-2xl text-sm text-stone-600 dark:text-stone-300">
          Organize Subjects → Topics → Concepts with live Markdown study files, log what you learn every day, search topics instantly, and revisit any date.
        </p>
        <div className="mt-6 flex flex-wrap gap-3">
          <button
            type="button"
            onClick={onLogToday}
            className="inline-flex items-center gap-2 rounded-xl bg-sage-600 px-4 py-2.5 text-sm font-bold text-white shadow-xs transition hover:bg-sage-700 dark:hover:bg-sage-500"
          >
            <Plus className="h-4 w-4" />
            Log Today&apos;s Learning
          </button>
          <button
            type="button"
            onClick={onCreateSubject}
            className="inline-flex items-center gap-2 rounded-xl border border-sand-300 bg-white px-4 py-2.5 text-sm font-semibold text-stone-800 transition hover:bg-sand-50 dark:border-obsidian-700 dark:bg-obsidian-800 dark:text-stone-100 dark:hover:bg-obsidian-700"
          >
            Create First Subject
          </button>
          <button
            type="button"
            onClick={onSeedSample}
            disabled={!today}
            className="inline-flex items-center gap-2 rounded-xl border border-sage-300 bg-sage-50/80 px-4 py-2.5 text-sm font-semibold text-sage-800 transition hover:bg-sage-100 disabled:cursor-not-allowed disabled:opacity-50 dark:border-sage-500/35 dark:bg-sage-500/15 dark:text-sage-200 dark:hover:bg-sage-500/25"
          >
            {today ? `Load Sample Data (${today})` : "Load Sample Data (requires online time)"}
          </button>
        </div>
      </div>
    </div>
  );
}
