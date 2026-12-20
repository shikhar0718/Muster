import { useState, type FormEvent } from "react";
import { PALETTE, api, errorMessage } from "../../lib/api";
import type { ShowToastFn, Subject } from "../../types";
import ModalShell, {
  modalCancelBtnCls,
  modalInputCls,
  modalLabelCls,
  modalPrimaryBtnCls,
} from "./ModalShell";

export interface SubjectModalProps {
  existing: Subject | null;
  defaultColor?: string;
  onClose: () => void;
  onSaved: (subject: Subject) => void;
  showToast: ShowToastFn;
}

export default function SubjectModal({
  existing,
  defaultColor,
  onClose,
  onSaved,
  showToast,
}: SubjectModalProps) {
  const isEdit = Boolean(existing);
  const [name, setName] = useState(existing?.name || "");
  const [description, setDescription] = useState(existing?.description || "");
  const [color, setColor] = useState(existing?.color || defaultColor || PALETTE[0]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    try {
      const res = await api<Subject>(existing ? `/api/subjects/${existing.id}` : "/api/subjects", {
        method: existing ? "PATCH" : "POST",
        body: { name, description, color },
      });
      showToast(existing ? "Subject updated" : "Subject created");
      onSaved(res);
    } catch (err) {
      showToast(errorMessage(err), true);
    }
  };

  return (
    <ModalShell title={isEdit ? "Edit Subject" : "Create New Subject"} onClose={onClose}>
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label className={modalLabelCls}>Subject Name *</label>
          <input
            type="text"
            required
            autoFocus
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. HLD, Computer Science, Mathematics"
            className={modalInputCls}
          />
        </div>
        <div>
          <label className={modalLabelCls}>Description</label>
          <textarea
            rows={3}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="What does this subject cover?"
            className={modalInputCls}
          />
        </div>
        <div>
          <label className={modalLabelCls}>Accent Color</label>
          <div className="flex flex-wrap gap-2.5" role="group" aria-label="Accent color swatches">
            {PALETTE.map((c) => (
              <button
                key={c}
                type="button"
                aria-label={`Select color ${c}`}
                aria-pressed={color === c}
                onClick={() => setColor(c)}
                className={`h-7 w-7 rounded-full transition ${
                  color === c
                    ? "ring-2 ring-sage-700 ring-offset-2 ring-offset-white dark:ring-sage-300 dark:ring-offset-obsidian-900"
                    : ""
                }`}
                style={{ backgroundColor: c }}
              />
            ))}
          </div>
        </div>
        <div className="flex justify-end gap-2 pt-2">
          <button type="button" onClick={onClose} className={modalCancelBtnCls}>
            Cancel
          </button>
          <button type="submit" className={modalPrimaryBtnCls}>
            {isEdit ? "Save Changes" : "Create Subject"}
          </button>
        </div>
      </form>
    </ModalShell>
  );
}
