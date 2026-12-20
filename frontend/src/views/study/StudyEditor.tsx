import { useDeferredValue, useRef, useState, type ChangeEvent, type ClipboardEvent, type DragEvent } from "react";
import { ImagePlus, Save, Sparkles } from "lucide-react";
import {
  defaultStudyTemplate,
  errorMessage,
  uploadNoteAsset,
  type FilenameConflictInfo,
} from "../../lib/api";
import ConfirmModal from "../../components/common/ConfirmModal";
import FilenameConflictAlert from "../../components/common/FilenameConflictAlert";
import MarkdownRenderer from "../../components/common/MarkdownRenderer";
import type { ShowToastFn, StudyDocument } from "../../types";

export interface StudyEditorProps {
  doc: StudyDocument;
  draft: string;
  filename: string;
  isDirty?: boolean;
  filenameConflict: FilenameConflictInfo | null;
  saving: boolean;
  onDraftChange: (value: string) => void;
  onFilenameChange: (value: string) => void;
  onApplySuggestedFilename: (suggested: string) => void;
  onSave: () => void;
  showToast?: ShowToastFn;
}

export default function StudyEditor({
  doc,
  draft,
  filename,
  isDirty = false,
  filenameConflict,
  saving,
  onDraftChange,
  onFilenameChange,
  onApplySuggestedFilename,
  onSave,
  showToast,
}: StudyEditorProps) {
  const [confirmTemplateOpen, setConfirmTemplateOpen] = useState(false);
  const [uploadingImage, setUploadingImage] = useState(false);
  const deferredDraft = useDeferredValue(draft);
  const imageInputRef = useRef<HTMLInputElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const draftRef = useRef(draft);
  draftRef.current = draft;

  const insertTextAtCursor = (snippet: string) => {
    const el = textareaRef.current;
    const current = draftRef.current;
    if (!el) {
      const separator = current && !current.endsWith("\n") ? "\n\n" : "";
      onDraftChange(`${current}${separator}${snippet}\n`);
      return;
    }
    const start = el.selectionStart ?? current.length;
    const end = el.selectionEnd ?? current.length;
    const prefix = current.slice(0, start);
    const suffix = current.slice(end);
    const leading = prefix && !prefix.endsWith("\n") ? "\n" : "";
    const trailing = suffix && !suffix.startsWith("\n") ? "\n" : "";
    const inserted = `${leading}${snippet}${trailing}`;
    const nextValue = `${prefix}${inserted}${suffix}`;
    onDraftChange(nextValue);
    requestAnimationFrame(() => {
      if (!textareaRef.current) return;
      const caret = prefix.length + inserted.length;
      textareaRef.current.focus();
      textareaRef.current.setSelectionRange(caret, caret);
    });
  };

  const handleImageFiles = async (files: FileList | File[]) => {
    const imageFile = Array.from(files).find((f) => f.type.startsWith("image/"));
    if (!imageFile) {
      showToast?.("Please choose a PNG, JPG, GIF, or WEBP image.", true);
      return;
    }
    setUploadingImage(true);
    try {
      const subfolder = [doc.subject_name, doc.topic_name || doc.title].filter(Boolean).join("/");
      const uploaded = await uploadNoteAsset(imageFile, subfolder);
      insertTextAtCursor(uploaded.markdown);
      showToast?.(`Image saved to notes/assets/${uploaded.asset_path}`);
    } catch (err) {
      showToast?.(errorMessage(err), true);
    } finally {
      setUploadingImage(false);
    }
  };

  const handleImageInputChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (files && files.length > 0) {
      await handleImageFiles(files);
    }
    e.target.value = "";
  };

  const handleTextareaPaste = async (e: ClipboardEvent<HTMLTextAreaElement>) => {
    const items = Array.from(e.clipboardData?.items || []);
    const imageItems = items.filter((item) => item.type.startsWith("image/"));
    if (imageItems.length === 0) return;
    const files = imageItems
      .map((item) => item.getAsFile())
      .filter((f): f is File => Boolean(f));
    if (files.length === 0) return;
    e.preventDefault();
    await handleImageFiles(files);
  };

  const handleTextareaDrop = async (e: DragEvent<HTMLTextAreaElement>) => {
    const files = Array.from(e.dataTransfer?.files || []).filter((f) => f.type.startsWith("image/"));
    if (files.length === 0) return;
    e.preventDefault();
    await handleImageFiles(files);
  };

  return (
    <div className="rounded-2xl border border-sand-200 bg-white p-5 shadow-xs dark:border-obsidian-700 dark:bg-obsidian-900">
      <input
        ref={imageInputRef}
        type="file"
        accept="image/png,image/jpeg,image/gif,image/webp"
        className="hidden"
        onChange={handleImageInputChange}
      />

      <div className="mb-4 space-y-3">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="min-w-[260px] flex-1">
            <label className="mb-1 block text-xs font-semibold text-stone-600 dark:text-stone-300">
              Markdown file path inside <code className="font-mono">notes/</code> (optional)
            </label>
            <input
              type="text"
              value={filename}
              onChange={(e) => onFilenameChange(e.target.value)}
              placeholder={`Auto: ${doc.subject_name}/.../${doc.title}.md`}
              className={`w-full rounded-xl border px-3 py-2 font-mono text-xs text-stone-900 outline-none dark:bg-obsidian-800 dark:text-[#f3f1ec] ${
                filenameConflict
                  ? "border-amber-500 bg-amber-50/40 focus:border-amber-600 dark:border-amber-400"
                  : "border-sand-200 bg-sand-50 focus:border-sage-600 dark:border-obsidian-700"
              }`}
            />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={uploadingImage}
              onClick={() => imageInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-sand-200 bg-sand-50 px-3 py-2 text-xs font-semibold text-stone-700 hover:bg-sand-100 disabled:opacity-50 dark:border-obsidian-700 dark:bg-obsidian-800 dark:text-stone-200 dark:hover:bg-obsidian-700"
            >
              <ImagePlus className="h-3.5 w-3.5 text-sage-600 dark:text-sage-400" />
              {uploadingImage ? "Uploading..." : "Insert Image"}
            </button>
            <button
              type="button"
              onClick={() => {
                if (draft.trim()) {
                  setConfirmTemplateOpen(true);
                  return;
                }
                onDraftChange(defaultStudyTemplate(doc));
              }}
              className="inline-flex items-center gap-1.5 rounded-xl border border-sand-200 bg-sand-50 px-3 py-2 text-xs font-semibold text-stone-700 hover:bg-sand-100 dark:border-obsidian-700 dark:bg-obsidian-800 dark:text-stone-200 dark:hover:bg-obsidian-700"
            >
              <Sparkles className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" />
              Insert Study Template
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={onSave}
              className="inline-flex items-center gap-1.5 rounded-xl bg-sage-600 px-4 py-2 text-xs font-semibold text-white shadow-xs hover:bg-sage-700 dark:hover:bg-sage-500 disabled:opacity-50"
            >
              <Save className="h-3.5 w-3.5" />
              {saving ? "Saving..." : "Save .md File"}
            </button>
          </div>
        </div>

        <FilenameConflictAlert
          conflict={filenameConflict}
          onApplySuggestion={onApplySuggestedFilename}
        />
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div>
          <div className="mb-1.5 flex items-center justify-between gap-2">
            <label className="block text-xs font-semibold text-stone-500 dark:text-stone-400">
              Markdown Source (Ctrl+S to save · Paste/drop images)
            </label>
            {isDirty && (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-300 bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-800 dark:border-amber-500/40 dark:bg-amber-500/15 dark:text-amber-300">
                <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />
                Unsaved changes
              </span>
            )}
          </div>
          <textarea
            ref={textareaRef}
            value={draft}
            onChange={(e) => onDraftChange(e.target.value)}
            onPaste={handleTextareaPaste}
            onDrop={handleTextareaDrop}
            onDragOver={(e) => {
              if (Array.from(e.dataTransfer?.types || []).includes("Files")) {
                e.preventDefault();
              }
            }}
            onKeyDown={(e) => {
              if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
                e.preventDefault();
                onSave();
              }
            }}
            placeholder={`# ${doc.title}\n\nWrite your detailed study notes in Markdown (supports GFM, $LaTeX$, syntax-highlighted code, mermaid diagrams, and pasted images)...`}
            className="h-[520px] w-full rounded-xl border border-sand-200 bg-sand-50 p-4 font-mono text-sm leading-relaxed text-stone-900 outline-none focus:border-sage-600 dark:border-obsidian-700 dark:bg-obsidian-950 dark:text-[#eceae4]"
          />
        </div>

        <div>
          <label className="mb-1.5 block text-xs font-semibold text-stone-500 dark:text-stone-400">
            Live Study Preview
          </label>
          <div className="h-[520px] overflow-y-auto rounded-xl border border-sand-200 bg-sand-50/70 p-5 dark:border-obsidian-700 dark:bg-obsidian-950/70">
            <MarkdownRenderer content={deferredDraft} prose />
          </div>
        </div>
      </div>

      <ConfirmModal
        open={confirmTemplateOpen}
        title="Insert Study Template"
        message="Replace current editor text with the default study template?"
        confirmLabel="Replace Content"
        onCancel={() => setConfirmTemplateOpen(false)}
        onConfirm={() => {
          onDraftChange(defaultStudyTemplate(doc));
          setConfirmTemplateOpen(false);
        }}
      />
    </div>
  );
}
