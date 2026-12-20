import { useState, type FormEvent } from "react";
import { api, errorMessage } from "../../lib/api";
import { inspectMarkdownRenderSafety } from "../common/MarkdownRenderer";
import type { ShowToastFn, Subject, Topic } from "../../types";
import ModalShell, {
  modalCancelBtnCls,
  modalInputCls,
  modalLabelCls,
  modalPrimaryBtnCls,
} from "./ModalShell";

export interface TopicModalProps {
  subjects: Subject[];
  existing: Topic | null;
  defaultSubjectId?: number;
  onClose: () => void;
  onSaved: (topic: Topic) => void;
  showToast: ShowToastFn;
}

export default function TopicModal({
  subjects,
  existing,
  defaultSubjectId,
  onClose,
  onSaved,
  showToast,
}: TopicModalProps) {
  const isEdit = Boolean(existing);
  const initialSubj = existing
    ? String(existing.subject_id)
    : defaultSubjectId
    ? String(defaultSubjectId)
    : subjects[0]
    ? String(subjects[0].id)
    : "__new__";

  const [subjectChoice, setSubjectChoice] = useState(initialSubj);
  const [newSubjectName, setNewSubjectName] = useState("");
  const [name, setName] = useState(existing?.name || "");
  const [summary, setSummary] = useState(existing?.summary || "");
  const [tags, setTags] = useState(existing?.tags || "");
  const [notes, setNotes] = useState(existing?.notes || "");
  const noteSafety = inspectMarkdownRenderSafety(notes);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const payload: Record<string, unknown> = { name, summary, tags, notes };
    if (subjectChoice === "__new__") {
      payload.subject_name = newSubjectName;
    } else {
      payload.subject_id = Number(subjectChoice);
    }
    try {
      const res = await api<Topic>(existing ? `/api/topics/${existing.id}` : "/api/topics", {
        method: existing ? "PATCH" : "POST",
        body: payload,
      });
      showToast(existing ? "Topic updated" : "Topic created");
      onSaved(res);
    } catch (err) {
      showToast(errorMessage(err), true);
    }
  };

  return (
    <ModalShell title={isEdit ? "Edit Topic" : "Create New Topic"} onClose={onClose}>
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label className={modalLabelCls}>Subject *</label>
            <select
              value={subjectChoice}
              onChange={(e) => setSubjectChoice(e.target.value)}
              className={modalInputCls}
            >
              {subjects.map((s) => (
                <option key={s.id} value={String(s.id)}>
                  {s.name}
                </option>
              ))}
              <option value="__new__">＋ New Subject...</option>
            </select>
          </div>
          {subjectChoice === "__new__" && (
            <div>
              <label className={modalLabelCls}>New Subject Name *</label>
              <input
                type="text"
                required
                value={newSubjectName}
                onChange={(e) => setNewSubjectName(e.target.value)}
                placeholder="e.g. System Design"
                className={modalInputCls}
              />
            </div>
          )}
        </div>
        <div>
          <label className={modalLabelCls}>Topic Name *</label>
          <input
            type="text"
            required
            autoFocus
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. Cluster Communication, Graph Algorithms"
            className={modalInputCls}
          />
        </div>
        <div>
          <label className={modalLabelCls}>Summary</label>
          <input
            type="text"
            value={summary}
            onChange={(e) => setSummary(e.target.value)}
            placeholder="One-line overview of this topic"
            className={modalInputCls}
          />
        </div>
        <div>
          <label className={modalLabelCls}>Tags (comma-separated)</label>
          <input
            type="text"
            value={tags}
            onChange={(e) => setTags(e.target.value)}
            placeholder="distributed-systems, algorithms"
            className={modalInputCls}
          />
        </div>
        <div>
          <label className={modalLabelCls}>Notes (Markdown supported)</label>
          <textarea
            rows={4}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Key mental models, formulas, or cheat-sheet notes..."
            className={modalInputCls}
          />
          {noteSafety.unsafe && (
            <p className="mt-1.5 rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1.5 text-[11px] text-amber-900 dark:border-amber-500/40 dark:bg-amber-500/10 dark:text-amber-200">
              Large note or ultra-long single line detected (
              {Math.max(1, Math.round(noteSafety.totalChars / 1024))} KB total, max line{" "}
              {Math.max(1, Math.round(noteSafety.maxLineChars / 1024))} KB). If you copied from a
              webpage, check the bottom for accidentally pasted scripts/JSON; rich preview will use
              safe plain-text mode.
            </p>
          )}
        </div>
        <div className="flex justify-end gap-2 pt-2">
          <button type="button" onClick={onClose} className={modalCancelBtnCls}>
            Cancel
          </button>
          <button type="submit" className={modalPrimaryBtnCls}>
            {isEdit ? "Save Changes" : "Create Topic"}
          </button>
        </div>
      </form>
    </ModalShell>
  );
}
