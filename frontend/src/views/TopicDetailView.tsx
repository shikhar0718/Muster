import { useEffect, useState } from "react";
import { BookOpen, ChevronRight, Pencil, Plus, Trash2 } from "lucide-react";
import { api, errorMessage } from "../lib/api";
import TopicConceptsSection from "./topic/TopicConceptsSection";
import TopicHistorySection from "./topic/TopicHistorySection";
import TopicLinksSection from "./topic/TopicLinksSection";
import TopicNotesSection from "./topic/TopicNotesSection";
import type {
  Concept,
  GuardActionFn,
  LogModalDefaults,
  NavigateFn,
  ShowToastFn,
  TopicDetail,
  UnsavedEditorState,
} from "../types";

type TopicTab = "all" | "concepts" | "notes" | "links" | "history";

export interface TopicDetailViewProps {
  topicId: number | null;
  serverToday: string;
  refreshKey: number;
  onNavigate: NavigateFn;
  onEditTopic: (topic: TopicDetail) => void;
  onDeleteTopic: (topic: TopicDetail) => void;
  onOpenLogModal: (defaults?: LogModalDefaults) => void;
  onOpenConceptModal: (topicId: number, existing: Concept | null) => void;
  onOpenResourceModal: (topicId: number) => void;
  onOpenLinkTopicModal: (topic: TopicDetail) => void;
  onRefresh: () => void;
  showToast: ShowToastFn;
  onUnsavedChange?: (state: UnsavedEditorState | null) => void;
  onGuardAction?: GuardActionFn;
}

export default function TopicDetailView({
  topicId,
  serverToday,
  refreshKey,
  onNavigate,
  onEditTopic,
  onDeleteTopic,
  onOpenLogModal,
  onOpenConceptModal,
  onOpenResourceModal,
  onOpenLinkTopicModal,
  onRefresh,
  showToast,
  onUnsavedChange,
  onGuardAction,
}: TopicDetailViewProps) {
  const [topic, setTopic] = useState<TopicDetail | null>(null);
  const [tab, setTab] = useState<TopicTab>("all");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    if (topicId == null) {
      setTopic(null);
      setLoading(false);
      return;
    }
    let cancelled = false;
    (async () => {
      setLoading(true);
      setError("");
      try {
        const res = await api<TopicDetail>(`/api/topics/${topicId}`);
        if (!cancelled) {
          setTopic(res);
        }
      } catch (err) {
        if (!cancelled) setError(errorMessage(err));
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [topicId, refreshKey]);

  if (loading) {
    return <div className="h-60 animate-pulse rounded-2xl bg-sand-200/70 dark:bg-obsidian-800" />;
  }
  if (error || !topic) {
    return <div className="rounded-2xl bg-rose-50 p-5 text-sm text-rose-700 dark:bg-rose-500/15 dark:text-rose-300">{error || "Not found"}</div>;
  }

  const tags = (topic.tags || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  const showAll = tab === "all";

  const tabs: Array<[TopicTab, string]> = [
    ["all", "Everything"],
    ["concepts", `Concepts (${topic.concepts.length})`],
    ["notes", "Notes"],
    ["links", `Resources & Related (${topic.resources.length + topic.related_topics.length})`],
    ["history", `History (${topic.logs.length})`],
  ];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-1.5 text-xs font-medium text-stone-500 dark:text-stone-400">
        <button type="button" onClick={() => onNavigate("subjects")} className="hover:text-sage-700 dark:hover:text-sage-300">
          Subjects
        </button>
        <ChevronRight className="h-3.5 w-3.5" />
        <button
          type="button"
          onClick={() => onNavigate("subject", { subjectId: topic.subject_id })}
          className="hover:text-sage-700 dark:hover:text-sage-300"
        >
          {topic.subject_name}
        </button>
        <ChevronRight className="h-3.5 w-3.5" />
        <span className="text-stone-800 dark:text-stone-200">{topic.name}</span>
      </div>

      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <span
              className="rounded-full px-2.5 py-0.5 text-xs font-semibold text-white"
              style={{ backgroundColor: topic.subject_color }}
            >
              {topic.subject_name}
            </span>
            <h1 className="text-2xl font-extrabold tracking-tight text-stone-900 dark:text-[#f3f1ec]">
              {topic.name}
            </h1>
          </div>
          <p className="mt-1 text-sm text-stone-500 dark:text-stone-400">
            {topic.summary || "No summary yet"}
          </p>
          {tags.length > 0 && (
            <div className="mt-2.5 flex flex-wrap gap-1.5">
              {tags.map((t) => (
                <span
                  key={t}
                  className="rounded-md border border-sand-200 bg-white px-2 py-0.5 text-xs text-stone-600 dark:border-obsidian-700 dark:bg-obsidian-800 dark:text-stone-300"
                >
                  #{t}
                </span>
              ))}
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() =>
              onNavigate("study", {
                studyKind: "topic",
                studyId: topic.id,
                topicId: topic.id,
                studyMode: topic.note_file || topic.notes?.trim() ? "read" : "edit",
              })
            }
            className="inline-flex items-center gap-1.5 rounded-xl border border-sand-200 bg-white px-3 py-2 text-xs font-semibold text-stone-700 hover:bg-sand-50 dark:border-obsidian-700 dark:bg-obsidian-800 dark:text-stone-200 dark:hover:bg-obsidian-700"
          >
            <BookOpen className="h-3.5 w-3.5 text-sage-600 dark:text-sage-400" />
            Study .md
          </button>
          <button
            type="button"
            onClick={() => onEditTopic(topic)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-sand-200 bg-white px-3 py-2 text-xs font-semibold text-stone-700 hover:bg-sand-50 dark:border-obsidian-700 dark:bg-obsidian-800 dark:text-stone-200 dark:hover:bg-obsidian-700"
          >
            <Pencil className="h-3.5 w-3.5" />
            Edit
          </button>
          <button
            type="button"
            onClick={() => onDeleteTopic(topic)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-600 hover:bg-rose-100 dark:bg-rose-500/15 dark:text-rose-300 dark:hover:bg-rose-500/25"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Delete
          </button>
          <button
            type="button"
            onClick={() =>
              onOpenLogModal({ date: serverToday, subjectId: topic.subject_id, topicId: topic.id })
            }
            className="inline-flex items-center gap-1.5 rounded-xl bg-sage-600 px-3.5 py-2 text-xs font-semibold text-white shadow-xs hover:bg-sage-700 dark:hover:bg-sage-500"
          >
            <Plus className="h-3.5 w-3.5" />
            Log Learning
          </button>
        </div>
      </div>

      <div className="flex flex-wrap gap-2 border-b border-sand-200 pb-3 dark:border-obsidian-700/80">
        {tabs.map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => {
              if (id === tab) return;
              if (onGuardAction) {
                onGuardAction(() => setTab(id));
              } else {
                setTab(id);
              }
            }}
            className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
              tab === id
                ? "bg-sage-600 text-white shadow-xs"
                : "border border-sand-200 bg-white text-stone-600 hover:bg-sand-50 dark:border-obsidian-700 dark:bg-obsidian-800 dark:text-stone-300 dark:hover:bg-obsidian-700"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {(showAll || tab === "concepts") && (
        <TopicConceptsSection
          topicId={topic.id}
          concepts={topic.concepts}
          onNavigate={onNavigate}
          onOpenConceptModal={onOpenConceptModal}
          onRefresh={onRefresh}
          showToast={showToast}
        />
      )}

      {(showAll || tab === "notes") && (
        <TopicNotesSection
          topic={topic}
          onNavigate={onNavigate}
          onRefresh={onRefresh}
          showToast={showToast}
          onUnsavedChange={onUnsavedChange}
          onGuardAction={onGuardAction}
        />
      )}

      {(showAll || tab === "links") && (
        <TopicLinksSection
          topic={topic}
          onNavigate={onNavigate}
          onOpenResourceModal={onOpenResourceModal}
          onOpenLinkTopicModal={onOpenLinkTopicModal}
          onRefresh={onRefresh}
          showToast={showToast}
        />
      )}

      {(showAll || tab === "history") && (
        <TopicHistorySection
          topic={topic}
          serverToday={serverToday}
          onNavigate={onNavigate}
          onLogSession={() =>
            onOpenLogModal({ date: serverToday, subjectId: topic.subject_id, topicId: topic.id })
          }
        />
      )}
    </div>
  );
}
