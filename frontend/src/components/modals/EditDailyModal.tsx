import { useState, type FormEvent } from "react";
import { api, errorMessage } from "../../lib/api";
import type { DailyLog, ShowToastFn, Topic } from "../../types";
import ModalShell, {
  modalCancelBtnCls,
  modalInputCls,
  modalLabelCls,
  modalPrimaryBtnCls,
} from "./ModalShell";

export interface EditDailyModalProps {
  log: DailyLog;
  allTopics: Topic[];
  serverToday: string;
  onClose: () => void;
  onSaved: (log: DailyLog) => void;
  showToast: ShowToastFn;
}

export default function EditDailyModal({
  log,
  allTopics,
  serverToday,
  onClose,
  onSaved,
  showToast,
}: EditDailyModalProps) {
  const [learnedDate, setLearnedDate] = useState(log.learned_date);
  const [duration, setDuration] = useState(log.duration_minutes != null ? String(log.duration_minutes) : "");
  const [topicId, setTopicId] = useState(String(log.topic_id));
  const [title, setTitle] = useState(log.title);
  const [notes, setNotes] = useState(log.notes || "");
  const [conceptsSummary, setConceptsSummary] = useState(log.concepts_summary || "");

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (serverToday && learnedDate > serverToday) {
      showToast(`Future dates are not allowed (${learnedDate}). Verified date is ${serverToday}.`, true);
      return;
    }
    try {
      const updated = await api<DailyLog>(`/api/daily/${log.id}`, {
        method: "PATCH",
        body: {
          learned_date: learnedDate,
          topic_id: Number(topicId),
          title,
          notes,
          concepts_summary: conceptsSummary,
          duration_minutes: duration === "" ? null : Number(duration),
        },
      });
      showToast("Entry updated");
      onSaved(updated);
    } catch (err) {
      showToast(errorMessage(err), true);
    }
  };

  return (
    <ModalShell title="Edit Daily Learning Entry" onClose={onClose}>
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label className={modalLabelCls}>Date * {serverToday ? `(max ${serverToday})` : ""}</label>
            <input
              type="date"
              required
              max={serverToday || undefined}
              value={learnedDate}
              onChange={(e) => setLearnedDate(e.target.value)}
              className={modalInputCls}
            />
          </div>
          <div>
            <label className={modalLabelCls}>Duration (minutes)</label>
            <input
              type="number"
              min="0"
              value={duration}
              onChange={(e) => setDuration(e.target.value)}
              className={modalInputCls}
            />
          </div>
        </div>
        <div>
          <label className={modalLabelCls}>Topic *</label>
          <select value={topicId} onChange={(e) => setTopicId(e.target.value)} className={modalInputCls}>
            {allTopics.map((t) => (
              <option key={t.id} value={String(t.id)}>
                [{t.subject_name}] {t.name}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className={modalLabelCls}>Headline *</label>
          <input
            type="text"
            required
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            className={modalInputCls}
          />
        </div>
        <div>
          <label className={modalLabelCls}>Detailed Notes</label>
          <textarea rows={4} value={notes} onChange={(e) => setNotes(e.target.value)} className={modalInputCls} />
        </div>
        <div>
          <label className={modalLabelCls}>Concepts Covered</label>
          <input
            type="text"
            value={conceptsSummary}
            onChange={(e) => setConceptsSummary(e.target.value)}
            className={modalInputCls}
          />
        </div>
        <div className="flex justify-end gap-2 pt-2">
          <button type="button" onClick={onClose} className={modalCancelBtnCls}>
            Cancel
          </button>
          <button type="submit" className={modalPrimaryBtnCls}>
            Save Changes
          </button>
        </div>
      </form>
    </ModalShell>
  );
}
