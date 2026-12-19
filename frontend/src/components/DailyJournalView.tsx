import { useEffect, useState } from "react";
import { CalendarDays, Plus } from "lucide-react";
import { api, formatDisplayDate } from "../api";
import { DailyLogCard, MasteryBadge } from "./Cards";
import JournalDateCalendar from "./JournalDateCalendar";
import type {
  ActivityDay,
  DailyLog,
  DayOverview,
  LogModalDefaults,
  NavigateFn,
  ShowToastFn,
  ThemeMode,
} from "../types";

export interface DailyJournalViewProps {
  selectedDate: string;
  serverToday: string;
  theme: ThemeMode;
  refreshKey: number;
  onSelectDate: (date: string) => void;
  onNavigate: NavigateFn;
  onOpenLogModal: (defaults?: LogModalDefaults) => void;
  onEditLog: (log: DailyLog) => void;
  onDeleteLog: (logId: number) => void;
  showToast: ShowToastFn;
}

export default function DailyJournalView({
  selectedDate,
  serverToday,
  theme,
  refreshKey,
  onSelectDate,
  onNavigate,
  onOpenLogModal,
  onEditLog,
  onDeleteLog,
  showToast,
}: DailyJournalViewProps) {
  const activeDate = selectedDate || serverToday;
  const [calendarMonth, setCalendarMonth] = useState((activeDate || "").slice(0, 7));
  const [overview, setOverview] = useState<DayOverview | null>(null);
  const [activeMap, setActiveMap] = useState<Record<string, ActivityDay>>({});
  const [recentDays, setRecentDays] = useState<ActivityDay[]>([]);
  const [loading, setLoading] = useState(true);
  const [monthLoading, setMonthLoading] = useState(false);

  useEffect(() => {
    if (activeDate) {
      setCalendarMonth(activeDate.slice(0, 7));
    }
  }, [activeDate]);

  useEffect(() => {
    if (!activeDate) return;
    let cancelled = false;
    (async () => {
      setLoading(true);
      try {
        const [ov, rec] = await Promise.all([
          api<DayOverview>(`/api/daily?date=${encodeURIComponent(activeDate)}`),
          api<{ days?: ActivityDay[] }>("/api/daily/days?limit=15"),
        ]);
        if (cancelled) return;
        setOverview(ov);
        setRecentDays(rec.days || []);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [activeDate, refreshKey]);

  useEffect(() => {
    if (!calendarMonth) return;
    let cancelled = false;
    (async () => {
      setMonthLoading(true);
      try {
        const monthDays = await api<{ days?: ActivityDay[] }>(
          `/api/daily/days?month=${encodeURIComponent(calendarMonth)}&limit=31`
        );
        if (cancelled) return;
        const map: Record<string, ActivityDay> = {};
        for (const d of monthDays.days || []) map[d.date] = d;
        setActiveMap(map);
      } finally {
        if (!cancelled) setMonthLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [calendarMonth, refreshKey]);

  if (!activeDate || !serverToday || !calendarMonth) {
    return <div className="h-64 animate-pulse rounded-2xl bg-sand-200/70 dark:bg-obsidian-800" />;
  }

  const isSelectedFuture = activeDate > serverToday;
  const summary = overview?.summary;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-stone-900 dark:text-[#f3f1ec]">
            Daily Learning Journal
          </h1>
          <p className="mt-0.5 text-sm text-stone-500 dark:text-stone-400">
            Pick any date to review everything you learned that day.
          </p>
        </div>
        <button
          type="button"
          disabled={isSelectedFuture}
          onClick={() => onOpenLogModal({ date: activeDate })}
          className="inline-flex items-center gap-2 rounded-xl bg-sage-600 px-4 py-2 text-sm font-semibold text-white shadow-xs hover:bg-sage-700 dark:hover:bg-sage-500 disabled:cursor-not-allowed disabled:opacity-50"
        >
          <Plus className="h-4 w-4" />
          Log Learning for {activeDate}
        </button>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[360px_1fr]">
        {/* Left Calendar Column */}
        <div className="space-y-4">
          <div className="rounded-2xl border border-sand-200 bg-white p-4 shadow-xs dark:border-obsidian-700 dark:bg-obsidian-900">
            <div className="mb-3 flex items-end gap-2">
              <div className="min-w-0 flex-1">
                <label className="mb-1.5 block text-xs font-semibold text-stone-600 dark:text-stone-300">
                  Jump to exact date (max {serverToday})
                </label>
                <input
                  type="date"
                  max={serverToday}
                  value={activeDate}
                  onChange={(e) => {
                    const val = e.target.value;
                    if (!val) return;
                    if (val > serverToday) {
                      showToast(`Future dates are disabled. Verified today is ${serverToday}.`, true);
                      return;
                    }
                    onSelectDate(val);
                  }}
                  className="w-full rounded-xl border border-sand-200 bg-sand-50 px-3 py-2 text-sm text-stone-900 outline-none focus:border-sage-600 focus:ring-2 focus:ring-sage-600/20 dark:border-obsidian-700 dark:bg-obsidian-800 dark:text-[#f3f1ec] dark:focus:border-sage-400"
                />
              </div>
              <button
                type="button"
                onClick={() => onSelectDate(serverToday)}
                className="shrink-0 rounded-xl border border-sand-200 bg-sand-50 px-3 py-2 text-xs font-semibold text-sage-700 hover:bg-sage-50 dark:border-obsidian-700 dark:bg-obsidian-800 dark:text-sage-300 dark:hover:bg-obsidian-700"
              >
                Today
              </button>
            </div>

            <div className="border-t border-sand-100 pt-2 dark:border-obsidian-700/70">
              <JournalDateCalendar
                value={activeDate}
                serverToday={serverToday}
                activeMap={activeMap}
                themeMode={theme}
                loading={monthLoading}
                onSelectDate={onSelectDate}
                onMonthChange={setCalendarMonth}
                onFutureBlocked={() =>
                  showToast(`Future dates are disabled. Verified today is ${serverToday}.`, true)
                }
              />
            </div>
          </div>

          <div className="rounded-2xl border border-sand-200 bg-white p-4 shadow-xs dark:border-obsidian-700 dark:bg-obsidian-900">
            <h3 className="mb-3 text-sm font-bold text-stone-900 dark:text-[#f3f1ec]">Active Days</h3>
            {recentDays.length === 0 ? (
              <p className="text-xs text-stone-400">No logged days yet.</p>
            ) : (
              <div className="space-y-1.5">
                {recentDays.map((d) => (
                  <button
                    key={d.date}
                    type="button"
                    onClick={() => onSelectDate(d.date)}
                    className={`flex w-full items-center justify-between rounded-xl border px-3 py-2 text-left transition ${
                      d.date === activeDate
                        ? "border-sage-400 bg-sage-100/70 dark:border-sage-500/60 dark:bg-sage-500/18"
                        : "border-sand-200 bg-sand-50/70 hover:border-sage-400 dark:border-obsidian-700 dark:bg-obsidian-800/80 dark:hover:border-sage-500/60 dark:hover:bg-obsidian-800"
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="font-mono text-xs font-bold text-stone-900 dark:text-[#f3f1ec]">
                        {d.date}
                      </div>
                      <div className="truncate text-[11px] text-stone-500 dark:text-stone-400">
                        {d.topic_names}
                      </div>
                    </div>
                    <span className="ml-2 rounded-full bg-white px-2 py-0.5 text-[11px] font-semibold text-stone-600 dark:bg-obsidian-900 dark:text-stone-300">
                      {d.entry_count}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Right Timeline Column */}
        <div className="space-y-4">
          <div className="rounded-2xl border border-sand-200 bg-white p-5 shadow-xs dark:border-obsidian-700 dark:bg-obsidian-900">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-bold text-stone-900 dark:text-[#f3f1ec]">
                  {formatDisplayDate(activeDate)}
                </h2>
                <div className="font-mono text-xs text-stone-400">{activeDate}</div>
              </div>
              {summary && (
                <div className="flex flex-wrap gap-2">
                  <span className="rounded-full bg-sand-100 px-3 py-1 text-xs font-semibold text-stone-700 dark:bg-obsidian-800 dark:text-stone-200">
                    {summary.entry_count} {summary.entry_count === 1 ? "entry" : "entries"}
                  </span>
                  <span className="rounded-full bg-sand-100 px-3 py-1 text-xs font-semibold text-stone-700 dark:bg-obsidian-800 dark:text-stone-200">
                    {summary.topic_count} {summary.topic_count === 1 ? "topic" : "topics"}
                  </span>
                  <span className="rounded-full bg-sand-100 px-3 py-1 text-xs font-semibold text-stone-700 dark:bg-obsidian-800 dark:text-stone-200">
                    {summary.concept_count} {summary.concept_count === 1 ? "concept" : "concepts"}
                  </span>
                  {summary.total_minutes > 0 && (
                    <span className="rounded-full bg-sage-100 px-3 py-1 text-xs font-semibold text-sage-800 dark:bg-sage-500/20 dark:text-sage-200">
                      {summary.total_minutes} min
                    </span>
                  )}
                </div>
              )}
            </div>
            {summary?.subjects && summary.subjects.length > 0 && (
              <p className="mt-2 text-xs text-stone-500 dark:text-stone-400">
                Subjects covered:{" "}
                <strong className="text-stone-700 dark:text-stone-200">
                  {summary.subjects.join(", ")}
                </strong>
              </p>
            )}
          </div>

          {loading ? (
            <div className="h-40 animate-pulse rounded-2xl bg-sand-200/70 dark:bg-obsidian-800" />
          ) : overview?.logs && overview.logs.length > 0 ? (
            <div className="space-y-3">
              {overview.logs.map((log) => (
                <DailyLogCard
                  key={log.id}
                  log={log}
                  onOpenTopic={(tid) => onNavigate("topic", { topicId: tid })}
                  onStudyConcept={(c, tid) =>
                    onNavigate("study", {
                      studyKind: "concept",
                      studyId: c.id,
                      topicId: tid,
                      studyMode: c.note_file || c.study_markdown ? "read" : "edit",
                    })
                  }
                  onEdit={onEditLog}
                  onDelete={onDeleteLog}
                />
              ))}
            </div>
          ) : (
            <div className="rounded-2xl border border-dashed border-sand-300 bg-white p-10 text-center dark:border-obsidian-700 dark:bg-obsidian-900">
              <CalendarDays className="mx-auto mb-2 h-8 w-8 text-sage-400 dark:text-sage-500" />
              <h3 className="text-base font-bold text-stone-800 dark:text-[#f3f1ec]">
                No learning logged on {activeDate}
              </h3>
              <p className="mt-1 text-sm text-stone-500 dark:text-stone-400">
                {isSelectedFuture
                  ? `Future dates cannot be logged. Verified today is ${serverToday}.`
                  : "Register what you studied or practiced on this day."}
              </p>
              {!isSelectedFuture && (
                <button
                  type="button"
                  onClick={() => onOpenLogModal({ date: activeDate })}
                  className="mt-4 inline-flex items-center gap-2 rounded-xl bg-sage-600 px-4 py-2 text-sm font-semibold text-white hover:bg-sage-700 dark:hover:bg-sage-500"
                >
                  <Plus className="h-4 w-4" />
                  Log Learning for {activeDate}
                </button>
              )}
            </div>
          )}

          {overview?.standalone_concepts && overview.standalone_concepts.length > 0 && (
            <div className="rounded-2xl border border-sand-200 bg-white p-5 shadow-xs dark:border-obsidian-700 dark:bg-obsidian-900">
              <h3 className="mb-3 text-sm font-bold text-stone-900 dark:text-[#f3f1ec]">
                Concepts Added Directly on {activeDate}
              </h3>
              <div className="space-y-2">
                {overview.standalone_concepts.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() =>
                      onNavigate("study", {
                        studyKind: "concept",
                        studyId: c.id,
                        topicId: c.topic_id,
                        studyMode: c.note_file || c.study_markdown ? "read" : "edit",
                      })
                    }
                    className="flex w-full items-center justify-between rounded-xl border border-sand-200 bg-sand-50/70 px-3.5 py-2.5 text-left hover:border-sage-400 dark:border-obsidian-700 dark:bg-obsidian-800/80 dark:hover:border-sage-500/60 dark:hover:bg-obsidian-800"
                  >
                    <div className="flex items-center gap-2">
                      <span
                        className="rounded-full px-2 py-0.5 text-[10px] font-semibold text-white"
                        style={{ backgroundColor: c.subject_color }}
                      >
                        {c.subject_name}
                      </span>
                      <span className="text-sm font-semibold text-stone-800 dark:text-[#eceae4]">
                        {c.topic_name} → {c.title}
                      </span>
                    </div>
                    <MasteryBadge mastery={c.mastery} />
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
