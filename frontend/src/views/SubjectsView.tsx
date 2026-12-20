import { useState } from "react";
import { FolderPlus, Plus } from "lucide-react";
import { formatDurationMinutes } from "../lib/date";
import type { Subject, Topic } from "../types";

export interface SubjectsViewProps {
  subjects: Subject[];
  allTopics: Topic[];
  needsReviewOnly?: boolean;
  onToggleNeedsReview?: (next: boolean) => void;
  onOpenSubject: (subjectId: number) => void;
  onCreateSubject: () => void;
  onCreateTopic: () => void;
}

export default function SubjectsView({
  subjects,
  allTopics,
  needsReviewOnly,
  onToggleNeedsReview,
  onOpenSubject,
  onCreateSubject,
  onCreateTopic,
}: SubjectsViewProps) {
  const [localReviewOnly, setLocalReviewOnly] = useState(false);
  const reviewFilter = needsReviewOnly ?? localReviewOnly;
  const setReviewFilter = onToggleNeedsReview ?? setLocalReviewOnly;

  const visibleSubjects = reviewFilter
    ? subjects.filter((s) => (s.learning_count ?? 0) > 0)
    : subjects;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-stone-900 dark:text-[#f3f1ec]">
            Subjects &amp; Topics
          </h1>
          <p className="mt-0.5 text-sm text-stone-500 dark:text-stone-400">
            Organize all topics and concepts under clear subject domains.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {subjects.length > 0 && (
            <div className="inline-flex rounded-xl border border-sand-200 bg-white p-1 dark:border-obsidian-700 dark:bg-obsidian-900">
              <button
                type="button"
                onClick={() => setReviewFilter(false)}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                  !reviewFilter
                    ? "bg-sage-600 text-white"
                    : "text-stone-600 hover:bg-sand-50 dark:text-stone-300 dark:hover:bg-obsidian-800"
                }`}
              >
                All Subjects ({subjects.length})
              </button>
              <button
                type="button"
                onClick={() => setReviewFilter(true)}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                  reviewFilter
                    ? "bg-amber-600 text-white"
                    : "text-stone-600 hover:bg-sand-50 dark:text-stone-300 dark:hover:bg-obsidian-800"
                }`}
              >
                Needs Review
              </button>
            </div>
          )}
          <button
            type="button"
            onClick={onCreateTopic}
            className="inline-flex items-center gap-1.5 rounded-xl border border-sand-200 bg-white px-3.5 py-2 text-sm font-semibold text-stone-700 shadow-xs hover:bg-sand-50 dark:border-obsidian-700 dark:bg-obsidian-800 dark:text-stone-200 dark:hover:bg-obsidian-700"
          >
            <Plus className="h-4 w-4" />
            New Topic
          </button>
          <button
            type="button"
            onClick={onCreateSubject}
            className="inline-flex items-center gap-1.5 rounded-xl bg-sage-600 px-4 py-2 text-sm font-semibold text-white shadow-xs hover:bg-sage-700 dark:hover:bg-sage-500"
          >
            <FolderPlus className="h-4 w-4" />
            New Subject
          </button>
        </div>
      </div>

      {subjects.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-sand-300 bg-white p-12 text-center dark:border-obsidian-700 dark:bg-obsidian-900">
          <h3 className="text-base font-bold text-stone-900 dark:text-[#f3f1ec]">No subjects yet</h3>
          <p className="mt-1 text-sm text-stone-500 dark:text-stone-400">
            Group your knowledge into subjects like HLD, Computer Science, Mathematics, or Finance.
          </p>
          <button
            type="button"
            onClick={onCreateSubject}
            className="mt-4 inline-flex items-center gap-2 rounded-xl bg-sage-600 px-4 py-2 text-sm font-semibold text-white hover:bg-sage-700 dark:hover:bg-sage-500"
          >
            <Plus className="h-4 w-4" />
            Create First Subject
          </button>
        </div>
      ) : visibleSubjects.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-sand-300 bg-white p-10 text-center dark:border-obsidian-700 dark:bg-obsidian-900">
          <h3 className="text-base font-bold text-stone-900 dark:text-[#f3f1ec]">
            All concepts mastered
          </h3>
          <p className="mt-1 text-sm text-stone-500 dark:text-stone-400">
            No subjects currently have concepts marked as &ldquo;learning&rdquo;.
          </p>
          <button
            type="button"
            onClick={() => setReviewFilter(false)}
            className="mt-3 rounded-xl border border-sand-200 bg-sand-50 px-3.5 py-1.5 text-xs font-semibold text-stone-700 hover:bg-sand-100 dark:border-obsidian-700 dark:bg-obsidian-800 dark:text-stone-200"
          >
            Show All Subjects
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {visibleSubjects.map((s) => {
            const sampleTopics = allTopics
              .filter((t) => t.subject_id === s.id && (!reviewFilter || (t.learning_count ?? 0) > 0))
              .slice(0, 4);
            return (
              <div
                key={s.id}
                role="button"
                tabIndex={0}
                onClick={() => onOpenSubject(s.id)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    onOpenSubject(s.id);
                  }
                }}
                className="group flex flex-col justify-between rounded-2xl border border-sand-200 bg-white p-5 shadow-xs transition hover:-translate-y-0.5 hover:border-sage-400 hover:shadow-md dark:border-obsidian-700 dark:bg-obsidian-900 dark:hover:border-sage-500/70"
              >
                <div>
                  <div className="mb-3 h-1.5 w-full rounded-full" style={{ backgroundColor: s.color }} />
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="text-lg font-bold text-stone-900 group-hover:text-sage-700 dark:text-[#f3f1ec] dark:group-hover:text-sage-300">
                      {s.name}
                    </h3>
                    <div className="flex shrink-0 items-center gap-1.5">
                      {(s.learning_count ?? 0) > 0 && (
                        <span className="rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-300">
                          {s.learning_count} to review
                        </span>
                      )}
                      <span className="rounded-full bg-sand-100 px-2.5 py-0.5 text-xs font-semibold text-stone-600 dark:bg-obsidian-800 dark:text-stone-300">
                        {s.topic_count} topics
                      </span>
                    </div>
                  </div>
                  <p className="mt-1 line-clamp-2 text-xs text-stone-500 dark:text-stone-400">
                    {s.description || "No description"}
                  </p>
                  <div className="mt-3 flex flex-wrap gap-1.5">
                    {sampleTopics.length > 0 ? (
                      sampleTopics.map((t) => (
                        <span
                          key={t.id}
                          className="rounded-md border border-sand-200 bg-sand-50 px-2 py-0.5 text-[11px] text-stone-600 dark:border-obsidian-700 dark:bg-obsidian-800 dark:text-stone-300"
                        >
                          {t.name}
                        </span>
                      ))
                    ) : (
                      <span className="text-xs text-stone-400">No topics yet</span>
                    )}
                  </div>
                </div>

                <div className="mt-4 border-t border-sand-100 pt-3 text-xs text-stone-500 dark:border-obsidian-700/70 dark:text-stone-400">
                  {s.concept_count} concepts · {s.log_count} logs
                  {(s.total_minutes ?? 0) > 0 ? ` · ${formatDurationMinutes(s.total_minutes)}` : ""}
                  {s.last_learned_date ? ` · Last studied ${s.last_learned_date}` : ""}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
