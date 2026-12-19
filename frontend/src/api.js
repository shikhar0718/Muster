export const PALETTE = [
  "#4f46e5",
  "#0ea5e9",
  "#10b981",
  "#f59e0b",
  "#ec4899",
  "#8b5cf6",
  "#ef4444",
  "#14b8a6",
];

let apiBase = window.location.protocol === "file:" ? "http://127.0.0.1:8000" : "";

export function apiUrl(path) {
  if (/^https?:\/\//i.test(path)) return path;
  return `${apiBase}${path}`;
}

export async function api(path, options = {}) {
  const opts = { ...options };
  if (opts.body && typeof opts.body !== "string") {
    opts.headers = { "Content-Type": "application/json", ...(opts.headers || {}) };
    opts.body = JSON.stringify(opts.body);
  }
  let res = await fetch(apiUrl(path), opts);
  const ctype = res.headers.get("Content-Type") || "";
  if (
    !ctype.includes("application/json") &&
    apiBase === "" &&
    window.location.port !== "8000" &&
    window.location.port !== "5173"
  ) {
    apiBase = "http://127.0.0.1:8000";
    res = await fetch(apiUrl(path), opts);
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data;
}

export function formatDisplayDate(isoDate) {
  if (!isoDate || !/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return isoDate || "";
  const [y, m, d] = isoDate.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString(undefined, {
    weekday: "long",
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

export function safeUrl(url) {
  const trimmed = String(url || "").trim();
  if (!trimmed) return "";
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return "";
}

export async function copyText(text) {
  if (navigator.clipboard && navigator.clipboard.writeText) {
    await navigator.clipboard.writeText(text);
    return;
  }
  const ta = document.createElement("textarea");
  ta.value = text;
  document.body.appendChild(ta);
  ta.select();
  document.execCommand("copy");
  ta.remove();
}

export function defaultStudyTemplate(doc) {
  const title = doc?.title || "Study Note";
  const summaryLine = doc?.explanation || doc?.summary || "Summarize this concept in your own words.";
  return [
    `# ${title}`,
    "",
    "## Overview",
    summaryLine,
    "",
    "## How It Works",
    "- Core idea and algorithm steps",
    "- Important invariants & edge cases",
    "",
    "## Trade-offs & Comparison",
    "| Aspect | Pros | Cons |",
    "| --- | --- | --- |",
    "| Scalability | ... | ... |",
    "| Consistency / Latency | ... | ... |",
    "",
    "## Real-World Examples & Interview Notes",
    "- Where is this used in production systems?",
    "",
  ].join("\n");
}
