import { useState, type FormEvent } from "react";
import { api, errorMessage } from "../../lib/api";
import type { ShowToastFn, Topic, TopicDetail } from "../../types";
import ModalShell, {
  modalCancelBtnCls,
  modalInputCls,
  modalLabelCls,
  modalPrimaryBtnCls,
} from "./ModalShell";

export interface LinkTopicModalProps {
  topic: TopicDetail;
  allTopics: Topic[];
  onClose: () => void;
  onSaved: () => void;
  showToast: ShowToastFn;
}

export default function LinkTopicModal({
  topic,
  allTopics,
  onClose,
  onSaved,
  showToast,
}: LinkTopicModalProps) {
  const existingIds = new Set([topic.id, ...(topic.related_topics || []).map((r) => r.id)]);
  const candidates = allTopics.filter((t) => !existingIds.has(t.id));
  const [relatedId, setRelatedId] = useState(candidates[0] ? String(candidates[0].id) : "");
  const [relationNote, setRelationNote] = useState("");

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await api(`/api/topics/${topic.id}/relations`, {
        method: "POST",
        body: { related_topic_id: Number(relatedId), relation_note: relationNote },
      });
      showToast("Topics linked");
      onSaved();
    } catch (err) {
      showToast(errorMessage(err), true);
    }
  };

  return (
    <ModalShell title={`Link Related Topic to "${topic.name}"`} onClose={onClose}>
      {candidates.length === 0 ? (
        <p className="text-sm text-stone-500 dark:text-stone-400">No other unlinked topics available yet.</p>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className={modalLabelCls}>Related Topic *</label>
            <select value={relatedId} onChange={(e) => setRelatedId(e.target.value)} className={modalInputCls}>
              {candidates.map((t) => (
                <option key={t.id} value={String(t.id)}>
                  [{t.subject_name}] {t.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className={modalLabelCls}>Relationship Note (optional)</label>
            <input
              type="text"
              value={relationNote}
              onChange={(e) => setRelationNote(e.target.value)}
              placeholder="e.g. Prerequisite, Builds upon, Used together"
              className={modalInputCls}
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={onClose} className={modalCancelBtnCls}>
              Cancel
            </button>
            <button type="submit" className={modalPrimaryBtnCls}>
              Link Topic
            </button>
          </div>
        </form>
      )}
    </ModalShell>
  );
}
