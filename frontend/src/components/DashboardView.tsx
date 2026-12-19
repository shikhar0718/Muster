import { useEffect, useState } from "react";
import {
  ArrowRight,
  BookOpen,
  CalendarDays,
  CheckCircle2,
  Flame,
  FolderKanban,
  Layers,
  Plus,
} from "lucide-react";
import { api, errorMessage, formatDisplayDate } from "../api";
import { DailyLogCard } from "./Cards";
import type { ActivityDay, DashboardData, LogModalDefaults, NavigateFn } from "../types";

function shiftIsoDate(isoDate: string, deltaDays: number): string {
  const [y, m, d] = isoDate.split("-").map(Number);
  const dt = new Date(y, m - 1, d + deltaDays);
  const yy = dt.getFullYear();
  const mm = String(dt.getMonth() + 1).padStart(2, "0");
  const dd = String(dt.getDate()).padStart(2, "0");
  return `${yy}-${mm}-${dd}`;
}

export interface DashboardViewProps {
  refreshKey: number;
  onNavigate: NavigateFn;
  onOpenLogModal: (defaults?: LogModalDefaults) => void;
  onOpenSubjectModal: () => void;
  onSeedSample: () => void;
}

export default function DashboardView({
  refreshKey,
  onNavigate,
  onOpenLogModal,
  onOpenSubjectModal,
  onSeedSample,
}: DashboardViewProps) {
  const [data, setData] = useState<DashboardData | null>(null);
  const [activityDays, setActivityDays] = useState<Record<string, ActivityDay>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      setError("");
      try {
        const [dash, daysRes] = await Promise.all([
          api<DashboardData>("/api/dashboard"),
          api<{ days?: ActivityDay[] }>("/api/daily/days?limit=35"),
        ]);
        if (cancelled) return;
        setData(dash);
        const map: Record<string, ActivityDay> = {};
        for (const d of daysRes.days || []) map[d.date] = d;
        setActivityDays(map);
      } catch (err) {
        if (!cancelled) setError(errorMessage(err));
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [refreshKey]);

  if (loading) {
    return (
      <div className="space-y-4">
        <div className="h-24 animate-pulse rounded-2xl bg-sand-200/70 dark:bg-obsidian-800" />
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-28 animate-pulse rounded-2xl bg-sand-200/70 dark:bg-obsidian-800" />
          ))}
        </div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="rounded-2xl border border-rose-200 bg-rose-50 p-6 text-sm text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300">
        {error || "Failed to load dashboard."}
      </div>
    );
  }

  const { stats, today, today_overview: todayOverview, recent_days: recentDays, recent_topics: recentTopics } = data;

  if (stats.subjects === 0 && stats.logs === 0) {
    return (
      <div className="space-y-6">
        <div className="rounded-3xl border border-sage-200 bg-gradient-to-br from-sage-100 via-sage-50 to-sand-100 p-8 shadow-sm dark:border-obsidian-700 dark:from-[#17231e] dark:via-obsidian-900 dark:to-[#1d1b17]">
          <div className="inline-flex items-center gap-1.5 rounded-full border border-sage-200 bg-white/80 px-3 py-1 text-xs font-semibold text-sage-800 dark:border-sage-500/30 dark:bg-sage-500/15 dark:text-sage-200">
            <BookOpen className="h-3.5 w-3.5" />
            Personal Knowledge Base
          </div>
          <h1 className="mt-3 text-3xl font-extrabold tracking-tight text-stone-900 dark:text-[#f3f1ec]">
            Build your second brain, one day at a time.
          </h1>
          <p className="mt-2 max-w-2xl text-sm text-stone-600 dark:text-stone-300">
            Organize Subjects → Topics → Concepts with live Markdown study files, log what you learn every day, search topics instantly, and revisit any date.
          </p>
          <div className="mt-6 flex flex-wrap gap-3">
            <button
              type="button"
              onClick={() => onOpenLogModal({ date: today })}
              className="inline-flex items-center gap-2 rounded-xl bg-sage-600 px-4 py-2.5 text-sm font-bold text-white shadow-xs transition hover:bg-sage-700 dark:hover:bg-sage-500"
            >
              <Plus className="h-4 w-4" />
              Log Today&apos;s Learning
            </button>
            <button
              type="button"
              onClick={onOpenSubjectModal}
              className="inline-flex items-center gap-2 rounded-xl border border-sand-300 bg-white px-4 py-2.5 text-sm font-semibold text-stone-800 transition hover:bg-sand-50 dark:border-obsidian-700 dark:bg-obsidian-800 dark:text-stone-100 dark:hover:bg-obsidian-700"
            >
              Create First Subject
            </button>
            <button
              type="button"
              onClick={onSeedSample}
              className="inline-flex items-center gap-2 rounded-xl border border-sage-300 bg-sage-50/80 px-4 py-2.5 text-sm font-semibold text-sage-800 transition hover:bg-sage-100 dark:border-sage-500/35 dark:bg-sage-500/15 dark:text-sage-200 dark:hover:bg-sage-500/25"
            >
              Load Sample Data
            </button>
          </div>
        </div>
      </div>
    );
  }

  const heatmapDates = Array.from({ length: 28 }, (_, i) => shiftIsoDate(today, i - 27));

  const kpis = [
    {
      label: "Subjects",
      value: stats.subjects,
      foot: "Knowledge domains",
      icon: FolderKanban,
      color: "text-sage-700 bg-sage-100 dark:text-sage-300 dark:bg-sage-800/70",
      onClick: () => onNavigate("subjects"),
    },
    {
      label: "Topics",
      value: stats.topics,
      foot: "Searchable by name",
      icon: BookOpen,
      color: "text-sand-700 bg-sand-100 dark:text-sand-200 dark:bg-sand-700/30",
      onClick: () => onNavigate("search"),
    },
    {
      label: "Concepts",
      value: stats.concepts,
      foot: `${stats.mastered_concepts} mastered`,
      icon: CheckCircle2,
      color: "text-sage-700 bg-sage-100 dark:text-sage-300 dark:bg-sage-800/70",
      onClick: () => onNavigate("subjects"),
    },
    {
      label: "Learning Days",
      value: stats.learning_days,
      foot: `${stats.logs} daily entries`,
      icon: Flame,
      color: "text-amber-700 bg-amber-50 dark:text-amber-300 dark:bg-amber-500/15",
      onClick: () => onNavigate("daily", { date: today }),
    },
  ];

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-stone-900 dark:text-[#f3f1ec]">
            Knowledge Dashboard
          </h1>
          <p className="mt-0.5 text-sm text-stone-500 dark:text-stone-400">
            {formatDisplayDate(today)}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => onNavigate("daily", { date: today })}
            className="inline-flex items-center gap-2 rounded-xl border border-sand-200 bg-white px-3.5 py-2 text-sm font-semibold text-stone-700 shadow-xs hover:bg-sand-50 dark:border-obsidian-700 dark:bg-obsidian-800 dark:text-stone-200 dark:hover:bg-obsidian-700"
          >
            <CalendarDays className="h-4 w-4 text-sage-600 dark:text-sage-400" />
            Daily Journal
          </button>
          <button
            type="button"
            onClick={() => onOpenLogModal({ date: today })}
            className="inline-flex items-center gap-2 rounded-xl bg-sage-600 px-4 py-2 text-sm font-semibold text-white shadow-xs hover:bg-sage-700 dark:hover:bg-sage-500"
          >
            <Plus className="h-4 w-4" />
            Log Today&apos;s Learning
          </button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {kpis.map(({ label, value, foot, icon: Icon, color, onClick }) => (
          <button
            key={label}
            type="button"
            onClick={onClick}
            className="flex items-start justify-between rounded-2xl border border-sand-200 bg-white p-5 text-left shadow-xs transition hover:-translate-y-0.5 hover:border-sage-400 hover:shadow-md dark:border-obsidian-700 dark:bg-obsidian-900 dark:hover:border-sage-500/70"
          >
            <div>
              <div className="text-xs font-semibold uppercase tracking-wider text-stone-400 dark:text-stone-400">
                {label}
              </div>
              <div className="mt-1.5 text-3xl font-extrabold tracking-tight text-stone-900 dark:text-[#f3f1ec]">
                {value}
              </div>
              <div className="mt-1 text-xs text-stone-500 dark:text-stone-400">{foot}</div>
            </div>
            <div className={`rounded-xl p-2.5 ${color}`}>
              <Icon className="h-5 w-5" />
            </div>
          </button>
        ))}
      </div>

      {/* 28-day Learning Consistency Strip */}
      <div className="rounded-2xl border border-sand-200 bg-white p-5 shadow-xs dark:border-obsidian-700 dark:bg-obsidian-900">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Layers className="h-4 w-4 text-sage-600 dark:text-sage-400" />
            <h2 className="text-sm font-bold text-stone-900 dark:text-[#f3f1ec]">
              Last 28 Days Activity
            </h2>
          </div>
          <span className="text-xs text-stone-400">Click any day to inspect what you learned</span>
        </div>
        <div className="grid grid-cols-14 gap-1.5 sm:grid-cols-28">
          {heatmapDates.map((d) => {
            const info = activityDays[d];
            const count = info?.entry_count || 0;
            const tone =
              count >= 3
                ? "bg-sage-600 text-white"
                : count === 2
                ? "bg-sage-400 text-white dark:bg-sage-500"
                : count === 1
                ? "bg-sage-200 text-sage-900 dark:bg-sage-600/45 dark:text-sage-100"
                : "bg-sand-100 text-stone-400 dark:bg-obsidian-800 dark:text-stone-400";
            return (
              <button
                key={d}
                type="button"
                onClick={() => onNavigate("daily", { date: d })}
                title={info ? `${d}: ${count} entry(s) — ${info.topic_names || ""}` : `${d}: No entries`}
                className={`flex h-8 items-center justify-center rounded-lg text-[10px] font-bold transition hover:ring-2 hover:ring-sage-400 ${tone} ${
                  d === today ? "ring-2 ring-sage-700 dark:ring-sage-300" : ""
                }`}
              >
                {d.slice(8)}
              </button>
            );
          })}
        </div>
      </div>

      {/* Today's Learning */}
      <div className="rounded-2xl border border-sand-200 bg-white p-5 shadow-xs dark:border-obsidian-700 dark:bg-obsidian-900">
        <div className="mb-4 flex items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-stone-900 dark:text-[#f3f1ec]">
              Today&apos;s Learning <span className="font-mono text-xs text-stone-400">({today})</span>
            </h2>
          </div>
          <button
            type="button"
            onClick={() => onOpenLogModal({ date: today })}
            className="inline-flex items-center gap-1 rounded-xl border border-sand-200 bg-sand-50 px-3 py-1.5 text-xs font-semibold text-stone-700 hover:bg-sand-100 dark:border-obsidian-700 dark:bg-obsidian-800 dark:text-stone-200 dark:hover:bg-obsidian-700"
          >
            <Plus className="h-3.5 w-3.5" />
            Add Entry
          </button>
        </div>

        {todayOverview.logs.length > 0 ? (
          <div className="space-y-3">
            {todayOverview.logs.map((log) => (
              <DailyLogCard
                key={log.id}
                log={log}
                compact
                onOpenTopic={(tid) => onNavigate("topic", { topicId: tid })}
                onStudyConcept={(c, tid) =>
                  onNavigate("study", {
                    studyKind: "concept",
                    studyId: c.id,
                    topicId: tid,
                    studyMode: c.note_file || c.study_markdown ? "read" : "edit",
                  })
                }
              />
            ))}
          </div>
        ) : (
          <div className="rounded-xl border border-dashed border-sand-300 bg-sand-50/60 p-6 text-center dark:border-obsidian-700 dark:bg-obsidian-850">
            <p className="text-sm text-stone-500 dark:text-stone-400">
              Nothing logged yet for today ({today}). Capture your first insight!
            </p>
          </div>
        )}
      </div>

      {/* Bottom 2-Col */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <div className="rounded-2xl border border-sand-200 bg-white p-5 shadow-xs dark:border-obsidian-700 dark:bg-obsidian-900">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-base font-bold text-stone-900 dark:text-[#f3f1ec]">Recent Learning Days</h2>
            <button
              type="button"
              onClick={() => onNavigate("daily", { date: today })}
              className="inline-flex items-center gap-1 text-xs font-semibold text-sage-700 hover:underline dark:text-sage-300"
            >
              Open Journal <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
          {recentDays.length === 0 ? (
            <p className="text-sm text-stone-400">No daily logs yet.</p>
          ) : (
            <div className="space-y-2">
              {recentDays.map((d) => (
                <button
                  key={d.date}
                  type="button"
                  onClick={() => onNavigate("daily", { date: d.date })}
                  className="flex w-full items-center justify-between rounded-xl border border-sand-200 bg-sand-50/70 px-3.5 py-2.5 text-left transition hover:border-sage-400 hover:bg-sage-50/60 dark:border-obsidian-700 dark:bg-obsidian-800/80 dark:hover:border-sage-500/60 dark:hover:bg-obsidian-800"
                >
                  <div className="min-w-0">
                    <div className="font-mono text-xs font-bold text-stone-900 dark:text-[#f3f1ec]">
                      {d.date}
                    </div>
                    <div className="truncate text-xs text-stone-500 dark:text-stone-400">
                      {d.topic_names}
                    </div>
                  </div>
                  <span className="ml-3 shrink-0 rounded-full bg-white px-2.5 py-0.5 text-xs font-semibold text-stone-600 shadow-2xs dark:bg-obsidian-900 dark:text-stone-300">
                    {d.entry_count} {d.entry_count === 1 ? "entry" : "entries"}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="rounded-2xl border border-sand-200 bg-white p-5 shadow-xs dark:border-obsidian-700 dark:bg-obsidian-900">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-base font-bold text-stone-900 dark:text-[#f3f1ec]">Recently Active Topics</h2>
            <button
              type="button"
              onClick={() => onNavigate("search")}
              className="inline-flex items-center gap-1 text-xs font-semibold text-sage-700 hover:underline dark:text-sage-300"
            >
              Search Topics <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
          {recentTopics.length === 0 ? (
            <p className="text-sm text-stone-400">No topics yet.</p>
          ) : (
            <div className="space-y-2">
              {recentTopics.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => onNavigate("topic", { topicId: t.id })}
                  className="flex w-full items-center justify-between rounded-xl border border-sand-200 bg-sand-50/70 px-3.5 py-2.5 text-left transition hover:border-sage-400 hover:bg-sage-50/60 dark:border-obsidian-700 dark:bg-obsidian-800/80 dark:hover:border-sage-500/60 dark:hover:bg-obsidian-800"
                >
                  <div className="flex min-w-0 items-center gap-2">
                    <span
                      className="shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold text-white"
                      style={{ backgroundColor: t.subject_color }}
                    >
                      {t.subject_name}
                    </span>
                    <span className="truncate text-sm font-semibold text-stone-800 dark:text-[#eceae4]">
                      {t.name}
                    </span>
                  </div>
                  <span className="ml-2 shrink-0 text-xs text-stone-400">
                    {t.concept_count} concepts · {t.log_count} logs
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
