import {
  BookOpen,
  CalendarDays,
  Download,
  FileDown,
  FolderKanban,
  FolderSync,
  LayoutDashboard,
  Moon,
  Plus,
  Search,
  Sun,
  Upload,
  X,
  type LucideIcon,
} from "lucide-react";
import type { NavigateFn, Subject, ThemeMode, Topic, ViewName } from "../../types";

interface NavItem {
  id: ViewName;
  label: string;
  icon: LucideIcon;
}

const NAV_ITEMS: NavItem[] = [
  { id: "dashboard", label: "Dashboard", icon: LayoutDashboard },
  { id: "daily", label: "Daily Journal", icon: CalendarDays },
  { id: "subjects", label: "Subjects & Topics", icon: FolderKanban },
  { id: "search", label: "Search Topics", icon: Search },
];

export interface SidebarProps {
  view: ViewName;
  selectedSubjectId: number | null;
  selectedTopicId: number | null;
  subjects: Subject[];
  allTopics: Topic[];
  theme: ThemeMode;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  onNavigate: NavigateFn;
  onOpenLogModal: () => void;
  onOpenSubjectModal: () => void;
  onExportMd: () => void;
  onExportJson: () => void;
  onImportJsonFile: (file: File) => void;
  onScanMarkdown: () => void;
  onToggleTheme: () => void;
}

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
  onImportJsonFile,
  onScanMarkdown,
  onToggleTheme,
}: SidebarProps) {
  const activeTopicSubjectId = allTopics.find((t) => t.id === selectedTopicId)?.subject_id;

  return (
    <>
      {mobileOpen && (
        <div
          className="fixed inset-0 z-30 bg-stone-950/45 backdrop-blur-xs lg:hidden"
          onClick={onCloseMobile}
        />
      )}
      <aside
        className={`fixed inset-y-0 left-0 z-40 flex w-72 flex-col border-r border-sand-200 bg-[#fcfbf8] px-3.5 py-4 transition-transform duration-200 dark:border-obsidian-700/80 dark:bg-obsidian-900 lg:sticky lg:top-0 lg:h-screen lg:translate-x-0 ${
          mobileOpen ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        <div className="mb-4 flex items-center justify-between px-1">
          <button
            type="button"
            onClick={() => onNavigate("dashboard")}
            className="flex items-center gap-2.5 text-left"
          >
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-sage-600 text-sand-50 shadow-xs ring-1 ring-sage-700/15 dark:ring-sage-400/20">
              <BookOpen className="h-4.5 w-4.5" />
            </div>
            <div>
              <div className="text-sm font-bold tracking-tight text-stone-900 dark:text-[#f3f1ec]">
                Muster
              </div>
              <div className="text-[11px] text-stone-500 dark:text-stone-400">
                Subjects · Topics · Daily Log
              </div>
            </div>
          </button>
          <button
            type="button"
            onClick={onCloseMobile}
            className="rounded-lg p-1.5 text-stone-500 hover:bg-sand-100 dark:text-stone-300 dark:hover:bg-obsidian-800 lg:hidden"
            aria-label="Close navigation"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <button
          type="button"
          onClick={onOpenLogModal}
          className="mb-4 flex w-full items-center justify-center gap-2 rounded-xl bg-sage-600 px-3.5 py-2.5 text-sm font-semibold text-white shadow-xs transition hover:bg-sage-700 dark:bg-sage-600 dark:hover:bg-sage-500 active:scale-[0.99]"
        >
          <Plus className="h-4 w-4" />
          Log Daily Learning
        </button>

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
                    ? "bg-sage-100 text-sage-800 dark:bg-sage-500/18 dark:text-sage-200 dark:ring-1 dark:ring-sage-400/20"
                    : "text-stone-600 hover:bg-sand-100 hover:text-stone-900 dark:text-stone-400 dark:hover:bg-obsidian-800 dark:hover:text-stone-100"
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span>{label}</span>
              </button>
            );
          })}
        </nav>

        <div className="mt-5 mb-1.5 flex items-center justify-between px-2">
          <span className="text-[11px] font-bold uppercase tracking-wider text-stone-400 dark:text-stone-500">
            Subjects
          </span>
          <button
            type="button"
            onClick={onOpenSubjectModal}
            className="rounded-md p-1 text-stone-400 hover:bg-sand-100 hover:text-stone-700 dark:hover:bg-obsidian-800 dark:hover:text-stone-200"
            title="New Subject"
          >
            <Plus className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="flex-1 space-y-0.5 overflow-y-auto pr-0.5">
          {subjects.length === 0 ? (
            <p className="px-2 py-2 text-xs text-stone-400 dark:text-stone-500">No subjects yet</p>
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
                      ? "bg-sage-100/90 font-semibold text-sage-800 dark:bg-sage-500/18 dark:text-sage-200"
                      : "text-stone-700 hover:bg-sand-100 dark:text-stone-300 dark:hover:bg-obsidian-800"
                  }`}
                >
                  <span className="flex min-w-0 items-center gap-2">
                    <span
                      className="h-2.5 w-2.5 shrink-0 rounded-full"
                      style={{ backgroundColor: s.color }}
                    />
                    <span className="truncate">{s.name}</span>
                  </span>
                  <span className="ml-2 rounded-full bg-sand-100 px-2 py-0.5 text-[11px] font-medium text-stone-600 dark:bg-obsidian-800 dark:text-stone-300">
                    {s.topic_count}
                  </span>
                </button>
              );
            })
          )}
        </div>

        <div className="mt-3 space-y-1.5 border-t border-sand-200 pt-3 dark:border-obsidian-700/80">
          <div className="flex items-center justify-between gap-1.5">
            <button
              type="button"
              onClick={onExportMd}
              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-sand-200 bg-sand-50 px-2.5 py-1.5 text-xs font-medium text-stone-700 hover:bg-sand-100 dark:border-obsidian-700 dark:bg-obsidian-800 dark:text-stone-200 dark:hover:bg-obsidian-700"
              title="Export Markdown files to exports/"
            >
              <FileDown className="h-3.5 w-3.5" />
              Export MD
            </button>
            <button
              type="button"
              onClick={onExportJson}
              className="inline-flex items-center justify-center gap-1 rounded-lg border border-sand-200 bg-sand-50 px-2.5 py-1.5 text-xs font-medium text-stone-700 hover:bg-sand-100 dark:border-obsidian-700 dark:bg-obsidian-800 dark:text-stone-200 dark:hover:bg-obsidian-700"
              title="Download JSON backup"
            >
              <Download className="h-3.5 w-3.5" />
              JSON
            </button>
            <button
              type="button"
              onClick={onToggleTheme}
              aria-label="Toggle Light or Dark theme"
              className="inline-flex items-center justify-center rounded-lg border border-sand-200 bg-sand-50 p-1.5 text-stone-700 hover:bg-sand-100 dark:border-obsidian-700 dark:bg-obsidian-800 dark:text-stone-200 dark:hover:bg-obsidian-700"
              title="Toggle Light / Dark theme"
            >
              {theme === "dark" ? <Sun className="h-4 w-4 text-amber-400" /> : <Moon className="h-4 w-4" />}
            </button>
          </div>

          <div className="flex items-center justify-between gap-1.5">
            <button
              type="button"
              onClick={onScanMarkdown}
              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-sand-200 bg-white px-2.5 py-1.5 text-xs font-medium text-stone-700 hover:bg-sand-50 dark:border-obsidian-700 dark:bg-obsidian-850 dark:text-stone-200 dark:hover:bg-obsidian-800"
              title="Scan notes/ folder and import .md study files"
            >
              <FolderSync className="h-3.5 w-3.5 text-sage-600 dark:text-sage-400" />
              Import .md
            </button>
            <label
              className="inline-flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-sand-200 bg-white px-2.5 py-1.5 text-xs font-medium text-stone-700 hover:bg-sand-50 dark:border-obsidian-700 dark:bg-obsidian-850 dark:text-stone-200 dark:hover:bg-obsidian-800"
              title="Restore or merge a JSON backup file"
            >
              <Upload className="h-3.5 w-3.5 text-sage-600 dark:text-sage-400" />
              Restore JSON
              <input
                type="file"
                accept=".json,application/json"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) onImportJsonFile(f);
                  e.target.value = "";
                }}
              />
            </label>
          </div>
        </div>
      </aside>
    </>
  );
}
