import type { HighlightColor, NoteHighlight } from "../types";
import type { HighlightDraftPayload } from "./api";

export interface HighlightColorMeta {
  id: HighlightColor;
  label: string;
  swatchClass: string;
  borderAccentClass: string;
  badgeClass: string;
}

export const HIGHLIGHT_COLORS: readonly HighlightColorMeta[] = [
  {
    id: "amber",
    label: "Yellow",
    swatchClass: "bg-amber-300 dark:bg-amber-400",
    borderAccentClass: "border-l-amber-400 dark:border-l-amber-400",
    badgeClass: "bg-amber-100 text-amber-900 dark:bg-amber-500/20 dark:text-amber-200",
  },
  {
    id: "sage",
    label: "Mint",
    swatchClass: "bg-emerald-300 dark:bg-emerald-400",
    borderAccentClass: "border-l-emerald-500 dark:border-l-emerald-400",
    badgeClass: "bg-emerald-100 text-emerald-900 dark:bg-emerald-500/20 dark:text-emerald-200",
  },
  {
    id: "sky",
    label: "Sky Blue",
    swatchClass: "bg-sky-300 dark:bg-sky-400",
    borderAccentClass: "border-l-sky-500 dark:border-l-sky-400",
    badgeClass: "bg-sky-100 text-sky-900 dark:bg-sky-500/20 dark:text-sky-200",
  },
  {
    id: "rose",
    label: "Rose",
    swatchClass: "bg-rose-300 dark:bg-rose-400",
    borderAccentClass: "border-l-rose-500 dark:border-l-rose-400",
    badgeClass: "bg-rose-100 text-rose-900 dark:bg-rose-500/20 dark:text-rose-200",
  },
];

export function getHighlightColorMeta(color: string): HighlightColorMeta {
  return HIGHLIGHT_COLORS.find((c) => c.id === color) || HIGHLIGHT_COLORS[0];
}

const BLOCK_TAG_NAMES = new Set([
  "ADDRESS",
  "ARTICLE",
  "ASIDE",
  "BLOCKQUOTE",
  "DD",
  "DIV",
  "DT",
  "FIGCAPTION",
  "FIGURE",
  "FOOTER",
  "H1",
  "H2",
  "H3",
  "H4",
  "H5",
  "H6",
  "HEADER",
  "LI",
  "P",
  "PRE",
  "SECTION",
  "TABLE",
  "TD",
  "TH",
  "TR",
]);

interface CharMapEntry {
  node: Text;
  offset: number;
}

interface RawTextSegment {
  node: Text;
  text: string;
  blockEl: HTMLElement | null;
  charToNorm: number[];
}

interface CanonicalDomText {
  normText: string;
  charMap: Array<CharMapEntry | null>;
  segments: RawTextSegment[];
}

function isIgnoredElement(node: Node, rootEl: HTMLElement): boolean {
  let cur: Node | null = node.nodeType === Node.TEXT_NODE ? node.parentElement : node;
  while (cur && cur !== rootEl) {
    if (cur instanceof HTMLElement) {
      if (cur.dataset.highlightIgnore === "true" || cur.classList.contains("katex-mathml")) {
        return true;
      }
    }
    cur = cur.parentNode;
  }
  return false;
}

function findNearestBlock(node: Text, rootEl: HTMLElement): HTMLElement | null {
  let cur: HTMLElement | null = node.parentElement;
  while (cur && cur !== rootEl) {
    if (BLOCK_TAG_NAMES.has(cur.tagName)) {
      return cur;
    }
    cur = cur.parentElement;
  }
  return rootEl;
}

export function normalizeHighlightQuote(raw: string): string {
  return String(raw || "")
    .replace(/\s+/g, " ")
    .trim();
}

function collectCanonicalDomText(rootEl: HTMLElement): CanonicalDomText {
  const walker = document.createTreeWalker(rootEl, NodeFilter.SHOW_TEXT);
  const rawNodes: Text[] = [];
  let current = walker.nextNode();
  while (current) {
    if (current instanceof Text && current.data.length > 0 && !isIgnoredElement(current, rootEl)) {
      rawNodes.push(current);
    }
    current = walker.nextNode();
  }

  let normChars = "";
  const charMap: Array<CharMapEntry | null> = [];
  const segments: RawTextSegment[] = [];
  let prevBlock: HTMLElement | null = null;
  let lastWasSpace = true;

  for (const node of rawNodes) {
    const text = node.data;
    const blockEl = findNearestBlock(node, rootEl);
    const charToNorm = new Array<number>(text.length).fill(-1);

    if (prevBlock !== null && blockEl !== prevBlock && !lastWasSpace && !/^\s/.test(text)) {
      normChars += " ";
      charMap.push(null);
      lastWasSpace = true;
    }
    prevBlock = blockEl;

    for (let i = 0; i < text.length; i += 1) {
      const ch = text[i];
      if (/\s/.test(ch)) {
        if (!lastWasSpace) {
          charToNorm[i] = normChars.length;
          normChars += " ";
          charMap.push({ node, offset: i });
          lastWasSpace = true;
        }
      } else {
        charToNorm[i] = normChars.length;
        normChars += ch;
        charMap.push({ node, offset: i });
        lastWasSpace = false;
      }
    }

    segments.push({ node, text, blockEl, charToNorm });
  }

  while (normChars.endsWith(" ")) {
    normChars = normChars.slice(0, -1);
    charMap.pop();
  }

  return { normText: normChars, charMap, segments };
}

export function clearHighlightsFromContainer(rootEl: HTMLElement): void {
  const touchedParents = new Set<Node>();
  while (true) {
    const mark = rootEl.querySelector<HTMLElement>("mark[data-kb-highlight-id]");
    if (!mark) break;
    const parent = mark.parentNode;
    if (!parent) break;
    touchedParents.add(parent);
    while (mark.firstChild) {
      parent.insertBefore(mark.firstChild, mark);
    }
    parent.removeChild(mark);
  }
  for (const parent of touchedParents) {
    if (parent.isConnected) {
      parent.normalize();
    }
  }
}

function commonPrefixLen(a: string, b: string): number {
  const maxLen = Math.min(a.length, b.length);
  let i = 0;
  while (i < maxLen && a[i] === b[i]) i += 1;
  return i;
}

function commonSuffixLen(a: string, b: string): number {
  const maxLen = Math.min(a.length, b.length);
  let i = 0;
  while (i < maxLen && a[a.length - 1 - i] === b[b.length - 1 - i]) i += 1;
  return i;
}

export function resolveHighlightOffsets(
  normText: string,
  highlight: Pick<
    NoteHighlight,
    "quote_text" | "prefix_context" | "suffix_context" | "start_offset" | "end_offset"
  >
): { start: number; end: number } | null {
  const target = normalizeHighlightQuote(highlight.quote_text);
  if (!target || !normText) return null;

  if (
    highlight.start_offset >= 0 &&
    highlight.end_offset > highlight.start_offset &&
    highlight.end_offset <= normText.length &&
    normText.slice(highlight.start_offset, highlight.end_offset) === target
  ) {
    return { start: highlight.start_offset, end: highlight.end_offset };
  }

  const matches: number[] = [];
  let searchFrom = 0;
  while (searchFrom <= normText.length - target.length) {
    const idx = normText.indexOf(target, searchFrom);
    if (idx === -1) break;
    matches.push(idx);
    searchFrom = idx + 1;
  }

  if (matches.length === 0) return null;
  if (matches.length === 1) {
    return { start: matches[0], end: matches[0] + target.length };
  }

  const prefix = highlight.prefix_context || "";
  const suffix = highlight.suffix_context || "";
  let bestIdx = matches[0];
  let bestScore = -1;
  let bestDist = Number.POSITIVE_INFINITY;

  for (const idx of matches) {
    const before = normText.slice(Math.max(0, idx - prefix.length), idx);
    const after = normText.slice(idx + target.length, idx + target.length + suffix.length);
    const score = commonSuffixLen(before, prefix) + commonPrefixLen(after, suffix);
    const dist = highlight.start_offset >= 0 ? Math.abs(idx - highlight.start_offset) : 0;
    if (score > bestScore || (score === bestScore && dist < bestDist)) {
      bestScore = score;
      bestDist = dist;
      bestIdx = idx;
    }
  }

  return { start: bestIdx, end: bestIdx + target.length };
}

interface TextSliceSpec {
  start: number;
  end: number;
  highlight: NoteHighlight;
}

export function applyHighlightsToContainer(
  rootEl: HTMLElement,
  highlights: NoteHighlight[],
  activeHighlightId: number | null = null
): number[] {
  clearHighlightsFromContainer(rootEl);
  if (highlights.length === 0) return [];

  const { normText, charMap } = collectCanonicalDomText(rootEl);
  const unmatchedIds: number[] = [];
  const perNodeSlices = new Map<Text, TextSliceSpec[]>();

  for (const hl of highlights) {
    const resolved = resolveHighlightOffsets(normText, hl);
    if (!resolved) {
      unmatchedIds.push(hl.id);
      continue;
    }

    const perNodeBounds = new Map<Text, { start: number; end: number }>();
    for (let i = resolved.start; i < resolved.end; i += 1) {
      const entry = charMap[i];
      if (!entry) continue;
      const existing = perNodeBounds.get(entry.node);
      if (!existing) {
        perNodeBounds.set(entry.node, { start: entry.offset, end: entry.offset + 1 });
      } else {
        if (entry.offset < existing.start) existing.start = entry.offset;
        if (entry.offset + 1 > existing.end) existing.end = entry.offset + 1;
      }
    }

    if (perNodeBounds.size === 0) {
      unmatchedIds.push(hl.id);
      continue;
    }

    for (const [node, bounds] of perNodeBounds.entries()) {
      const list = perNodeSlices.get(node) || [];
      list.push({ start: bounds.start, end: bounds.end, highlight: hl });
      perNodeSlices.set(node, list);
    }
  }

  for (const [node, specs] of perNodeSlices.entries()) {
    const parent = node.parentNode;
    if (!parent) continue;
    const text = node.data;
    const boundaries = new Set<number>([0, text.length]);
    for (const s of specs) {
      boundaries.add(s.start);
      boundaries.add(s.end);
    }
    const sortedBounds = Array.from(boundaries).sort((a, b) => a - b);
    const frag = document.createDocumentFragment();

    for (let i = 0; i < sortedBounds.length - 1; i += 1) {
      const s = sortedBounds[i];
      const e = sortedBounds[i + 1];
      if (e <= s) continue;
      const chunkText = text.slice(s, e);
      const covering = specs.filter((spec) => spec.start <= s && spec.end >= e);
      if (covering.length === 0) {
        frag.appendChild(document.createTextNode(chunkText));
        continue;
      }

      let innerNode: Node = document.createTextNode(chunkText);
      for (const cov of covering) {
        const mark = document.createElement("mark");
        const color = cov.highlight.color || "amber";
        mark.dataset.kbHighlightId = String(cov.highlight.id);
        mark.dataset.highlightColor = color;
        mark.className = `kb-highlight kb-highlight-${color}`;
        if (activeHighlightId === cov.highlight.id) {
          mark.dataset.activeHighlight = "true";
        }
        if (cov.highlight.note) {
          mark.title = cov.highlight.note;
        }
        mark.appendChild(innerNode);
        innerNode = mark;
      }
      frag.appendChild(innerNode);
    }

    parent.replaceChild(frag, node);
  }

  return unmatchedIds;
}

export interface CapturedHighlightSelection {
  draft: HighlightDraftPayload;
  rect: DOMRect;
}

export function captureSelectionHighlight(
  rootEl: HTMLElement,
  selection: Selection | null
): CapturedHighlightSelection | null {
  if (!selection || selection.rangeCount === 0 || selection.isCollapsed) {
    return null;
  }

  const rawRange = selection.getRangeAt(0);
  if (typeof rawRange.intersectsNode === "function" && !rawRange.intersectsNode(rootEl)) {
    return null;
  }

  const clamped = rawRange.cloneRange();
  if (!rootEl.contains(clamped.startContainer)) {
    clamped.setStart(rootEl, 0);
  }
  if (!rootEl.contains(clamped.endContainer)) {
    clamped.setEnd(rootEl, rootEl.childNodes.length);
  }

  const { normText, segments } = collectCanonicalDomText(rootEl);
  const segRange = document.createRange();
  const matchedIndices: number[] = [];
  const quoteParts: string[] = [];
  let prevMatchedBlock: HTMLElement | null = null;

  for (const seg of segments) {
    const len = seg.text.length;
    if (len === 0) continue;
    segRange.setStart(seg.node, 0);
    segRange.setEnd(seg.node, len);

    // DOM compareBoundaryPoints(START_TO_END, source) compares this.end vs source.start;
    // compareBoundaryPoints(END_TO_START, source) compares this.start vs source.end.
    if (segRange.compareBoundaryPoints(Range.START_TO_END, clamped) <= 0) {
      continue;
    }
    if (segRange.compareBoundaryPoints(Range.END_TO_START, clamped) >= 0) {
      break;
    }

    const localStart =
      clamped.startContainer === seg.node
        ? Math.max(0, Math.min(len, clamped.startOffset))
        : 0;
    const localEnd =
      clamped.endContainer === seg.node
        ? Math.max(0, Math.min(len, clamped.endOffset))
        : len;

    if (localEnd <= localStart) continue;

    const rawSlice = seg.text.slice(localStart, localEnd);
    const cleanedSlice = rawSlice.replace(/[ \t\r\n]+/g, " ");
    if (cleanedSlice.trim()) {
      if (prevMatchedBlock !== null && seg.blockEl !== prevMatchedBlock) {
        quoteParts.push("\n", cleanedSlice.trim());
      } else {
        quoteParts.push(cleanedSlice);
      }
      prevMatchedBlock = seg.blockEl;
    }

    for (let i = localStart; i < localEnd; i += 1) {
      const normIdx = seg.charToNorm[i];
      if (normIdx >= 0 && normIdx < normText.length) {
        matchedIndices.push(normIdx);
      }
    }
  }

  let firstNorm = -1;
  let lastNorm = -1;
  for (const idx of matchedIndices) {
    const ch = normText[idx];
    if (ch && !/\s/.test(ch)) {
      if (firstNorm === -1 || idx < firstNorm) firstNorm = idx;
      if (idx > lastNorm) lastNorm = idx;
    }
  }

  if (firstNorm === -1 || lastNorm < firstNorm) {
    return null;
  }

  const startOffset = firstNorm;
  const endOffset = lastNorm + 1;
  // Advance any unmatched middle char indices? Verify end > start and fallback nicely.
  const normSlice = normText.slice(startOffset, endOffset).trim();
  const displayQuote = quoteParts.join("").replace(/[ \t]+/g, " ").replace(/\n /g, "\n").trim();
  const quoteText =
    displayQuote && normalizeHighlightQuote(displayQuote) === normSlice
      ? displayQuote
      : normSlice;

  if (!quoteText.trim()) return null;

  const prefixContext = normText.slice(Math.max(0, startOffset - 80), startOffset);
  const suffixContext = normText.slice(endOffset, Math.min(normText.length, endOffset + 80));

  let rect: DOMRect;
  if (typeof clamped.getBoundingClientRect === "function") {
    rect = clamped.getBoundingClientRect();
    if (rect.width === 0 && rect.height === 0 && typeof clamped.getClientRects === "function") {
      const rects = clamped.getClientRects();
      if (rects.length > 0) rect = rects[0];
    }
  } else if (typeof rawRange.getBoundingClientRect === "function") {
    rect = rawRange.getBoundingClientRect();
  } else {
    rect = rootEl.getBoundingClientRect();
  }

  return {
    draft: {
      quote_text: quoteText,
      prefix_context: prefixContext,
      suffix_context: suffixContext,
      start_offset: startOffset,
      end_offset: endOffset,
    },
    rect,
  };
}

export function setActiveHighlightMarks(
  rootEl: HTMLElement,
  activeHighlightId: number | null
): void {
  const marks = rootEl.querySelectorAll<HTMLElement>("mark[data-kb-highlight-id]");
  for (const mark of marks) {
    if (activeHighlightId != null && mark.dataset.kbHighlightId === String(activeHighlightId)) {
      mark.dataset.activeHighlight = "true";
    } else {
      delete mark.dataset.activeHighlight;
    }
  }
}

export function scrollToHighlightInContainer(
  rootEl: HTMLElement,
  highlightId: number
): boolean {
  const marks = Array.from(
    rootEl.querySelectorAll<HTMLElement>(`mark[data-kb-highlight-id="${highlightId}"]`)
  );
  if (marks.length === 0) return false;
  marks[0].scrollIntoView({ behavior: "smooth", block: "center" });
  for (const mark of marks) {
    mark.classList.remove("kb-highlight-pulse");
    // Force reflow so rapid repeated jumps replay the highlight pulse smoothly.
    void mark.offsetWidth;
    mark.classList.add("kb-highlight-pulse");
  }
  return true;
}

export function summarizeHighlightQuote(quote: string, maxChars = 135): string {
  const singleLine = String(quote || "").replace(/\s+/g, " ").trim();
  if (singleLine.length <= maxChars) return singleLine;
  return `${singleLine.slice(0, maxChars - 1).trimEnd()}…`;
}
