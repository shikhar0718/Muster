import React from "react";
import {
  BookOpen,
  CalendarDays,
  Download,
  FileDown,
  FolderKanban,
  LayoutDashboard,
  Moon,
  Plus,
  Search,
  Sparkles,
  Sun,
  X,
} from "lucide-react";

const NAV_ITEMS = [
  { id: "dashboard", label: "Dashboard", icon: LayoutDashboard },
  { id: "daily", label: "Daily Journal", icon: CalendarDays },
  { id: "subjects", label: "Subjects & Topics", icon: FolderKanban },
  { id: "search", label: "Search Topics", icon: Search },
];

export default function Sidebar({
  view,
  selectedSubjectId,
  selectedTopicId,
  subjects,
  allTopics,
  theme,
  mobileOpen,
  onCloseMobile,
  onNavigate,
  onOpenLogModal,
  onOpenSubjectModal,
  onExportMd,
  onExportJson,
  onToggleTheme,
}) {
  const activeTopicSubjectId = allTopics.find((t) => t.id === selectedTopicId)?.subject_id;

  return (
    <>
      {mobileOpen && (
        <div
          className="fixed inset-0 z-30 bg-slate-950/50 backdrop-blur-xs lg:hidden"
          onClick={onCloseMobile}
        />
      )}
      <aside
        className={`fixed inset-y-0 left-0 z-40 flex w-72 flex-col border-r border-slate-200 bg-white px-3.5 py-4 transition-transform duration-200 dark:border-slate-800 dark:bg-slate-900 lg:sticky lg:top-0 lg:h-screen lg:translate-x-0 ${
          mobileOpen ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        {/* Brand */}
        <div className="mb-4 flex items-center justify-between px-1">
          <button
            type="button"
            onClick={() => onNavigate("dashboard")}
            className="flex items-center gap-2.5 text-left"
          >
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-600 via-violet-600 to-sky-500 text-white shadow-sm">
              <BookOpen className="h-4.5 w-4.5" />
            </div>
            <div>
              <div className="text-sm font-bold tracking-tight text-slate-900 dark:text-white">
                Knowledge Base
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                Subjects · Topics · Daily Log
              </div>
            </div>
          </button>
          <button
            type="button"
            onClick={onCloseMobile}
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 lg:hidden"
            aria-label="Close navigation"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Primary CTA */}
        <button
          type="button"
          onClick={onOpenLogModal}
          className="mb-4 flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 px-3.5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:from-indigo-500 hover:to-violet-500 active:scale-[0.99]"
        >
          <Sparkles className="h-4 w-4" />
          Log Daily Learning
        </button>

        {/* Nav */}
        <nav className="space-y-1">
          {NAV_ITEMS.map(({ id, label, icon: Icon }) => {
            const isActive =
              view === id ||
              ((view === "subject" || view === "topic" || view === "study") && id === "subjects");
            return (
              <button
                key={id}
                type="button"
                onClick={() => onNavigate(id)}
                className={`flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-medium transition ${
                  isActive
                    ? "bg-indigo-50 text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300"
                    : "text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800/70 dark:hover:text-slate-100"
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span>{label}</span>
              </button>
            );
          })}
        </nav>

        {/* Subjects Tree */}
        <div className="mt-5 mb-1.5 flex items-center justify-between px-2">
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
            Subjects
          </span>
          <button
            type="button"
            onClick={onOpenSubjectModal}
            className="rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
            title="New Subject"
          >
            <Plus className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="flex-1 space-y-0.5 overflow-y-auto pr-0.5">
          {subjects.length === 0 ? (
            <p className="px-2 py-2 text-xs text-slate-400 dark:text-slate-500">No subjects yet</p>
          ) : (
            subjects.map((s) => {
              const isSubjActive =
                (view === "subject" && selectedSubjectId === s.id) ||
                ((view === "topic" || view === "study") && activeTopicSubjectId === s.id);
              return (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => onNavigate("subject", { subjectId: s.id })}
                  className={`flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-[13px] transition ${
                    isSubjActive
                      ? "bg-indigo-50/80 font-semibold text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300"
                      : "text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800/70"
                  }`}
                >
                  <span className="flex min-w-0 items-center gap-2">
                    <span
                      className="h-2.5 w-2.5 shrink-0 rounded-full"
                      style={{ backgroundColor: s.color }}
                    />
                    <span className="truncate">{s.name}</span>
                  </span>
                  <span className="ml-2 rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-500 dark:bg-slate-800 dark:text-slate-400">
                    {s.topic_count}
                  </span>
                </button>
              );
            })
          )}
        </div>

        {/* Footer Actions */}
        <div className="mt-3 flex items-center justify-between gap-1.5 border-t border-slate-200 pt-3 dark:border-slate-800">
          <button
            type="button"
            onClick={onExportMd}
            className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
            title="Export Markdown files to exports/"
          >
            <FileDown className="h-3.5 w-3.5" />
            Export MD
          </button>
          <button
            type="button"
            onClick={onExportJson}
            className="inline-flex items-center justify-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
            title="Download JSON backup"
          >
            <Download className="h-3.5 w-3.5" />
            JSON
          </button>
          <button
            type="button"
            onClick={onToggleTheme}
            className="inline-flex items-center justify-center rounded-lg border border-slate-200 bg-slate-50 p-1.5 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
            title="Toggle Light / Dark theme"
          >
            {theme === "dark" ? <Sun className="h-4 w-4 text-amber-400" /> : <Moon className="h-4 w-4" />}
          </button>
        </div>
      </aside>
    </>
  );
}
