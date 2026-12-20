import type { ActivityDay } from "../types";

export function formatDisplayDate(isoDate?: string | null): string {
  if (!isoDate || !/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return isoDate || "";
  const [y, m, d] = isoDate.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString(undefined, {
    weekday: "long",
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

export function shiftIsoDate(isoDate: string, deltaDays: number): string {
  const [y, m, d] = isoDate.split("-").map(Number);
  const dt = new Date(y, m - 1, d + deltaDays);
  const yy = dt.getFullYear();
  const mm = String(dt.getMonth() + 1).padStart(2, "0");
  const dd = String(dt.getDate()).padStart(2, "0");
  return `${yy}-${mm}-${dd}`;
}

export function formatActivitySummary(day: ActivityDay): string {
  const logs = day.log_count ?? 0;
  const standalone = day.standalone_concept_count ?? 0;
  const parts: string[] = [];
  if (logs > 0) parts.push(`${logs} ${logs === 1 ? "log" : "logs"}`);
  if (standalone > 0) parts.push(`${standalone} ${standalone === 1 ? "concept" : "concepts"}`);
  if (parts.length > 0) return parts.join(", ");
  return `${day.entry_count} ${day.entry_count === 1 ? "entry" : "entries"}`;
}

export type ParsedDurationResult =
  | { valid: true; value: number | null }
  | { valid: false; error: string };

/** Strictly validate optional whole-number minute durations without JS NaN/Infinity coercions. */
export function parseOptionalDurationMinutes(raw: string): ParsedDurationResult {
  const trimmed = String(raw ?? "").trim();
  if (!trimmed) {
    return { valid: true, value: null };
  }
  if (!/^\d+$/.test(trimmed)) {
    return {
      valid: false,
      error: "Duration must be a whole number of minutes (0 or greater).",
    };
  }
  const parsed = Number(trimmed);
  if (!Number.isSafeInteger(parsed) || parsed < 0) {
    return {
      valid: false,
      error: "Duration must be a valid non-negative integer.",
    };
  }
  return { valid: true, value: parsed };
}

/** Format total study minutes concisely as e.g. "0m", "45m", or "2h 15m". */
export function formatDurationMinutes(totalMinutes?: number | null): string {
  const mins = Math.max(0, Math.round(totalMinutes || 0));
  if (mins < 60) return `${mins}m`;
  const hours = Math.floor(mins / 60);
  const rem = mins % 60;
  return rem === 0 ? `${hours}h` : `${hours}h ${rem}m`;
}
