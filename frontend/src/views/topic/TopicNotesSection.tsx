import { useCallback, useEffect, useRef, useState } from "react";
import { api, errorMessage } from "../../lib/api";
import MarkdownRenderer, { inspectMarkdownRenderSafety } from "../../components/common/MarkdownRenderer";
import type {
  GuardActionFn,
  NavigateFn,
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
  const prevTopicIdRef = useRef<number>(topic.id);
  const draftRef = useRef(notesDraft);
  draftRef.current = notesDraft;

  const isNotesDirty = editingNotes && notesDraft !== (topic.notes || "");
  const draftSafety = editingNotes ? inspectMarkdownRenderSafety(notesDraft) : null;

  useEffect(() => {
    const topicChanged = prevTopicIdRef.current !== topic.id;
    prevTopicIdRef.current = topic.id;
    if (topicChanged || !editingNotes) {
      setNotesDraft(topic.notes || "");
      setEditingNotes(false);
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
        <div className="flex items-center gap-2">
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
        <MarkdownRenderer content={topic.notes} />
      )}
    </section>
  );
}
