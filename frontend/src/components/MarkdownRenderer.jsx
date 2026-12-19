import React, { useMemo, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { Check, Copy } from "lucide-react";
import { copyText, safeUrl } from "../api";

export function headingSlug(text, index) {
  const base = String(text || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  return `sec-${index}-${base || "section"}`;
}

export function extractMarkdownHeadings(raw) {
  if (!raw) return [];
  const stripped = String(raw).replace(/\r\n/g, "\n").replace(/```[\s\S]*?```/g, "");
  const headings = [];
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

function CodeBlock({ children }) {
  const [copied, setCopied] = useState(false);

  const extractText = (node) => {
    if (typeof node === "string") return node;
    if (Array.isArray(node)) return node.map(extractText).join("");
    if (node && typeof node === "object" && node.props?.children) {
      return extractText(node.props.children);
    }
    return "";
  };

  const handleCopy = async () => {
    try {
      await copyText(extractText(children));
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch (_) {
      // ignore clipboard restrictions
    }
  };

  return (
    <div className="group relative my-3">
      <button
        type="button"
        onClick={handleCopy}
        className="absolute right-2.5 top-2.5 inline-flex items-center gap-1 rounded-md border border-slate-700 bg-slate-800/90 px-2 py-1 text-[11px] font-medium text-slate-200 opacity-0 transition group-hover:opacity-100 hover:bg-slate-700"
      >
        {copied ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
        {copied ? "Copied" : "Copy"}
      </button>
      <pre>{children}</pre>
    </div>
  );
}

export default function MarkdownRenderer({ content, prose = false, className = "" }) {
  const text = (content || "").trim();

  const headingCounter = useMemo(() => ({ count: 0 }), [text]);
  headingCounter.count = 0;

  if (!text) {
    return <p className="text-sm text-slate-400 dark:text-slate-500">No notes yet.</p>;
  }

  const nextHeadingId = (children) => {
    headingCounter.count += 1;
    const rawText = Array.isArray(children) ? children.join("") : String(children || "");
    return headingSlug(rawText, headingCounter.count);
  };

  return (
    <div
      className={`prose prose-slate dark:prose-invert max-w-none ${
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
              <a href={clean} target="_blank" rel="noopener noreferrer" className="text-indigo-600 dark:text-indigo-400">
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
