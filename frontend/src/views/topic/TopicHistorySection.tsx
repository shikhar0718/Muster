import { Plus } from "lucide-react";
import MarkdownRenderer from "../../components/common/MarkdownRenderer";
import type { NavigateFn, TopicDetail } from "../../types";

export interface TopicHistorySectionProps {
  topic: TopicDetail;
  serverToday: string;
  onNavigate: NavigateFn;
  onLogSession: () => void;
}

export default function TopicHistorySection({
  topic,
  onNavigate,
  onLogSession,
}: TopicHistorySectionProps) {
  return (
    <section className="rounded-2xl border border-sand-200 bg-white p-5 shadow-xs dark:border-obsidian-700 dark:bg-obsidian-900">
      <div className="mb-3 flex items-center justify-between">
        <h2 className="text-base font-bold text-stone-900 dark:text-[#f3f1ec]">
          Daily Learning History ({topic.logs.length})
        </h2>
        <button
          type="button"
          onClick={onLogSession}
          className="inline-flex items-center gap-1 rounded-xl border border-sand-200 bg-sand-50 px-3 py-1.5 text-xs font-semibold text-stone-700 hover:bg-sand-100 dark:border-obsidian-700 dark:bg-obsidian-800 dark:text-stone-200 dark:hover:bg-obsidian-700"
        >
          <Plus className="h-3.5 w-3.5" />
          Log Session
        </button>
      </div>
      {topic.logs.length === 0 ? (
        <p className="text-sm text-stone-400">No learning sessions logged for this topic yet.</p>
      ) : (
        <div className="space-y-2.5">
          {topic.logs.map((log) => (
            <div
              key={log.id}
              className="rounded-xl border border-sand-200 bg-sand-50/70 p-3.5 dark:border-obsidian-700 dark:bg-obsidian-800/75"
            >
              <div className="mb-1 flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => onNavigate("daily", { date: log.learned_date })}
                  className="rounded-lg border border-sand-200 bg-white px-2.5 py-0.5 font-mono text-xs font-bold text-stone-700 hover:border-sage-400 dark:border-obsidian-700 dark:bg-obsidian-900 dark:text-stone-200 dark:hover:border-sage-500/60"
                >
                  {log.learned_date}
                </button>
                <strong className="text-sm text-stone-900 dark:text-[#f3f1ec]">{log.title}</strong>
                {log.duration_minutes != null && (
                  <span className="rounded-full bg-sand-200 px-2 py-0.5 text-[11px] font-medium text-stone-700 dark:bg-obsidian-700 dark:text-stone-200">
                    {log.duration_minutes} min
                  </span>
                )}
              </div>
              {log.notes && <MarkdownRenderer content={log.notes} />}
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
