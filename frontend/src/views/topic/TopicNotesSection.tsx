import { useEffect, useState } from "react";
import { api, errorMessage } from "../../lib/api";
import MarkdownRenderer from "../../components/common/MarkdownRenderer";
import type { NavigateFn, ShowToastFn, TopicDetail } from "../../types";

export interface TopicNotesSectionProps {
  topic: TopicDetail;
  onNavigate: NavigateFn;
  onRefresh: () => void;
  showToast: ShowToastFn;
}

export default function TopicNotesSection({
  topic,
  onNavigate,
  onRefresh,
  showToast,
}: TopicNotesSectionProps) {
  const [editingNotes, setEditingNotes] = useState(false);
  const [notesDraft, setNotesDraft] = useState(topic.notes || "");

  useEffect(() => {
    setNotesDraft(topic.notes || "");
    setEditingNotes(false);
  }, [topic.id, topic.notes]);

  const saveNotes = async () => {
    try {
      await api(`/api/topics/${topic.id}`, { method: "PATCH", body: { notes: notesDraft } });
      setEditingNotes(false);
      showToast("Topic notes saved");
      onRefresh();
    } catch (err) {
      showToast(errorMessage(err), true);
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
            onClick={() => setEditingNotes(!editingNotes)}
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
            rows={10}
            className="w-full rounded-xl border border-sand-200 bg-sand-50 p-3 font-mono text-sm text-stone-900 outline-none focus:border-sage-600 dark:border-obsidian-700 dark:bg-obsidian-800 dark:text-[#f3f1ec]"
          />
          <div className="flex justify-end">
            <button
              type="button"
              onClick={saveNotes}
              className="rounded-xl bg-sage-600 px-4 py-2 text-xs font-semibold text-white hover:bg-sage-700 dark:hover:bg-sage-500"
            >
              Save Notes
            </button>
          </div>
        </div>
      ) : (
        <MarkdownRenderer content={topic.notes} />
      )}
    </section>
  );
}
