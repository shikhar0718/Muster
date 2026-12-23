import { useCallback, useEffect, useRef, useState } from "react";
import { Highlighter, Trash2 } from "lucide-react";
import {
  api,
  createNoteHighlight,
  deleteNoteHighlight,
  errorMessage,
  updateNoteHighlight,
  type HighlightDraftPayload,
} from "../../lib/api";
import {
  getHighlightColorMeta,
  scrollToHighlightInContainer,
  summarizeHighlightQuote,
} from "../../lib/highlights";
import MarkdownRenderer, { inspectMarkdownRenderSafety } from "../../components/common/MarkdownRenderer";
import type {
  GuardActionFn,
  HighlightColor,
  NavigateFn,
  NoteHighlight,
  ShowToastFn,
  TopicDetail,
  UnsavedEditorState,
} from "../../types";

export interface TopicNotesSectionProps {
  topic: TopicDetail;
  onNavigate: NavigateFn;
  onRefresh: () => void;
  showToast: ShowToastFn;
  onUnsavedChange?: (state: UnsavedEditorState | null) => void;
  onGuardAction?: GuardActionFn;
}

export default function TopicNotesSection({
  topic,
  onNavigate,
  onRefresh,
  showToast,
  onUnsavedChange,
  onGuardAction,
}: TopicNotesSectionProps) {
  const [editingNotes, setEditingNotes] = useState(false);
  const [notesDraft, setNotesDraft] = useState(topic.notes || "");
  const [savingNotes, setSavingNotes] = useState(false);
  const [highlights, setHighlights] = useState<NoteHighlight[]>(topic.highlights || []);
  const [showHighlightsPanel, setShowHighlightsPanel] = useState(false);
  const [activeHighlightId, setActiveHighlightId] = useState<number | null>(null);
  const [unmatchedIds, setUnmatchedIds] = useState<number[]>([]);
  const notesContainerRef = useRef<HTMLDivElement | null>(null);
  const prevTopicIdRef = useRef<number>(topic.id);
  const draftRef = useRef(notesDraft);
  draftRef.current = notesDraft;

  const isNotesDirty = editingNotes && notesDraft !== (topic.notes || "");
  const draftSafety = editingNotes ? inspectMarkdownRenderSafety(notesDraft) : null;

  useEffect(() => {
    setHighlights(topic.highlights || []);
  }, [topic.id, topic.highlights]);

  useEffect(() => {
    const topicChanged = prevTopicIdRef.current !== topic.id;
    prevTopicIdRef.current = topic.id;
    if (topicChanged || !editingNotes) {
      setNotesDraft(topic.notes || "");
      setEditingNotes(false);
    }
    if (topicChanged) {
      setShowHighlightsPanel(false);
      setActiveHighlightId(null);
    }
  }, [topic.id, topic.notes, editingNotes]);

  const saveNotes = useCallback(async (): Promise<boolean> => {
    setSavingNotes(true);
    try {
      await api(`/api/topics/${topic.id}`, {
        method: "PATCH",
        body: { notes: draftRef.current },
      });
      setEditingNotes(false);
      showToast("Topic notes saved");
      onRefresh();
      return true;
    } catch (err) {
      showToast(errorMessage(err), true);
      return false;
    } finally {
      setSavingNotes(false);
    }
  }, [topic.id, showToast, onRefresh]);

  const discardNotes = useCallback(() => {
    setNotesDraft(topic.notes || "");
    setEditingNotes(false);
  }, [topic.notes]);

  useEffect(() => {
    if (!onUnsavedChange) return;
    if (isNotesDirty) {
      onUnsavedChange({
        label: `quick-edit notes for "${topic.name}"`,
        onSave: saveNotes,
        onDiscard: discardNotes,
      });
    } else {
      onUnsavedChange(null);
    }
  }, [isNotesDirty, topic.name, saveNotes, discardNotes, onUnsavedChange]);

  useEffect(() => {
    return () => onUnsavedChange?.(null);
  }, [onUnsavedChange]);

  const handleToggleEdit = () => {
    if (!editingNotes) {
      setNotesDraft(topic.notes || "");
      setEditingNotes(true);
      return;
    }
    if (!isNotesDirty) {
      setEditingNotes(false);
      return;
    }
    if (onGuardAction) {
      onGuardAction(() => setEditingNotes(false));
    } else {
      discardNotes();
    }
  };

  const handleCreateHighlight = useCallback(
    async (payload: HighlightDraftPayload): Promise<NoteHighlight | void> => {
      try {
        const created = await createNoteHighlight("topic", topic.id, payload);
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
    [topic.id, showToast]
  );

  const handleUpdateHighlight = useCallback(
    async (
      highlightId: number,
      patch: { color?: HighlightColor; note?: string }
    ): Promise<NoteHighlight | void> => {
      try {
        const updated = await updateNoteHighlight(highlightId, patch);
        setHighlights((prev) => prev.map((h) => (h.id === highlightId ? updated : h)));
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

  const handleJumpToHighlight = (highlightId: number) => {
    setActiveHighlightId(highlightId);
    if (notesContainerRef.current) {
      scrollToHighlightInContainer(notesContainerRef.current, highlightId);
    }
  };

  return (
    <section className="rounded-2xl border border-sand-200 bg-white p-5 shadow-xs dark:border-obsidian-700 dark:bg-obsidian-900">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-base font-bold text-stone-900 dark:text-[#f3f1ec]">
            Topic Notes &amp; Reference Sheet
          </h2>
          {topic.note_file && (
            <span className="rounded-md border border-sand-200 bg-sand-50 px-2 py-0.5 font-mono text-[11px] text-stone-600 dark:border-obsidian-700 dark:bg-obsidian-800 dark:text-stone-300">
              {topic.note_file}
            </span>
          )}
          {isNotesDirty && (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-300 bg-amber-50 px-2.5 py-0.5 text-[11px] font-semibold text-amber-800 dark:border-amber-500/40 dark:bg-amber-500/15 dark:text-amber-300">
              <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />
              Unsaved changes
            </span>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {!editingNotes && highlights.length > 0 && (
            <button
              type="button"
              onClick={() => setShowHighlightsPanel((prev) => !prev)}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
                showHighlightsPanel
                  ? "border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-500/40 dark:bg-amber-500/20 dark:text-amber-200"
                  : "border-sand-200 bg-sand-50 text-stone-700 hover:bg-sand-100 dark:border-obsidian-700 dark:bg-obsidian-800 dark:text-stone-200 dark:hover:bg-obsidian-700"
              }`}
            >
              <Highlighter className="h-3.5 w-3.5 text-amber-500" />
              Highlights ({highlights.length})
            </button>
          )}
          <button
            type="button"
            onClick={() =>
              onNavigate("study", {
                studyKind: "topic",
                studyId: topic.id,
                topicId: topic.id,
                studyMode: topic.note_file || topic.notes?.trim() ? "read" : "edit",
              })
            }
            className="rounded-xl border border-sand-200 bg-sand-50 px-3 py-1.5 text-xs font-semibold text-stone-700 hover:bg-sand-100 dark:border-obsidian-700 dark:bg-obsidian-800 dark:text-stone-200 dark:hover:bg-obsidian-700"
          >
            {topic.note_file ? "Open & Study .md" : "Save as .md File"}
          </button>
          <button
            type="button"
            onClick={handleToggleEdit}
            className="rounded-xl border border-sand-200 bg-white px-3 py-1.5 text-xs font-semibold text-stone-700 hover:bg-sand-50 dark:border-obsidian-700 dark:bg-obsidian-800 dark:text-stone-200 dark:hover:bg-obsidian-700"
          >
            {editingNotes ? "Cancel" : "Quick Edit"}
          </button>
        </div>
      </div>

      {!editingNotes && showHighlightsPanel && highlights.length > 0 && (
        <div className="mb-4 rounded-xl border border-sand-200 bg-sand-50/80 p-3 dark:border-obsidian-700 dark:bg-obsidian-800/70">
          <div className="mb-2 flex items-center justify-between text-xs font-semibold text-stone-600 dark:text-stone-300">
            <span>Saved Highlights ({highlights.length})</span>
            <span className="text-[11px] font-normal text-stone-400">
              Click a highlight to jump to it
            </span>
          </div>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {highlights.map((hl) => {
              const colorMeta = getHighlightColorMeta(hl.color);
              const isUnmatched = unmatchedIds.includes(hl.id);
              return (
                <div
                  key={hl.id}
                  className={`flex items-start justify-between gap-2 rounded-lg border border-sand-200 border-l-4 bg-white p-2 text-xs dark:border-obsidian-700 dark:bg-obsidian-900 ${colorMeta.borderAccentClass}`}
                >
                  <button
                    type="button"
                    disabled={isUnmatched}
                    onClick={() => handleJumpToHighlight(hl.id)}
                    className="min-w-0 flex-1 text-left text-stone-700 disabled:opacity-60 dark:text-stone-200"
                  >
                    <span className="line-clamp-2">
                      &ldquo;{summarizeHighlightQuote(hl.quote_text, 110)}&rdquo;
                    </span>
                    {hl.note && (
                      <span className="mt-1 block text-[11px] text-sage-700 dark:text-sage-300">
                        {hl.note}
                      </span>
                    )}
                    {isUnmatched && (
                      <span className="mt-0.5 block text-[10px] text-amber-700 dark:text-amber-300">
                        Not matched in edited note text
                      </span>
                    )}
                  </button>
                  <button
                    type="button"
                    aria-label="Remove highlight"
                    onClick={() => void handleDeleteHighlight(hl.id)}
                    className="shrink-0 rounded p-1 text-stone-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-500/15 dark:hover:text-rose-300"
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {editingNotes ? (
        <div className="space-y-3">
          <textarea
            value={notesDraft}
            onChange={(e) => setNotesDraft(e.target.value)}
            onKeyDown={(e) => {
              if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
                e.preventDefault();
                saveNotes();
              }
            }}
            rows={10}
            className="w-full rounded-xl border border-sand-200 bg-sand-50 p-3 font-mono text-sm text-stone-900 outline-none focus:border-sage-600 dark:border-obsidian-700 dark:bg-obsidian-800 dark:text-[#f3f1ec]"
          />
          {draftSafety?.unsafe && (
            <p className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:border-amber-500/40 dark:bg-amber-500/10 dark:text-amber-200">
              Large note or ultra-long single line detected (
              {Math.max(1, Math.round(draftSafety.totalChars / 1024))} KB total, max line{" "}
              {Math.max(1, Math.round(draftSafety.maxLineChars / 1024))} KB). Topic preview will
              render in fast plain-text mode unless trimmed.
            </p>
          )}
          <div className="flex justify-end">
            <button
              type="button"
              disabled={savingNotes}
              onClick={saveNotes}
              className="rounded-xl bg-sage-600 px-4 py-2 text-xs font-semibold text-white hover:bg-sage-700 dark:hover:bg-sage-500 disabled:opacity-50"
            >
              {savingNotes ? "Saving..." : "Save Notes"}
            </button>
          </div>
        </div>
      ) : (
        <MarkdownRenderer
          content={topic.notes}
          interactiveHighlights={Boolean(topic.notes?.trim())}
          highlights={highlights}
          activeHighlightId={activeHighlightId}
          onCreateHighlight={handleCreateHighlight}
          onUpdateHighlight={handleUpdateHighlight}
          onDeleteHighlight={handleDeleteHighlight}
          onSelectHighlight={(hl) => setActiveHighlightId(hl ? hl.id : null)}
          onUnmatchedHighlightsChange={setUnmatchedIds}
          showToast={showToast}
          contentContainerRef={notesContainerRef}
        />
      )}
    </section>
  );
}
