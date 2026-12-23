import {
  isValidElement,
  memo,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
  type ReactNode,
  type RefObject,
} from "react";
import ReactMarkdown from "react-markdown";
import rehypeHighlight from "rehype-highlight";
import rehypeKatex from "rehype-katex";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import { AlertTriangle, Check, Copy } from "lucide-react";
import { apiUrl, copyText, safeUrl, type HighlightDraftPayload } from "../../lib/api";
import {
  applyHighlightsToContainer,
  captureSelectionHighlight,
  clearHighlightsFromContainer,
  setActiveHighlightMarks,
} from "../../lib/highlights";
import HighlightPopover, {
  type HighlightPopoverState,
  type PopoverAnchorPosition,
} from "./HighlightPopover";
import MermaidBlock from "./MermaidBlock";
import type { HighlightColor, NoteHighlight, ShowToastFn } from "../../types";

export const MAX_RICH_RENDER_CHARS = 150_000;
export const MAX_SAFE_LINE_CHARS = 8_000;
const SAFE_PLAIN_PREVIEW_CHARS = 60_000;

export interface MarkdownSafetyReport {
  unsafe: boolean;
  reason: "length" | "long_line" | null;
  totalChars: number;
  maxLineChars: number;
}

/** Detect oversized notes or huge single-line blobs that can stall Markdown/GFM/math parsers. */
export function inspectMarkdownRenderSafety(raw?: string | null): MarkdownSafetyReport {
  const text = String(raw || "");
  const totalChars = text.length;
  if (totalChars === 0) {
    return { unsafe: false, reason: null, totalChars: 0, maxLineChars: 0 };
  }
  let maxLineChars = 0;
  let start = 0;
  while (start < totalChars) {
    const nl = text.indexOf("\n", start);
    const end = nl === -1 ? totalChars : nl;
    const lineLen = end - start;
    if (lineLen > maxLineChars) maxLineChars = lineLen;
    if (lineLen > MAX_SAFE_LINE_CHARS) {
      return { unsafe: true, reason: "long_line", totalChars, maxLineChars };
    }
    start = end + 1;
  }
  if (totalChars > MAX_RICH_RENDER_CHARS) {
    return { unsafe: true, reason: "length", totalChars, maxLineChars };
  }
  return { unsafe: false, reason: null, totalChars, maxLineChars };
}

export interface MarkdownHeading {
  level: number;
  text: string;
  id: string;
}

function extractNodeText(node: ReactNode): string {
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(extractNodeText).join("");
  if (isValidElement<{ className?: string; children?: ReactNode }>(node)) {
    const cls = String(node.props.className || "");
    // Avoid duplicating heading text across KaTeX's hidden MathML and visible HTML layers.
    if (/\bkatex-mathml\b/.test(cls)) return "";
    return extractNodeText(node.props.children);
  }
  return "";
}

interface HighlightSegment {
  highlighted: boolean;
  text: string;
}

/** Linear-time parser for portable `==highlighted phrase==` syntax, ignoring `===` dividers and `a == b`. */
export function splitInlineHighlightSegments(input: string): HighlightSegment[] {
  const value = String(input || "");
  if (!value.includes("==")) {
    return value ? [{ highlighted: false, text: value }] : [];
  }

  const out: HighlightSegment[] = [];
  let cursor = 0;
  let searchPos = 0;

  while (searchPos < value.length) {
    const openIdx = value.indexOf("==", searchPos);
    if (openIdx === -1) break;

    if ((openIdx > 0 && value[openIdx - 1] === "=") || value[openIdx + 2] === "=") {
      let skipEnd = openIdx + 2;
      while (skipEnd < value.length && value[skipEnd] === "=") skipEnd += 1;
      searchPos = skipEnd;
      continue;
    }

    const innerStart = openIdx + 2;
    if (innerStart >= value.length || /\s/.test(value[innerStart])) {
      searchPos = innerStart;
      continue;
    }

    let closeSearch = innerStart + 1;
    let matchedClose = -1;
    while (closeSearch < value.length) {
      const candidate = value.indexOf("==", closeSearch);
      if (candidate === -1) break;
      if (value[candidate + 2] === "=") {
        let skipEnd = candidate + 2;
        while (skipEnd < value.length && value[skipEnd] === "=") skipEnd += 1;
        closeSearch = skipEnd;
        continue;
      }
      if (candidate > innerStart && !/\s/.test(value[candidate - 1])) {
        matchedClose = candidate;
        break;
      }
      closeSearch = candidate + 2;
    }

    if (matchedClose === -1) {
      searchPos = innerStart;
      continue;
    }

    if (openIdx > cursor) {
      out.push({ highlighted: false, text: value.slice(cursor, openIdx) });
    }
    out.push({ highlighted: true, text: value.slice(innerStart, matchedClose) });
    cursor = matchedClose + 2;
    searchPos = cursor;
  }

  if (cursor < value.length) {
    out.push({ highlighted: false, text: value.slice(cursor) });
  }
  return out;
}

/** Strip inline Markdown/LaTeX delimiters into clean plain text for table-of-contents labels. */
export function stripInlineMarkdown(raw: string): string {
  let out = String(raw || "").trim();
  out = out.replace(/\s+#+\s*$/, "");
  out = out.replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1");
  out = out.replace(/\[([^\]]+)\]\([^)]*\)/g, "$1");
  out = out.replace(/\[([^\]]+)\]\[[^\]]*\]/g, "$1");
  out = out.replace(/`([^`]*)`/g, "$1");
  out = out.replace(/\$\$([^$]+)\$\$/g, "$1");
  out = out.replace(/\$([^$]+)\$/g, "$1");
  out = splitInlineHighlightSegments(out)
    .map((seg) => seg.text)
    .join("");
  out = out.replace(/(\*\*\*|___)(.+?)\1/g, "$2");
  out = out.replace(/(\*\*|__|~~)(.+?)\1/g, "$2");
  out = out.replace(/(^|[^\w])(\*|_)(?!\s)([^*_]+?)(?<!\s)\2(?=$|[^\w])/g, "$1$3");
  out = out.replace(/\\([\\`*_{}[\]()#+\-.!|])/g, "$1");
  return out.replace(/\s+/g, " ").trim();
}

export function headingSlug(text: string, index: number): string {
  const base = String(text || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  return `sec-${index}-${base || "section"}`;
}

export function extractMarkdownHeadings(raw?: string | null): MarkdownHeading[] {
  if (!raw || inspectMarkdownRenderSafety(raw).unsafe) return [];
  const lines = String(raw).replace(/\r\n/g, "\n").split("\n");
  const headings: MarkdownHeading[] = [];
  let inFence = false;
  let fenceChar = "";
  let idx = 0;

  for (const line of lines) {
    const trimmed = line.trim();
    const fenceMatch = trimmed.match(/^(`{3,}|~{3,})/);
    if (fenceMatch) {
      const marker = fenceMatch[1][0];
      if (!inFence) {
        inFence = true;
        fenceChar = marker;
        continue;
      }
      if (fenceChar === marker) {
        inFence = false;
        fenceChar = "";
        continue;
      }
    }
    if (inFence || trimmed.length > 1000) continue;

    const m = trimmed.match(/^(#{1,3})\s+(.+)$/);
    if (m) {
      const plain = stripInlineMarkdown(m[2]);
      if (!plain) continue;
      idx += 1;
      headings.push({
        level: m[1].length,
        text: plain,
        id: headingSlug(plain, idx),
      });
    }
  }
  return headings;
}

interface HastNode {
  type?: string;
  tagName?: string;
  value?: string;
  properties?: Record<string, unknown>;
  children?: HastNode[];
}

function hastPlainText(node: HastNode): string {
  if (node.type === "text") return String(node.value || "");
  if (Array.isArray(node.children)) {
    return node.children.map(hastPlainText).join("");
  }
  return "";
}

/** Rehype plugin converting portable `==text==` prose markers to `<mark class="kb-md-mark">` safely. */
function rehypeInlineHighlightSyntax() {
  return (tree: HastNode) => {
    const transformChildren = (parent: HastNode) => {
      if (!Array.isArray(parent.children)) return;
      const tag = parent.tagName || "";
      if (parent.type === "element" && (tag === "code" || tag === "pre" || tag === "script" || tag === "style")) {
        return;
      }

      const nextChildren: HastNode[] = [];
      let changed = false;

      for (const child of parent.children) {
        if (child.type === "text" && child.value && child.value.includes("==")) {
          const segments = splitInlineHighlightSegments(child.value);
          if (segments.some((s) => s.highlighted)) {
            changed = true;
            for (const seg of segments) {
              if (!seg.text) continue;
              if (seg.highlighted) {
                nextChildren.push({
                  type: "element",
                  tagName: "mark",
                  properties: { className: ["kb-md-mark"] },
                  children: [{ type: "text", value: seg.text }],
                });
              } else {
                nextChildren.push({ type: "text", value: seg.text });
              }
            }
            continue;
          }
        }
        transformChildren(child);
        nextChildren.push(child);
      }

      if (changed) {
        parent.children = nextChildren;
      }
    };

    transformChildren(tree);
  };
}

/** Unified rehype plugin stamping deterministic sec-<n>-<slug> IDs on h1-h3 before KaTeX runs. */
function rehypeHeadingIds() {
  return (tree: HastNode) => {
    let idx = 0;
    const visit = (node: HastNode) => {
      if (
        node.type === "element" &&
        (node.tagName === "h1" || node.tagName === "h2" || node.tagName === "h3")
      ) {
        if (node.properties?.id !== "footnote-label") {
          const plain = hastPlainText(node).replace(/\s+/g, " ").trim();
          if (plain) {
            idx += 1;
            node.properties = {
              ...(node.properties || {}),
              id: headingSlug(plain, idx),
            };
          }
        }
      }
      if (Array.isArray(node.children)) {
        for (const child of node.children) visit(child);
      }
    };
    visit(tree);
  };
}

function CodeBlock({ children }: { children?: ReactNode }) {
  const [copied, setCopied] = useState(false);

  const codeClassName = isValidElement<{ className?: string }>(children)
    ? String(children.props.className || "")
    : "";
  const langMatch = codeClassName.match(/\blanguage-([a-z0-9_+-]+)/i);
  const language = langMatch ? langMatch[1].toLowerCase() : "";

  if (language === "mermaid") {
    return <MermaidBlock chart={extractNodeText(children)} />;
  }

  const handleCopy = async () => {
    try {
      await copyText(extractNodeText(children));
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore clipboard restrictions
    }
  };

  return (
    <div className="group relative my-3">
      {language && (
        <span
          data-highlight-ignore="true"
          className="pointer-events-none select-none absolute left-3 top-2 text-[10px] font-semibold uppercase tracking-wider text-sage-300/75"
        >
          {language}
        </span>
      )}
      <button
        type="button"
        data-highlight-ignore="true"
        aria-label="Copy code block"
        onClick={handleCopy}
        className="select-none absolute right-2.5 top-2.5 inline-flex items-center gap-1 rounded-md border border-sage-700 bg-sage-900/90 px-2 py-1 text-[11px] font-medium text-sand-100 opacity-0 transition group-hover:opacity-100 focus:opacity-100 hover:bg-sage-800 dark:border-obsidian-700 dark:bg-obsidian-800/95 dark:hover:bg-obsidian-700"
      >
        {copied ? <Check className="h-3 w-3 text-sage-300" /> : <Copy className="h-3 w-3" />}
        {copied ? "Copied" : "Copy"}
      </button>
      <pre className={language ? "pt-8!" : undefined}>{children}</pre>
    </div>
  );
}

function stableContentKey(text: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) {
    const code = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ code, 0x01000193);
    h2 = Math.imul(h2 ^ (code + i), 0x85ebca6b);
  }
  return `${text.length}:${h1 >>> 0}:${h2 >>> 0}`;
}

function computePopoverPosition(rect: DOMRect): PopoverAnchorPosition {
  const placeBelow = rect.top < 110;
  return {
    left: rect.left + rect.width / 2,
    top: placeBelow ? rect.bottom : rect.top,
    placeBelow,
  };
}

const MemoizedMarkdownBody = memo(function MemoizedMarkdownBody({ content }: { content: string }) {
  return (
    <ReactMarkdown
      remarkPlugins={[remarkGfm, remarkMath]}
      rehypePlugins={[
        rehypeInlineHighlightSyntax,
        rehypeHeadingIds,
        [rehypeKatex, { throwOnError: false, strict: false, maxSize: 200, maxExpand: 200 }],
        [rehypeHighlight, { plainText: ["mermaid"] }],
      ]}
      components={{
        pre: ({ children }) => <CodeBlock>{children}</CodeBlock>,
        img: ({ src, alt }) => {
          const clean = safeUrl(src);
          if (!clean) return null;
          return (
            <img
              src={apiUrl(clean)}
              alt={alt || ""}
              loading="lazy"
              className="my-3 max-h-[480px] rounded-xl border border-sand-200 object-contain shadow-xs dark:border-obsidian-700"
            />
          );
        },
        a: ({ href, children }) => {
          const clean = safeUrl(href);
          if (!clean) return <span>{children}</span>;
          return (
            <a
              href={clean.startsWith("/api/") ? apiUrl(clean) : clean}
              target="_blank"
              rel="noopener noreferrer"
              className="text-sage-700 underline-offset-2 hover:text-sage-600 dark:text-sage-300"
            >
              {children}
            </a>
          );
        },
      }}
    >
      {content}
    </ReactMarkdown>
  );
});

export interface MarkdownRendererProps {
  content?: string | null;
  prose?: boolean;
  className?: string;
  highlights?: NoteHighlight[];
  activeHighlightId?: number | null;
  interactiveHighlights?: boolean;
  onCreateHighlight?: (draft: HighlightDraftPayload) => Promise<NoteHighlight | void>;
  onUpdateHighlight?: (
    id: number,
    patch: { color?: HighlightColor; note?: string }
  ) => Promise<NoteHighlight | void>;
  onDeleteHighlight?: (id: number) => Promise<void>;
  onSelectHighlight?: (highlight: NoteHighlight | null) => void;
  onUnmatchedHighlightsChange?: (unmatchedIds: number[]) => void;
  showToast?: ShowToastFn;
  contentContainerRef?: RefObject<HTMLDivElement | null>;
}

export default function MarkdownRenderer({
  content,
  prose = false,
  className = "",
  highlights = [],
  activeHighlightId = null,
  interactiveHighlights = false,
  onCreateHighlight,
  onUpdateHighlight,
  onDeleteHighlight,
  onSelectHighlight,
  onUnmatchedHighlightsChange,
  showToast,
  contentContainerRef,
}: MarkdownRendererProps) {
  const rawContent = content || "";
  const text = rawContent.trim();
  const [showFullRaw, setShowFullRaw] = useState(false);
  const [popover, setPopover] = useState<HighlightPopoverState | null>(null);
  const [pendingDraft, setPendingDraft] = useState<HighlightDraftPayload | null>(null);
  const [mutatingHighlight, setMutatingHighlight] = useState(false);

  const innerBodyRef = useRef<HTMLDivElement | null>(null);
  const prevUnmatchedSigRef = useRef<string>("");

  const assignContainerRef = useCallback(
    (node: HTMLDivElement | null) => {
      innerBodyRef.current = node;
      if (contentContainerRef) {
        contentContainerRef.current = node;
      }
    },
    [contentContainerRef]
  );

  const safety = useMemo(() => inspectMarkdownRenderSafety(text), [text]);
  const contentKey = useMemo(() => stableContentKey(rawContent), [rawContent]);

  useEffect(() => {
    setShowFullRaw(false);
    setPopover(null);
    setPendingDraft(null);
  }, [contentKey]);

  useLayoutEffect(() => {
    const el = innerBodyRef.current;
    if (!el || !text || safety.unsafe) {
      if (prevUnmatchedSigRef.current !== "") {
        prevUnmatchedSigRef.current = "";
        onUnmatchedHighlightsChange?.([]);
      }
      return;
    }

    const unmatched = applyHighlightsToContainer(el, highlights, activeHighlightId);
    const sig = unmatched.join(",");
    if (sig !== prevUnmatchedSigRef.current) {
      prevUnmatchedSigRef.current = sig;
      onUnmatchedHighlightsChange?.(unmatched);
    }

    return () => {
      clearHighlightsFromContainer(el);
    };
    // activeHighlightId updates are synced separately below without re-splitting Text nodes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [contentKey, prose, safety.unsafe, text, highlights, onUnmatchedHighlightsChange]);

  useLayoutEffect(() => {
    const el = innerBodyRef.current;
    if (!el || safety.unsafe) return;
    setActiveHighlightMarks(el, activeHighlightId);
  }, [activeHighlightId, highlights, safety.unsafe]);

  useEffect(() => {
    if (popover?.kind !== "edit") return;
    const updated = highlights.find((h) => h.id === popover.highlight.id);
    if (!updated) {
      setPopover(null);
    } else if (updated !== popover.highlight) {
      setPopover((prev) =>
        prev && prev.kind === "edit" ? { ...prev, highlight: updated } : prev
      );
    }
  }, [highlights, popover]);

  const inspectCurrentSelection = useCallback(() => {
    if (!interactiveHighlights || safety.unsafe || !onCreateHighlight) return;
    const el = innerBodyRef.current;
    if (!el) return;
    const sel = typeof window !== "undefined" ? window.getSelection() : null;
    if (!sel || sel.isCollapsed) return;

    const captured = captureSelectionHighlight(el, sel);
    if (!captured) return;

    setPendingDraft(captured.draft);
    setPopover({
      kind: "create",
      quoteText: captured.draft.quote_text,
      pos: computePopoverPosition(captured.rect),
    });
  }, [interactiveHighlights, onCreateHighlight, safety.unsafe]);

  const handleContainerClick = useCallback(
    (e: ReactMouseEvent<HTMLDivElement>) => {
      if (!interactiveHighlights || safety.unsafe) return;
      const sel = typeof window !== "undefined" ? window.getSelection() : null;
      if (sel && !sel.isCollapsed) return;

      const target = e.target as HTMLElement | null;
      if (!target || target.closest("a, button")) return;

      const markEl = target.closest<HTMLElement>("mark[data-kb-highlight-id]");
      if (!markEl) return;

      const hlId = Number(markEl.dataset.kbHighlightId);
      const found = highlights.find((h) => h.id === hlId);
      if (!found) return;

      setPendingDraft(null);
      setPopover({
        kind: "edit",
        highlight: found,
        pos: computePopoverPosition(markEl.getBoundingClientRect()),
      });
      onSelectHighlight?.(found);
    },
    [highlights, interactiveHighlights, onSelectHighlight, safety.unsafe]
  );

  const closePopover = useCallback(() => {
    setPopover(null);
    setPendingDraft(null);
  }, []);

  const handleCreateFromPopover = useCallback(
    async (color: HighlightColor, note: string) => {
      if (!pendingDraft || !onCreateHighlight) return;
      setMutatingHighlight(true);
      try {
        await onCreateHighlight({ ...pendingDraft, color, note });
        window.getSelection()?.removeAllRanges();
        setPopover(null);
        setPendingDraft(null);
      } finally {
        setMutatingHighlight(false);
      }
    },
    [onCreateHighlight, pendingDraft]
  );

  const handleUpdateFromPopover = useCallback(
    async (id: number, patch: { color?: HighlightColor; note?: string }) => {
      if (!onUpdateHighlight) return;
      setMutatingHighlight(true);
      try {
        await onUpdateHighlight(id, patch);
        if (patch.note !== undefined) {
          setPopover(null);
        }
      } finally {
        setMutatingHighlight(false);
      }
    },
    [onUpdateHighlight]
  );

  const handleDeleteFromPopover = useCallback(
    async (id: number) => {
      if (!onDeleteHighlight) return;
      setMutatingHighlight(true);
      try {
        await onDeleteHighlight(id);
        setPopover(null);
      } finally {
        setMutatingHighlight(false);
      }
    },
    [onDeleteHighlight]
  );

  if (!text) {
    return <p className="text-sm text-stone-400 dark:text-stone-500">No notes yet.</p>;
  }

  if (safety.unsafe) {
    const sizeKb = Math.max(1, Math.round(safety.totalChars / 1024));
    const maxLineKb = Math.max(1, Math.round(safety.maxLineChars / 1024));
    const isTruncated = !showFullRaw && text.length > SAFE_PLAIN_PREVIEW_CHARS;
    const shownText = isTruncated ? `${text.slice(0, SAFE_PLAIN_PREVIEW_CHARS)}\n\n...` : text;
    const reasonText =
      safety.reason === "long_line"
        ? `a single ${maxLineKb} KB line (for example, pasted webpage JSON, minified scripts, or base64 data)`
        : `${sizeKb} KB of Markdown`;

    return (
      <div className={`space-y-3 ${className}`}>
        <div
          role="status"
          className="flex items-start gap-2.5 rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-950 dark:border-amber-500/40 dark:bg-amber-500/10 dark:text-amber-200"
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
          <div className="space-y-1">
            <div className="font-semibold">
              Safe plain-text view active to keep the browser responsive
            </div>
            <p className="leading-relaxed opacity-90">
              This note contains {reasonText} ({sizeKb} KB total). Rich Markdown, math, and diagram
              parsing is skipped above {Math.round(MAX_SAFE_LINE_CHARS / 1024)} KB/line or{" "}
              {Math.round(MAX_RICH_RENDER_CHARS / 1024)} KB total. Remove pasted script/JSON dumps
              or split very large notes into separate concepts to restore full formatting.
            </p>
          </div>
        </div>

        <pre className="max-h-[540px] overflow-auto whitespace-pre-wrap break-words rounded-xl border border-sand-200 bg-sand-50 p-4 font-mono text-xs leading-relaxed text-stone-800 dark:border-obsidian-700 dark:bg-obsidian-950 dark:text-stone-200">
          {shownText}
        </pre>

        {text.length > SAFE_PLAIN_PREVIEW_CHARS && (
          <button
            type="button"
            onClick={() => setShowFullRaw((prev) => !prev)}
            className="rounded-lg border border-sand-200 bg-white px-3 py-1.5 text-xs font-semibold text-stone-700 hover:bg-sand-50 dark:border-obsidian-700 dark:bg-obsidian-800 dark:text-stone-200 dark:hover:bg-obsidian-700"
          >
            {showFullRaw ? "Collapse Raw Text" : `Show Full Raw Text (${sizeKb} KB)`}
          </button>
        )}
      </div>
    );
  }

  return (
    <div
      className={`prose prose-stone dark:prose-invert max-w-none ${
        prose ? "prose-base leading-relaxed" : "prose-sm"
      } ${className}`}
      onMouseUp={inspectCurrentSelection}
      onKeyUp={inspectCurrentSelection}
      onTouchEnd={inspectCurrentSelection}
      onClick={handleContainerClick}
    >
      <div key={`${contentKey}:${prose ? 1 : 0}`} ref={assignContainerRef}>
        <MemoizedMarkdownBody content={rawContent} />
      </div>

      {popover && interactiveHighlights && (
        <HighlightPopover
          state={popover}
          busy={mutatingHighlight}
          onCreate={handleCreateFromPopover}
          onUpdate={handleUpdateFromPopover}
          onDelete={handleDeleteFromPopover}
          onClose={closePopover}
          showToast={showToast}
        />
      )}
    </div>
  );
}
