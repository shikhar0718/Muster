import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent } from "react";
import {
  ArrowLeft,
  BookOpen,
  ChevronRight,
  Copy,
  Download,
  ExternalLink,
  FileText,
  Pencil,
  Upload,
} from "lucide-react";
import {
  api,
  apiUrl,
  asFilenameConflict,
  copyText,
  createNoteHighlight,
  defaultStudyTemplate,
  deleteNoteHighlight,
  errorMessage,
  updateNoteHighlight,
  type FilenameConflictInfo,
  type HighlightDraftPayload,
} from "../lib/api";
import { extractMarkdownHeadings } from "../components/common/MarkdownRenderer";
import { MasteryBadge } from "../components/common/Cards";
import StudyEditor from "./study/StudyEditor";
import StudyReader from "./study/StudyReader";
import type {
  GuardActionFn,
  HighlightColor,
  MasteryLevel,
  NavigateFn,
  NoteHighlight,
  ShowToastFn,
  StudyDocument,
  StudyKind,
  StudyMode,
  UnsavedEditorState,
} from "../types";

export interface StudyViewProps {
  studyKind: StudyKind;
  studyId: number | null;
  studyMode: StudyMode;
  onChangeMode: (mode: StudyMode) => void;
  onNavigate: NavigateFn;
  onRefresh: () => void;
  showToast: ShowToastFn;
  onDocTitleChange?: (title: string) => void;
  onUnsavedChange?: (state: UnsavedEditorState | null) => void;
  onGuardAction?: GuardActionFn;
}

export default function StudyView({
  studyKind,
  studyId,
  studyMode,
  onChangeMode,
  onNavigate,
  onRefresh,
  showToast,
  onDocTitleChange,
  onUnsavedChange,
  onGuardAction,
}: StudyViewProps) {
  const [doc, setDoc] = useState<StudyDocument | null>(null);
  const [highlights, setHighlights] = useState<NoteHighlight[]>([]);
  const [draft, setDraft] = useState("");
  const [filename, setFilename] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [filenameConflict, setFilenameConflict] = useState<FilenameConflictInfo | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const draftRef = useRef(draft);
  const filenameRef = useRef(filename);
  draftRef.current = draft;
  filenameRef.current = filename;

  const isDirty = Boolean(
    doc &&
      (draft !== (doc.content || "") ||
        filename.trim() !== (doc.note_file || "").trim())
  );

  const kind: StudyKind = studyKind === "topic" ? "topic" : "concept";
  const baseApi =
    studyId != null
      ? kind === "concept"
        ? `/api/concepts/${studyId}/markdown`
        : `/api/topics/${studyId}/markdown`
      : null;

  const loadDoc = useCallback(async () => {
    if (!baseApi) {
      setDoc(null);
      setLoading(false);
      return;
    }
    setLoading(true);
    setError("");
    setFilenameConflict(null);
    try {
      const res = await api<StudyDocument>(baseApi);
      setDoc(res);
      setHighlights(res.highlights || []);
      setDraft(res.content || "");
      setFilename(res.note_file || "");
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [baseApi]);

  useEffect(() => {
    loadDoc();
  }, [loadDoc]);

  useEffect(() => {
    onDocTitleChange?.(doc?.title || "");
  }, [doc?.title, onDocTitleChange]);

  const headings = useMemo(() => extractMarkdownHeadings(doc?.content || ""), [doc?.content]);

  const saveContent = useCallback(
    async (newContent = draftRef.current, newFilename = filenameRef.current): Promise<boolean> => {
      if (!baseApi) return false;
      setSaving(true);
      setFilenameConflict(null);
      try {
        const saved = await api<StudyDocument>(baseApi, {
          method: "PUT",
          body: { content: newContent, filename: newFilename.trim() || null },
        });
        setDoc(saved);
        setHighlights(saved.highlights || highlights);
        setDraft(saved.content || "");
        setFilename(saved.note_file || "");
        onRefresh();
        showToast(`Saved to notes/${saved.note_file}`);
        return true;
      } catch (err) {
        const conflict = asFilenameConflict(err);
        if (conflict) {
          setDraft(newContent);
          setFilename(newFilename);
          setFilenameConflict(conflict);
          if (studyMode !== "edit") onChangeMode("edit");
          showToast(conflict.message, true);
        } else {
          showToast(errorMessage(err), true);
        }
        return false;
      } finally {
        setSaving(false);
      }
    },
    [baseApi, onRefresh, showToast, studyMode, onChangeMode]
  );

  const discardChanges = useCallback(() => {
    setDraft(doc?.content || "");
    setFilename(doc?.note_file || "");
    setFilenameConflict(null);
  }, [doc?.content, doc?.note_file]);

  useEffect(() => {
    if (!onUnsavedChange) return;
    if (isDirty && doc) {
      onUnsavedChange({
        label: `Markdown editor for "${doc.title}"`,
        onSave: () => saveContent(draftRef.current, filenameRef.current),
        onDiscard: discardChanges,
      });
    } else {
      onUnsavedChange(null);
    }
  }, [isDirty, doc, saveContent, discardChanges, onUnsavedChange]);

  useEffect(() => {
    return () => onUnsavedChange?.(null);
  }, [onUnsavedChange]);

  const handleCreateHighlight = useCallback(
    async (payload: HighlightDraftPayload): Promise<NoteHighlight | void> => {
      if (studyId == null) return;
      try {
        const created = await createNoteHighlight(kind, studyId, payload);
        setHighlights((prev) =>
          [...prev, created].sort(
            (a, b) => (a.start_offset - b.start_offset) || (a.id - b.id)
          )
        );
        showToast("Highlighted and saved");
        return created;
      } catch (err) {
        showToast(errorMessage(err), true);
      }
    },
    [kind, studyId, showToast]
  );

  const handleUpdateHighlight = useCallback(
    async (
      highlightId: number,
      patch: { color?: HighlightColor; note?: string }
    ): Promise<NoteHighlight | void> => {
      try {
        const updated = await updateNoteHighlight(highlightId, patch);
        setHighlights((prev) =>
          prev.map((h) => (h.id === highlightId ? updated : h))
        );
        if (patch.note !== undefined) {
          showToast("Highlight note saved");
        }
        return updated;
      } catch (err) {
        showToast(errorMessage(err), true);
      }
    },
    [showToast]
  );

  const handleDeleteHighlight = useCallback(
    async (highlightId: number): Promise<void> => {
      try {
        await deleteNoteHighlight(highlightId);
        setHighlights((prev) => prev.filter((h) => h.id !== highlightId));
        showToast("Highlight removed");
      } catch (err) {
        showToast(errorMessage(err), true);
      }
    },
    [showToast]
  );

  if (loading) {
    return <div className="h-64 animate-pulse rounded-2xl bg-sand-200/70 dark:bg-obsidian-800" />;
  }
  if (error || !doc || !baseApi) {
    return <div className="rounded-2xl bg-rose-50 p-5 text-sm text-rose-700 dark:bg-rose-500/15 dark:text-rose-300">{error || "Not found"}</div>;
  }

  const isEdit = studyMode === "edit";

  const handleFileUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      if (isEdit) {
        const applyLoadedText = () => {
          setDraft(text);
          if (!filenameRef.current.trim()) setFilename(file.name);
          showToast(`Loaded "${file.name}" into editor — click Save .md File to persist.`);
        };
        if (isDirty && onGuardAction) {
          onGuardAction(applyLoadedText);
        } else {
          applyLoadedText();
        }
      } else {
        const targetName = doc.note_file ? doc.note_file : file.name;
        await saveContent(text, targetName);
      }
    } catch (err) {
      showToast(errorMessage(err), true);
    } finally {
      e.target.value = "";
    }
  };

  const handleOpenSystemEditor = async () => {
    try {
      const res = await api<{ note_file: string }>(`${baseApi}/open`, { method: "POST", body: {} });
      showToast(`Opened ${res.note_file}`);
      if (!doc.note_file) await loadDoc();
    } catch (err) {
      showToast(errorMessage(err), true);
    }
  };

  const handleCopyPath = async () => {
    if (!doc.abs_path) return;
    try {
      await copyText(doc.abs_path);
      showToast("File path copied to clipboard");
    } catch {
      showToast(doc.abs_path);
    }
  };

  const cycleMastery = async () => {
    if (kind !== "concept" || !doc.mastery || studyId == null) return;
    const order: MasteryLevel[] = ["learning", "familiar", "mastered"];
    const next = order[(order.indexOf(doc.mastery) + 1) % order.length];
    try {
      await api(`/api/concepts/${studyId}`, { method: "PATCH", body: { mastery: next } });
      setDoc((prev) => (prev ? { ...prev, mastery: next } : prev));
      onRefresh();
    } catch (err) {
      showToast(errorMessage(err), true);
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

      <div className="flex flex-wrap items-center gap-1.5 text-xs font-medium text-stone-500 dark:text-stone-400">
        <button type="button" onClick={() => onNavigate("subjects")} className="hover:text-sage-700 dark:hover:text-sage-300">
          Subjects
        </button>
        <ChevronRight className="h-3.5 w-3.5" />
        <button
          type="button"
          onClick={() => onNavigate("subject", { subjectId: doc.subject_id })}
          className="hover:text-sage-700 dark:hover:text-sage-300"
        >
          {doc.subject_name}
        </button>
        <ChevronRight className="h-3.5 w-3.5" />
        <button
          type="button"
          onClick={() => onNavigate("topic", { topicId: doc.topic_id })}
          className="hover:text-sage-700 dark:hover:text-sage-300"
        >
          {kind === "concept" ? doc.topic_name : doc.title}
        </button>
        <ChevronRight className="h-3.5 w-3.5" />
        <span className="text-stone-800 dark:text-stone-200">
          {kind === "concept" ? doc.title : "Study Note (.md)"}
        </span>
      </div>

      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <span
              className="rounded-full px-2.5 py-0.5 text-xs font-semibold text-white"
              style={{ backgroundColor: doc.subject_color }}
            >
              {doc.subject_name}
            </span>
            <h1 className="text-2xl font-extrabold tracking-tight text-stone-900 dark:text-[#f3f1ec]">
              {doc.title}
            </h1>
            {kind === "concept" && doc.mastery && (
              <MasteryBadge mastery={doc.mastery} onClick={cycleMastery} />
            )}
          </div>
          <p className="mt-1 text-sm text-stone-500 dark:text-stone-400">
            {kind === "concept"
              ? `Study Markdown under Topic: ${doc.topic_name}`
              : doc.summary || "Topic Markdown Study Note"}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onNavigate("topic", { topicId: doc.topic_id })}
            className="inline-flex items-center gap-1.5 rounded-xl border border-sand-200 bg-white px-3 py-2 text-xs font-semibold text-stone-700 hover:bg-sand-50 dark:border-obsidian-700 dark:bg-obsidian-800 dark:text-stone-200 dark:hover:bg-obsidian-700"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Topic
          </button>
          <button
            type="button"
            onClick={() => onChangeMode("read")}
            className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
              !isEdit
                ? "bg-sage-600 text-white shadow-xs"
                : "border border-sand-200 bg-white text-stone-700 hover:bg-sand-50 dark:border-obsidian-700 dark:bg-obsidian-800 dark:text-stone-200 dark:hover:bg-obsidian-700"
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
                ? "bg-sage-600 text-white shadow-xs"
                : "border border-sand-200 bg-white text-stone-700 hover:bg-sand-50 dark:border-obsidian-700 dark:bg-obsidian-800 dark:text-stone-200 dark:hover:bg-obsidian-700"
            }`}
          >
            <Pencil className="h-3.5 w-3.5" />
            Edit Markdown
          </button>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-sand-200 bg-white px-4 py-2.5 shadow-xs dark:border-obsidian-700 dark:bg-obsidian-900">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <div className="flex min-w-0 items-center gap-2 rounded-lg border border-sand-200 bg-sand-50 px-3 py-1.5 font-mono text-xs text-stone-700 dark:border-obsidian-700 dark:bg-obsidian-800 dark:text-stone-200">
            <FileText className="h-3.5 w-3.5 shrink-0 text-sage-600 dark:text-sage-400" />
            <span className="truncate">
              {doc.abs_path ||
                (doc.note_file
                  ? `notes/${doc.note_file}`
                  : "Not saved as a .md file yet — click Save or Upload .md")}
            </span>
          </div>
          {isDirty && (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-300 bg-amber-50 px-2.5 py-0.5 text-[11px] font-semibold text-amber-800 dark:border-amber-500/40 dark:bg-amber-500/15 dark:text-amber-300">
              <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />
              Unsaved changes
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-sand-200 bg-sand-50 px-2.5 py-1.5 text-xs font-semibold text-stone-700 hover:bg-sand-100 dark:border-obsidian-700 dark:bg-obsidian-800 dark:text-stone-200 dark:hover:bg-obsidian-700"
          >
            <Upload className="h-3.5 w-3.5" />
            Upload .md
          </button>
          {doc.abs_path && (
            <button
              type="button"
              onClick={handleCopyPath}
              className="inline-flex items-center gap-1.5 rounded-lg border border-sand-200 bg-sand-50 px-2.5 py-1.5 text-xs font-semibold text-stone-700 hover:bg-sand-100 dark:border-obsidian-700 dark:bg-obsidian-800 dark:text-stone-200 dark:hover:bg-obsidian-700"
            >
              <Copy className="h-3.5 w-3.5" />
              Copy Path
            </button>
          )}
          <button
            type="button"
            onClick={handleOpenSystemEditor}
            className="inline-flex items-center gap-1.5 rounded-lg border border-sand-200 bg-sand-50 px-2.5 py-1.5 text-xs font-semibold text-stone-700 hover:bg-sand-100 dark:border-obsidian-700 dark:bg-obsidian-800 dark:text-stone-200 dark:hover:bg-obsidian-700"
          >
            <ExternalLink className="h-3.5 w-3.5" />
            Open .md File
          </button>
          <a
            href={apiUrl(`${baseApi}/download`)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-sand-200 bg-sand-50 px-2.5 py-1.5 text-xs font-semibold text-stone-700 hover:bg-sand-100 dark:border-obsidian-700 dark:bg-obsidian-800 dark:text-stone-200 dark:hover:bg-obsidian-700"
          >
            <Download className="h-3.5 w-3.5" />
            Download .md
          </a>
        </div>
      </div>

      {isEdit ? (
        <StudyEditor
          doc={doc}
          draft={draft}
          filename={filename}
          isDirty={isDirty}
          filenameConflict={filenameConflict}
          saving={saving}
          onDraftChange={setDraft}
          onFilenameChange={(val) => {
            setFilename(val);
            setFilenameConflict(null);
          }}
          onApplySuggestedFilename={(suggested) => {
            setFilename(suggested);
            setFilenameConflict(null);
          }}
          onSave={() => saveContent()}
          showToast={showToast}
        />
      ) : (
        <StudyReader
          doc={doc}
          headings={headings}
          highlights={highlights}
          onCreateHighlight={handleCreateHighlight}
          onUpdateHighlight={handleUpdateHighlight}
          onDeleteHighlight={handleDeleteHighlight}
          showToast={showToast}
          onStartFromTemplate={async () => {
            await saveContent(defaultStudyTemplate(doc), filename);
            onChangeMode("edit");
          }}
          onTriggerUpload={() => fileInputRef.current?.click()}
          onSwitchToEdit={() => onChangeMode("edit")}
        />
      )}
    </div>
  );
}
