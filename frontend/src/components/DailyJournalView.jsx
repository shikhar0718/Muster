import React, { useEffect, useState } from "react";
import { CalendarDays, ChevronLeft, ChevronRight, Plus } from "lucide-react";
import { api, formatDisplayDate } from "../api";
import { DailyLogCard, MasteryBadge } from "./Cards";

function shiftMonth(yyyyMm, delta) {
  const [y, m] = yyyyMm.split("-").map(Number);
  const d = new Date(y, m - 1 + delta, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

export default function DailyJournalView({
  selectedDate,
  serverToday,
  refreshKey,
  onSelectDate,
  onNavigate,
  onOpenLogModal,
  onEditLog,
  onDeleteLog,
  showToast,
}) {
  const activeDate = selectedDate || serverToday;
  const [calendarMonth, setCalendarMonth] = useState((activeDate || "").slice(0, 7));
  const [overview, setOverview] = useState(null);
  const [activeMap, setActiveMap] = useState({});
  const [recentDays, setRecentDays] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (activeDate) {
      setCalendarMonth(activeDate.slice(0, 7));
    }
  }, [activeDate]);

  useEffect(() => {
    if (!activeDate || !calendarMonth) return;
    let cancelled = false;
    (async () => {
      setLoading(true);
      try {
        const [ov, monthDays, rec] = await Promise.all([
          api(`/api/daily?date=${encodeURIComponent(activeDate)}`),
          api(`/api/daily/days?month=${encodeURIComponent(calendarMonth)}&limit=31`),
          api("/api/daily/days?limit=15"),
        ]);
        if (cancelled) return;
        setOverview(ov);
        const map = {};
        for (const d of monthDays.days || []) map[d.date] = d;
        setActiveMap(map);
        setRecentDays(rec.days || []);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [activeDate, calendarMonth, refreshKey]);

  if (!activeDate || !serverToday || !calendarMonth) {
    return <div className="h-64 animate-pulse rounded-2xl bg-slate-200/70 dark:bg-slate-800/70" />;
  }

  const [year, monthNum] = calendarMonth.split("-").map(Number);
  const firstDay = new Date(year, monthNum - 1, 1);
  const startWeekday = firstDay.getDay();
  const daysInMonth = new Date(year, monthNum, 0).getDate();
  const prevMonthDays = new Date(year, monthNum - 1, 0).getDate();
  const today = serverToday;
  const maxMonth = serverToday.slice(0, 7);
  const isAtMaxMonth = calendarMonth >= maxMonth;
  const isSelectedFuture = activeDate > serverToday;
  const monthLabel = firstDay.toLocaleDateString(undefined, { month: "long", year: "numeric" });

  const calendarCells = [];
  const prevYm = shiftMonth(calendarMonth, -1);
  for (let i = startWeekday - 1; i >= 0; i--) {
    const dayNum = prevMonthDays - i;
    calendarCells.push({
      date: `${prevYm}-${String(dayNum).padStart(2, "0")}`,
      label: dayNum,
      otherMonth: true,
    });
  }
  for (let d = 1; d <= daysInMonth; d++) {
    calendarCells.push({
      date: `${calendarMonth}-${String(d).padStart(2, "0")}`,
      label: d,
      otherMonth: false,
    });
  }
  const nextYm = shiftMonth(calendarMonth, 1);
  const totalCells = Math.ceil(calendarCells.length / 7) * 7;
  for (let d = 1; calendarCells.length < totalCells; d++) {
    calendarCells.push({
      date: `${nextYm}-${String(d).padStart(2, "0")}`,
      label: d,
      otherMonth: true,
    });
  }

  const summary = overview?.summary;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white">
            Daily Learning Journal
          </h1>
          <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">
            Pick any date to review everything you learned that day.
          </p>
        </div>
        <button
          type="button"
          disabled={isSelectedFuture}
          onClick={() => onOpenLogModal({ date: activeDate })}
          className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-indigo-500 disabled:cursor-not-allowed disabled:opacity-50"
        >
          <Plus className="h-4 w-4" />
          Log Learning for {activeDate}
        </button>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[330px_1fr]">
        {/* Left Calendar Column */}
        <div className="space-y-4">
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900">
            <label className="mb-1.5 block text-xs font-semibold text-slate-600 dark:text-slate-300">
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
                  showToast?.(`Future dates are disabled. Verified today is ${serverToday}.`, true);
                  return;
                }
                onSelectDate(val);
              }}
              className="mb-4 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            />

            <div className="mb-3 flex items-center justify-between">
              <button
                type="button"
                onClick={() => setCalendarMonth(shiftMonth(calendarMonth, -1))}
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <span className="text-sm font-bold text-slate-900 dark:text-white">{monthLabel}</span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => onSelectDate(today)}
                  className="rounded-lg px-2 py-1 text-xs font-semibold text-indigo-600 hover:bg-indigo-50 dark:text-indigo-400 dark:hover:bg-slate-800"
                >
                  Today
                </button>
                <button
                  type="button"
                  disabled={isAtMaxMonth}
                  onClick={() => setCalendarMonth(shiftMonth(calendarMonth, 1))}
                  className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-35 dark:hover:bg-slate-800"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>
            </div>

            <div className="mb-1 grid grid-cols-7 text-center text-[11px] font-semibold text-slate-400">
              {["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"].map((d) => (
                <span key={d} className="py-1">
                  {d}
                </span>
              ))}
            </div>

            <div className="grid grid-cols-7 gap-1">
              {calendarCells.map((cell) => {
                const info = activeMap[cell.date];
                const isSelected = cell.date === activeDate;
                const isToday = cell.date === today;
                const isFuture = cell.date > serverToday;
                return (
                  <button
                    key={cell.date}
                    type="button"
                    disabled={isFuture}
                    onClick={() => onSelectDate(cell.date)}
                    title={
                      isFuture
                        ? `${cell.date} (future date disabled)`
                        : info
                        ? `${info.entry_count} entry(s): ${info.topic_names || ""}`
                        : cell.date
                    }
                    className={`relative flex h-9 flex-col items-center justify-center rounded-lg text-xs transition ${
                      isFuture
                        ? "cursor-not-allowed text-slate-300 opacity-35 dark:text-slate-700"
                        : isSelected
                        ? "bg-indigo-600 font-bold text-white shadow-xs"
                        : isToday
                        ? "border border-indigo-400 font-bold text-indigo-600 dark:text-indigo-300"
                        : cell.otherMonth
                        ? "text-slate-300 dark:text-slate-600"
                        : "text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
                    }`}
                  >
                    <span>{cell.label}</span>
                    {info && !isFuture && (
                      <span
                        className={`mt-0.5 h-1.5 w-1.5 rounded-full ${
                          isSelected ? "bg-white" : "bg-emerald-500"
                        }`}
                      />
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900">
            <h3 className="mb-3 text-sm font-bold text-slate-900 dark:text-white">Active Days</h3>
            {recentDays.length === 0 ? (
              <p className="text-xs text-slate-400">No logged days yet.</p>
            ) : (
              <div className="space-y-1.5">
                {recentDays.map((d) => (
                  <button
                    key={d.date}
                    type="button"
                    onClick={() => onSelectDate(d.date)}
                    className={`flex w-full items-center justify-between rounded-xl border px-3 py-2 text-left transition ${
                      d.date === activeDate
                        ? "border-indigo-400 bg-indigo-50/70 dark:border-indigo-500 dark:bg-indigo-500/15"
                        : "border-slate-200 bg-slate-50/70 hover:border-indigo-300 dark:border-slate-800 dark:bg-slate-800/50"
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="font-mono text-xs font-bold text-slate-900 dark:text-white">
                        {d.date}
                      </div>
                      <div className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                        {d.topic_names}
                      </div>
                    </div>
                    <span className="ml-2 rounded-full bg-white px-2 py-0.5 text-[11px] font-semibold text-slate-600 dark:bg-slate-900 dark:text-slate-300">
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
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                  {formatDisplayDate(activeDate)}
                </h2>
                <div className="font-mono text-xs text-slate-400">{activeDate}</div>
              </div>
              {summary && (
                <div className="flex flex-wrap gap-2">
                  <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                    {summary.entry_count} {summary.entry_count === 1 ? "entry" : "entries"}
                  </span>
                  <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                    {summary.topic_count} {summary.topic_count === 1 ? "topic" : "topics"}
                  </span>
                  <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                    {summary.concept_count} {summary.concept_count === 1 ? "concept" : "concepts"}
                  </span>
                  {summary.total_minutes > 0 && (
                    <span className="rounded-full bg-indigo-50 px-3 py-1 text-xs font-semibold text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300">
                      {summary.total_minutes} min
                    </span>
                  )}
                </div>
              )}
            </div>
            {summary?.subjects?.length > 0 && (
              <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
                Subjects covered:{" "}
                <strong className="text-slate-700 dark:text-slate-200">
                  {summary.subjects.join(", ")}
                </strong>
              </p>
            )}
          </div>

          {loading ? (
            <div className="h-40 animate-pulse rounded-2xl bg-slate-200/70 dark:bg-slate-800/70" />
          ) : overview?.logs?.length > 0 ? (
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
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center dark:border-slate-700 dark:bg-slate-900">
              <CalendarDays className="mx-auto mb-2 h-8 w-8 text-slate-300 dark:text-slate-600" />
              <h3 className="text-base font-bold text-slate-800 dark:text-slate-100">
                No learning logged on {activeDate}
              </h3>
              <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                {isSelectedFuture
                  ? `Future dates cannot be logged. Verified today is ${serverToday}.`
                  : "Register what you studied or practiced on this day."}
              </p>
              {!isSelectedFuture && (
                <button
                  type="button"
                  onClick={() => onOpenLogModal({ date: activeDate })}
                  className="mt-4 inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-500"
                >
                  <Plus className="h-4 w-4" />
                  Log Learning for {activeDate}
                </button>
              )}
            </div>
          )}

          {overview?.standalone_concepts?.length > 0 && (
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
              <h3 className="mb-3 text-sm font-bold text-slate-900 dark:text-white">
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
                    className="flex w-full items-center justify-between rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 text-left hover:border-indigo-300 dark:border-slate-800 dark:bg-slate-800/50"
                  >
                    <div className="flex items-center gap-2">
                      <span
                        className="rounded-full px-2 py-0.5 text-[10px] font-semibold text-white"
                        style={{ backgroundColor: c.subject_color }}
                      >
                        {c.subject_name}
                      </span>
                      <span className="text-sm font-semibold text-slate-800 dark:text-slate-100">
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
