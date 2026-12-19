import React from "react";
import { ArrowRight, BookOpen, Clock, FileText, Pencil, Trash2 } from "lucide-react";
import MarkdownRenderer from "./MarkdownRenderer";
import { HighlightMatch } from "./CommandSearchModal";

export const MASTERY_STYLES = {
  learning:
    "bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-500/30",
  familiar:
    "bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-500/15 dark:text-indigo-300 dark:border-indigo-500/30",
  mastered:
    "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/30",
};

export function MasteryBadge({ mastery, onClick, title }) {
  const cls = MASTERY_STYLES[mastery] || MASTERY_STYLES.learning;
  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        title={title || "Click to cycle mastery level"}
        className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold capitalize transition hover:opacity-80 ${cls}`}
      >
        {mastery}
      </button>
    );
  }
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold capitalize ${cls}`}
    >
      {mastery}
    </span>
  );
}

export function TopicCard({ topic, highlightQuery = "", onOpenTopic }) {
  const tags = (topic.tags || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);

  const pct =
    topic.concept_count > 0 ? Math.round((topic.mastered_count / topic.concept_count) * 100) : 0;

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={() => onOpenTopic(topic.id)}
      onKeyDown={(e) => e.key === "Enter" && onOpenTopic(topic.id)}
      className="group flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-xs transition hover:-translate-y-0.5 hover:border-indigo-400 hover:shadow-md dark:border-slate-800 dark:bg-slate-900 dark:hover:border-indigo-500"
    >
      <div>
        <div className="mb-3 flex items-center justify-between gap-2">
          <span
            className="inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-semibold text-white"
            style={{ backgroundColor: topic.subject_color }}
          >
            {topic.subject_name}
          </span>
          <span className="text-[11px] text-slate-400 dark:text-slate-500">
            {topic.last_learned_date ? `Studied ${topic.last_learned_date}` : "Not logged yet"}
          </span>
        </div>

        <h3 className="text-base font-bold text-slate-900 group-hover:text-indigo-600 dark:text-white dark:group-hover:text-indigo-400">
          {highlightQuery ? <HighlightMatch text={topic.name} query={highlightQuery} /> : topic.name}
        </h3>

        <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
          {topic.summary || "No summary added yet."}
        </p>

        {tags.length > 0 && (
          <div className="mt-3 flex flex-wrap gap-1.5">
            {tags.slice(0, 4).map((tag) => (
              <span
                key={tag}
                className="rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
              >
                #{tag}
              </span>
            ))}
          </div>
        )}
      </div>

      <div className="mt-4 border-t border-slate-100 pt-3 dark:border-slate-800">
        {topic.concept_count > 0 && (
          <div className="mb-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
            <div
              className="h-full rounded-full bg-emerald-500 transition-all"
              style={{ width: `${pct}%` }}
            />
          </div>
        )}
        <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
          <span>
            {topic.concept_count} concepts ({topic.mastered_count} mastered)
          </span>
          <span className="flex items-center gap-2">
            {topic.note_file && <FileText className="h-3.5 w-3.5 text-indigo-500" title={topic.note_file} />}
            <span>
              {topic.resource_count} links · {topic.log_count} logs
            </span>
          </span>
        </div>
      </div>
    </div>
  );
}

export function DailyLogCard({
  log,
  compact = false,
  onOpenTopic,
  onStudyConcept,
  onEdit,
  onDelete,
}) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
      <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span
            className="inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-semibold text-white"
            style={{ backgroundColor: log.subject_color }}
          >
            {log.subject_name}
          </span>
          <button
            type="button"
            onClick={() => onOpenTopic(log.topic_id)}
            className="inline-flex items-center gap-1 rounded-lg px-1.5 py-0.5 text-xs font-bold text-slate-800 hover:bg-slate-100 dark:text-slate-100 dark:hover:bg-slate-800"
          >
            <BookOpen className="h-3.5 w-3.5 text-indigo-500" />
            {log.topic_name}
            <ArrowRight className="h-3 w-3 text-slate-400" />
          </button>
          {log.duration_minutes != null && (
            <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300">
              <Clock className="h-3 w-3" />
              {log.duration_minutes} min
            </span>
          )}
        </div>

        {compact ? (
          <span className="font-mono text-xs text-slate-400">{log.learned_date}</span>
        ) : (
          <div className="flex items-center gap-1">
            {onEdit && (
              <button
                type="button"
                onClick={() => onEdit(log)}
                className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                <Pencil className="h-3.5 w-3.5" />
                Edit
              </button>
            )}
            {onDelete && (
              <button
                type="button"
                onClick={() => onDelete(log.id)}
                className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-rose-600 hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-500/10"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Delete
              </button>
            )}
          </div>
        )}
      </div>

      <h3 className="mb-2 text-base font-bold text-slate-900 dark:text-white">{log.title}</h3>

      {log.notes && <MarkdownRenderer content={log.notes} />}

      {log.concepts_summary && (
        <p className="mt-2.5 text-xs text-slate-500 dark:text-slate-400">
          <strong className="text-slate-700 dark:text-slate-200">Key takeaways:</strong>{" "}
          {log.concepts_summary}
        </p>
      )}

      {log.linked_concepts?.length > 0 && (
        <div className="mt-3 border-t border-slate-100 pt-3 dark:border-slate-800">
          <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            Concepts recorded in this session
          </div>
          <div className="flex flex-wrap gap-1.5">
            {log.linked_concepts.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() =>
                  onStudyConcept
                    ? onStudyConcept(c, log.topic_id)
                    : onOpenTopic(log.topic_id)
                }
                className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-xs font-medium text-slate-700 hover:border-indigo-300 hover:text-indigo-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                <span className="h-1.5 w-1.5 rounded-full bg-indigo-500" />
                {c.title}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
