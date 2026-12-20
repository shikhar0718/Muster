import { useState, type FormEvent } from "react";
import {
  api,
  asFilenameConflict,
  errorMessage,
  type FilenameConflictInfo,
} from "../../lib/api";
import { parseOptionalDurationMinutes } from "../../lib/date";
import type {
  DailyLog,
  LogModalDefaults,
  ShowToastFn,
  Subject,
  ThemeMode,
  Topic,
} from "../../types";
import FilenameConflictAlert from "../common/FilenameConflictAlert";
import JournalDateField from "../common/JournalDateField";
import DraftConceptsEditor, { type DraftConcept } from "./DraftConceptsEditor";
import ModalShell, {
  modalCancelBtnCls,
  modalInputCls,
  modalLabelCls,
  modalPrimaryBtnCls,
} from "./ModalShell";

export interface LogDailyModalProps {
  subjects: Subject[];
  allTopics: Topic[];
  serverToday: string;
  theme: ThemeMode;
  defaults?: LogModalDefaults;
  onClose: () => void;
  onSaved: (log: DailyLog) => void;
  showToast: ShowToastFn;
}

export default function LogDailyModal({
  subjects,
  allTopics,
  serverToday,
  theme,
  defaults,
  onClose,
  onSaved,
  showToast,
}: LogDailyModalProps) {
  const initialSubj = defaults?.subjectId
    ? String(defaults.subjectId)
    : subjects[0]
    ? String(subjects[0].id)
    : "__new__";

  const safeInitialDate =
    defaults?.date && (!serverToday || defaults.date <= serverToday)
      ? defaults.date
      : serverToday;

  const [learnedDate, setLearnedDate] = useState(safeInitialDate || "");
  const [duration, setDuration] = useState("");
  const [durationError, setDurationError] = useState("");
  const [subjChoice, setSubjChoice] = useState(initialSubj);
  const [newSubjName, setNewSubjName] = useState("");

  const topicsForSubj =
    subjChoice === "__new__" ? [] : allTopics.filter((t) => t.subject_id === Number(subjChoice));

  const [topicChoice, setTopicChoice] = useState(
    defaults?.topicId
      ? String(defaults.topicId)
      : topicsForSubj[0]
      ? String(topicsForSubj[0].id)
      : "__new__"
  );
  const [newTopicName, setNewTopicName] = useState("");
  const [title, setTitle] = useState("");
  const [notes, setNotes] = useState("");
  const [conceptsSummary, setConceptsSummary] = useState("");
  const [drafts, setDrafts] = useState<DraftConcept[]>([]);
  const [filenameConflict, setFilenameConflict] = useState<FilenameConflictInfo | null>(null);

  const handleSubjectChange = (val: string) => {
    setSubjChoice(val);
    if (val === "__new__") {
      setTopicChoice("__new__");
    } else {
      const list = allTopics.filter((t) => t.subject_id === Number(val));
      setTopicChoice(list[0] ? String(list[0].id) : "__new__");
    }
  };

  const addDraftConcept = () => {
    setDrafts((prev) => [
      ...prev,
      {
        id: Date.now() + Math.random(),
        title: "",
        explanation: "",
        mastery: "learning",
        create_note_file: false,
        study_markdown: "",
        note_filename: "",
      },
    ]);
  };

  const updateDraft = (id: number, patch: Partial<DraftConcept>) => {
    if ("note_filename" in patch) setFilenameConflict(null);
    setDrafts((prev) => prev.map((d) => (d.id === id ? { ...d, ...patch } : d)));
  };

  const applySuggestedFilename = (suggested: string) => {
    const targetName = (filenameConflict?.conflictingFilename || "").toLowerCase();
    setDrafts((prev) => {
      let replaced = false;
      return prev.map((d) => {
        if (replaced || !d.note_filename.trim()) return d;
        const normalized = d.note_filename.trim().toLowerCase();
        const withMd = normalized.endsWith(".md") ? normalized : `${normalized}.md`;
        if (normalized === targetName || withMd === targetName) {
          replaced = true;
          return { ...d, note_filename: suggested };
        }
        return d;
      });
    });
    setFilenameConflict(null);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setFilenameConflict(null);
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
    const body: Record<string, unknown> = {
      learned_date: learnedDate,
      title,
      notes,
      concepts_summary: conceptsSummary,
      duration_minutes: parsedDuration.value,
      new_concepts: drafts
        .filter((d) => d.title.trim())
        .map((d) => ({
          title: d.title.trim(),
          explanation: d.explanation.trim(),
          mastery: d.mastery,
          create_note_file: d.create_note_file,
          study_markdown: d.study_markdown,
          note_filename: d.note_filename || null,
        })),
    };

    if (subjChoice === "__new__") {
      body.subject_name = newSubjName;
      body.topic_name = newTopicName;
    } else {
      body.subject_id = Number(subjChoice);
      if (topicChoice === "__new__") {
        body.topic_name = newTopicName;
      } else {
        body.topic_id = Number(topicChoice);
      }
    }

    try {
      const created = await api<DailyLog>("/api/daily", { method: "POST", body });
      showToast(`Logged for ${created.learned_date}`);
      onSaved(created);
    } catch (err) {
      const conflict = asFilenameConflict(err);
      if (conflict) {
        setFilenameConflict(conflict);
        showToast(conflict.message, true);
      } else {
        showToast(errorMessage(err), true);
      }
    }
  };

  return (
    <ModalShell title="Register Daily Learning" onClose={onClose}>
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
            <label className={modalLabelCls}>Time Spent (minutes, optional)</label>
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

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label className={modalLabelCls}>Subject *</label>
            <select
              value={subjChoice}
              onChange={(e) => handleSubjectChange(e.target.value)}
              className={modalInputCls}
            >
              {subjects.map((s) => (
                <option key={s.id} value={String(s.id)}>
                  {s.name}
                </option>
              ))}
              <option value="__new__">＋ Create New Subject...</option>
            </select>
            {subjChoice === "__new__" && (
              <input
                type="text"
                required
                value={newSubjName}
                onChange={(e) => setNewSubjName(e.target.value)}
                placeholder="New subject name"
                className={`${modalInputCls} mt-2`}
              />
            )}
          </div>

          <div>
            <label className={modalLabelCls}>Topic *</label>
            <select
              value={topicChoice}
              onChange={(e) => setTopicChoice(e.target.value)}
              className={modalInputCls}
            >
              {topicsForSubj.map((t) => (
                <option key={t.id} value={String(t.id)}>
                  {t.name}
                </option>
              ))}
              <option value="__new__">＋ Create New Topic...</option>
            </select>
            {topicChoice === "__new__" && (
              <input
                type="text"
                required
                value={newTopicName}
                onChange={(e) => setNewTopicName(e.target.value)}
                placeholder="New topic name"
                className={`${modalInputCls} mt-2`}
              />
            )}
          </div>
        </div>

        <div>
          <label className={modalLabelCls}>What did you learn? (Headline) *</label>
          <input
            type="text"
            required
            autoFocus
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="e.g. Studied Gossip Protocol failure detection & dissemination"
            className={modalInputCls}
          />
        </div>

        <div>
          <label className={modalLabelCls}>Detailed Notes / Takeaways (Markdown)</label>
          <textarea
            rows={3}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Summarize key insights, trade-offs, or examples..."
            className={modalInputCls}
          />
        </div>

        <div>
          <label className={modalLabelCls}>Quick Concepts Covered (optional)</label>
          <input
            type="text"
            value={conceptsSummary}
            onChange={(e) => setConceptsSummary(e.target.value)}
            placeholder="e.g. Epidemic broadcast, SWIM protocol"
            className={modalInputCls}
          />
        </div>

        <DraftConceptsEditor
          drafts={drafts}
          onAdd={addDraftConcept}
          onUpdate={updateDraft}
          onRemove={(id) => {
            setFilenameConflict(null);
            setDrafts((prev) => prev.filter((x) => x.id !== id));
          }}
        />

        <FilenameConflictAlert
          conflict={filenameConflict}
          onApplySuggestion={applySuggestedFilename}
        />

        <div className="flex justify-end gap-2 pt-2">
          <button type="button" onClick={onClose} className={modalCancelBtnCls}>
            Cancel
          </button>
          <button type="submit" className={modalPrimaryBtnCls}>
            Save Daily Entry
          </button>
        </div>
      </form>
    </ModalShell>
  );
}
