import type { ToastItem } from "../../types";

export interface ToastContainerProps {
  toasts: ToastItem[];
}

export default function ToastContainer({ toasts }: ToastContainerProps) {
  return (
    <div className="fixed bottom-4 right-4 z-50 flex flex-col gap-2">
      {toasts.map((t) => (
        <div
          key={t.id}
          className={`rounded-xl px-4 py-2.5 text-xs font-semibold shadow-lg ${
            t.isError
              ? "bg-rose-700 text-white"
              : "bg-sage-800 text-sand-50 dark:bg-sand-100 dark:text-stone-900"
          }`}
        >
          {t.message}
        </div>
      ))}
    </div>
  );
}
