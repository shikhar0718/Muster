import { useState } from "react";
import { AlertTriangle, HelpCircle } from "lucide-react";
import ModalShell, { modalCancelBtnCls, modalPrimaryBtnCls } from "../modals/ModalShell";

export interface ConfirmModalProps {
  open: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  destructive?: boolean;
  onConfirm: () => void | Promise<void>;
  onCancel: () => void;
}

export default function ConfirmModal({
  open,
  title,
  message,
  confirmLabel = "Confirm",
  cancelLabel = "Cancel",
  destructive = false,
  onConfirm,
  onCancel,
}: ConfirmModalProps) {
  const [submitting, setSubmitting] = useState(false);

  if (!open) return null;

  const handleConfirm = async () => {
    setSubmitting(true);
    try {
      await onConfirm();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ModalShell title={title} onClose={onCancel}>
      <div className="space-y-4">
        <div
          className={`flex items-start gap-3 rounded-xl border p-3.5 text-sm ${
            destructive
              ? "border-rose-200 bg-rose-50 text-rose-950 dark:border-rose-500/35 dark:bg-rose-500/15 dark:text-rose-200"
              : "border-amber-200 bg-amber-50 text-amber-950 dark:border-amber-500/35 dark:bg-amber-500/15 dark:text-amber-200"
          }`}
        >
          {destructive ? (
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-rose-600 dark:text-rose-400" />
          ) : (
            <HelpCircle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600 dark:text-amber-400" />
          )}
          <p className="leading-relaxed">{message}</p>
        </div>

        <div className="flex justify-end gap-2 pt-1">
          <button
            type="button"
            disabled={submitting}
            onClick={onCancel}
            className={modalCancelBtnCls}
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            disabled={submitting}
            onClick={handleConfirm}
            className={
              destructive
                ? "rounded-xl bg-rose-600 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
                : `${modalPrimaryBtnCls} disabled:opacity-50`
            }
          >
            {submitting ? "Working..." : confirmLabel}
          </button>
        </div>
      </div>
    </ModalShell>
  );
}
