import React, { useEffect, useState } from "react";
import { ChevronRight, Pencil, Plus, Trash2 } from "lucide-react";
import { api } from "../api";
import { TopicCard } from "./Cards";

export default function SubjectDetailView({
  subjectId,
  refreshKey,
  onNavigate,
  onEditSubject,
  onDeleteSubject,
  onCreateTopic,
}) {
  const [subject, setSubject] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      setError("");
      try {
        const res = await api(`/api/subjects/${subjectId}`);
        if (!cancelled) setSubject(res);
      } catch (err) {
        if (!cancelled) setError(err.message);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [subjectId, refreshKey]);

  if (loading) {
    return <div className="h-44 animate-pulse rounded-2xl bg-slate-200/70 dark:bg-slate-800/70" />;
  }
  if (error || !subject) {
    return <div className="rounded-2xl bg-rose-50 p-5 text-sm text-rose-700">{error || "Not found"}</div>;
  }

  return (
    <div className="space-y-5">
      <div className="flex items-center gap-1.5 text-xs font-medium text-slate-500 dark:text-slate-400">
        <button type="button" onClick={() => onNavigate("subjects")} className="hover:text-indigo-600">
          Subjects
        </button>
        <ChevronRight className="h-3.5 w-3.5" />
        <span className="text-slate-800 dark:text-slate-200">{subject.name}</span>
      </div>

      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5">
            <span className="h-4 w-4 rounded-full" style={{ backgroundColor: subject.color }} />
            <h1 className="text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white">
              {subject.name}
            </h1>
          </div>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            {subject.description || "No description"}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onEditSubject(subject)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
          >
            <Pencil className="h-3.5 w-3.5" />
            Edit Subject
          </button>
          <button
            type="button"
            onClick={() => onDeleteSubject(subject)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-600 hover:bg-rose-100 dark:bg-rose-500/15 dark:text-rose-400"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Delete
          </button>
          <button
            type="button"
            onClick={() => onCreateTopic({ subjectId: subject.id })}
            className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-indigo-500"
          >
            <Plus className="h-4 w-4" />
            New Topic
          </button>
        </div>
      </div>

      {subject.topics?.length > 0 ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {subject.topics.map((t) => (
            <TopicCard
              key={t.id}
              topic={t}
              onOpenTopic={(tid) => onNavigate("topic", { topicId: tid })}
            />
          ))}
        </div>
      ) : (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center dark:border-slate-700 dark:bg-slate-900">
          <h3 className="text-base font-bold text-slate-900 dark:text-white">
            No topics in {subject.name} yet
          </h3>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Add a topic to start collecting concepts, `.md` study files, and resources.
          </p>
          <button
            type="button"
            onClick={() => onCreateTopic({ subjectId: subject.id })}
            className="mt-4 inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-500"
          >
            <Plus className="h-4 w-4" />
            Add First Topic
          </button>
        </div>
      )}
    </div>
  );
}
