import React, { useEffect, useState } from "react";
import {
  BookOpen,
  ChevronRight,
  ExternalLink,
  FileText,
  Link2,
  Pencil,
  Plus,
  Sparkles,
  Trash2,
} from "lucide-react";
import { api, safeUrl } from "../api";
import MarkdownRenderer from "./MarkdownRenderer";
import { MasteryBadge } from "./Cards";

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
}) {
  const [topic, setTopic] = useState(null);
  const [tab, setTab] = useState("all");
  const [editingNotes, setEditingNotes] = useState(false);
  const [notesDraft, setNotesDraft] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      setError("");
      try {
        const res = await api(`/api/topics/${topicId}`);
        if (!cancelled) {
          setTopic(res);
          setNotesDraft(res.notes || "");
          setEditingNotes(false);
        }
      } catch (err) {
        if (!cancelled) setError(err.message);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [topicId, refreshKey]);

  if (loading) {
    return <div className="h-60 animate-pulse rounded-2xl bg-slate-200/70 dark:bg-slate-800/70" />;
  }
  if (error || !topic) {
    return <div className="rounded-2xl bg-rose-50 p-5 text-sm text-rose-700">{error || "Not found"}</div>;
  }

  const tags = (topic.tags || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  const showAll = tab === "all";

  const cycleMastery = async (concept) => {
    const order = ["learning", "familiar", "mastered"];
    const next = order[(order.indexOf(concept.mastery) + 1) % order.length];
    try {
      await api(`/api/concepts/${concept.id}`, { method: "PATCH", body: { mastery: next } });
      onRefresh();
    } catch (err) {
      showToast(err.message, true);
    }
  };

  const deleteConcept = async (conceptId) => {
    if (!confirm("Delete this concept?")) return;
    try {
      await api(`/api/concepts/${conceptId}`, { method: "DELETE" });
      showToast("Concept deleted");
      onRefresh();
    } catch (err) {
      showToast(err.message, true);
    }
  };

  const saveNotes = async () => {
    try {
      await api(`/api/topics/${topic.id}`, { method: "PATCH", body: { notes: notesDraft } });
      setEditingNotes(false);
      showToast("Topic notes saved");
      onRefresh();
    } catch (err) {
      showToast(err.message, true);
    }
  };

  const deleteResource = async (resId) => {
    try {
      await api(`/api/resources/${resId}`, { method: "DELETE" });
      showToast("Resource removed");
      onRefresh();
    } catch (err) {
      showToast(err.message, true);
    }
  };

  const unlinkTopic = async (relatedId) => {
    try {
      await api(`/api/topics/${topic.id}/relations/${relatedId}`, { method: "DELETE" });
      showToast("Topic unlinked");
      onRefresh();
    } catch (err) {
      showToast(err.message, true);
    }
  };

  const tabs = [
    ["all", "Everything"],
    ["concepts", `Concepts (${topic.concepts.length})`],
    ["notes", "Notes"],
    ["links", `Resources & Related (${topic.resources.length + topic.related_topics.length})`],
    ["history", `History (${topic.logs.length})`],
  ];

  return (
    <div className="space-y-5">
      {/* Breadcrumb */}
      <div className="flex flex-wrap items-center gap-1.5 text-xs font-medium text-slate-500 dark:text-slate-400">
        <button type="button" onClick={() => onNavigate("subjects")} className="hover:text-indigo-600">
          Subjects
        </button>
        <ChevronRight className="h-3.5 w-3.5" />
        <button
          type="button"
          onClick={() => onNavigate("subject", { subjectId: topic.subject_id })}
          className="hover:text-indigo-600"
        >
          {topic.subject_name}
        </button>
        <ChevronRight className="h-3.5 w-3.5" />
        <span className="text-slate-800 dark:text-slate-200">{topic.name}</span>
      </div>

      {/* Topic Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <span
              className="rounded-full px-2.5 py-0.5 text-xs font-semibold text-white"
              style={{ backgroundColor: topic.subject_color }}
            >
              {topic.subject_name}
            </span>
            <h1 className="text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white">
              {topic.name}
            </h1>
          </div>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            {topic.summary || "No summary yet"}
          </p>
          {tags.length > 0 && (
            <div className="mt-2.5 flex flex-wrap gap-1.5">
              {tags.map((t) => (
                <span
                  key={t}
                  className="rounded-md border border-slate-200 bg-white px-2 py-0.5 text-xs text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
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
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
          >
            <BookOpen className="h-3.5 w-3.5 text-indigo-500" />
            Study .md
          </button>
          <button
            type="button"
            onClick={() => onEditTopic(topic)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
          >
            <Pencil className="h-3.5 w-3.5" />
            Edit
          </button>
          <button
            type="button"
            onClick={() => onDeleteTopic(topic)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-600 hover:bg-rose-100 dark:bg-rose-500/15 dark:text-rose-400"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Delete
          </button>
          <button
            type="button"
            onClick={() =>
              onOpenLogModal({ date: serverToday, subjectId: topic.subject_id, topicId: topic.id })
            }
            className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white shadow-sm hover:bg-indigo-500"
          >
            <Sparkles className="h-3.5 w-3.5" />
            Log Learning
          </button>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-3 dark:border-slate-800">
        {tabs.map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
              tab === id
                ? "bg-indigo-600 text-white shadow-xs"
                : "border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Concepts */}
      {(showAll || tab === "concepts") && (
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
          <div className="mb-4 flex items-center justify-between gap-2">
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              Concepts ({topic.concepts.length})
            </h2>
            <button
              type="button"
              onClick={() => onOpenConceptModal(topic.id, null)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-500"
            >
              <Plus className="h-3.5 w-3.5" />
              Add Concept
            </button>
          </div>

          {topic.concepts.length === 0 ? (
            <p className="text-sm text-slate-400">No concepts added to this topic yet.</p>
          ) : (
            <div className="space-y-3">
              {topic.concepts.map((c) => (
                <div
                  key={c.id}
                  className="rounded-xl border border-slate-200 bg-slate-50/60 p-4 dark:border-slate-800 dark:bg-slate-800/40"
                >
                  <div className="mb-2 flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <h3 className="text-base font-bold text-slate-900 dark:text-white">{c.title}</h3>
                      <div className="mt-1 flex flex-wrap items-center gap-2">
                        {c.log_date && (
                          <button
                            type="button"
                            onClick={() => onNavigate("daily", { date: c.log_date })}
                            className="text-xs text-slate-500 hover:text-indigo-600 dark:text-slate-400"
                          >
                            Learned on <span className="font-mono">{c.log_date}</span>
                          </button>
                        )}
                        {c.note_file && (
                          <span className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-0.5 font-mono text-[11px] text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300">
                            <FileText className="h-3 w-3 text-indigo-500" />
                            {c.note_file}
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          onNavigate("study", {
                            studyKind: "concept",
                            studyId: c.id,
                            topicId: topic.id,
                            studyMode: c.has_markdown ? "read" : "edit",
                          })
                        }
                        className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-semibold transition ${
                          c.has_markdown
                            ? "bg-indigo-600 text-white hover:bg-indigo-500"
                            : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                        }`}
                      >
                        <BookOpen className="h-3.5 w-3.5" />
                        {c.has_markdown ? "Open & Study .md" : "＋ Add .md Study Note"}
                      </button>
                      <MasteryBadge mastery={c.mastery} onClick={() => cycleMastery(c)} />
                      <button
                        type="button"
                        onClick={() => onOpenConceptModal(topic.id, c)}
                        className="rounded-lg px-2 py-1 text-xs font-medium text-slate-600 hover:bg-slate-200/70 dark:text-slate-300 dark:hover:bg-slate-700"
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => deleteConcept(c.id)}
                        className="rounded-lg px-2 py-1 text-xs font-medium text-rose-600 hover:bg-rose-50 dark:text-rose-400"
                      >
                        ✕
                      </button>
                    </div>
                  </div>

                  {c.explanation ? (
                    <MarkdownRenderer content={c.explanation} />
                  ) : (
                    <p className="text-xs text-slate-400">No short summary added.</p>
                  )}

                  {c.example && (
                    <pre className="mt-2.5 overflow-x-auto rounded-xl bg-slate-900 p-3 font-mono text-xs text-slate-100">
                      {c.example}
                    </pre>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Notes */}
      {(showAll || tab === "notes") && (
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                Topic Notes &amp; Reference Sheet
              </h2>
              {topic.note_file && (
                <span className="rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 font-mono text-[11px] text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300">
                  {topic.note_file}
                </span>
              )}
            </div>
            <div className="flex items-center gap-2">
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
                className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                {topic.note_file ? "Open & Study .md" : "Save as .md File"}
              </button>
              <button
                type="button"
                onClick={() => setEditingNotes(!editingNotes)}
                className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
              >
                {editingNotes ? "Cancel" : "Quick Edit"}
              </button>
            </div>
          </div>

          {editingNotes ? (
            <div className="space-y-3">
              <textarea
                value={notesDraft}
                onChange={(e) => setNotesDraft(e.target.value)}
                rows={10}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 p-3 font-mono text-sm text-slate-900 outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              />
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={saveNotes}
                  className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-500"
                >
                  Save Notes
                </button>
              </div>
            </div>
          ) : (
            <MarkdownRenderer content={topic.notes} />
          )}
        </section>
      )}

      {/* Resources & Related Topics */}
      {(showAll || tab === "links") && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                Related Resources ({topic.resources.length})
              </h2>
              <button
                type="button"
                onClick={() => onOpenResourceModal(topic.id)}
                className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                <Plus className="h-3.5 w-3.5" />
                Add Resource
              </button>
            </div>
            {topic.resources.length === 0 ? (
              <p className="text-sm text-slate-400">No links, books, or code references attached yet.</p>
            ) : (
              <div className="space-y-2">
                {topic.resources.map((r) => {
                  const url = safeUrl(r.url);
                  return (
                    <div
                      key={r.id}
                      className="flex items-start justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-800/40"
                    >
                      <div className="min-w-0">
                        <span className="mr-2 rounded-full bg-slate-200 px-2 py-0.5 text-[10px] font-bold uppercase text-slate-700 dark:bg-slate-700 dark:text-slate-200">
                          {r.kind}
                        </span>
                        {url ? (
                          <a
                            href={url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-sm font-semibold text-indigo-600 hover:underline dark:text-indigo-400"
                          >
                            {r.title}
                            <ExternalLink className="h-3 w-3" />
                          </a>
                        ) : (
                          <span className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                            {r.title}
                          </span>
                        )}
                        {r.notes && (
                          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{r.notes}</p>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => deleteResource(r.id)}
                        className="rounded-lg px-2 py-0.5 text-xs text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-500/10"
                      >
                        ✕
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                Related Topics ({topic.related_topics.length})
              </h2>
              <button
                type="button"
                onClick={() => onOpenLinkTopicModal(topic)}
                className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                <Link2 className="h-3.5 w-3.5" />
                Link Topic
              </button>
            </div>
            {topic.related_topics.length === 0 ? (
              <p className="text-sm text-slate-400">No cross-linked topics yet.</p>
            ) : (
              <div className="space-y-2">
                {topic.related_topics.map((rt) => (
                  <div
                    key={rt.id}
                    className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-800/40"
                  >
                    <button
                      type="button"
                      onClick={() => onNavigate("topic", { topicId: rt.id })}
                      className="min-w-0 flex-1 text-left"
                    >
                      <div className="flex items-center gap-2">
                        <span
                          className="rounded-full px-2 py-0.5 text-[10px] font-semibold text-white"
                          style={{ backgroundColor: rt.subject_color }}
                        >
                          {rt.subject_name}
                        </span>
                        <span className="truncate text-sm font-semibold text-slate-800 hover:text-indigo-600 dark:text-slate-100">
                          {rt.name}
                        </span>
                      </div>
                      {rt.relation_note && (
                        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                          {rt.relation_note}
                        </p>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => unlinkTopic(rt.id)}
                      className="rounded-lg px-2 py-0.5 text-xs text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-500/10"
                    >
                      ✕
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {/* Learning History */}
      {(showAll || tab === "history") && (
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              Daily Learning History ({topic.logs.length})
            </h2>
            <button
              type="button"
              onClick={() =>
                onOpenLogModal({ date: serverToday, subjectId: topic.subject_id, topicId: topic.id })
              }
              className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              <Plus className="h-3.5 w-3.5" />
              Log Session
            </button>
          </div>
          {topic.logs.length === 0 ? (
            <p className="text-sm text-slate-400">No learning sessions logged for this topic yet.</p>
          ) : (
            <div className="space-y-2.5">
              {topic.logs.map((log) => (
                <div
                  key={log.id}
                  className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-800/40"
                >
                  <div className="mb-1 flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onNavigate("daily", { date: log.learned_date })}
                      className="rounded-lg border border-slate-200 bg-white px-2.5 py-0.5 font-mono text-xs font-bold text-slate-700 hover:border-indigo-400 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                    >
                      {log.learned_date}
                    </button>
                    <strong className="text-sm text-slate-900 dark:text-white">{log.title}</strong>
                    {log.duration_minutes != null && (
                      <span className="rounded-full bg-slate-200 px-2 py-0.5 text-[11px] font-medium text-slate-700 dark:bg-slate-700 dark:text-slate-200">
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
      )}
    </div>
  );
}
