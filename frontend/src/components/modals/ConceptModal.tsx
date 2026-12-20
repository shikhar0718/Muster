import { useState, type ChangeEvent, type FormEvent } from "react";
import {
  api,
  asFilenameConflict,
  errorMessage,
  type FilenameConflictInfo,
} from "../../lib/api";
import type { Concept, MasteryLevel, ShowToastFn } from "../../types";
import FilenameConflictAlert from "../common/FilenameConflictAlert";
import ModalShell, {
  modalCancelBtnCls,
  modalInputCls,
  modalLabelCls,
  modalPrimaryBtnCls,
} from "./ModalShell";

export interface ConceptModalProps {
  topicId: number;
  existing: Concept | null;
  onClose: () => void;
  onSaved: (concept: Concept, openStudy: boolean) => void;
  onOpenStudy: (concept: Concept) => void;
  showToast: ShowToastFn;
}

export default function ConceptModal({
  topicId,
  existing,
  onClose,
  onSaved,
  onOpenStudy,
  showToast,
}: ConceptModalProps) {
  const isEdit = Boolean(existing);
  const [title, setTitle] = useState(existing?.title || "");
  const [mastery, setMastery] = useState<MasteryLevel>(existing?.mastery || "learning");
  const [explanation, setExplanation] = useState(existing?.explanation || "");
  const [example, setExample] = useState(existing?.example || "");
  const [createMd, setCreateMd] = useState(false);
  const [uploadedMd, setUploadedMd] = useState("");
  const [uploadedFilename, setUploadedFilename] = useState("");
  const [filenameConflict, setFilenameConflict] = useState<FilenameConflictInfo | null>(null);

  const handleFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadedMd(await file.text());
    setUploadedFilename(file.name);
    setFilenameConflict(null);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setFilenameConflict(null);
    const body: Record<string, unknown> = { title, mastery, explanation, example };
    if (!existing && (uploadedMd || createMd)) {
      body.study_markdown = uploadedMd;
      body.create_note_file = true;
      if (uploadedFilename.trim()) body.note_filename = uploadedFilename.trim();
    }

    try {
      const saved = await api<Concept>(
        existing ? `/api/concepts/${existing.id}` : `/api/topics/${topicId}/concepts`,
        {
          method: existing ? "PATCH" : "POST",
          body,
        }
      );
      if (existing && uploadedMd) {
        await api(`/api/concepts/${existing.id}/markdown`, {
          method: "PUT",
          body: { content: uploadedMd, filename: uploadedFilename.trim() || null },
        });
      }
      showToast(existing ? "Concept updated" : "Concept added");
      onSaved(saved, !existing && createMd && !uploadedMd);
    } catch (err) {
      const conflict = asFilenameConflict(err);
      if (conflict) {
        setFilenameConflict(conflict);
        showToast(conflict.message, true);
      } else {
        showToast(errorMessage(err), true);
      }
    }
  };

  return (
    <ModalShell title={isEdit ? "Edit Concept" : "Add Concept"} onClose={onClose}>
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label className={modalLabelCls}>Concept Name *</label>
            <input
              type="text"
              required
              autoFocus
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Gossip Protocol"
              className={modalInputCls}
            />
          </div>
          <div>
            <label className={modalLabelCls}>Mastery Level</label>
            <select
              value={mastery}
              onChange={(e) => setMastery(e.target.value as MasteryLevel)}
              className={modalInputCls}
            >
              <option value="learning">learning</option>
              <option value="familiar">familiar</option>
              <option value="mastered">mastered</option>
            </select>
          </div>
        </div>
        <div>
          <label className={modalLabelCls}>Short Summary / Explanation (Markdown)</label>
          <textarea
            rows={3}
            value={explanation}
            onChange={(e) => setExplanation(e.target.value)}
            placeholder="Quick summary of how it works..."
            className={modalInputCls}
          />
        </div>
        <div>
          <label className={modalLabelCls}>Code / Example / Formula</label>
          <textarea
            rows={3}
            value={example}
            onChange={(e) => setExample(e.target.value)}
            placeholder="Optional code snippet or concrete example..."
            className={`${modalInputCls} font-mono text-xs`}
          />
        </div>
        <div className="rounded-xl border border-dashed border-sand-300 bg-sand-50 p-3 dark:border-obsidian-700 dark:bg-obsidian-850">
          <label className={modalLabelCls}>Study Markdown File (.md) — Optional</label>
          <input
            type="file"
            accept=".md,.markdown,.txt"
            onChange={handleFile}
            className="block w-full text-xs text-stone-600 file:mr-3 file:rounded-lg file:border-0 file:bg-sage-100 file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-sage-800 hover:file:bg-sage-200 dark:text-stone-300 dark:file:bg-obsidian-700 dark:file:text-sage-200 dark:hover:file:bg-obsidian-600"
          />
          <p className="mt-1.5 text-xs text-stone-500 dark:text-stone-400">
            {uploadedFilename
              ? `Ready to attach ${uploadedFilename} (${uploadedMd.length} chars)`
              : existing?.note_file
              ? `Linked file: notes/${existing.note_file}`
              : "Upload an existing .md file, or check below to create one you can open and study."}
          </p>
          {!isEdit && (
            <label className="mt-2 flex cursor-pointer items-center gap-2 text-xs font-medium text-stone-700 dark:text-stone-300">
              <input
                type="checkbox"
                checked={createMd}
                onChange={(e) => setCreateMd(e.target.checked)}
                className="h-4 w-4 rounded border-sand-300 accent-sage-600 text-sage-600"
              />
              Create &amp; open a <code className="font-mono">.md</code> study file right after adding
            </label>
          )}
          {(Boolean(uploadedMd) || (!isEdit && createMd)) && (
            <div className="mt-2.5 space-y-2">
              <input
                type="text"
                value={uploadedFilename}
                onChange={(e) => {
                  setUploadedFilename(e.target.value);
                  setFilenameConflict(null);
                }}
                placeholder={`Optional filename (e.g. ${title.trim() || "note"}.md)`}
                className={`${modalInputCls} font-mono text-xs`}
              />
              <FilenameConflictAlert
                conflict={filenameConflict}
                onApplySuggestion={(suggested) => {
                  setUploadedFilename(suggested);
                  setFilenameConflict(null);
                }}
              />
            </div>
          )}
        </div>
        <div className="flex items-center justify-end gap-2 pt-2">
          {existing && (
            <button
              type="button"
              onClick={() => onOpenStudy(existing)}
              className="mr-auto rounded-xl border border-sand-200 px-3 py-2 text-xs font-semibold text-sage-700 hover:bg-sage-50 dark:border-obsidian-700 dark:text-sage-300 dark:hover:bg-obsidian-800"
            >
              Open &amp; Study .md
            </button>
          )}
          <button type="button" onClick={onClose} className={modalCancelBtnCls}>
            Cancel
          </button>
          <button type="submit" className={modalPrimaryBtnCls}>
            {isEdit ? "Save Changes" : "Add Concept"}
          </button>
        </div>
      </form>
    </ModalShell>
  );
}
