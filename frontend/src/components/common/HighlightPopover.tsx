import { useEffect, useRef, useState } from "react";
import { Check, Copy, Highlighter, StickyNote, Trash2, X } from "lucide-react";
import { copyText } from "../../lib/api";
import { HIGHLIGHT_COLORS, summarizeHighlightQuote } from "../../lib/highlights";
import type { HighlightColor, NoteHighlight, ShowToastFn } from "../../types";

export interface PopoverAnchorPosition {
  left: number;
  top: number;
  placeBelow: boolean;
}

export type HighlightPopoverState =
  | {
      kind: "create";
      quoteText: string;
      pos: PopoverAnchorPosition;
    }
  | {
      kind: "edit";
      highlight: NoteHighlight;
      pos: PopoverAnchorPosition;
    };

export interface HighlightPopoverProps {
  state: HighlightPopoverState;
  busy?: boolean;
  onCreate: (color: HighlightColor, note: string) => Promise<void>;
  onUpdate: (id: number, patch: { color?: HighlightColor; note?: string }) => Promise<void>;
  onDelete: (id: number) => Promise<void>;
  onClose: () => void;
  showToast?: ShowToastFn;
}

export default function HighlightPopover({
  state,
  busy = false,
  onCreate,
  onUpdate,
  onDelete,
  onClose,
  showToast,
}: HighlightPopoverProps) {
  const [noteOpen, setNoteOpen] = useState(
    state.kind === "edit" && Boolean(state.highlight.note)
  );
  const [noteText, setNoteText] = useState(
    state.kind === "edit" ? state.highlight.note || "" : ""
  );
  const [pendingColor, setPendingColor] = useState<HighlightColor>("amber");
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setNoteOpen(state.kind === "edit" && Boolean(state.highlight.note));
    setNoteText(state.kind === "edit" ? state.highlight.note || "" : "");
    setPendingColor(state.kind === "edit" ? state.highlight.color : "amber");
  }, [state]);

  useEffect(() => {
    const handlePointerDown = (e: PointerEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && containerRef.current?.contains(target)) return;
      if (state.kind === "edit" && target?.closest?.(`[data-kb-highlight-id="${state.highlight.id}"]`)) {
        return;
      }
      onClose();
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [onClose, state]);

  const width = typeof window !== "undefined" ? window.innerWidth : 1200;
  const clampedLeft = Math.max(150, Math.min(width - 150, state.pos.left));

  const style = {
    left: `${clampedLeft}px`,
    top: `${state.pos.top}px`,
    transform: state.pos.placeBelow ? "translate(-50%, 8px)" : "translate(-50%, calc(-100% - 10px))",
  };

  const handleCopy = async () => {
    const text = state.kind === "edit" ? state.highlight.quote_text : state.quoteText;
    try {
      await copyText(text);
      showToast?.("Highlighted excerpt copied");
    } catch {
      showToast?.("Unable to copy text", true);
    }
  };

  return (
    <div
      ref={containerRef}
      data-highlight-popover="true"
      role={state.kind === "create" ? "toolbar" : "dialog"}
      aria-label={state.kind === "create" ? "Text highlight toolbar" : "Highlight options"}
      style={style}
      onMouseDown={(e) => {
        const tag = (e.target as HTMLElement).tagName;
        if (tag !== "INPUT" && tag !== "TEXTAREA") {
          // Keep current text selection intact while interacting with toolbar buttons.
          e.preventDefault();
        }
      }}
      className="fixed z-50 w-max max-w-[320px] rounded-2xl border border-sand-200 bg-white/95 p-2.5 shadow-xl backdrop-blur-md dark:border-obsidian-700 dark:bg-obsidian-900/95"
    >
      <div className="flex items-center gap-1.5">
        <span className="inline-flex items-center gap-1 pl-1 pr-1.5 text-[11px] font-semibold text-stone-500 dark:text-stone-400">
          <Highlighter className="h-3.5 w-3.5 text-amber-500" />
          {state.kind === "create" ? "Highlight" : "Saved"}
        </span>

        <div className="flex items-center gap-1.5">
          {HIGHLIGHT_COLORS.map((c) => {
            const isSelected =
              state.kind === "edit"
                ? state.highlight.color === c.id
                : noteOpen && pendingColor === c.id;
            return (
              <button
                key={c.id}
                type="button"
                disabled={busy}
                aria-label={`Highlight in ${c.label}`}
                title={`Highlight in ${c.label}`}
                onClick={() => {
                  if (state.kind === "create") {
                    if (noteOpen) {
                      setPendingColor(c.id);
                    } else {
                      void onCreate(c.id, "");
                    }
                  } else {
                    void onUpdate(state.highlight.id, { color: c.id });
                  }
                }}
                className={`flex h-6 w-6 items-center justify-center rounded-full border transition ${c.swatchClass} ${
                  isSelected
                    ? "border-stone-800 ring-2 ring-stone-900/20 dark:border-white dark:ring-white/30"
                    : "border-black/15 hover:scale-110 dark:border-white/20"
                }`}
              >
                {isSelected && <Check className="h-3 w-3 text-stone-900" />}
              </button>
            );
          })}
        </div>

        <div className="mx-0.5 h-4 w-px bg-sand-200 dark:bg-obsidian-700" />

        <button
          type="button"
          title={noteOpen ? "Hide margin note" : "Add margin note"}
          aria-label="Toggle margin note"
          onClick={() => setNoteOpen((prev) => !prev)}
          className={`inline-flex h-7 w-7 items-center justify-center rounded-lg text-xs transition ${
            noteOpen
              ? "bg-sage-100 text-sage-800 dark:bg-sage-500/25 dark:text-sage-200"
              : "text-stone-600 hover:bg-sand-100 dark:text-stone-300 dark:hover:bg-obsidian-800"
          }`}
        >
          <StickyNote className="h-3.5 w-3.5" />
        </button>

        <button
          type="button"
          title="Copy highlighted text"
          aria-label="Copy highlighted text"
          onClick={handleCopy}
          className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-stone-600 hover:bg-sand-100 dark:text-stone-300 dark:hover:bg-obsidian-800"
        >
          <Copy className="h-3.5 w-3.5" />
        </button>

        {state.kind === "edit" && (
          <button
            type="button"
            disabled={busy}
            title="Remove highlight"
            aria-label="Remove highlight"
            onClick={() => void onDelete(state.highlight.id)}
            className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-rose-600 hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-500/20"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        )}

        <button
          type="button"
          aria-label="Close highlight toolbar"
          onClick={onClose}
          className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-stone-400 hover:bg-sand-100 hover:text-stone-600 dark:hover:bg-obsidian-800 dark:hover:text-stone-200"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      {state.kind === "edit" && (
        <p className="mt-1.5 border-t border-sand-100 pt-1.5 text-[11px] leading-snug text-stone-500 dark:border-obsidian-800 dark:text-stone-400">
          &ldquo;{summarizeHighlightQuote(state.highlight.quote_text, 90)}&rdquo;
        </p>
      )}

      {noteOpen && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (state.kind === "create") {
              void onCreate(pendingColor, noteText);
            } else {
              void onUpdate(state.highlight.id, { note: noteText });
            }
          }}
          className="mt-2 space-y-1.5 border-t border-sand-100 pt-2 dark:border-obsidian-800"
        >
          <input
            type="text"
            value={noteText}
            onChange={(e) => setNoteText(e.target.value)}
            placeholder="Write a quick margin note..."
            aria-label="Highlight margin note"
            className="w-60 max-w-full rounded-lg border border-sand-200 bg-sand-50 px-2.5 py-1.5 text-xs text-stone-900 outline-none focus:border-sage-600 dark:border-obsidian-700 dark:bg-obsidian-800 dark:text-[#f3f1ec]"
          />
          <div className="flex justify-end gap-1.5">
            <button
              type="submit"
              disabled={busy}
              className="rounded-lg bg-sage-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-sage-700 disabled:opacity-50"
            >
              {state.kind === "create" ? "Save Highlight" : "Save Note"}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
