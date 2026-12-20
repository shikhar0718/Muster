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
