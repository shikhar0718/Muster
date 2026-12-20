import { useState, type FormEvent } from "react";
import { api, errorMessage } from "../../lib/api";
import { parseOptionalDurationMinutes } from "../../lib/date";
import type { DailyLog, ShowToastFn, ThemeMode, Topic } from "../../types";
import JournalDateField from "../common/JournalDateField";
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
  theme: ThemeMode;
  onClose: () => void;
  onSaved: (log: DailyLog) => void;
  showToast: ShowToastFn;
}

export default function EditDailyModal({
  log,
  allTopics,
  serverToday,
  theme,
  onClose,
  onSaved,
  showToast,
}: EditDailyModalProps) {
  const [learnedDate, setLearnedDate] = useState(log.learned_date);
  const [duration, setDuration] = useState(log.duration_minutes != null ? String(log.duration_minutes) : "");
  const [durationError, setDurationError] = useState("");
  const [topicId, setTopicId] = useState(String(log.topic_id));
  const [title, setTitle] = useState(log.title);
  const [notes, setNotes] = useState(log.notes || "");
  const [conceptsSummary, setConceptsSummary] = useState(log.concepts_summary || "");

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!learnedDate || !/^\d{4}-\d{2}-\d{2}$/.test(learnedDate)) {
      showToast("Please select a valid date.", true);
      return;
    }
    if (serverToday && learnedDate > serverToday) {
      showToast(`Future dates are not allowed (${learnedDate}). Verified date is ${serverToday}.`, true);
      return;
    }
    const parsedDuration = parseOptionalDurationMinutes(duration);
    if (!parsedDuration.valid) {
      setDurationError(parsedDuration.error);
      showToast(parsedDuration.error, true);
      return;
    }
    setDurationError("");
    try {
      const updated = await api<DailyLog>(`/api/daily/${log.id}`, {
        method: "PATCH",
        body: {
          learned_date: learnedDate,
          topic_id: Number(topicId),
          title,
          notes,
          concepts_summary: conceptsSummary,
          duration_minutes: parsedDuration.value,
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
            <JournalDateField
              value={learnedDate}
              serverToday={serverToday}
              themeMode={theme}
              onChange={setLearnedDate}
              showToast={showToast}
              ariaLabel="Select learning date"
            />
          </div>
          <div>
            <label className={modalLabelCls}>Duration (minutes)</label>
            <input
              type="number"
              min="0"
              step="1"
              inputMode="numeric"
              value={duration}
              onChange={(e) => {
                setDuration(e.target.value);
                if (durationError) setDurationError("");
              }}
              placeholder="e.g. 45"
              className={`${modalInputCls} ${
                durationError ? "border-rose-400 focus:border-rose-500 dark:border-rose-500/60" : ""
              }`}
            />
            {durationError && (
              <p className="mt-1 text-[11px] font-medium text-rose-600 dark:text-rose-400">
                {durationError}
              </p>
            )}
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
