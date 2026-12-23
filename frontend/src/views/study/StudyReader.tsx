import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Highlighter, Pencil, Sparkles, Trash2, Upload } from "lucide-react";
import type { HighlightDraftPayload } from "../../lib/api";
import {
  getHighlightColorMeta,
  scrollToHighlightInContainer,
  summarizeHighlightQuote,
} from "../../lib/highlights";
import MarkdownRenderer, { type MarkdownHeading } from "../../components/common/MarkdownRenderer";
import type { HighlightColor, NoteHighlight, ShowToastFn, StudyDocument } from "../../types";

export interface StudyReaderProps {
  doc: StudyDocument;
  headings: MarkdownHeading[];
  highlights?: NoteHighlight[];
  onCreateHighlight?: (draft: HighlightDraftPayload) => Promise<NoteHighlight | void>;
  onUpdateHighlight?: (
    id: number,
    patch: { color?: HighlightColor; note?: string }
  ) => Promise<NoteHighlight | void>;
  onDeleteHighlight?: (id: number) => Promise<void>;
  showToast?: ShowToastFn;
  onStartFromTemplate: () => void;
  onTriggerUpload: () => void;
  onSwitchToEdit: () => void;
}

export default function StudyReader({
  doc,
  headings,
  highlights = [],
  onCreateHighlight,
  onUpdateHighlight,
  onDeleteHighlight,
  showToast,
  onStartFromTemplate,
  onTriggerUpload,
  onSwitchToEdit,
}: StudyReaderProps) {
  const articleRef = useRef<HTMLElement | null>(null);
  const markdownContainerRef = useRef<HTMLDivElement | null>(null);
  const [tocHeadings, setTocHeadings] = useState<MarkdownHeading[]>(headings);
  const [activeHeadingId, setActiveHeadingId] = useState("");
  const [activeHighlightId, setActiveHighlightId] = useState<number | null>(null);
  const [unmatchedHighlightIds, setUnmatchedHighlightIds] = useState<number[]>([]);
  const [sidebarTab, setSidebarTab] = useState<"contents" | "highlights">("contents");

  useLayoutEffect(() => {
    const container = articleRef.current;
    if (!container || !doc.content?.trim()) {
      setTocHeadings(headings);
      return;
    }
    // Sync TOC directly with rendered DOM headings (including Setext/formatted headings) so IDs never drift.
    const domHeadings = Array.from(
      container.querySelectorAll<HTMLHeadingElement>("h1[id], h2[id], h3[id]")
    )
      .map((el) => {
        const clone = el.cloneNode(true) as HTMLElement;
        clone.querySelectorAll(".katex-mathml").forEach((n) => n.remove());
        const text = (clone.textContent || "").replace(/\s+/g, " ").trim();
        return {
          level: Number(el.tagName.slice(1)),
          text,
          id: el.id,
        };
      })
      .filter((h) => Boolean(h.text && h.id));
    setTocHeadings(domHeadings.length > 0 || headings.length === 0 ? domHeadings : headings);
    setActiveHeadingId("");
  }, [doc.content, headings]);

  useEffect(() => {
    if (tocHeadings.length === 0 && highlights.length > 0) {
      setSidebarTab("highlights");
    } else if (tocHeadings.length > 0 && highlights.length === 0 && sidebarTab === "highlights") {
      // Keep user tab preference unless empty doc has contents; handled cleanly below.
    }
  }, [tocHeadings.length, highlights.length, sidebarTab]);

  const handleJumpToSection = (id: string) => {
    setActiveHeadingId(id);
    const container = articleRef.current;
    const inArticle = container
      ? Array.from(container.querySelectorAll<HTMLElement>("[id]")).find((el) => el.id === id)
      : null;
    (inArticle || document.getElementById(id))?.scrollIntoView({
      behavior: "smooth",
      block: "start",
    });
  };

  const handleJumpToHighlight = (highlightId: number) => {
    setActiveHighlightId(highlightId);
    const el = markdownContainerRef.current;
    if (el) {
      scrollToHighlightInContainer(el, highlightId);
    }
  };

  const showSidebar = tocHeadings.length > 0 || highlights.length > 0;
  const resolvedTab =
    tocHeadings.length === 0 && highlights.length > 0 ? "highlights" : sidebarTab;

  if (doc.content?.trim()) {
    return (
      <div className={showSidebar ? "grid grid-cols-1 gap-5 lg:grid-cols-[260px_1fr]" : ""}>
        {showSidebar && (
          <aside className="rounded-2xl border border-sand-200 bg-white p-4 shadow-xs dark:border-obsidian-700 dark:bg-obsidian-900 lg:sticky lg:top-20 lg:max-h-[calc(100vh-6rem)] lg:overflow-y-auto">
            {tocHeadings.length > 0 ? (
              <div className="mb-3 grid grid-cols-2 gap-1 rounded-xl bg-sand-100/90 p-1 dark:bg-obsidian-800">
                <button
                  type="button"
                  onClick={() => setSidebarTab("contents")}
                  className={`rounded-lg px-2 py-1 text-[11px] font-bold uppercase tracking-wider transition ${
                    resolvedTab === "contents"
                      ? "bg-white text-stone-900 shadow-xs dark:bg-obsidian-900 dark:text-[#f3f1ec]"
                      : "text-stone-500 hover:text-stone-700 dark:text-stone-400 dark:hover:text-stone-200"
                  }`}
                >
                  Contents
                </button>
                <button
                  type="button"
                  onClick={() => setSidebarTab("highlights")}
                  className={`inline-flex items-center justify-center gap-1 rounded-lg px-2 py-1 text-[11px] font-bold uppercase tracking-wider transition ${
                    resolvedTab === "highlights"
                      ? "bg-white text-stone-900 shadow-xs dark:bg-obsidian-900 dark:text-[#f3f1ec]"
                      : "text-stone-500 hover:text-stone-700 dark:text-stone-400 dark:hover:text-stone-200"
                  }`}
                >
                  <Highlighter className="h-3 w-3 text-amber-500" />
                  <span>{highlights.length > 0 ? `Marks (${highlights.length})` : "Marks"}</span>
                </button>
              </div>
            ) : (
              <div className="mb-2.5 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-stone-400">
                <Highlighter className="h-3.5 w-3.5 text-amber-500" />
                <span>Highlights ({highlights.length})</span>
              </div>
            )}

            {resolvedTab === "contents" ? (
              <div className="space-y-0.5">
                {tocHeadings.map((h) => {
                  const isActive = activeHeadingId === h.id;
                  return (
                    <button
                      key={h.id}
                      type="button"
                      aria-current={isActive ? "location" : undefined}
                      onClick={() => handleJumpToSection(h.id)}
                      className={`block w-full truncate rounded-lg px-2 py-1 text-left text-xs transition ${
                        isActive
                          ? "bg-sage-100 text-sage-800 dark:bg-sage-500/20 dark:text-sage-200"
                          : "text-stone-600 hover:bg-sand-100 hover:text-sage-700 dark:text-stone-300 dark:hover:bg-obsidian-800 dark:hover:text-sage-300"
                      } ${h.level === 2 ? "pl-4" : h.level === 3 ? "pl-6 text-[11px]" : "font-semibold"}`}
                    >
                      {h.text}
                    </button>
                  );
                })}
              </div>
            ) : highlights.length === 0 ? (
              <div className="rounded-xl border border-dashed border-sand-200 bg-sand-50/70 p-3 text-xs leading-relaxed text-stone-500 dark:border-obsidian-700 dark:bg-obsidian-800/60 dark:text-stone-400">
                Drag across any lines or sentences in your notes to highlight them in color, or write{" "}
                <code className="font-mono">==text==</code> in Markdown.
              </div>
            ) : (
              <div className="space-y-2">
                {highlights.map((hl) => {
                  const colorMeta = getHighlightColorMeta(hl.color);
                  const isUnmatched = unmatchedHighlightIds.includes(hl.id);
                  const isActive = activeHighlightId === hl.id;
                  return (
                    <div
                      key={hl.id}
                      className={`group rounded-xl border border-sand-200 border-l-4 p-2.5 transition dark:border-obsidian-700 ${
                        colorMeta.borderAccentClass
                      } ${
                        isActive
                          ? "bg-sand-100/90 dark:bg-obsidian-800"
                          : "bg-sand-50/60 hover:bg-sand-100/70 dark:bg-obsidian-800/50 dark:hover:bg-obsidian-800"
                      }`}
                    >
                      <div className="flex items-start justify-between gap-1.5">
                        <button
                          type="button"
                          disabled={isUnmatched}
                          onClick={() => handleJumpToHighlight(hl.id)}
                          className="min-w-0 flex-1 text-left text-xs leading-relaxed text-stone-700 disabled:cursor-default disabled:opacity-65 dark:text-stone-200"
                        >
                          <span className="line-clamp-3">
                            &ldquo;{summarizeHighlightQuote(hl.quote_text, 140)}&rdquo;
                          </span>
                        </button>
                        {onDeleteHighlight && (
                          <button
                            type="button"
                            aria-label="Remove highlight"
                            title="Remove highlight"
                            onClick={() => void onDeleteHighlight(hl.id)}
                            className="shrink-0 rounded-md p-1 text-stone-400 opacity-75 transition hover:bg-rose-50 hover:text-rose-600 group-hover:opacity-100 dark:hover:bg-rose-500/15 dark:hover:text-rose-300"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        )}
                      </div>
                      {hl.note && (
                        <p className="mt-1.5 rounded-lg bg-white/80 px-2 py-1 text-[11px] text-sage-800 dark:bg-obsidian-900/80 dark:text-sage-300">
                          {hl.note}
                        </p>
                      )}
                      {isUnmatched && (
                        <p className="mt-1 text-[10px] font-medium text-amber-700 dark:text-amber-300">
                          Not matched in edited note text
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </aside>
        )}

        <article
          ref={articleRef}
          className="rounded-2xl border border-sand-200 bg-white p-6 shadow-xs dark:border-obsidian-700 dark:bg-obsidian-900 sm:p-8"
        >
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-sand-100 pb-2.5 text-xs text-stone-500 dark:border-obsidian-800 dark:text-stone-400">
            <span className="inline-flex items-center gap-1.5">
              <Highlighter className="h-3.5 w-3.5 text-amber-500" />
              <span>Select any lines to highlight &middot; click any highlight to edit or remove</span>
            </span>
            {highlights.length > 0 && (
              <button
                type="button"
                onClick={() => setSidebarTab("highlights")}
                className="inline-flex items-center gap-1 rounded-full bg-amber-100/80 px-2.5 py-0.5 text-[11px] font-semibold text-amber-900 hover:bg-amber-200/80 dark:bg-amber-500/20 dark:text-amber-200 dark:hover:bg-amber-500/30"
              >
                {highlights.length} {highlights.length === 1 ? "highlight" : "highlights"}
              </button>
            )}
          </div>

          <MarkdownRenderer
            content={doc.content}
            prose
            interactiveHighlights={Boolean(onCreateHighlight)}
            highlights={highlights}
            activeHighlightId={activeHighlightId}
            onCreateHighlight={onCreateHighlight}
            onUpdateHighlight={onUpdateHighlight}
            onDeleteHighlight={onDeleteHighlight}
            onSelectHighlight={(hl) => setActiveHighlightId(hl ? hl.id : null)}
            onUnmatchedHighlightsChange={setUnmatchedHighlightIds}
            showToast={showToast}
            contentContainerRef={markdownContainerRef}
          />
        </article>
      </div>
    );
  }

  return (
    <div className="rounded-2xl border border-dashed border-sand-300 bg-white p-12 text-center dark:border-obsidian-700 dark:bg-obsidian-900">
      <h3 className="text-base font-bold text-stone-900 dark:text-[#f3f1ec]">
        No Markdown study content yet for &ldquo;{doc.title}&rdquo;
      </h3>
      <p className="mx-auto mt-1.5 max-w-lg text-sm text-stone-500 dark:text-stone-400">
        Write study notes right here, start from a structured template, or upload an existing{" "}
        <code className="font-mono">.md</code> file. It is saved directly inside{" "}
        <code className="font-mono">notes/</code>.
      </p>
      <div className="mt-5 flex flex-wrap justify-center gap-2.5">
        <button
          type="button"
          onClick={onStartFromTemplate}
          className="inline-flex items-center gap-1.5 rounded-xl bg-sage-600 px-4 py-2 text-sm font-semibold text-white hover:bg-sage-700 dark:hover:bg-sage-500"
        >
          <Sparkles className="h-4 w-4" />
          Start from Study Template
        </button>
        <button
          type="button"
          onClick={onTriggerUpload}
          className="inline-flex items-center gap-1.5 rounded-xl border border-sand-200 bg-white px-4 py-2 text-sm font-semibold text-stone-700 hover:bg-sand-50 dark:border-obsidian-700 dark:bg-obsidian-800 dark:text-stone-200 dark:hover:bg-obsidian-700"
        >
          <Upload className="h-4 w-4" />
          Upload .md File
        </button>
        <button
          type="button"
          onClick={onSwitchToEdit}
          className="inline-flex items-center gap-1.5 rounded-xl border border-sand-200 bg-white px-4 py-2 text-sm font-semibold text-stone-700 hover:bg-sand-50 dark:border-obsidian-700 dark:bg-obsidian-800 dark:text-stone-200 dark:hover:bg-obsidian-700"
        >
          <Pencil className="h-4 w-4" />
          Write Blank Markdown
        </button>
      </div>
    </div>
  );
}
