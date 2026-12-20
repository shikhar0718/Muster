import { Suspense, lazy } from "react";
import { ArrowRight, BookOpen, Clock, FileText, Pencil, Trash2 } from "lucide-react";
import type { Concept, DailyLog, MasteryLevel, Topic } from "../../types";
import { HighlightMatch } from "./CommandSearchModal";

const MarkdownRenderer = lazy(() => import("./MarkdownRenderer"));

export const MASTERY_STYLES: Record<MasteryLevel, string> = {
  learning:
    "bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-500/30",
  familiar:
    "bg-sand-100 text-sand-800 border-sand-300 dark:bg-sand-500/15 dark:text-sand-200 dark:border-sand-500/30",
  mastered:
    "bg-sage-100 text-sage-800 border-sage-300 dark:bg-sage-600/25 dark:text-sage-200 dark:border-sage-500/40",
};

export interface MasteryBadgeProps {
  mastery: MasteryLevel;
  onClick?: () => void;
  title?: string;
}

export function MasteryBadge({ mastery, onClick, title }: MasteryBadgeProps) {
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

export interface TopicCardProps {
  topic: Topic;
  highlightQuery?: string;
  onOpenTopic: (topicId: number) => void;
}

export function TopicCard({ topic, highlightQuery = "", onOpenTopic }: TopicCardProps) {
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
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onOpenTopic(topic.id);
        }
      }}
      className="group flex flex-col justify-between rounded-2xl border border-sand-200 bg-white p-5 shadow-xs transition hover:-translate-y-0.5 hover:border-sage-400 hover:shadow-md dark:border-obsidian-700 dark:bg-obsidian-900 dark:hover:border-sage-500/70"
    >
      <div>
        <div className="mb-3 flex items-center justify-between gap-2">
          <span
            className="inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-semibold text-white"
            style={{ backgroundColor: topic.subject_color }}
          >
            {topic.subject_name}
          </span>
          <span className="text-[11px] text-stone-400 dark:text-stone-400">
            {topic.last_learned_date ? `Studied ${topic.last_learned_date}` : "Not logged yet"}
          </span>
        </div>

        <h3 className="text-base font-bold text-stone-900 group-hover:text-sage-700 dark:text-[#f3f1ec] dark:group-hover:text-sage-300">
          {highlightQuery ? <HighlightMatch text={topic.name} query={highlightQuery} /> : topic.name}
        </h3>

        <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-stone-500 dark:text-stone-400">
          {topic.summary || "No summary added yet."}
        </p>

        {topic.match_snippet && highlightQuery && (
          <p className="mt-2 line-clamp-2 rounded-lg border border-sand-200 bg-sand-50/80 px-2.5 py-1.5 text-[11px] leading-relaxed text-stone-600 dark:border-obsidian-700 dark:bg-obsidian-800/80 dark:text-stone-300">
            <HighlightMatch text={topic.match_snippet} query={highlightQuery} />
          </p>
        )}

        {tags.length > 0 && (
          <div className="mt-3 flex flex-wrap gap-1.5">
            {tags.slice(0, 4).map((tag) => (
              <span
                key={tag}
                className="rounded-md border border-sand-200 bg-sand-50 px-2 py-0.5 text-[11px] text-stone-600 dark:border-obsidian-700 dark:bg-obsidian-800 dark:text-stone-300"
              >
                #{tag}
              </span>
            ))}
          </div>
        )}
      </div>

      <div className="mt-4 border-t border-sand-100 pt-3 dark:border-obsidian-700/70">
        {topic.concept_count > 0 && (
          <div className="mb-2 h-1.5 w-full overflow-hidden rounded-full bg-sand-100 dark:bg-obsidian-800">
            <div
              className="h-full rounded-full bg-sage-600 transition-all dark:bg-sage-400"
              style={{ width: `${pct}%` }}
            />
          </div>
        )}
        <div className="flex items-center justify-between text-xs text-stone-500 dark:text-stone-400">
          <span>
            {topic.concept_count} concepts ({topic.mastered_count} mastered)
          </span>
          <span className="flex items-center gap-2">
            {topic.note_file && (
              <span title={topic.note_file} className="inline-flex">
                <FileText className="h-3.5 w-3.5 text-sage-600 dark:text-sage-400" />
              </span>
            )}
            <span>
              {topic.resource_count} links · {topic.log_count} logs
            </span>
          </span>
        </div>
      </div>
    </div>
  );
}

export interface DailyLogCardProps {
  log: DailyLog;
  compact?: boolean;
  onOpenTopic: (topicId: number) => void;
  onStudyConcept?: (concept: Concept, topicId: number) => void;
  onEdit?: (log: DailyLog) => void;
  onDelete?: (logId: number) => void;
}

export function DailyLogCard({
  log,
  compact = false,
  onOpenTopic,
  onStudyConcept,
  onEdit,
  onDelete,
}: DailyLogCardProps) {
  return (
    <div className="rounded-2xl border border-sand-200 bg-white p-5 shadow-xs dark:border-obsidian-700 dark:bg-obsidian-900">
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
            className="inline-flex items-center gap-1 rounded-lg px-1.5 py-0.5 text-xs font-bold text-stone-800 hover:bg-sand-100 dark:text-[#eceae4] dark:hover:bg-obsidian-800"
          >
            <BookOpen className="h-3.5 w-3.5 text-sage-600 dark:text-sage-400" />
            {log.topic_name}
            <ArrowRight className="h-3 w-3 text-stone-400" />
          </button>
          {log.duration_minutes != null && (
            <span className="inline-flex items-center gap-1 rounded-full bg-sand-100 px-2.5 py-0.5 text-[11px] font-medium text-stone-700 dark:bg-obsidian-800 dark:text-stone-300">
              <Clock className="h-3 w-3" />
              {log.duration_minutes} min
            </span>
          )}
        </div>

        {compact ? (
          <span className="font-mono text-xs text-stone-400">{log.learned_date}</span>
        ) : (
          <div className="flex items-center gap-1">
            {onEdit && (
              <button
                type="button"
                onClick={() => onEdit(log)}
                className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-stone-600 hover:bg-sand-100 dark:text-stone-300 dark:hover:bg-obsidian-800"
              >
                <Pencil className="h-3.5 w-3.5" />
                Edit
              </button>
            )}
            {onDelete && (
              <button
                type="button"
                onClick={() => onDelete(log.id)}
                className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-rose-600 hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-500/15"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Delete
              </button>
            )}
          </div>
        )}
      </div>

      <h3 className="mb-2 text-base font-bold text-stone-900 dark:text-[#f3f1ec]">{log.title}</h3>

      {log.notes && (
        <Suspense fallback={<div className="h-10 animate-pulse rounded-lg bg-sand-100 dark:bg-obsidian-800" />}>
          <MarkdownRenderer content={log.notes} />
        </Suspense>
      )}

      {log.concepts_summary && (
        <p className="mt-2.5 text-xs text-stone-500 dark:text-stone-400">
          <strong className="text-stone-700 dark:text-stone-200">Key takeaways:</strong>{" "}
          {log.concepts_summary}
        </p>
      )}

      {log.linked_concepts && log.linked_concepts.length > 0 && (
        <div className="mt-3 border-t border-sand-100 pt-3 dark:border-obsidian-700/70">
          <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-stone-400">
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
                className="inline-flex items-center gap-1.5 rounded-full border border-sand-200 bg-sand-50 px-2.5 py-0.5 text-xs font-medium text-stone-700 hover:border-sage-400 hover:text-sage-700 dark:border-obsidian-700 dark:bg-obsidian-800 dark:text-stone-200 dark:hover:border-sage-500/60 dark:hover:text-sage-200"
              >
                <span className="h-1.5 w-1.5 rounded-full bg-sage-600 dark:bg-sage-400" />
                {c.title}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

export interface StandaloneConceptsListProps {
  concepts: Concept[];
  onStudyConcept: (concept: Concept) => void;
}

export function StandaloneConceptsList({ concepts, onStudyConcept }: StandaloneConceptsListProps) {
  return (
    <div className="space-y-2">
      {concepts.map((c) => (
        <button
          key={c.id}
          type="button"
          onClick={() => onStudyConcept(c)}
          className="flex w-full items-center justify-between rounded-xl border border-sand-200 bg-sand-50/70 px-3.5 py-2.5 text-left hover:border-sage-400 dark:border-obsidian-700 dark:bg-obsidian-800/80 dark:hover:border-sage-500/60 dark:hover:bg-obsidian-800"
        >
          <div className="flex min-w-0 items-center gap-2">
            {c.subject_name && (
              <span
                className="shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold text-white"
                style={{ backgroundColor: c.subject_color }}
              >
                {c.subject_name}
              </span>
            )}
            <span className="truncate text-sm font-semibold text-stone-800 dark:text-[#eceae4]">
              {c.topic_name ? `${c.topic_name} → ${c.title}` : c.title}
            </span>
          </div>
          <MasteryBadge mastery={c.mastery} />
        </button>
      ))}
    </div>
  );
}
