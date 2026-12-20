import { useEffect, useState } from "react";
import { ChevronRight, Clock, Pencil, Plus, Trash2 } from "lucide-react";
import { api, errorMessage } from "../lib/api";
import { formatDurationMinutes } from "../lib/date";
import { TopicCard } from "../components/common/Cards";
import type { NavigateFn, Subject, SubjectDetail } from "../types";

export interface SubjectDetailViewProps {
  subjectId: number | null;
  refreshKey: number;
  onNavigate: NavigateFn;
  onEditSubject: (subject: Subject) => void;
  onDeleteSubject: (subject: Subject) => void;
  onCreateTopic: (opts?: { subjectId: number }) => void;
}

export default function SubjectDetailView({
  subjectId,
  refreshKey,
  onNavigate,
  onEditSubject,
  onDeleteSubject,
  onCreateTopic,
}: SubjectDetailViewProps) {
  const [subject, setSubject] = useState<SubjectDetail | null>(null);
  const [reviewOnly, setReviewOnly] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    if (subjectId == null) {
      setSubject(null);
      setLoading(false);
      return;
    }
    let cancelled = false;
    (async () => {
      setLoading(true);
      setError("");
      try {
        const res = await api<SubjectDetail>(`/api/subjects/${subjectId}`);
        if (!cancelled) setSubject(res);
      } catch (err) {
        if (!cancelled) setError(errorMessage(err));
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [subjectId, refreshKey]);

  if (loading) {
    return <div className="h-44 animate-pulse rounded-2xl bg-sand-200/70 dark:bg-obsidian-800" />;
  }
  if (error || !subject) {
    return <div className="rounded-2xl bg-rose-50 p-5 text-sm text-rose-700 dark:bg-rose-500/15 dark:text-rose-300">{error || "Not found"}</div>;
  }

  return (
    <div className="space-y-5">
      <div className="flex items-center gap-1.5 text-xs font-medium text-stone-500 dark:text-stone-400">
        <button type="button" onClick={() => onNavigate("subjects")} className="hover:text-sage-700 dark:hover:text-sage-300">
          Subjects
        </button>
        <ChevronRight className="h-3.5 w-3.5" />
        <span className="text-stone-800 dark:text-stone-200">{subject.name}</span>
      </div>

      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="h-4 w-4 rounded-full" style={{ backgroundColor: subject.color }} />
            <h1 className="text-2xl font-extrabold tracking-tight text-stone-900 dark:text-[#f3f1ec]">
              {subject.name}
            </h1>
            {(subject.total_minutes ?? 0) > 0 && (
              <span className="inline-flex items-center gap-1 rounded-full bg-sand-100 px-2.5 py-0.5 text-xs font-semibold text-stone-700 dark:bg-obsidian-800 dark:text-stone-300">
                <Clock className="h-3 w-3 text-sage-600 dark:text-sage-400" />
                {formatDurationMinutes(subject.total_minutes)}
              </span>
            )}
          </div>
          <p className="mt-1 text-sm text-stone-500 dark:text-stone-400">
            {subject.description || "No description"}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {(subject.learning_count ?? 0) > 0 && (
            <button
              type="button"
              onClick={() => setReviewOnly((prev) => !prev)}
              className={`rounded-xl px-3 py-2 text-xs font-semibold transition ${
                reviewOnly
                  ? "bg-amber-600 text-white"
                  : "border border-sand-200 bg-white text-stone-700 hover:bg-sand-50 dark:border-obsidian-700 dark:bg-obsidian-800 dark:text-stone-200"
              }`}
            >
              Needs Review ({subject.learning_count})
            </button>
          )}
          <button
            type="button"
            onClick={() => onEditSubject(subject)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-sand-200 bg-white px-3 py-2 text-xs font-semibold text-stone-700 hover:bg-sand-50 dark:border-obsidian-700 dark:bg-obsidian-800 dark:text-stone-200 dark:hover:bg-obsidian-700"
          >
            <Pencil className="h-3.5 w-3.5" />
            Edit Subject
          </button>
          <button
            type="button"
            onClick={() => onDeleteSubject(subject)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-600 hover:bg-rose-100 dark:bg-rose-500/15 dark:text-rose-300 dark:hover:bg-rose-500/25"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Delete
          </button>
          <button
            type="button"
            onClick={() => onCreateTopic({ subjectId: subject.id })}
            className="inline-flex items-center gap-1.5 rounded-xl bg-sage-600 px-4 py-2 text-sm font-semibold text-white shadow-xs hover:bg-sage-700 dark:hover:bg-sage-500"
          >
            <Plus className="h-4 w-4" />
            New Topic
          </button>
        </div>
      </div>

      {subject.topics.length > 0 ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {subject.topics
            .filter((t) => !reviewOnly || (t.learning_count ?? 0) > 0)
            .map((t) => (
              <TopicCard
                key={t.id}
                topic={t}
                onOpenTopic={(tid) => onNavigate("topic", { topicId: tid })}
              />
            ))}
        </div>
      ) : (
        <div className="rounded-2xl border border-dashed border-sand-300 bg-white p-12 text-center dark:border-obsidian-700 dark:bg-obsidian-900">
          <h3 className="text-base font-bold text-stone-900 dark:text-[#f3f1ec]">
            No topics in {subject.name} yet
          </h3>
          <p className="mt-1 text-sm text-stone-500 dark:text-stone-400">
            Add a topic to start collecting concepts, `.md` study files, and resources.
          </p>
          <button
            type="button"
            onClick={() => onCreateTopic({ subjectId: subject.id })}
            className="mt-4 inline-flex items-center gap-2 rounded-xl bg-sage-600 px-4 py-2 text-sm font-semibold text-white hover:bg-sage-700 dark:hover:bg-sage-500"
          >
            <Plus className="h-4 w-4" />
            Add First Topic
          </button>
        </div>
      )}
    </div>
  );
}
