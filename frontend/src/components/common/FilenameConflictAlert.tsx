import { AlertTriangle } from "lucide-react";
import type { FilenameConflictInfo } from "../../lib/api";

export interface FilenameConflictAlertProps {
  conflict: FilenameConflictInfo | null;
  onApplySuggestion: (suggestedFilename: string) => void;
}

export default function FilenameConflictAlert({
  conflict,
  onApplySuggestion,
}: FilenameConflictAlertProps) {
  if (!conflict) return null;

  return (
    <div
      role="alert"
      className="flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-950 dark:border-amber-500/40 dark:bg-amber-500/15 dark:text-amber-200"
    >
      <div className="flex min-w-0 items-start gap-2">
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
        <p className="leading-relaxed">{conflict.message}</p>
      </div>
      {conflict.suggestedFilename && (
        <button
          type="button"
          onClick={() => onApplySuggestion(conflict.suggestedFilename)}
          className="shrink-0 rounded-lg border border-amber-400/70 bg-white px-2.5 py-1 font-mono text-[11px] font-semibold text-amber-900 shadow-2xs transition hover:bg-amber-100 dark:border-amber-400/40 dark:bg-obsidian-900 dark:text-amber-200 dark:hover:bg-obsidian-800"
        >
          Use {conflict.suggestedFilename}
        </button>
      )}
    </div>
  );
}
