import { useEffect, useMemo, useRef, useState } from "react";
import { CalendarDays } from "lucide-react";
import { api } from "../../lib/api";
import { formatDisplayDate } from "../../lib/date";
import type { ActivityDay, ShowToastFn, ThemeMode } from "../../types";
import JournalDateCalendar from "./JournalDateCalendar";

export interface JournalDateFieldProps {
  value: string;
  serverToday: string;
  themeMode: ThemeMode;
  onChange: (isoDate: string) => void;
  showToast?: ShowToastFn;
  ariaLabel?: string;
}

export default function JournalDateField({
  value,
  serverToday,
  themeMode,
  onChange,
  showToast,
  ariaLabel = "Select date",
}: JournalDateFieldProps) {
  const [open, setOpen] = useState(false);
  const [calendarMonth, setCalendarMonth] = useState(() =>
    (value || serverToday || "").slice(0, 7)
  );
  const [monthDays, setMonthDays] = useState<ActivityDay[]>([]);
  const [loadingMonth, setLoadingMonth] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const active = value || serverToday;
    if (active && /^\d{4}-\d{2}-\d{2}$/.test(active)) {
      setCalendarMonth(active.slice(0, 7));
    }
  }, [value, serverToday]);

  useEffect(() => {
    if (!open || !calendarMonth) return;
    let cancelled = false;
    (async () => {
      setLoadingMonth(true);
      try {
        const res = await api<{ days?: ActivityDay[] }>(
          `/api/daily/days?month=${encodeURIComponent(calendarMonth)}&limit=40`
        );
        if (!cancelled) setMonthDays(res.days || []);
      } catch {
        if (!cancelled) setMonthDays([]);
      } finally {
        if (!cancelled) setLoadingMonth(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [open, calendarMonth]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        setOpen(false);
      }
    };
    window.addEventListener("mousedown", onPointerDown);
    window.addEventListener("keydown", onKeyDown, true);
    return () => {
      window.removeEventListener("mousedown", onPointerDown);
      window.removeEventListener("keydown", onKeyDown, true);
    };
  }, [open]);

  const activeMap = useMemo(() => {
    const map: Record<string, ActivityDay> = {};
    for (const d of monthDays) {
      map[d.date] = d;
    }
    return map;
  }, [monthDays]);

  const formatted = value ? formatDisplayDate(value) : "";

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        aria-label={ariaLabel}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen((prev) => !prev)}
        className="flex w-full items-center justify-between gap-2 rounded-xl border border-sand-200 bg-sand-50 px-3 py-2 text-left text-sm text-stone-900 outline-none transition hover:border-sage-400 focus:border-sage-600 focus:ring-2 focus:ring-sage-600/20 dark:border-obsidian-700 dark:bg-obsidian-800 dark:text-[#f3f1ec] dark:hover:border-sage-500/60 dark:focus:border-sage-400"
      >
        <span className="flex min-w-0 items-center gap-2">
          <CalendarDays className="h-4 w-4 shrink-0 text-sage-600 dark:text-sage-400" />
          <span className="font-mono text-xs font-semibold">{value || "Select date"}</span>
          {formatted && (
            <span className="hidden truncate text-[11px] text-stone-500 dark:text-stone-400 sm:inline">
              {formatted.split(",").slice(0, 2).join(",")}
            </span>
          )}
        </span>
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Date picker calendar"
          className="absolute left-0 top-full z-30 mt-1.5 w-[min(308px,calc(100vw-4rem))] rounded-2xl border border-sand-200 bg-white p-2 shadow-xl dark:border-obsidian-700 dark:bg-obsidian-900"
        >
          <JournalDateCalendar
            value={value || serverToday}
            serverToday={serverToday}
            activeMap={activeMap}
            themeMode={themeMode}
            loading={loadingMonth}
            onSelectDate={(iso) => {
              onChange(iso);
              setOpen(false);
            }}
            onMonthChange={setCalendarMonth}
            onFutureBlocked={(attemptedIso) => {
              showToast?.(
                `Future dates cannot be selected (${attemptedIso}). Verified date is ${serverToday}.`,
                true
              );
            }}
          />
          {serverToday && (
            <div className="flex justify-end border-t border-sand-100 px-2 pt-2 dark:border-obsidian-800">
              <button
                type="button"
                onClick={() => {
                  onChange(serverToday);
                  setOpen(false);
                }}
                className="rounded-lg px-2.5 py-1 text-xs font-semibold text-sage-700 hover:bg-sage-50 dark:text-sage-300 dark:hover:bg-obsidian-800"
              >
                Use Today ({serverToday})
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
