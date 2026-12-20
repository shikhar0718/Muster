import { useEffect, useState } from "react";
import {
  ArrowRight,
  BookOpen,
  CalendarDays,
  CheckCircle2,
  Clock,
  Flame,
  FolderKanban,
  Layers,
  Plus,
} from "lucide-react";
import { api, errorMessage } from "../lib/api";
import { formatActivitySummary, formatDisplayDate, formatDurationMinutes } from "../lib/date";
import { DailyLogCard, MasteryBadge, StandaloneConceptsList } from "../components/common/Cards";
import ActivityHeatmap from "./dashboard/ActivityHeatmap";
import DashboardEmptyState from "./dashboard/DashboardEmptyState";
import type { ActivityDay, DashboardData, LogModalDefaults, NavigateFn } from "../types";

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

  const {
    stats,
    today,
    time_verified: timeVerified = Boolean(today),
    today_overview: todayOverview,
    recent_days: recentDays,
    review_concepts: reviewConcepts = [],
    recent_topics: recentTopics,
  } = data;

  if (stats.subjects === 0 && stats.logs === 0) {
    return (
      <DashboardEmptyState
        today={today}
        onLogToday={() => onOpenLogModal({ date: today })}
        onCreateSubject={onOpenSubjectModal}
        onSeedSample={onSeedSample}
      />
    );
  }

  const fallbackDay = today || recentDays[0]?.date || "";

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
      onClick: () => onNavigate("daily", { date: fallbackDay }),
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-stone-900 dark:text-[#f3f1ec]">
            Knowledge Dashboard
          </h1>
          <p className="mt-0.5 text-sm text-stone-500 dark:text-stone-400">
            {today ? formatDisplayDate(today) : "Offline read & study mode"}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => onNavigate("daily", { date: fallbackDay })}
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

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <button
          type="button"
          onClick={() => onNavigate("daily", { date: fallbackDay })}
          className="flex items-center justify-between rounded-2xl border border-sand-200 bg-white px-4 py-3 text-left shadow-xs transition hover:border-sage-400 dark:border-obsidian-700 dark:bg-obsidian-900 dark:hover:border-sage-500/70"
        >
          <div>
            <div className="text-[11px] font-semibold uppercase tracking-wider text-stone-400">
              Current Study Streak
            </div>
            <div className="mt-0.5 text-lg font-extrabold text-stone-900 dark:text-[#f3f1ec]">
              {stats.streak_days ?? 0} {(stats.streak_days ?? 0) === 1 ? "day" : "days"}
            </div>
          </div>
          <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-amber-50 text-amber-600 dark:bg-amber-500/15 dark:text-amber-300">
            <Flame className="h-4.5 w-4.5" />
          </span>
        </button>

        <button
          type="button"
          onClick={() => onNavigate("daily", { date: fallbackDay })}
          className="flex items-center justify-between rounded-2xl border border-sand-200 bg-white px-4 py-3 text-left shadow-xs transition hover:border-sage-400 dark:border-obsidian-700 dark:bg-obsidian-900 dark:hover:border-sage-500/70"
        >
          <div>
            <div className="text-[11px] font-semibold uppercase tracking-wider text-stone-400">
              Last 7 Days Focus
            </div>
            <div className="mt-0.5 text-lg font-extrabold text-stone-900 dark:text-[#f3f1ec]">
              {formatDurationMinutes(stats.weekly_minutes)}
              <span className="ml-2 text-xs font-medium text-stone-500 dark:text-stone-400">
                ({formatDurationMinutes(stats.total_minutes)} total)
              </span>
            </div>
          </div>
          <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-sage-100 text-sage-700 dark:bg-sage-800/70 dark:text-sage-300">
            <Clock className="h-4.5 w-4.5" />
          </span>
        </button>

        <button
          type="button"
          onClick={() => onNavigate("search", { query: "", needsReview: true })}
          className="flex items-center justify-between rounded-2xl border border-sand-200 bg-white px-4 py-3 text-left shadow-xs transition hover:border-sage-400 dark:border-obsidian-700 dark:bg-obsidian-900 dark:hover:border-sage-500/70"
        >
          <div>
            <div className="text-[11px] font-semibold uppercase tracking-wider text-stone-400">
              Needs Review (Learning)
            </div>
            <div className="mt-0.5 text-lg font-extrabold text-stone-900 dark:text-[#f3f1ec]">
              {stats.needs_review_concepts ?? 0} concepts
            </div>
          </div>
          <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-sand-100 text-sand-700 dark:bg-obsidian-800 dark:text-amber-300">
            <Layers className="h-4.5 w-4.5" />
          </span>
        </button>
      </div>

      <ActivityHeatmap
        today={today}
        anchorDate={recentDays[0]?.date}
        isOfflinePreview={!timeVerified}
        activityDays={activityDays}
        onSelectDate={(d) => onNavigate("daily", { date: d })}
      />

      <div className="rounded-2xl border border-sand-200 bg-white p-5 shadow-xs dark:border-obsidian-700 dark:bg-obsidian-900">
        <div className="mb-4 flex items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-stone-900 dark:text-[#f3f1ec]">
              Today&apos;s Learning{" "}
              <span className="font-mono text-xs text-stone-400">
                ({today || "date unverified offline"})
              </span>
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

        {!timeVerified ? (
          <div className="rounded-xl border border-dashed border-sand-300 bg-sand-50/60 p-6 text-center dark:border-obsidian-700 dark:bg-obsidian-850">
            <p className="text-sm text-stone-500 dark:text-stone-400">
              Offline mode — connect to verify today&apos;s external date and record today&apos;s learning.
            </p>
          </div>
        ) : todayOverview.logs.length > 0 || (todayOverview.standalone_concepts?.length ?? 0) > 0 ? (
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
            {todayOverview.standalone_concepts && todayOverview.standalone_concepts.length > 0 && (
              <div>
                {todayOverview.logs.length > 0 && (
                  <div className="mb-2 mt-1 text-[11px] font-semibold uppercase tracking-wider text-stone-400">
                    Concepts added directly today
                  </div>
                )}
                <StandaloneConceptsList
                  concepts={todayOverview.standalone_concepts}
                  onStudyConcept={(c) =>
                    onNavigate("study", {
                      studyKind: "concept",
                      studyId: c.id,
                      topicId: c.topic_id,
                      studyMode: c.note_file || c.study_markdown ? "read" : "edit",
                    })
                  }
                />
              </div>
            )}
          </div>
        ) : (
          <div className="rounded-xl border border-dashed border-sand-300 bg-sand-50/60 p-6 text-center dark:border-obsidian-700 dark:bg-obsidian-850">
            <p className="text-sm text-stone-500 dark:text-stone-400">
              Nothing logged yet for today ({today}). Capture your first insight!
            </p>
          </div>
        )}
      </div>

      {reviewConcepts.length > 0 && (
        <div className="rounded-2xl border border-sand-200 bg-white p-5 shadow-xs dark:border-obsidian-700 dark:bg-obsidian-900">
          <div className="mb-3 flex items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-stone-900 dark:text-[#f3f1ec]">
                Concepts Needing Review
              </h2>
              <p className="text-xs text-stone-500 dark:text-stone-400">
                Concepts currently marked as <span className="font-semibold">learning</span>.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate("search", { query: "", needsReview: true })}
              className="inline-flex items-center gap-1 text-xs font-semibold text-sage-700 hover:underline dark:text-sage-300"
            >
              View All <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
            {reviewConcepts.slice(0, 4).map((c) => (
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
                className="flex flex-col justify-between rounded-xl border border-sand-200 bg-sand-50/70 p-3 text-left transition hover:border-sage-400 hover:bg-sage-50/60 dark:border-obsidian-700 dark:bg-obsidian-800/80 dark:hover:border-sage-500/60"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className="truncate rounded-full px-2 py-0.5 text-[10px] font-semibold text-white"
                      style={{ backgroundColor: c.subject_color }}
                    >
                      {c.subject_name}
                    </span>
                    <MasteryBadge mastery={c.mastery} />
                  </div>
                  <div className="mt-2 line-clamp-1 text-sm font-bold text-stone-900 dark:text-[#f3f1ec]">
                    {c.title}
                  </div>
                  <div className="mt-0.5 truncate text-xs text-stone-500 dark:text-stone-400">
                    {c.topic_name}
                  </div>
                </div>
              </button>
            ))}
          </div>
        </div>
      )}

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
                    {formatActivitySummary(d)}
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
