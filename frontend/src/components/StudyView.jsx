import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  BookOpen,
  ChevronRight,
  Copy,
  Download,
  ExternalLink,
  FileText,
  Pencil,
  Save,
  Sparkles,
  Upload,
} from "lucide-react";
import { api, apiUrl, copyText, defaultStudyTemplate } from "../api";
import MarkdownRenderer, { extractMarkdownHeadings } from "./MarkdownRenderer";
import { MasteryBadge } from "./Cards";

export default function StudyView({
  studyKind,
  studyId,
  studyMode,
  onChangeMode,
  onNavigate,
  onRefresh,
  showToast,
}) {
  const [doc, setDoc] = useState(null);
  const [draft, setDraft] = useState("");
  const [filename, setFilename] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const fileInputRef = useRef(null);

  const kind = studyKind === "topic" ? "topic" : "concept";
  const baseApi = kind === "concept" ? `/api/concepts/${studyId}/markdown` : `/api/topics/${studyId}/markdown`;

  const loadDoc = async () => {
    setLoading(true);
    setError("");
    try {
      const res = await api(baseApi);
      setDoc(res);
      setDraft(res.content || "");
      setFilename(res.note_file || "");
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadDoc();
  }, [baseApi]);

  const headings = useMemo(() => extractMarkdownHeadings(doc?.content || ""), [doc?.content]);

  if (loading) {
    return <div className="h-64 animate-pulse rounded-2xl bg-slate-200/70 dark:bg-slate-800/70" />;
  }
  if (error || !doc) {
    return <div className="rounded-2xl bg-rose-50 p-5 text-sm text-rose-700">{error || "Not found"}</div>;
  }

  const isEdit = studyMode === "edit";

  const saveContent = async (newContent = draft, newFilename = filename) => {
    setSaving(true);
    try {
      const saved = await api(baseApi, {
        method: "PUT",
        body: { content: newContent, filename: newFilename.trim() || null },
      });
      setDoc(saved);
      setDraft(saved.content || "");
      setFilename(saved.note_file || "");
      onRefresh();
      showToast(`Saved to notes/${saved.note_file}`);
    } catch (err) {
      showToast(err.message, true);
    } finally {
      setSaving(false);
    }
  };

  const handleFileUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      if (isEdit) {
        setDraft(text);
        if (!filename.trim()) setFilename(file.name);
        showToast(`Loaded "${file.name}" into editor — click Save .md File to persist.`);
      } else {
        const targetName = doc.note_file ? doc.note_file : file.name;
        await saveContent(text, targetName);
      }
    } catch (err) {
      showToast(err.message, true);
    } finally {
      e.target.value = "";
    }
  };

  const handleOpenSystemEditor = async () => {
    try {
      const res = await api(`${baseApi}/open`, { method: "POST", body: {} });
      showToast(`Opened ${res.note_file}`);
      if (!doc.note_file) await loadDoc();
    } catch (err) {
      showToast(err.message, true);
    }
  };

  const handleCopyPath = async () => {
    if (!doc.abs_path) return;
    try {
      await copyText(doc.abs_path);
      showToast("File path copied to clipboard");
    } catch (_) {
      showToast(doc.abs_path);
    }
  };

  const cycleMastery = async () => {
    if (kind !== "concept") return;
    const order = ["learning", "familiar", "mastered"];
    const next = order[(order.indexOf(doc.mastery) + 1) % order.length];
    try {
      await api(`/api/concepts/${studyId}`, { method: "PATCH", body: { mastery: next } });
      setDoc((prev) => ({ ...prev, mastery: next }));
      onRefresh();
    } catch (err) {
      showToast(err.message, true);
    }
  };

  return (
    <div className="space-y-4">
      <input
        ref={fileInputRef}
        type="file"
        accept=".md,.markdown,.txt"
        className="hidden"
        onChange={handleFileUpload}
      />

      {/* Breadcrumb */}
      <div className="flex flex-wrap items-center gap-1.5 text-xs font-medium text-slate-500 dark:text-slate-400">
        <button type="button" onClick={() => onNavigate("subjects")} className="hover:text-indigo-600">
          Subjects
        </button>
        <ChevronRight className="h-3.5 w-3.5" />
        <button
          type="button"
          onClick={() => onNavigate("subject", { subjectId: doc.subject_id })}
          className="hover:text-indigo-600"
        >
          {doc.subject_name}
        </button>
        <ChevronRight className="h-3.5 w-3.5" />
        <button
          type="button"
          onClick={() => onNavigate("topic", { topicId: doc.topic_id })}
          className="hover:text-indigo-600"
        >
          {kind === "concept" ? doc.topic_name : doc.title}
        </button>
        <ChevronRight className="h-3.5 w-3.5" />
        <span className="text-slate-800 dark:text-slate-200">
          {kind === "concept" ? doc.title : "Study Note (.md)"}
        </span>
      </div>

      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <span
              className="rounded-full px-2.5 py-0.5 text-xs font-semibold text-white"
              style={{ backgroundColor: doc.subject_color }}
            >
              {doc.subject_name}
            </span>
            <h1 className="text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white">
              {doc.title}
            </h1>
            {kind === "concept" && <MasteryBadge mastery={doc.mastery} onClick={cycleMastery} />}
          </div>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            {kind === "concept"
              ? `Study Markdown under Topic: ${doc.topic_name}`
              : doc.summary || "Topic Markdown Study Note"}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onNavigate("topic", { topicId: doc.topic_id })}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Topic
          </button>
          <button
            type="button"
            onClick={() => onChangeMode("read")}
            className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
              !isEdit
                ? "bg-indigo-600 text-white shadow-sm"
                : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
            }`}
          >
            <BookOpen className="h-3.5 w-3.5" />
            Read &amp; Study
          </button>
          <button
            type="button"
            onClick={() => onChangeMode("edit")}
            className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
              isEdit
                ? "bg-indigo-600 text-white shadow-sm"
                : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
            }`}
          >
            <Pencil className="h-3.5 w-3.5" />
            Edit Markdown
          </button>
        </div>
      </div>

      {/* File Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white px-4 py-2.5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
        <div className="flex min-w-0 items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 font-mono text-xs text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
          <FileText className="h-3.5 w-3.5 shrink-0 text-indigo-500" />
          <span className="truncate">
            {doc.abs_path ||
              (doc.note_file
                ? `notes/${doc.note_file}`
                : "Not saved as a .md file yet — click Save or Upload .md")}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          >
            <Upload className="h-3.5 w-3.5" />
            Upload .md
          </button>
          {doc.abs_path && (
            <button
              type="button"
              onClick={handleCopyPath}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              <Copy className="h-3.5 w-3.5" />
              Copy Path
            </button>
          )}
          <button
            type="button"
            onClick={handleOpenSystemEditor}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          >
            <ExternalLink className="h-3.5 w-3.5" />
            Open .md File
          </button>
          <a
            href={apiUrl(`${baseApi}/download`)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          >
            <Download className="h-3.5 w-3.5" />
            Download .md
          </a>
        </div>
      </div>

      {/* Body */}
      {isEdit ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
          <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
            <div className="min-w-[260px] flex-1">
              <label className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">
                Markdown file path inside <code className="font-mono">notes/</code> (optional)
              </label>
              <input
                type="text"
                value={filename}
                onChange={(e) => setFilename(e.target.value)}
                placeholder={`Auto: ${doc.subject_name}/.../${doc.title}.md`}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-xs text-slate-900 outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              />
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  if (draft.trim() && !confirm("Replace current editor text with the study template?")) return;
                  setDraft(defaultStudyTemplate(doc));
                }}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                <Sparkles className="h-3.5 w-3.5 text-indigo-500" />
                Insert Study Template
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => saveContent()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white shadow-sm hover:bg-indigo-500 disabled:opacity-50"
              >
                <Save className="h-3.5 w-3.5" />
                {saving ? "Saving..." : "Save .md File"}
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-500">
                Markdown Source (Ctrl+S to save)
              </label>
              <textarea
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={(e) => {
                  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
                    e.preventDefault();
                    saveContent();
                  }
                }}
                placeholder={`# ${doc.title}\n\nWrite your detailed study notes in Markdown...`}
                className="h-[520px] w-full rounded-xl border border-slate-200 bg-slate-50 p-4 font-mono text-sm leading-relaxed text-slate-900 outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-500">
                Live Study Preview
              </label>
              <div className="h-[520px] overflow-y-auto rounded-xl border border-slate-200 bg-slate-50/70 p-5 dark:border-slate-800 dark:bg-slate-950/60">
                <MarkdownRenderer content={draft} prose />
              </div>
            </div>
          </div>
        </div>
      ) : doc.content?.trim() ? (
        <div className={headings.length > 0 ? "grid grid-cols-1 gap-5 lg:grid-cols-[240px_1fr]" : ""}>
          {headings.length > 0 && (
            <aside className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900 lg:sticky lg:top-20 lg:max-h-[calc(100vh-6rem)] lg:overflow-y-auto">
              <div className="mb-2 text-[11px] font-bold uppercase tracking-wider text-slate-400">
                Contents
              </div>
              <div className="space-y-0.5">
                {headings.map((h) => (
                  <button
                    key={h.id}
                    type="button"
                    onClick={() =>
                      document.getElementById(h.id)?.scrollIntoView({ behavior: "smooth", block: "start" })
                    }
                    className={`block w-full truncate rounded-lg px-2 py-1 text-left text-xs text-slate-600 hover:bg-slate-100 hover:text-indigo-600 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-indigo-300 ${
                      h.level === 2 ? "pl-4" : h.level === 3 ? "pl-6 text-[11px]" : "font-semibold"
                    }`}
                  >
                    {h.text}
                  </button>
                ))}
              </div>
            </aside>
          )}

          <article className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs dark:border-slate-800 dark:bg-slate-900 sm:p-8">
            <MarkdownRenderer content={doc.content} prose />
          </article>
        </div>
      ) : (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center dark:border-slate-700 dark:bg-slate-900">
          <h3 className="text-base font-bold text-slate-900 dark:text-white">
            No Markdown study content yet for &ldquo;{doc.title}&rdquo;
          </h3>
          <p className="mx-auto mt-1.5 max-w-lg text-sm text-slate-500 dark:text-slate-400">
            Write study notes right here, start from a structured template, or upload an existing{" "}
            <code className="font-mono">.md</code> file. It is saved directly inside{" "}
            <code className="font-mono">notes/</code>.
          </p>
          <div className="mt-5 flex flex-wrap justify-center gap-2.5">
            <button
              type="button"
              onClick={async () => {
                await saveContent(defaultStudyTemplate(doc), filename);
                onChangeMode("edit");
              }}
              className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-500"
            >
              <Sparkles className="h-4 w-4" />
              Start from Study Template
            </button>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              <Upload className="h-4 w-4" />
              Upload .md File
            </button>
            <button
              type="button"
              onClick={() => onChangeMode("edit")}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              <Pencil className="h-4 w-4" />
              Write Blank Markdown
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
