import { CalendarDays, Menu, Plus, Search } from "lucide-react";

export interface TopbarProps {
  serverToday: string;
  onOpenMobileMenu: () => void;
  onOpenSearch: () => void;
  onGoToday: () => void;
  onNewTopic: () => void;
}

export default function Topbar({
  serverToday,
  onOpenMobileMenu,
  onOpenSearch,
  onGoToday,
  onNewTopic,
}: TopbarProps) {
  return (
    <header className="sticky top-0 z-20 flex h-15 items-center justify-between gap-3 border-b border-sand-200 bg-white/90 px-4 backdrop-blur-md dark:border-obsidian-700/80 dark:bg-obsidian-900/90 sm:px-6">
      <div className="flex flex-1 items-center gap-3">
        <button
          type="button"
          onClick={onOpenMobileMenu}
          className="rounded-lg p-1.5 text-stone-500 hover:bg-sand-100 dark:text-stone-300 dark:hover:bg-obsidian-800 lg:hidden"
          aria-label="Open menu"
        >
          <Menu className="h-5 w-5" />
        </button>

        <button
          type="button"
          onClick={onOpenSearch}
          className="flex h-9 w-full max-w-md items-center justify-between rounded-xl border border-sand-200 bg-sand-50 px-3 text-left text-xs text-stone-500 transition hover:border-sage-400 dark:border-obsidian-700 dark:bg-obsidian-800 dark:text-stone-400 dark:hover:border-sage-500/60 dark:hover:bg-obsidian-850"
        >
          <span className="flex items-center gap-2 truncate">
            <Search className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">Search topics by name, concepts, or logs...</span>
          </span>
          <kbd className="hidden rounded border border-sand-300 px-1.5 py-0.5 font-mono text-[10px] dark:border-obsidian-600 dark:text-stone-300 sm:inline">
            / or Ctrl+K
          </kbd>
        </button>
      </div>

      <div className="flex items-center gap-2">
        <button
          type="button"
          disabled={!serverToday}
          onClick={onGoToday}
          className="inline-flex items-center gap-1.5 rounded-xl border border-sand-200 bg-white px-3 py-1.5 text-xs font-semibold text-stone-700 hover:bg-sand-50 disabled:opacity-50 dark:border-obsidian-700 dark:bg-obsidian-800 dark:text-stone-200 dark:hover:bg-obsidian-700 dark:hover:border-obsidian-600"
        >
          <CalendarDays className="h-3.5 w-3.5 text-sage-600 dark:text-sage-400" />
          Today
        </button>
        <button
          type="button"
          onClick={onNewTopic}
          className="inline-flex items-center gap-1 rounded-xl border border-sand-200 bg-white px-3 py-1.5 text-xs font-semibold text-stone-700 hover:bg-sand-50 dark:border-obsidian-700 dark:bg-obsidian-800 dark:text-stone-200 dark:hover:bg-obsidian-700 dark:hover:border-obsidian-600"
        >
          <Plus className="h-3.5 w-3.5" />
          Topic
        </button>
      </div>
    </header>
  );
}
