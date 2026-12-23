import {
  inspectMarkdownRenderSafety,
  stripInlineMarkdown,
  type MarkdownSafetyReport,
} from "../components/common/MarkdownRenderer";

export const ALLOWED_NOTE_UPLOAD_EXTENSIONS = [".md", ".txt"] as const;
export const MAX_NOTE_UPLOAD_BYTES = 5 * 1024 * 1024; // 5 MB

const WINDOWS_RESERVED_STEMS = new Set([
  "con",
  "prn",
  "aux",
  "nul",
  "com1",
  "com2",
  "com3",
  "com4",
  "com5",
  "com6",
  "com7",
  "com8",
  "com9",
  "lpt1",
  "lpt2",
  "lpt3",
  "lpt4",
  "lpt5",
  "lpt6",
  "lpt7",
  "lpt8",
  "lpt9",
]);

const DISALLOWED_MIME_PREFIXES = ["image/", "audio/", "video/"];
const DISALLOWED_EXACT_MIMES = new Set([
  "application/pdf",
  "application/zip",
  "application/x-zip-compressed",
  "application/gzip",
  "application/x-gzip",
  "application/x-tar",
  "application/x-rar-compressed",
  "application/x-7z-compressed",
  "application/x-msdownload",
  "application/x-executable",
  "application/msword",
  "application/json",
  "text/html",
  "application/xhtml+xml",
  "text/javascript",
  "application/javascript",
]);

export interface ValidatedNoteFile {
  originalFilename: string;
  extension: ".md" | ".txt";
  targetFilename: string;
  suggestedTopicName: string;
  content: string;
  sizeBytes: number;
  charCount: number;
  lineCount: number;
  wordCount: number;
  safety: MarkdownSafetyReport;
}

export type ValidatedNoteFileResult =
  | { ok: true; file: ValidatedNoteFile }
  | { ok: false; error: string };

export function formatBytesCompact(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(bytes < 10 * 1024 ? 1 : 0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function inspectNoteFilename(filename: string): string | null {
  const raw = String(filename || "").trim();
  if (!raw) {
    return "Selected file does not have a valid filename.";
  }
  if (/[\x00-\x1f]/.test(raw)) {
    return "Filename contains invalid control characters.";
  }
  if (raw.includes("/") || raw.includes("\\") || raw.includes("..") || raw.includes(":")) {
    return "Filename cannot contain path separators or traversal segments.";
  }
  if (/[<>\"|?*]/.test(raw)) {
    return 'Filename contains unsupported characters (< > " | ? *).';
  }

  const lastDot = raw.lastIndexOf(".");
  if (lastDot <= 0) {
    if (lastDot === 0) {
      return "File must have a valid name before its .md or .txt extension.";
    }
    return "Unsupported file type. Only .md or .txt files are allowed.";
  }

  const ext = raw.slice(lastDot).toLowerCase();
  const stem = raw.slice(0, lastDot).trim();
  if (!stem) {
    return "File must have a valid name before its .md or .txt extension.";
  }
  if (WINDOWS_RESERVED_STEMS.has(stem.toLowerCase())) {
    return `Filename "${raw}" uses a reserved system name.`;
  }
  if (ext !== ".md" && ext !== ".txt") {
    return `Unsupported file type "${ext}". Only .md or .txt files are allowed.`;
  }
  return null;
}

export function toTargetMarkdownFilename(filename: string): string {
  const clean = String(filename || "").trim();
  if (!clean) return "";
  if (clean.toLowerCase().endsWith(".txt")) {
    return `${clean.slice(0, -4)}.md`;
  }
  if (clean.toLowerCase().endsWith(".md")) {
    return clean;
  }
  return `${clean}.md`;
}

export function validateCustomNoteFilename(
  rawName: string
): { ok: true; normalized: string } | { ok: false; error: string } {
  const trimmed = String(rawName || "").trim();
  if (!trimmed) {
    return { ok: true, normalized: "" };
  }
  if (/[\x00-\x1f]/.test(trimmed)) {
    return { ok: false, error: "Destination filename contains invalid control characters." };
  }
  if (trimmed.includes("..") || trimmed.includes(":")) {
    return { ok: false, error: "Destination filename cannot contain '..' or ':'." };
  }
  if (/[<>\"|?*]/.test(trimmed)) {
    return {
      ok: false,
      error: 'Destination filename contains invalid characters (< > " | ? *).',
    };
  }
  const normalizedSlashes = trimmed.replace(/\\/g, "/").replace(/^\/+|\/+$/g, "");
  const segments = normalizedSlashes.split("/").filter(Boolean);
  if (segments.length === 0) {
    return { ok: false, error: "Destination filename cannot be empty." };
  }
  for (const seg of segments) {
    if (seg === "." || seg === "..") {
      return { ok: false, error: "Destination filename contains an invalid path segment." };
    }
  }

  const leaf = segments[segments.length - 1];
  const lastDot = leaf.lastIndexOf(".");
  if (lastDot === 0) {
    return { ok: false, error: "Destination filename needs a name before its extension." };
  }
  if (lastDot > 0) {
    const ext = leaf.slice(lastDot).toLowerCase();
    const stem = leaf.slice(0, lastDot).trim();
    if (!stem) {
      return { ok: false, error: "Destination filename needs a name before its extension." };
    }
    if (WINDOWS_RESERVED_STEMS.has(stem.toLowerCase())) {
      return { ok: false, error: `Filename "${leaf}" uses a reserved system name.` };
    }
    if (ext !== ".md" && ext !== ".txt") {
      return {
        ok: false,
        error: `Destination file extension must be .md or .txt (got "${ext}").`,
      };
    }
    segments[segments.length - 1] = `${stem}.md`;
    return { ok: true, normalized: segments.join("/") };
  }

  if (WINDOWS_RESERVED_STEMS.has(leaf.toLowerCase())) {
    return { ok: false, error: `Filename "${leaf}" uses a reserved system name.` };
  }
  segments[segments.length - 1] = `${leaf}.md`;
  return { ok: true, normalized: segments.join("/") };
}

export function inferTopicNameFromMarkdown(content: string, filename: string): string {
  const lines = String(content || "")
    .replace(/\r\n?/g, "\n")
    .split("\n");
  let inFence = false;
  const maxLines = Math.min(lines.length, 20);
  for (let i = 0; i < maxLines; i += 1) {
    const line = lines[i].trim();
    if (/^(`{3,}|~{3,})/.test(line)) {
      inFence = !inFence;
      continue;
    }
    if (inFence || !line) continue;
    const h1Match = line.match(/^#\s+(.+)$/);
    if (h1Match) {
      const cleaned = stripInlineMarkdown(h1Match[1]).trim();
      if (cleaned && cleaned.length <= 120) {
        return cleaned;
      }
    }
  }

  const base = String(filename || "").replace(/\.(md|txt)$/i, "");
  return base.replace(/[_-]+/g, " ").replace(/\s+/g, " ").trim();
}

function detectBinaryMagicSignature(bytes: Uint8Array): string | null {
  if (bytes.length >= 2) {
    if ((bytes[0] === 0xff && bytes[1] === 0xfe) || (bytes[0] === 0xfe && bytes[1] === 0xff)) {
      return "UTF-16 encoded files are not supported. Please save the file as UTF-8 .md or .txt.";
    }
    if (bytes[0] === 0x4d && bytes[1] === 0x5a) {
      return "Executable binary content detected — please upload a plain .md or .txt note.";
    }
  }
  if (bytes.length >= 4) {
    if (bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46) {
      return "PDF binary content detected inside file — only plain UTF-8 .md or .txt text is allowed.";
    }
    if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) {
      return "PNG image data detected — please upload a plain UTF-8 .md or .txt text file.";
    }
    if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
      return "JPEG image data detected — please upload a plain UTF-8 .md or .txt text file.";
    }
    if (bytes[0] === 0x50 && bytes[1] === 0x4b && (bytes[2] === 0x03 || bytes[2] === 0x05)) {
      return "ZIP/Office archive data detected — please upload a plain UTF-8 .md or .txt text file.";
    }
    if (bytes[0] === 0x7f && bytes[1] === 0x45 && bytes[2] === 0x4c && bytes[3] === 0x46) {
      return "Binary ELF executable detected — please upload a plain UTF-8 .md or .txt text file.";
    }
    if (bytes[0] === 0x47 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x38) {
      return "GIF image data detected — please upload a plain UTF-8 .md or .txt text file.";
    }
  }
  return null;
}

async function readFileAsBytes(file: File): Promise<Uint8Array> {
  if (typeof file.arrayBuffer === "function") {
    const buf = await file.arrayBuffer();
    return new Uint8Array(buf);
  }
  if (typeof FileReader !== "undefined") {
    return await new Promise<Uint8Array>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        if (reader.result instanceof ArrayBuffer) {
          resolve(new Uint8Array(reader.result));
        } else {
          reject(new Error("Could not read file bytes."));
        }
      };
      reader.onerror = () => reject(reader.error || new Error("Failed to read selected file."));
      reader.readAsArrayBuffer(file);
    });
  }
  const text = await file.text();
  return new TextEncoder().encode(text);
}

export async function validateAndReadNoteFile(file: File): Promise<ValidatedNoteFileResult> {
  if (!file || typeof file.name !== "string") {
    return { ok: false, error: "Please choose a valid .md or .txt file." };
  }

  const filenameError = inspectNoteFilename(file.name);
  if (filenameError) {
    return { ok: false, error: filenameError };
  }

  const mime = String(file.type || "").toLowerCase().trim();
  if (
    mime &&
    (DISALLOWED_MIME_PREFIXES.some((prefix) => mime.startsWith(prefix)) ||
      DISALLOWED_EXACT_MIMES.has(mime) ||
      mime.startsWith("application/vnd."))
  ) {
    return {
      ok: false,
      error: `Unsupported file MIME type "${mime}". Only plain .md or .txt files are allowed.`,
    };
  }

  if (file.size === 0) {
    return { ok: false, error: `File "${file.name}" is empty (0 bytes).` };
  }

  if (file.size > MAX_NOTE_UPLOAD_BYTES) {
    return {
      ok: false,
      error: `File "${file.name}" is ${formatBytesCompact(file.size)}, which exceeds the 5 MB limit.`,
    };
  }

  let bytes: Uint8Array;
  try {
    bytes = await readFileAsBytes(file);
  } catch {
    return { ok: false, error: `Unable to read "${file.name}". Please check file permissions.` };
  }

  if (bytes.byteLength === 0) {
    return { ok: false, error: `File "${file.name}" is empty (0 bytes).` };
  }

  const magicError = detectBinaryMagicSignature(bytes);
  if (magicError) {
    return { ok: false, error: magicError };
  }

  for (let i = 0; i < bytes.length; i += 1) {
    const b = bytes[i];
    if (b === 0x00) {
      return {
        ok: false,
        error: `File "${file.name}" contains binary null bytes — only plain UTF-8 .md or .txt notes are allowed.`,
      };
    }
    if (b < 0x20 && b !== 0x09 && b !== 0x0a && b !== 0x0d && b !== 0x0c) {
      return {
        ok: false,
        error: `File "${file.name}" appears to contain binary or unsupported control bytes.`,
      };
    }
  }

  let decoded: string;
  try {
    const decoder = new TextDecoder("utf-8", { fatal: true });
    decoded = decoder.decode(bytes);
  } catch {
    return {
      ok: false,
      error: `File "${file.name}" is not valid UTF-8 encoded text.`,
    };
  }

  if (decoded.startsWith("\uFEFF")) {
    decoded = decoded.slice(1);
  }
  const normalizedContent = decoded.replace(/\r\n?/g, "\n");
  if (!normalizedContent.trim()) {
    return { ok: false, error: `File "${file.name}" only contains blank lines/whitespace.` };
  }

  const trimmedName = file.name.trim();
  const ext = trimmedName.toLowerCase().endsWith(".txt") ? ".txt" : ".md";
  const lineCount = normalizedContent.split("\n").length;
  const wordCount = normalizedContent.trim().split(/\s+/).filter(Boolean).length;
  const safety = inspectMarkdownRenderSafety(normalizedContent);

  return {
    ok: true,
    file: {
      originalFilename: trimmedName,
      extension: ext,
      targetFilename: toTargetMarkdownFilename(trimmedName),
      suggestedTopicName: inferTopicNameFromMarkdown(normalizedContent, trimmedName),
      content: normalizedContent,
      sizeBytes: bytes.byteLength,
      charCount: normalizedContent.length,
      lineCount,
      wordCount,
      safety,
    },
  };
}
