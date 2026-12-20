import { useEffect, type ReactNode } from "react";
import { X } from "lucide-react";

export const modalInputCls =
  "w-full rounded-xl border border-sand-200 bg-sand-50 px-3 py-2 text-sm text-stone-900 outline-none focus:border-sage-600 focus:ring-2 focus:ring-sage-600/20 dark:border-obsidian-700 dark:bg-obsidian-800 dark:text-[#f3f1ec] dark:placeholder:text-stone-500 dark:focus:border-sage-400";

export const modalLabelCls = "mb-1 block text-xs font-semibold text-stone-700 dark:text-stone-300";

export const modalCancelBtnCls =
  "rounded-xl border border-sand-200 px-4 py-2 text-xs font-semibold text-stone-700 hover:bg-sand-100 dark:border-obsidian-700 dark:text-stone-300 dark:hover:bg-obsidian-800";

export const modalPrimaryBtnCls =
  "rounded-xl bg-sage-600 px-4 py-2 text-xs font-semibold text-white hover:bg-sage-700 dark:hover:bg-sage-500";

export interface ModalShellProps {
  title: string;
  onClose: () => void;
  children: ReactNode;
}

export default function ModalShell({ title, onClose, children }: ModalShellProps) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-stone-950/55 p-4 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="flex max-h-[90vh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-sand-200 bg-white shadow-2xl dark:border-obsidian-700 dark:bg-obsidian-900"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-sand-200 px-5 py-3.5 dark:border-obsidian-700">
          <h2 className="text-base font-bold text-stone-900 dark:text-[#f3f1ec]">{title}</h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-stone-400 hover:bg-sand-100 dark:hover:bg-obsidian-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="overflow-y-auto p-5">{children}</div>
      </div>
    </div>
  );
}
