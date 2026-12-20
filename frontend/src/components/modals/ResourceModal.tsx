import { useState, type FormEvent } from "react";
import { api, errorMessage } from "../../lib/api";
import type { ResourceKind, ShowToastFn } from "../../types";
import ModalShell, {
  modalCancelBtnCls,
  modalInputCls,
  modalLabelCls,
  modalPrimaryBtnCls,
} from "./ModalShell";

export interface ResourceModalProps {
  topicId: number;
  onClose: () => void;
  onSaved: () => void;
  showToast: ShowToastFn;
}

export default function ResourceModal({ topicId, onClose, onSaved, showToast }: ResourceModalProps) {
  const [title, setTitle] = useState("");
  const [kind, setKind] = useState<ResourceKind>("article");
  const [url, setUrl] = useState("");
  const [notes, setNotes] = useState("");

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await api(`/api/topics/${topicId}/resources`, {
        method: "POST",
        body: { title, kind, url, notes },
      });
      showToast("Resource added");
      onSaved();
    } catch (err) {
      showToast(errorMessage(err), true);
    }
  };

  return (
    <ModalShell title="Add Related Resource" onClose={onClose}>
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label className={modalLabelCls}>Title *</label>
            <input
              type="text"
              required
              autoFocus
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Official Docs / Chapter 4"
              className={modalInputCls}
            />
          </div>
          <div>
            <label className={modalLabelCls}>Type</label>
            <select value={kind} onChange={(e) => setKind(e.target.value)} className={modalInputCls}>
              <option value="article">Article</option>
              <option value="video">Video</option>
              <option value="book">Book</option>
              <option value="docs">Docs</option>
              <option value="code">Code</option>
              <option value="note">Note</option>
            </select>
          </div>
        </div>
        <div>
          <label className={modalLabelCls}>URL (optional)</label>
          <input
            type="url"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder="https://..."
            className={modalInputCls}
          />
        </div>
        <div>
          <label className={modalLabelCls}>Notes (optional)</label>
          <textarea
            rows={3}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Why this resource is helpful..."
            className={modalInputCls}
          />
        </div>
        <div className="flex justify-end gap-2 pt-2">
          <button type="button" onClick={onClose} className={modalCancelBtnCls}>
            Cancel
          </button>
          <button type="submit" className={modalPrimaryBtnCls}>
            Add Resource
          </button>
        </div>
      </form>
    </ModalShell>
  );
}
