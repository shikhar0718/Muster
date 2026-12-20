import { isValidElement, useMemo, useState, type ReactNode } from "react";
import ReactMarkdown from "react-markdown";
import rehypeHighlight from "rehype-highlight";
import rehypeKatex from "rehype-katex";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import { Check, Copy } from "lucide-react";
import { apiUrl, copyText, safeUrl } from "../../lib/api";
import MermaidBlock from "./MermaidBlock";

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
  if (!raw) return [];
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
    if (inFence) continue;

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

  const headingCounter = useMemo(() => ({ count: 0 }), [text]);
  headingCounter.count = 0;

  if (!text) {
    return <p className="text-sm text-stone-400 dark:text-stone-500">No notes yet.</p>;
  }

  const nextHeadingId = (children?: ReactNode) => {
    headingCounter.count += 1;
    return headingSlug(extractNodeText(children), headingCounter.count);
  };

  return (
    <div
      className={`prose prose-stone dark:prose-invert max-w-none ${
        prose ? "prose-base leading-relaxed" : "prose-sm"
      } ${className}`}
    >
      <ReactMarkdown
        remarkPlugins={[remarkGfm, remarkMath]}
        rehypePlugins={[rehypeKatex, [rehypeHighlight, { plainText: ["mermaid"] }]]}
        components={{
          h1: ({ children }) => <h1 id={nextHeadingId(children)}>{children}</h1>,
          h2: ({ children }) => <h2 id={nextHeadingId(children)}>{children}</h2>,
          h3: ({ children }) => <h3 id={nextHeadingId(children)}>{children}</h3>,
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
