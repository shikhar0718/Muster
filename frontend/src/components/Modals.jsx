import React, { useEffect, useState } from "react";
import { Plus, Trash2, Upload, X } from "lucide-react";
import { PALETTE, api } from "../api";

function ModalShell({ title, onClose, children }) {
  useEffect(() => {
    const onKey = (e) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="flex max-h-[90vh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-700 dark:bg-slate-900"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5 dark:border-slate-800">
          <h2 className="text-base font-bold text-slate-900 dark:text-white">{title}</h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="overflow-y-auto p-5">{children}</div>
      </div>
    </div>
  );
}

const inputCls =
  "w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-700 dark:bg-slate-800 dark:text-white";
const labelCls = "mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300";

export function SubjectModal({ existing, defaultColor, onClose, onSaved, showToast }) {
  const isEdit = Boolean(existing);
  const [name, setName] = useState(existing?.name || "");
  const [description, setDescription] = useState(existing?.description || "");
  const [color, setColor] = useState(existing?.color || defaultColor || PALETTE[0]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    try {
      const res = await api(isEdit ? `/api/subjects/${existing.id}` : "/api/subjects", {
        method: isEdit ? "PATCH" : "POST",
        body: { name, description, color },
      });
      showToast(isEdit ? "Subject updated" : "Subject created");
      onSaved(res);
    } catch (err) {
      showToast(err.message, true);
    }
  };

  return (
    <ModalShell title={isEdit ? "Edit Subject" : "Create New Subject"} onClose={onClose}>
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label className={labelCls}>Subject Name *</label>
          <input
            type="text"
            required
            autoFocus
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. HLD, Computer Science, Mathematics"
            className={inputCls}
          />
        </div>
        <div>
          <label className={labelCls}>Description</label>
          <textarea
            rows={3}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="What does this subject cover?"
            className={inputCls}
          />
        </div>
        <div>
          <label className={labelCls}>Accent Color</label>
          <div className="flex flex-wrap gap-2.5">
            {PALETTE.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setColor(c)}
                className={`h-7 w-7 rounded-full transition ${
                  color === c ? "ring-2 ring-slate-900 ring-offset-2 dark:ring-white dark:ring-offset-slate-900" : ""
                }`}
                style={{ backgroundColor: c }}
              />
            ))}
          </div>
        </div>
        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300"
          >
            Cancel
          </button>
          <button
            type="submit"
            className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-500"
          >
            {isEdit ? "Save Changes" : "Create Subject"}
          </button>
        </div>
      </form>
    </ModalShell>
  );
}

export function TopicModal({ subjects, existing, defaultSubjectId, onClose, onSaved, showToast }) {
  const isEdit = Boolean(existing);
  const initialSubj = existing
    ? String(existing.subject_id)
    : defaultSubjectId
    ? String(defaultSubjectId)
    : subjects[0]
    ? String(subjects[0].id)
    : "__new__";

  const [subjectChoice, setSubjectChoice] = useState(initialSubj);
  const [newSubjectName, setNewSubjectName] = useState("");
  const [name, setName] = useState(existing?.name || "");
  const [summary, setSummary] = useState(existing?.summary || "");
  const [tags, setTags] = useState(existing?.tags || "");
  const [notes, setNotes] = useState(existing?.notes || "");

  const handleSubmit = async (e) => {
    e.preventDefault();
    const payload = { name, summary, tags, notes };
    if (subjectChoice === "__new__") {
      payload.subject_name = newSubjectName;
    } else {
      payload.subject_id = Number(subjectChoice);
    }
    try {
      const res = await api(isEdit ? `/api/topics/${existing.id}` : "/api/topics", {
        method: isEdit ? "PATCH" : "POST",
        body: payload,
      });
      showToast(isEdit ? "Topic updated" : "Topic created");
      onSaved(res);
    } catch (err) {
      showToast(err.message, true);
    }
  };

  return (
    <ModalShell title={isEdit ? "Edit Topic" : "Create New Topic"} onClose={onClose}>
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label className={labelCls}>Subject *</label>
            <select
              value={subjectChoice}
              onChange={(e) => setSubjectChoice(e.target.value)}
              className={inputCls}
            >
              {subjects.map((s) => (
                <option key={s.id} value={String(s.id)}>
                  {s.name}
                </option>
              ))}
              <option value="__new__">＋ New Subject...</option>
            </select>
          </div>
          {subjectChoice === "__new__" && (
            <div>
              <label className={labelCls}>New Subject Name *</label>
              <input
                type="text"
                required
                value={newSubjectName}
                onChange={(e) => setNewSubjectName(e.target.value)}
                placeholder="e.g. System Design"
                className={inputCls}
              />
            </div>
          )}
        </div>
        <div>
          <label className={labelCls}>Topic Name *</label>
          <input
            type="text"
            required
            autoFocus
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. Cluster Communication, Graph Algorithms"
            className={inputCls}
          />
        </div>
        <div>
          <label className={labelCls}>Summary</label>
          <input
            type="text"
            value={summary}
            onChange={(e) => setSummary(e.target.value)}
            placeholder="One-line overview of this topic"
            className={inputCls}
          />
        </div>
        <div>
          <label className={labelCls}>Tags (comma-separated)</label>
          <input
            type="text"
            value={tags}
            onChange={(e) => setTags(e.target.value)}
            placeholder="distributed-systems, algorithms"
            className={inputCls}
          />
        </div>
        <div>
          <label className={labelCls}>Notes (Markdown supported)</label>
          <textarea
            rows={4}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Key mental models, formulas, or cheat-sheet notes..."
            className={inputCls}
          />
        </div>
        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300"
          >
            Cancel
          </button>
          <button
            type="submit"
            className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-500"
          >
            {isEdit ? "Save Changes" : "Create Topic"}
          </button>
        </div>
      </form>
    </ModalShell>
  );
}

export function ConceptModal({ topicId, existing, onClose, onSaved, onOpenStudy, showToast }) {
  const isEdit = Boolean(existing);
  const [title, setTitle] = useState(existing?.title || "");
  const [mastery, setMastery] = useState(existing?.mastery || "learning");
  const [explanation, setExplanation] = useState(existing?.explanation || "");
  const [example, setExample] = useState(existing?.example || "");
  const [createMd, setCreateMd] = useState(false);
  const [uploadedMd, setUploadedMd] = useState("");
  const [uploadedFilename, setUploadedFilename] = useState("");

  const handleFile = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadedMd(await file.text());
    setUploadedFilename(file.name);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (serverToday && learnedDate > serverToday) {
      showToast(`Future dates are not allowed (${learnedDate}). Verified date is ${serverToday}.`, true);
      return;
    }
    const body = { title, mastery, explanation, example };
    if (!isEdit && (uploadedMd || createMd)) {
      body.study_markdown = uploadedMd;
      body.create_note_file = true;
      if (uploadedFilename) body.note_filename = uploadedFilename;
    }

    try {
      const saved = await api(isEdit ? `/api/concepts/${existing.id}` : `/api/topics/${topicId}/concepts`, {
        method: isEdit ? "PATCH" : "POST",
        body,
      });
      if (isEdit && uploadedMd) {
        await api(`/api/concepts/${existing.id}/markdown`, {
          method: "PUT",
          body: { content: uploadedMd, filename: uploadedFilename || null },
        });
      }
      showToast(isEdit ? "Concept updated" : "Concept added");
      onSaved(saved, !isEdit && createMd && !uploadedMd);
    } catch (err) {
      showToast(err.message, true);
    }
  };

  return (
    <ModalShell title={isEdit ? "Edit Concept" : "Add Concept"} onClose={onClose}>
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label className={labelCls}>Concept Name *</label>
            <input
              type="text"
              required
              autoFocus
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Gossip Protocol"
              className={inputCls}
            />
          </div>
          <div>
            <label className={labelCls}>Mastery Level</label>
            <select value={mastery} onChange={(e) => setMastery(e.target.value)} className={inputCls}>
              <option value="learning">learning</option>
              <option value="familiar">familiar</option>
              <option value="mastered">mastered</option>
            </select>
          </div>
        </div>
        <div>
          <label className={labelCls}>Short Summary / Explanation (Markdown)</label>
          <textarea
            rows={3}
            value={explanation}
            onChange={(e) => setExplanation(e.target.value)}
            placeholder="Quick summary of how it works..."
            className={inputCls}
          />
        </div>
        <div>
          <label className={labelCls}>Code / Example / Formula</label>
          <textarea
            rows={3}
            value={example}
            onChange={(e) => setExample(e.target.value)}
            placeholder="Optional code snippet or concrete example..."
            className={`${inputCls} font-mono text-xs`}
          />
        </div>
        <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-3 dark:border-slate-700 dark:bg-slate-800/50">
          <label className={labelCls}>Study Markdown File (.md) — Optional</label>
          <input
            type="file"
            accept=".md,.markdown,.txt"
            onChange={handleFile}
            className="block w-full text-xs text-slate-600 file:mr-3 file:rounded-lg file:border-0 file:bg-indigo-50 file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-indigo-700 hover:file:bg-indigo-100 dark:text-slate-300 dark:file:bg-indigo-500/20 dark:file:text-indigo-300"
          />
          <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
            {uploadedFilename
              ? `Ready to attach ${uploadedFilename} (${uploadedMd.length} chars)`
              : existing?.note_file
              ? `Linked file: notes/${existing.note_file}`
              : "Upload an existing .md file, or check below to create one you can open and study."}
          </p>
          {!isEdit && (
            <label className="mt-2 flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300">
              <input
                type="checkbox"
                checked={createMd}
                onChange={(e) => setCreateMd(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-indigo-600"
              />
              Create &amp; open a <code className="font-mono">.md</code> study file right after adding
            </label>
          )}
        </div>
        <div className="flex items-center justify-end gap-2 pt-2">
          {isEdit && (
            <button
              type="button"
              onClick={() => onOpenStudy(existing)}
              className="mr-auto rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-indigo-600 hover:bg-indigo-50 dark:border-slate-700 dark:text-indigo-400"
            >
              Open &amp; Study .md
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300"
          >
            Cancel
          </button>
          <button
            type="submit"
            className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-500"
          >
            {isEdit ? "Save Changes" : "Add Concept"}
          </button>
        </div>
      </form>
    </ModalShell>
  );
}

export function ResourceModal({ topicId, onClose, onSaved, showToast }) {
  const [title, setTitle] = useState("");
  const [kind, setKind] = useState("article");
  const [url, setUrl] = useState("");
  const [notes, setNotes] = useState("");

  const handleSubmit = async (e) => {
    e.preventDefault();
    try {
      await api(`/api/topics/${topicId}/resources`, {
        method: "POST",
        body: { title, kind, url, notes },
      });
      showToast("Resource added");
      onSaved();
    } catch (err) {
      showToast(err.message, true);
    }
  };

  return (
    <ModalShell title="Add Related Resource" onClose={onClose}>
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label className={labelCls}>Title *</label>
            <input
              type="text"
              required
              autoFocus
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Official Docs / Chapter 4"
              className={inputCls}
            />
          </div>
          <div>
            <label className={labelCls}>Type</label>
            <select value={kind} onChange={(e) => setKind(e.target.value)} className={inputCls}>
              <option value="article">Article</option>
              <option value="video">Video</option>
              <option value="book">Book</option>
              <option value="docs">Docs</option>
              <option value="code">Code</option>
              <option value="note">Note</option>
            </select>
          </div>
        </div>
        <div>
          <label className={labelCls}>URL (optional)</label>
          <input
            type="url"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder="https://..."
            className={inputCls}
          />
        </div>
        <div>
          <label className={labelCls}>Notes (optional)</label>
          <textarea
            rows={3}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Why this resource is helpful..."
            className={inputCls}
          />
        </div>
        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300"
          >
            Cancel
          </button>
          <button
            type="submit"
            className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-500"
          >
            Add Resource
          </button>
        </div>
      </form>
    </ModalShell>
  );
}

export function LinkTopicModal({ topic, allTopics, onClose, onSaved, showToast }) {
  const existingIds = new Set([topic.id, ...(topic.related_topics || []).map((r) => r.id)]);
  const candidates = allTopics.filter((t) => !existingIds.has(t.id));
  const [relatedId, setRelatedId] = useState(candidates[0] ? String(candidates[0].id) : "");
  const [relationNote, setRelationNote] = useState("");

  const handleSubmit = async (e) => {
    e.preventDefault();
    try {
      await api(`/api/topics/${topic.id}/relations`, {
        method: "POST",
        body: { related_topic_id: Number(relatedId), relation_note: relationNote },
      });
      showToast("Topics linked");
      onSaved();
    } catch (err) {
      showToast(err.message, true);
    }
  };

  return (
    <ModalShell title={`Link Related Topic to "${topic.name}"`} onClose={onClose}>
      {candidates.length === 0 ? (
        <p className="text-sm text-slate-500">No other unlinked topics available yet.</p>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className={labelCls}>Related Topic *</label>
            <select value={relatedId} onChange={(e) => setRelatedId(e.target.value)} className={inputCls}>
              {candidates.map((t) => (
                <option key={t.id} value={String(t.id)}>
                  [{t.subject_name}] {t.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className={labelCls}>Relationship Note (optional)</label>
            <input
              type="text"
              value={relationNote}
              onChange={(e) => setRelationNote(e.target.value)}
              placeholder="e.g. Prerequisite, Builds upon, Used together"
              className={inputCls}
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-500"
            >
              Link Topic
            </button>
          </div>
        </form>
      )}
    </ModalShell>
  );
}

export function LogDailyModal({
  subjects,
  allTopics,
  serverToday,
  defaults,
  onClose,
  onSaved,
  showToast,
}) {
  const initialSubj = defaults?.subjectId
    ? String(defaults.subjectId)
    : subjects[0]
    ? String(subjects[0].id)
    : "__new__";

  const safeInitialDate =
    defaults?.date && (!serverToday || defaults.date <= serverToday)
      ? defaults.date
      : serverToday;

  const [learnedDate, setLearnedDate] = useState(safeInitialDate || "");
  const [duration, setDuration] = useState("");
  const [subjChoice, setSubjChoice] = useState(initialSubj);
  const [newSubjName, setNewSubjName] = useState("");

  const topicsForSubj =
    subjChoice === "__new__" ? [] : allTopics.filter((t) => t.subject_id === Number(subjChoice));

  const [topicChoice, setTopicChoice] = useState(
    defaults?.topicId
      ? String(defaults.topicId)
      : topicsForSubj[0]
      ? String(topicsForSubj[0].id)
      : "__new__"
  );
  const [newTopicName, setNewTopicName] = useState("");
  const [title, setTitle] = useState("");
  const [notes, setNotes] = useState("");
  const [conceptsSummary, setConceptsSummary] = useState("");
  const [drafts, setDrafts] = useState([]);

  const handleSubjectChange = (val) => {
    setSubjChoice(val);
    if (val === "__new__") {
      setTopicChoice("__new__");
    } else {
      const list = allTopics.filter((t) => t.subject_id === Number(val));
      setTopicChoice(list[0] ? String(list[0].id) : "__new__");
    }
  };

  const addDraftConcept = () => {
    setDrafts((prev) => [
      ...prev,
      {
        id: Date.now() + Math.random(),
        title: "",
        explanation: "",
        mastery: "learning",
        create_note_file: false,
        study_markdown: "",
        note_filename: "",
      },
    ]);
  };

  const updateDraft = (id, patch) => {
    setDrafts((prev) => prev.map((d) => (d.id === id ? { ...d, ...patch } : d)));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (serverToday && learnedDate > serverToday) {
      showToast(`Future dates are not allowed (${learnedDate}). Verified date is ${serverToday}.`, true);
      return;
    }
    const body = {
      learned_date: learnedDate,
      title,
      notes,
      concepts_summary: conceptsSummary,
      duration_minutes: duration === "" ? null : Number(duration),
      new_concepts: drafts
        .filter((d) => d.title.trim())
        .map((d) => ({
          title: d.title.trim(),
          explanation: d.explanation.trim(),
          mastery: d.mastery,
          create_note_file: d.create_note_file,
          study_markdown: d.study_markdown,
          note_filename: d.note_filename || null,
        })),
    };

    if (subjChoice === "__new__") {
      body.subject_name = newSubjName;
      body.topic_name = newTopicName;
    } else {
      body.subject_id = Number(subjChoice);
      if (topicChoice === "__new__") {
        body.topic_name = newTopicName;
      } else {
        body.topic_id = Number(topicChoice);
      }
    }

    try {
      const created = await api("/api/daily", { method: "POST", body });
      showToast(`Logged for ${created.learned_date}`);
      onSaved(created);
    } catch (err) {
      showToast(err.message, true);
    }
  };

  return (
    <ModalShell title="Register Daily Learning" onClose={onClose}>
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label className={labelCls}>Date * {serverToday ? `(max ${serverToday})` : ""}</label>
            <input
              type="date"
              required
              max={serverToday || undefined}
              value={learnedDate}
              onChange={(e) => setLearnedDate(e.target.value)}
              className={inputCls}
            />
          </div>
          <div>
            <label className={labelCls}>Time Spent (minutes, optional)</label>
            <input
              type="number"
              min="0"
              value={duration}
              onChange={(e) => setDuration(e.target.value)}
              placeholder="e.g. 45"
              className={inputCls}
            />
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label className={labelCls}>Subject *</label>
            <select
              value={subjChoice}
              onChange={(e) => handleSubjectChange(e.target.value)}
              className={inputCls}
            >
              {subjects.map((s) => (
                <option key={s.id} value={String(s.id)}>
                  {s.name}
                </option>
              ))}
              <option value="__new__">＋ Create New Subject...</option>
            </select>
            {subjChoice === "__new__" && (
              <input
                type="text"
                required
                value={newSubjName}
                onChange={(e) => setNewSubjName(e.target.value)}
                placeholder="New subject name"
                className={`${inputCls} mt-2`}
              />
            )}
          </div>

          <div>
            <label className={labelCls}>Topic *</label>
            <select
              value={topicChoice}
              onChange={(e) => setTopicChoice(e.target.value)}
              className={inputCls}
            >
              {topicsForSubj.map((t) => (
                <option key={t.id} value={String(t.id)}>
                  {t.name}
                </option>
              ))}
              <option value="__new__">＋ Create New Topic...</option>
            </select>
            {topicChoice === "__new__" && (
              <input
                type="text"
                required
                value={newTopicName}
                onChange={(e) => setNewTopicName(e.target.value)}
                placeholder="New topic name"
                className={`${inputCls} mt-2`}
              />
            )}
          </div>
        </div>

        <div>
          <label className={labelCls}>What did you learn? (Headline) *</label>
          <input
            type="text"
            required
            autoFocus
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="e.g. Studied Gossip Protocol failure detection & dissemination"
            className={inputCls}
          />
        </div>

        <div>
          <label className={labelCls}>Detailed Notes / Takeaways (Markdown)</label>
          <textarea
            rows={3}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Summarize key insights, trade-offs, or examples..."
            className={inputCls}
          />
        </div>

        <div>
          <label className={labelCls}>Quick Concepts Covered (optional)</label>
          <input
            type="text"
            value={conceptsSummary}
            onChange={(e) => setConceptsSummary(e.target.value)}
            placeholder="e.g. Epidemic broadcast, SWIM protocol"
            className={inputCls}
          />
        </div>

        <div>
          <div className="mb-2 flex items-center justify-between">
            <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
              Also save new Concept card(s) to this Topic
            </label>
            <button
              type="button"
              onClick={addDraftConcept}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              <Plus className="h-3.5 w-3.5" />
              Add Concept
            </button>
          </div>
          <div className="space-y-2">
            {drafts.map((d) => (
              <div
                key={d.id}
                className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-3 dark:border-slate-700 dark:bg-slate-800/50"
              >
                <div className="mb-2 flex gap-2">
                  <input
                    type="text"
                    value={d.title}
                    onChange={(e) => updateDraft(d.id, { title: e.target.value })}
                    placeholder="Concept title * (e.g. Gossip Protocol)"
                    className={`${inputCls} flex-1`}
                  />
                  <select
                    value={d.mastery}
                    onChange={(e) => updateDraft(d.id, { mastery: e.target.value })}
                    className={`${inputCls} w-28`}
                  >
                    <option value="learning">learning</option>
                    <option value="familiar">familiar</option>
                    <option value="mastered">mastered</option>
                  </select>
                  <button
                    type="button"
                    onClick={() => setDrafts((prev) => prev.filter((x) => x.id !== d.id))}
                    className="rounded-lg p-1.5 text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-500/10"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
                <input
                  type="text"
                  value={d.explanation}
                  onChange={(e) => updateDraft(d.id, { explanation: e.target.value })}
                  placeholder="Short explanation..."
                  className={`${inputCls} mb-2`}
                />
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="flex cursor-pointer items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300">
                    <input
                      type="checkbox"
                      checked={d.create_note_file}
                      onChange={(e) => updateDraft(d.id, { create_note_file: e.target.checked })}
                      className="h-3.5 w-3.5 rounded border-slate-300 text-indigo-600"
                    />
                    Create .md study file
                  </label>
                  <label className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200">
                    <Upload className="h-3 w-3" />
                    {d.note_filename || "Attach .md"}
                    <input
                      type="file"
                      accept=".md,.markdown,.txt"
                      className="hidden"
                      onChange={async (e) => {
                        const f = e.target.files?.[0];
                        if (!f) return;
                        updateDraft(d.id, {
                          study_markdown: await f.text(),
                          note_filename: f.name,
                          create_note_file: true,
                        });
                      }}
                    />
                  </label>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300"
          >
            Cancel
          </button>
          <button
            type="submit"
            className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-500"
          >
            Save Daily Entry
          </button>
        </div>
      </form>
    </ModalShell>
  );
}

export function EditDailyModal({ log, allTopics, serverToday, onClose, onSaved, showToast }) {
  const [learnedDate, setLearnedDate] = useState(log.learned_date);
  const [duration, setDuration] = useState(log.duration_minutes != null ? String(log.duration_minutes) : "");
  const [topicId, setTopicId] = useState(String(log.topic_id));
  const [title, setTitle] = useState(log.title);
  const [notes, setNotes] = useState(log.notes || "");
  const [conceptsSummary, setConceptsSummary] = useState(log.concepts_summary || "");

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (serverToday && learnedDate > serverToday) {
      showToast(`Future dates are not allowed (${learnedDate}). Verified date is ${serverToday}.`, true);
      return;
    }
    try {
      const updated = await api(`/api/daily/${log.id}`, {
        method: "PATCH",
        body: {
          learned_date: learnedDate,
          topic_id: Number(topicId),
          title,
          notes,
          concepts_summary: conceptsSummary,
          duration_minutes: duration === "" ? null : Number(duration),
        },
      });
      showToast("Entry updated");
      onSaved(updated);
    } catch (err) {
      showToast(err.message, true);
    }
  };

  return (
    <ModalShell title="Edit Daily Learning Entry" onClose={onClose}>
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label className={labelCls}>Date * {serverToday ? `(max ${serverToday})` : ""}</label>
            <input
              type="date"
              required
              max={serverToday || undefined}
              value={learnedDate}
              onChange={(e) => setLearnedDate(e.target.value)}
              className={inputCls}
            />
          </div>
          <div>
            <label className={labelCls}>Duration (minutes)</label>
            <input
              type="number"
              min="0"
              value={duration}
              onChange={(e) => setDuration(e.target.value)}
              className={inputCls}
            />
          </div>
        </div>
        <div>
          <label className={labelCls}>Topic *</label>
          <select value={topicId} onChange={(e) => setTopicId(e.target.value)} className={inputCls}>
            {allTopics.map((t) => (
              <option key={t.id} value={String(t.id)}>
                [{t.subject_name}] {t.name}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className={labelCls}>Headline *</label>
          <input
            type="text"
            required
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            className={inputCls}
          />
        </div>
        <div>
          <label className={labelCls}>Detailed Notes</label>
          <textarea rows={4} value={notes} onChange={(e) => setNotes(e.target.value)} className={inputCls} />
        </div>
        <div>
          <label className={labelCls}>Concepts Covered</label>
          <input
            type="text"
            value={conceptsSummary}
            onChange={(e) => setConceptsSummary(e.target.value)}
            className={inputCls}
          />
        </div>
        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300"
          >
            Cancel
          </button>
          <button
            type="submit"
            className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-500"
          >
            Save Changes
          </button>
        </div>
      </form>
    </ModalShell>
  );
}
