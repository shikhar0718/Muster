import { Plus, Trash2, Upload } from "lucide-react";
import type { MasteryLevel } from "../../types";
import { modalInputCls } from "./ModalShell";

export interface DraftConcept {
  id: number;
  title: string;
  explanation: string;
  mastery: MasteryLevel;
  create_note_file: boolean;
  study_markdown: string;
  note_filename: string;
}

export interface DraftConceptsEditorProps {
  drafts: DraftConcept[];
  onAdd: () => void;
  onUpdate: (id: number, patch: Partial<DraftConcept>) => void;
  onRemove: (id: number) => void;
}

export default function DraftConceptsEditor({
  drafts,
  onAdd,
  onUpdate,
  onRemove,
}: DraftConceptsEditorProps) {
  return (
    <div>
      <div className="mb-2 flex items-center justify-between">
        <label className="text-xs font-semibold text-stone-700 dark:text-stone-300">
          Also save new Concept card(s) to this Topic
        </label>
        <button
          type="button"
          onClick={onAdd}
          className="inline-flex items-center gap-1 rounded-lg border border-sand-200 bg-sand-50 px-2.5 py-1 text-xs font-semibold text-stone-700 hover:bg-sand-100 dark:border-obsidian-700 dark:bg-obsidian-800 dark:text-stone-200 dark:hover:bg-obsidian-700"
        >
          <Plus className="h-3.5 w-3.5" />
          Add Concept
        </button>
      </div>
      <div className="space-y-2">
        {drafts.map((d) => (
          <div
            key={d.id}
            className="rounded-xl border border-dashed border-sand-300 bg-sand-50 p-3 dark:border-obsidian-700 dark:bg-obsidian-850"
          >
            <div className="mb-2 flex gap-2">
              <input
                type="text"
                value={d.title}
                onChange={(e) => onUpdate(d.id, { title: e.target.value })}
                placeholder="Concept title * (e.g. Gossip Protocol)"
                className={`${modalInputCls} flex-1`}
              />
              <select
                aria-label="Concept mastery level"
                value={d.mastery}
                onChange={(e) => onUpdate(d.id, { mastery: e.target.value as MasteryLevel })}
                className={`${modalInputCls} w-28`}
              >
                <option value="learning">learning</option>
                <option value="familiar">familiar</option>
                <option value="mastered">mastered</option>
              </select>
              <button
                type="button"
                aria-label={`Remove draft concept ${d.title.trim() || "entry"}`}
                title="Remove draft concept"
                onClick={() => onRemove(d.id)}
                className="rounded-lg p-1.5 text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-500/15"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
            <input
              type="text"
              value={d.explanation}
              onChange={(e) => onUpdate(d.id, { explanation: e.target.value })}
              placeholder="Short explanation..."
              className={`${modalInputCls} mb-2`}
            />
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="flex cursor-pointer items-center gap-1.5 text-xs text-stone-600 dark:text-stone-300">
                <input
                  type="checkbox"
                  checked={d.create_note_file}
                  onChange={(e) => onUpdate(d.id, { create_note_file: e.target.checked })}
                  className="h-3.5 w-3.5 rounded border-sand-300 accent-sage-600 text-sage-600"
                />
                Create .md study file
              </label>
              <label className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-sand-200 bg-white px-2.5 py-1 text-xs font-medium text-stone-700 hover:bg-sand-100 dark:border-obsidian-700 dark:bg-obsidian-900 dark:text-stone-200 dark:hover:bg-obsidian-700">
                <Upload className="h-3 w-3" />
                {d.note_filename || "Attach .md"}
                <input
                  type="file"
                  accept=".md,.markdown,.txt"
                  className="hidden"
                  onChange={async (e) => {
                    const f = e.target.files?.[0];
                    if (!f) return;
                    onUpdate(d.id, {
                      study_markdown: await f.text(),
                      note_filename: f.name,
                      create_note_file: true,
                    });
                  }}
                />
              </label>
            </div>
            {(d.create_note_file || d.note_filename) && (
              <input
                type="text"
                value={d.note_filename}
                onChange={(e) => onUpdate(d.id, { note_filename: e.target.value })}
                placeholder={`Optional filename (auto: ${d.title.trim() || "concept"}.md)`}
                className={`${modalInputCls} mt-2 font-mono text-xs`}
              />
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
