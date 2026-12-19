import React from "react";
import { FolderPlus, Plus } from "lucide-react";

export default function SubjectsView({
  subjects,
  allTopics,
  onOpenSubject,
  onCreateSubject,
  onCreateTopic,
}) {
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white">
            Subjects &amp; Topics
          </h1>
          <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">
            Organize all topics and concepts under clear subject domains.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => onCreateTopic()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm font-semibold text-slate-700 shadow-xs hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
          >
            <Plus className="h-4 w-4" />
            New Topic
          </button>
          <button
            type="button"
            onClick={onCreateSubject}
            className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-indigo-500"
          >
            <FolderPlus className="h-4 w-4" />
            New Subject
          </button>
        </div>
      </div>

      {subjects.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center dark:border-slate-700 dark:bg-slate-900">
          <h3 className="text-base font-bold text-slate-900 dark:text-white">No subjects yet</h3>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Group your knowledge into subjects like HLD, Computer Science, Mathematics, or Finance.
          </p>
          <button
            type="button"
            onClick={onCreateSubject}
            className="mt-4 inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-500"
          >
            <Plus className="h-4 w-4" />
            Create First Subject
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {subjects.map((s) => {
            const sampleTopics = allTopics.filter((t) => t.subject_id === s.id).slice(0, 4);
            return (
              <div
                key={s.id}
                role="button"
                tabIndex={0}
                onClick={() => onOpenSubject(s.id)}
                onKeyDown={(e) => e.key === "Enter" && onOpenSubject(s.id)}
                className="group flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-xs transition hover:-translate-y-0.5 hover:border-indigo-400 hover:shadow-md dark:border-slate-800 dark:bg-slate-900 dark:hover:border-indigo-500"
              >
                <div>
                  <div className="mb-3 h-1.5 w-full rounded-full" style={{ backgroundColor: s.color }} />
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="text-lg font-bold text-slate-900 group-hover:text-indigo-600 dark:text-white dark:group-hover:text-indigo-400">
                      {s.name}
                    </h3>
                    <span className="shrink-0 rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                      {s.topic_count} topics
                    </span>
                  </div>
                  <p className="mt-1 line-clamp-2 text-xs text-slate-500 dark:text-slate-400">
                    {s.description || "No description"}
                  </p>
                  <div className="mt-3 flex flex-wrap gap-1.5">
                    {sampleTopics.length > 0 ? (
                      sampleTopics.map((t) => (
                        <span
                          key={t.id}
                          className="rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
                        >
                          {t.name}
                        </span>
                      ))
                    ) : (
                      <span className="text-xs text-slate-400">No topics yet</span>
                    )}
                  </div>
                </div>

                <div className="mt-4 border-t border-slate-100 pt-3 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
                  {s.concept_count} concepts · {s.log_count} logs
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
