import {
  useId,
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
  type FormEvent,
} from "react";
import { AlertCircle, CheckCircle2, FileText, Upload, X } from "lucide-react";
import {
  api,
  asFilenameConflict,
  errorMessage,
  type FilenameConflictInfo,
} from "../../lib/api";
import {
  formatBytesCompact,
  validateAndReadNoteFile,
  validateCustomNoteFilename,
  type ValidatedNoteFile,
} from "../../lib/noteFileUpload";
import type { ShowToastFn, Subject, Topic } from "../../types";
import FilenameConflictAlert from "../common/FilenameConflictAlert";
import { inspectMarkdownRenderSafety } from "../common/MarkdownRenderer";
import ModalShell, {
  modalCancelBtnCls,
  modalInputCls,
  modalLabelCls,
  modalPrimaryBtnCls,
} from "./ModalShell";

export interface TopicModalProps {
  subjects: Subject[];
  existing: Topic | null;
  defaultSubjectId?: number;
  onClose: () => void;
  onSaved: (topic: Topic) => void;
  showToast: ShowToastFn;
}

export default function TopicModal({
  subjects,
  existing,
  defaultSubjectId,
  onClose,
  onSaved,
  showToast,
}: TopicModalProps) {
  const isEdit = Boolean(existing);
  const uploadInputId = useId();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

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

  const [uploadedFile, setUploadedFile] = useState<ValidatedNoteFile | null>(null);
  const [pendingReplaceFile, setPendingReplaceFile] = useState<ValidatedNoteFile | null>(null);
  const [uploadError, setUploadError] = useState("");
  const [isDragging, setIsDragging] = useState(false);

  const [saveNoteFile, setSaveNoteFile] = useState(Boolean(existing?.note_file));
  const [noteFilename, setNoteFilename] = useState(existing?.note_file || "");
  const [filenameError, setFilenameError] = useState("");
  const [filenameConflict, setFilenameConflict] = useState<FilenameConflictInfo | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const noteSafety = inspectMarkdownRenderSafety(notes);

  const applyValidatedFile = (validated: ValidatedNoteFile) => {
    setUploadedFile(validated);
    setPendingReplaceFile(null);
    setUploadError("");
    setFilenameError("");
    setFilenameConflict(null);
    setNotes(validated.content);
    setSaveNoteFile(true);
    if (!isEdit && !name.trim() && validated.suggestedTopicName) {
      setName(validated.suggestedTopicName);
    }
    if (!existing?.note_file) {
      setNoteFilename(validated.targetFilename);
    }
    showToast(`Loaded ${validated.originalFilename}`);
  };

  const processSelectedFile = async (file: File) => {
    setUploadError("");
    setPendingReplaceFile(null);
    const result = await validateAndReadNoteFile(file);
    if (!result.ok) {
      setUploadError(result.error);
      showToast(result.error, true);
      return;
    }

    const validated = result.file;
    if (notes.trim() && notes.replace(/\r\n?/g, "\n") !== validated.content) {
      setPendingReplaceFile(validated);
      return;
    }
    applyValidatedFile(validated);
  };

  const handleFileInputChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    try {
      if (!files || files.length === 0) return;
      if (files.length > 1) {
        const msg = "Please upload one .md or .txt file at a time.";
        setUploadError(msg);
        showToast(msg, true);
        return;
      }
      await processSelectedFile(files[0]);
    } finally {
      e.target.value = "";
    }
  };

  const handleDragOver = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    if (!isDragging) setIsDragging(true);
  };

  const handleDragLeave = (e: DragEvent<HTMLDivElement>) => {
    if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
    setIsDragging(false);
  };

  const handleDrop = async (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const files = Array.from(e.dataTransfer?.files || []);
    if (files.length === 0) {
      const msg = "Please drop a valid .md or .txt file.";
      setUploadError(msg);
      showToast(msg, true);
      return;
    }
    if (files.length > 1) {
      const msg = "Multiple files dropped — please upload one .md or .txt file at a time.";
      setUploadError(msg);
      showToast(msg, true);
      return;
    }
    await processSelectedFile(files[0]);
  };

  const handleClearUpload = () => {
    if (uploadedFile && notes === uploadedFile.content) {
      setNotes(existing?.notes || "");
      if (!isEdit && name === uploadedFile.suggestedTopicName) {
        setName("");
      }
    }
    setUploadedFile(null);
    setPendingReplaceFile(null);
    setUploadError("");
    setFilenameError("");
    setFilenameConflict(null);
    if (!existing?.note_file) {
      setSaveNoteFile(false);
      setNoteFilename("");
    }
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (submitting) return;

    setFilenameConflict(null);
    setFilenameError("");

    const cleanName = name.trim();
    if (!cleanName) {
      showToast("Topic name cannot be empty.", true);
      return;
    }
    if (subjectChoice === "__new__" && !newSubjectName.trim()) {
      showToast("New subject name cannot be empty.", true);
      return;
    }
    if (notes.includes("\u0000")) {
      const msg = "Notes cannot contain binary null bytes.";
      setUploadError(msg);
      showToast(msg, true);
      return;
    }

    let normalizedFilename = "";
    if (saveNoteFile && noteFilename.trim()) {
      const checked = validateCustomNoteFilename(noteFilename);
      if (!checked.ok) {
        setFilenameError(checked.error);
        showToast(checked.error, true);
        return;
      }
      normalizedFilename = checked.normalized;
      if (normalizedFilename !== noteFilename.trim()) {
        setNoteFilename(normalizedFilename);
      }
    }

    if (uploadedFile && !notes.trim()) {
      const msg = "Uploaded note content cannot be blank.";
      setUploadError(msg);
      showToast(msg, true);
      return;
    }

    const payload: Record<string, unknown> = {
      name: cleanName,
      summary: summary.trim(),
      tags,
      notes,
    };
    if (subjectChoice === "__new__") {
      payload.subject_name = newSubjectName.trim();
    } else {
      payload.subject_id = Number(subjectChoice);
    }

    if (!isEdit) {
      payload.create_note_file = saveNoteFile;
      if (saveNoteFile && normalizedFilename) {
        payload.note_filename = normalizedFilename;
      }
      if (uploadedFile) {
        payload.uploaded_filename = uploadedFile.originalFilename;
      }
    }

    setSubmitting(true);
    try {
      const res = await api<Topic>(existing ? `/api/topics/${existing.id}` : "/api/topics", {
        method: existing ? "PATCH" : "POST",
        body: payload,
      });

      if (existing && (saveNoteFile || (uploadedFile && saveNoteFile))) {
        const currentFile = existing.note_file || "";
        const needsMarkdownSync =
          !currentFile ||
          (Boolean(normalizedFilename) && normalizedFilename !== currentFile);
        if (needsMarkdownSync) {
          await api(`/api/topics/${existing.id}/markdown`, {
            method: "PUT",
            body: {
              content: notes || `# ${cleanName}\n\n## Overview\n\n`,
              filename: normalizedFilename || null,
              uploaded_filename: uploadedFile?.originalFilename || undefined,
            },
          });
        }
      }

      showToast(existing ? "Topic updated" : "Topic created");
      onSaved(res);
    } catch (err) {
      const conflict = asFilenameConflict(err);
      if (conflict) {
        setFilenameConflict(conflict);
        showToast(conflict.message, true);
      } else {
        showToast(errorMessage(err), true);
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ModalShell title={isEdit ? "Edit Topic" : "Create New Topic"} onClose={onClose}>
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label className={modalLabelCls}>Subject *</label>
            <select
              value={subjectChoice}
              onChange={(e) => setSubjectChoice(e.target.value)}
              className={modalInputCls}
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
              <label className={modalLabelCls}>New Subject Name *</label>
              <input
                type="text"
                required
                value={newSubjectName}
                onChange={(e) => setNewSubjectName(e.target.value)}
                placeholder="e.g. System Design"
                className={modalInputCls}
              />
            </div>
          )}
        </div>

        <div>
          <label className={modalLabelCls}>Topic Name *</label>
          <input
            type="text"
            required
            autoFocus
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. Cluster Communication, Graph Algorithms"
            className={modalInputCls}
          />
        </div>

        <div>
          <label className={modalLabelCls}>Summary</label>
          <input
            type="text"
            value={summary}
            onChange={(e) => setSummary(e.target.value)}
            placeholder="One-line overview of this topic"
            className={modalInputCls}
          />
        </div>

        <div>
          <label className={modalLabelCls}>Tags (comma-separated)</label>
          <input
            type="text"
            value={tags}
            onChange={(e) => setTags(e.target.value)}
            placeholder="distributed-systems, algorithms"
            className={modalInputCls}
          />
        </div>

        <div
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
          className={`rounded-xl border border-dashed p-3 transition ${
            isDragging
              ? "border-sage-500 bg-sage-50/70 dark:border-sage-400 dark:bg-sage-900/20"
              : "border-sand-300 bg-sand-50/80 dark:border-obsidian-700 dark:bg-obsidian-850"
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <label htmlFor={uploadInputId} className={modalLabelCls}>
                Upload Notes File (.md or .txt) — Optional
              </label>
              <p className="text-[11px] text-stone-500 dark:text-stone-400">
                Strict UTF-8 <code className="font-mono">.md</code> / <code className="font-mono">.txt</code> only, max 5 MB, no binary files.
              </p>
            </div>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-sage-100 px-3 py-1.5 text-xs font-semibold text-sage-800 transition hover:bg-sage-200 dark:bg-obsidian-700 dark:text-sage-200 dark:hover:bg-obsidian-600"
            >
              <Upload className="h-3.5 w-3.5" />
              Choose .md / .txt
            </button>
          </div>

          <input
            id={uploadInputId}
            ref={fileInputRef}
            type="file"
            accept=".md,.txt"
            onChange={handleFileInputChange}
            className="sr-only"
          />

          {uploadError && (
            <div
              role="alert"
              className="mt-2.5 flex items-start gap-2 rounded-lg border border-rose-300 bg-rose-50 px-2.5 py-2 text-xs text-rose-800 dark:border-rose-500/40 dark:bg-rose-500/15 dark:text-rose-200"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />
              <span>{uploadError}</span>
            </div>
          )}

          {pendingReplaceFile && (
            <div
              role="alert"
              className="mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-2 text-xs text-amber-950 dark:border-amber-500/40 dark:bg-amber-500/15 dark:text-amber-200"
            >
              <span>
                Replace existing notes with{" "}
                <strong className="font-mono">{pendingReplaceFile.originalFilename}</strong>?
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => applyValidatedFile(pendingReplaceFile)}
                  className="rounded-md bg-amber-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-amber-700"
                >
                  Replace Notes
                </button>
                <button
                  type="button"
                  onClick={() => setPendingReplaceFile(null)}
                  className="rounded-md border border-amber-400/70 px-2 py-1 text-[11px] font-semibold hover:bg-amber-100 dark:hover:bg-obsidian-800"
                >
                  Keep Current
                </button>
              </div>
            </div>
          )}

          {uploadedFile && (
            <div className="mt-2.5 flex items-center justify-between gap-2 rounded-lg border border-sage-300 bg-white px-2.5 py-2 text-xs dark:border-sage-500/30 dark:bg-obsidian-900">
              <div className="flex min-w-0 items-center gap-2">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-sage-600 dark:text-sage-400" />
                <FileText className="h-3.5 w-3.5 shrink-0 text-stone-400" />
                <span className="truncate font-mono font-semibold text-stone-800 dark:text-stone-200">
                  {uploadedFile.originalFilename}
                </span>
                <span className="shrink-0 rounded bg-sand-100 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-stone-600 dark:bg-obsidian-800 dark:text-stone-300">
                  {uploadedFile.extension.slice(1)} · {formatBytesCompact(uploadedFile.sizeBytes)} ·{" "}
                  {uploadedFile.lineCount} lines
                </span>
              </div>
              <button
                type="button"
                onClick={handleClearUpload}
                aria-label="Remove uploaded file"
                className="shrink-0 rounded p-1 text-stone-400 transition hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-500/15 dark:hover:text-rose-400"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          <label className="mt-2.5 flex cursor-pointer items-center gap-2 text-xs font-medium text-stone-700 dark:text-stone-300">
            <input
              type="checkbox"
              checked={saveNoteFile}
              onChange={(e) => {
                setSaveNoteFile(e.target.checked);
                setFilenameError("");
                setFilenameConflict(null);
              }}
              className="h-4 w-4 rounded border-sand-300 accent-sage-600 text-sage-600"
            />
            Also save as standalone <code className="font-mono">.md</code> file in{" "}
            <code className="font-mono">notes/</code> (Study Mode)
          </label>

          {saveNoteFile && (
            <div className="mt-2 space-y-2">
              <input
                type="text"
                aria-label="Destination .md filename"
                value={noteFilename}
                onChange={(e) => {
                  setNoteFilename(e.target.value);
                  setFilenameError("");
                  setFilenameConflict(null);
                }}
                placeholder={`Optional filename (e.g. ${name.trim() || "topic"}.md)`}
                className={`${modalInputCls} font-mono text-xs`}
              />
              {filenameError && (
                <p role="alert" className="text-xs font-medium text-rose-600 dark:text-rose-400">
                  {filenameError}
                </p>
              )}
              <FilenameConflictAlert
                conflict={filenameConflict}
                onApplySuggestion={(suggested) => {
                  setNoteFilename(suggested);
                  setFilenameConflict(null);
                  setFilenameError("");
                }}
              />
            </div>
          )}
        </div>

        <div>
          <label className={modalLabelCls}>Notes (Markdown supported)</label>
          <textarea
            rows={4}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Key mental models, formulas, or cheat-sheet notes..."
            className={modalInputCls}
          />
          {noteSafety.unsafe && (
            <p className="mt-1.5 rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1.5 text-[11px] text-amber-900 dark:border-amber-500/40 dark:bg-amber-500/10 dark:text-amber-200">
              Large note or ultra-long single line detected (
              {Math.max(1, Math.round(noteSafety.totalChars / 1024))} KB total, max line{" "}
              {Math.max(1, Math.round(noteSafety.maxLineChars / 1024))} KB). If you copied from a
              webpage, check the bottom for accidentally pasted scripts/JSON; rich preview will use
              safe plain-text mode.
            </p>
          )}
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <button type="button" onClick={onClose} className={modalCancelBtnCls}>
            Cancel
          </button>
          <button type="submit" disabled={submitting} className={modalPrimaryBtnCls}>
            {submitting ? "Saving..." : isEdit ? "Save Changes" : "Create Topic"}
          </button>
        </div>
      </form>
    </ModalShell>
  );
}
