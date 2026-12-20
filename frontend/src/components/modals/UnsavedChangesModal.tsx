import { useState } from "react";
import { AlertTriangle } from "lucide-react";
import ModalShell, { modalCancelBtnCls, modalPrimaryBtnCls } from "./ModalShell";

export interface UnsavedChangesModalProps {
  editorLabel: string;
  canSave: boolean;
  onKeepEditing: () => void;
  onDiscardAndContinue: () => void;
  onSaveAndContinue: () => Promise<void>;
}

export default function UnsavedChangesModal({
  editorLabel,
  canSave,
  onKeepEditing,
  onDiscardAndContinue,
  onSaveAndContinue,
}: UnsavedChangesModalProps) {
  const [saving, setSaving] = useState(false);

  const handleSave = async () => {
    setSaving(true);
    try {
      await onSaveAndContinue();
    } finally {
      setSaving(false);
    }
  };

  return (
    <ModalShell title="Unsaved Changes" onClose={onKeepEditing}>
      <div className="space-y-4">
        <div className="flex items-start gap-3 rounded-xl border border-amber-300 bg-amber-50 p-3.5 text-sm text-amber-950 dark:border-amber-500/40 dark:bg-amber-500/15 dark:text-amber-200">
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600 dark:text-amber-400" />
          <div>
            <p className="font-semibold">You have unsaved edits in {editorLabel}.</p>
            <p className="mt-1 text-xs leading-relaxed opacity-90">
              Leaving or switching right now will discard your unpersisted changes unless you save them first.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
          <button type="button" onClick={onKeepEditing} className={modalCancelBtnCls}>
            Keep Editing
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={onDiscardAndContinue}
            className="rounded-xl bg-rose-600 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
          >
            Discard Changes
          </button>
          {canSave && (
            <button
              type="button"
              disabled={saving}
              onClick={handleSave}
              className={modalPrimaryBtnCls}
            >
              {saving ? "Saving..." : "Save & Continue"}
            </button>
          )}
        </div>
      </div>
    </ModalShell>
  );
}
