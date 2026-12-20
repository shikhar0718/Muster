import { isValidElement, useMemo, useState, type ReactNode } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { Check, Copy } from "lucide-react";
import { copyText, safeUrl } from "../../lib/api";

export interface MarkdownHeading {
  level: number;
  text: string;
  id: string;
}

function extractNodeText(node: ReactNode): string {
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(extractNodeText).join("");
  if (isValidElement<{ children?: ReactNode }>(node)) {
    return extractNodeText(node.props.children);
  }
  return "";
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
  const stripped = String(raw).replace(/\r\n/g, "\n").replace(/```[\s\S]*?```/g, "");
  const headings: MarkdownHeading[] = [];
  let idx = 0;
  for (const line of stripped.split("\n")) {
    const m = line.trim().match(/^(#{1,3})\s+(.+)$/);
    if (m) {
      idx += 1;
      headings.push({
        level: m[1].length,
        text: m[2].trim(),
        id: headingSlug(m[2], idx),
      });
    }
  }
  return headings;
}

function CodeBlock({ children }: { children?: ReactNode }) {
  const [copied, setCopied] = useState(false);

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
      <button
        type="button"
        onClick={handleCopy}
        className="absolute right-2.5 top-2.5 inline-flex items-center gap-1 rounded-md border border-sage-700 bg-sage-900/90 px-2 py-1 text-[11px] font-medium text-sand-100 opacity-0 transition group-hover:opacity-100 hover:bg-sage-800 dark:border-obsidian-700 dark:bg-obsidian-800/95 dark:hover:bg-obsidian-700"
      >
        {copied ? <Check className="h-3 w-3 text-sage-300" /> : <Copy className="h-3 w-3" />}
        {copied ? "Copied" : "Copy"}
      </button>
      <pre>{children}</pre>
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
        remarkPlugins={[remarkGfm]}
        components={{
          h1: ({ children }) => <h1 id={nextHeadingId(children)}>{children}</h1>,
          h2: ({ children }) => <h2 id={nextHeadingId(children)}>{children}</h2>,
          h3: ({ children }) => <h3 id={nextHeadingId(children)}>{children}</h3>,
          pre: ({ children }) => <CodeBlock>{children}</CodeBlock>,
          a: ({ href, children }) => {
            const clean = safeUrl(href);
            if (!clean) return <span>{children}</span>;
            return (
              <a
                href={clean}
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
