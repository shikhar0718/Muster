import { Fragment, useEffect, useState, type FormEvent } from "react";
import { ArrowRight, BookOpen, Calendar, FileText, Search, X } from "lucide-react";
import { api, errorMessage } from "../../lib/api";
import type { NavigateFn, SearchResponse } from "../../types";

export interface HighlightMatchProps {
  text?: string | null;
  query?: string;
}

export function HighlightMatch({ text, query }: HighlightMatchProps) {
  const str = String(text || "");
  const q = (query || "").trim();
  if (!q) return <>{str}</>;
  const rawTokens = Array.from(new Set(q.split(/\s+/).filter(Boolean))).sort(
    (a, b) => b.length - a.length
  );
  if (rawTokens.length === 0) return <>{str}</>;
  const tokenSet = new Set(rawTokens.map((t) => t.toLowerCase()));
  const escaped = rawTokens.map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  const parts = str.split(new RegExp(`(${escaped.join("|")})`, "ig"));
  return (
    <>
      {parts.map((part, idx) =>
        tokenSet.has(part.toLowerCase()) ? (
          <mark
            key={idx}
            className="rounded bg-amber-200/80 px-0.5 text-stone-900 dark:bg-amber-400/30 dark:text-amber-200"
          >
            {part}
          </mark>
        ) : (
          <Fragment key={idx}>{part}</Fragment>
        )
      )}
    </>
  );
}

export interface CommandSearchModalProps {
  open: boolean;
  onClose: () => void;
  onNavigate: NavigateFn;
}

export default function CommandSearchModal({ open, onClose, onNavigate }: CommandSearchModalProps) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<SearchResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!open) return;
    setQuery("");
    setResults(null);
    setError("");
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  useEffect(() => {
    if (!open) return;
    const q = query.trim();
    if (!q) {
      setResults(null);
      setError("");
      return;
    }
    let cancelled = false;
    const timer = setTimeout(async () => {
      setLoading(true);
      setError("");
      try {
        const res = await api<SearchResponse>(`/api/search?q=${encodeURIComponent(q)}`);
        if (!cancelled) setResults(res);
      } catch (err) {
        if (!cancelled) {
          setResults(null);
          setError(errorMessage(err));
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }, 120);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [query, open]);

  if (!open) return null;

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    onClose();
    onNavigate("search", { query: query.trim() });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-stone-950/55 px-4 pt-20 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl overflow-hidden rounded-2xl border border-sand-200 bg-white shadow-2xl dark:border-obsidian-700 dark:bg-obsidian-900"
        onClick={(e) => e.stopPropagation()}
      >
        <form onSubmit={handleSubmit} className="flex items-center border-b border-sand-200 px-4 dark:border-obsidian-700">
          <Search className="h-4.5 w-4.5 text-stone-400" />
          <input
            type="text"
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search topics by name, concepts, or daily logs..."
            className="h-12 w-full bg-transparent px-3 text-sm text-stone-900 outline-none placeholder:text-stone-400 dark:text-[#f3f1ec]"
          />
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-stone-400 hover:bg-sand-100 dark:hover:bg-obsidian-800"
          >
            <X className="h-4 w-4" />
          </button>
        </form>

        <div className="max-h-96 overflow-y-auto p-2">
          {!query.trim() && (
            <div className="px-3 py-6 text-center text-xs text-stone-500 dark:text-stone-400">
              Type a topic name (e.g., <span className="font-semibold">Graph</span>,{" "}
              <span className="font-semibold">Gossip</span>, <span className="font-semibold">Indexing</span>) or press{" "}
              <kbd className="rounded border border-sand-300 px-1.5 py-0.5 text-[10px] dark:border-obsidian-600">Enter</kbd>{" "}
              for full search.
            </div>
          )}

          {loading && <div className="px-3 py-4 text-xs text-stone-400">Searching...</div>}

          {error && !loading && (
            <div
              role="alert"
              className="mx-1 my-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2.5 text-xs text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-300"
            >
              Search failed: {error}
            </div>
          )}

          {results && !loading && (
            <div className="space-y-2">
              {results.topics.length > 0 && (
                <div>
                  <div className="px-2.5 py-1 text-[11px] font-bold uppercase tracking-wider text-stone-400">
                    Topics by Name
                  </div>
                  {results.topics.slice(0, 6).map((t) => (
                    <button
                      key={`t-${t.id}`}
                      type="button"
                      onClick={() => {
                        onClose();
                        onNavigate("topic", { topicId: t.id });
                      }}
                      className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-sm hover:bg-sand-100 dark:hover:bg-obsidian-800"
                    >
                      <span className="flex items-center gap-2">
                        <BookOpen className="h-4 w-4 text-sage-600 dark:text-sage-400" />
                        <span
                          className="rounded-full px-2 py-0.5 text-[10px] font-semibold text-white"
                          style={{ backgroundColor: t.subject_color }}
                        >
                          {t.subject_name}
                        </span>
                        <span className="font-semibold text-stone-800 dark:text-[#eceae4]">
                          <HighlightMatch text={t.name} query={query} />
                        </span>
                      </span>
                      <span className="text-xs text-stone-400">{t.concept_count} concepts</span>
                    </button>
                  ))}
                </div>
              )}

              {results.concepts.length > 0 && (
                <div>
                  <div className="px-2.5 py-1 text-[11px] font-bold uppercase tracking-wider text-stone-400">
                    Concepts
                  </div>
                  {results.concepts.slice(0, 5).map((c) => (
                    <button
                      key={`c-${c.id}`}
                      type="button"
                      onClick={() => {
                        onClose();
                        onNavigate("study", {
                          studyKind: "concept",
                          studyId: c.id,
                          topicId: c.topic_id,
                          studyMode: c.note_file || c.study_markdown ? "read" : "edit",
                        });
                      }}
                      className="flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-left text-sm hover:bg-sand-100 dark:hover:bg-obsidian-800"
                    >
                      <span className="flex min-w-0 flex-1 items-start gap-2">
                        <FileText className="mt-0.5 h-4 w-4 shrink-0 text-sage-600 dark:text-sage-400" />
                        <span className="min-w-0 flex-1">
                          <span className="flex flex-wrap items-center gap-1.5">
                            <span className="font-medium text-stone-800 dark:text-[#eceae4]">
                              <HighlightMatch text={c.title} query={query} />
                            </span>
                            <span className="text-xs text-stone-400">in {c.topic_name}</span>
                          </span>
                          {c.match_snippet && (
                            <span className="mt-0.5 block line-clamp-1 text-xs text-stone-500 dark:text-stone-400">
                              <HighlightMatch text={c.match_snippet} query={query} />
                            </span>
                          )}
                        </span>
                      </span>
                      <span className="shrink-0 text-xs font-semibold text-sage-700 dark:text-sage-300">
                        Study →
                      </span>
                    </button>
                  ))}
                </div>
              )}

              {results.logs.length > 0 && (
                <div>
                  <div className="px-2.5 py-1 text-[11px] font-bold uppercase tracking-wider text-stone-400">
                    Daily Logs
                  </div>
                  {results.logs.slice(0, 4).map((l) => (
                    <button
                      key={`l-${l.id}`}
                      type="button"
                      onClick={() => {
                        onClose();
                        onNavigate("daily", { date: l.learned_date });
                      }}
                      className="flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-left text-sm hover:bg-sand-100 dark:hover:bg-obsidian-800"
                    >
                      <span className="flex min-w-0 flex-1 items-start gap-2">
                        <Calendar className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
                        <span className="min-w-0 flex-1">
                          <span className="block font-medium text-stone-800 dark:text-[#eceae4]">
                            <HighlightMatch text={l.title} query={query} />
                          </span>
                          {l.match_snippet && (
                            <span className="mt-0.5 block line-clamp-1 text-xs text-stone-500 dark:text-stone-400">
                              <HighlightMatch text={l.match_snippet} query={query} />
                            </span>
                          )}
                        </span>
                      </span>
                      <span className="shrink-0 font-mono text-xs text-stone-400">{l.learned_date}</span>
                    </button>
                  ))}
                </div>
              )}

              {results.topics.length === 0 && results.concepts.length === 0 && results.logs.length === 0 && (
                <div className="px-3 py-6 text-center text-sm text-stone-500 dark:text-stone-400">
                  No matches found for &ldquo;{query}&rdquo;
                </div>
              )}

              <button
                type="button"
                onClick={handleSubmit}
                className="flex w-full items-center justify-center gap-1.5 border-t border-sand-200 py-2.5 text-xs font-semibold text-sage-700 hover:bg-sage-50 dark:border-obsidian-700 dark:text-sage-300 dark:hover:bg-obsidian-800"
              >
                Open full search page <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
