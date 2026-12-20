import { isValidElement, useEffect, useMemo, useState, type ReactNode } from "react";
import ReactMarkdown from "react-markdown";
import rehypeHighlight from "rehype-highlight";
import rehypeKatex from "rehype-katex";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import { AlertTriangle, Check, Copy } from "lucide-react";
import { apiUrl, copyText, safeUrl } from "../../lib/api";
import MermaidBlock from "./MermaidBlock";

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
        <span className="pointer-events-none absolute left-3 top-2 text-[10px] font-semibold uppercase tracking-wider text-sage-300/75">
          {language}
        </span>
      )}
      <button
        type="button"
        aria-label="Copy code block"
        onClick={handleCopy}
        className="absolute right-2.5 top-2.5 inline-flex items-center gap-1 rounded-md border border-sage-700 bg-sage-900/90 px-2 py-1 text-[11px] font-medium text-sand-100 opacity-0 transition group-hover:opacity-100 focus:opacity-100 hover:bg-sage-800 dark:border-obsidian-700 dark:bg-obsidian-800/95 dark:hover:bg-obsidian-700"
      >
        {copied ? <Check className="h-3 w-3 text-sage-300" /> : <Copy className="h-3 w-3" />}
        {copied ? "Copied" : "Copy"}
      </button>
      <pre className={language ? "pt-8!" : undefined}>{children}</pre>
    </div>
  );
}

export interface MarkdownRendererProps {
  content?: string | null;
  prose?: boolean;
  className?: string;
}

export default function MarkdownRenderer({
  content,
  prose = false,
  className = "",
}: MarkdownRendererProps) {
  const text = (content || "").trim();
  const [showFullRaw, setShowFullRaw] = useState(false);

  const safety = useMemo(() => inspectMarkdownRenderSafety(text), [text]);

  useEffect(() => {
    setShowFullRaw(false);
  }, [text]);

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
    >
      <ReactMarkdown
        remarkPlugins={[remarkGfm, remarkMath]}
        rehypePlugins={[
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
    </div>
  );
}
