import type { HighlightColor, HighlightTargetType, NoteHighlight } from "../types";

export const PALETTE: readonly string[] = [
  "#2f6b5d",
  "#5a8f82",
  "#c89b54",
  "#9c7a54",
  "#4b7888",
  "#6e8b63",
  "#b87a56",
  "#657772",
];

let apiBase = window.location.protocol === "file:" ? "http://127.0.0.1:8000" : "";

export interface ApiRequestOptions extends Omit<RequestInit, "body"> {
  body?: unknown;
}

export function apiUrl(path: string): string {
  if (/^https?:\/\//i.test(path)) return path;
  return `${apiBase}${path}`;
}

export interface ApiErrorPayload {
  error?: string;
  code?: string;
  conflicting_filename?: string;
  suggested_filename?: string;
  existing_path?: string;
}

export interface FilenameConflictInfo {
  message: string;
  conflictingFilename: string;
  suggestedFilename: string;
  existingPath: string;
}

export class ApiError extends Error {
  status: number;
  code?: string;
  conflictingFilename?: string;
  suggestedFilename?: string;
  existingPath?: string;

  constructor(status: number, payload: ApiErrorPayload, fallbackMessage: string) {
    super(payload.error || fallbackMessage);
    this.name = "ApiError";
    this.status = status;
    this.code = payload.code;
    this.conflictingFilename = payload.conflicting_filename;
    this.suggestedFilename = payload.suggested_filename;
    this.existingPath = payload.existing_path;
  }
}

export function asFilenameConflict(err: unknown): FilenameConflictInfo | null {
  if (err instanceof ApiError && err.code === "FILENAME_CONFLICT") {
    return {
      message: err.message,
      conflictingFilename: err.conflictingFilename || "",
      suggestedFilename: err.suggestedFilename || "",
      existingPath: err.existingPath || "",
    };
  }
  return null;
}

export function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

export async function api<T = unknown>(path: string, options: ApiRequestOptions = {}): Promise<T> {
  const { body, headers, ...rest } = options;
  const opts: RequestInit = { ...rest, headers };
  if (body !== undefined) {
    if (typeof body === "string") {
      opts.body = body;
    } else {
      opts.headers = { "Content-Type": "application/json", ...(headers || {}) };
      opts.body = JSON.stringify(body);
    }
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
  const data = (await res.json().catch(() => ({}))) as T & ApiErrorPayload;
  if (!res.ok) {
    throw new ApiError(res.status, data, `Request failed (${res.status})`);
  }
  return data;
}

export function safeUrl(url?: string | null): string {
  const trimmed = String(url || "").trim();
  if (!trimmed) return "";
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  if (/^\/api\/notes\/assets\/[^\s?#]+(?:\?[^\s#]*)?$/i.test(trimmed)) return trimmed;
  return "";
}

export interface UploadedNoteAsset {
  asset_path: string;
  filename: string;
  size: number;
  url: string;
  markdown: string;
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(reader.error || new Error("Failed to read image file."));
    reader.readAsDataURL(file);
  });
}

export async function uploadNoteAsset(
  file: File,
  subfolder = ""
): Promise<UploadedNoteAsset> {
  const dataUrl = await readFileAsDataUrl(file);
  return api<UploadedNoteAsset>("/api/notes/assets", {
    method: "POST",
    body: {
      filename: file.name || "pasted-image.png",
      data_base64: dataUrl,
      subfolder,
    },
  });
}

export async function copyText(text: string): Promise<void> {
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

export interface HighlightDraftPayload {
  quote_text: string;
  prefix_context?: string;
  suffix_context?: string;
  start_offset?: number;
  end_offset?: number;
  color?: HighlightColor;
  note?: string;
}

export async function createNoteHighlight(
  targetType: HighlightTargetType,
  targetId: number,
  payload: HighlightDraftPayload
): Promise<NoteHighlight> {
  const segment = targetType === "topic" ? "topics" : "concepts";
  return api<NoteHighlight>(`/api/${segment}/${targetId}/highlights`, {
    method: "POST",
    body: payload,
  });
}

export async function updateNoteHighlight(
  highlightId: number,
  payload: { color?: HighlightColor; note?: string; start_offset?: number; end_offset?: number }
): Promise<NoteHighlight> {
  return api<NoteHighlight>(`/api/highlights/${highlightId}`, {
    method: "PATCH",
    body: payload,
  });
}

export async function deleteNoteHighlight(highlightId: number): Promise<void> {
  await api(`/api/highlights/${highlightId}`, { method: "DELETE" });
}

export interface StudyTemplateDoc {
  title?: string;
  explanation?: string;
  summary?: string;
}

export function defaultStudyTemplate(doc?: StudyTemplateDoc | null): string {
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
