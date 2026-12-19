import React, { useEffect, useState } from "react";
import { ArrowRight, BookOpen, Calendar, FileText, Search, X } from "lucide-react";
import { api } from "../api";

export function HighlightMatch({ text, query }) {
  const str = String(text || "");
  const q = (query || "").trim();
  if (!q) return <>{str}</>;
  const escaped = q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const parts = str.split(new RegExp(`(${escaped})`, "ig"));
  return (
    <>
      {parts.map((part, idx) =>
        part.toLowerCase() === q.toLowerCase() ? (
          <mark
            key={idx}
            className="rounded bg-amber-200/80 px-0.5 text-slate-900 dark:bg-amber-400/30 dark:text-amber-200"
          >
            {part}
          </mark>
        ) : (
          <React.Fragment key={idx}>{part}</React.Fragment>
        )
      )}
    </>
  );
}

export default function CommandSearchModal({ open, onClose, onNavigate }) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!open) return;
    setQuery("");
    setResults(null);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const q = query.trim();
    if (!q) {
      setResults(null);
      return;
    }
    const timer = setTimeout(async () => {
      setLoading(true);
      try {
        const res = await api(`/api/search?q=${encodeURIComponent(q)}`);
        setResults(res);
      } catch (_) {
        setResults(null);
      } finally {
        setLoading(false);
      }
    }, 120);
    return () => clearTimeout(timer);
  }, [query, open]);

  if (!open) return null;

  const handleSubmit = (e) => {
    e.preventDefault();
    onClose();
    onNavigate("search", { query: query.trim() });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-slate-950/60 px-4 pt-20 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-700 dark:bg-slate-900"
        onClick={(e) => e.stopPropagation()}
      >
        <form onSubmit={handleSubmit} className="flex items-center border-b border-slate-200 px-4 dark:border-slate-800">
          <Search className="h-4.5 w-4.5 text-slate-400" />
          <input
            type="text"
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search topics by name, concepts, or daily logs..."
            className="h-12 w-full bg-transparent px-3 text-sm text-slate-900 outline-none placeholder:text-slate-400 dark:text-slate-100"
          />
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="h-4 w-4" />
          </button>
        </form>

        <div className="max-h-96 overflow-y-auto p-2">
          {!query.trim() && (
            <div className="px-3 py-6 text-center text-xs text-slate-500 dark:text-slate-400">
              Type a topic name (e.g., <span className="font-semibold">Graph</span>,{" "}
              <span className="font-semibold">Gossip</span>, <span className="font-semibold">Indexing</span>) or press{" "}
              <kbd className="rounded border border-slate-300 px-1.5 py-0.5 text-[10px] dark:border-slate-700">Enter</kbd>{" "}
              for full search.
            </div>
          )}

          {loading && <div className="px-3 py-4 text-xs text-slate-400">Searching...</div>}

          {results && !loading && (
            <div className="space-y-2">
              {results.topics?.length > 0 && (
                <div>
                  <div className="px-2.5 py-1 text-[11px] font-bold uppercase tracking-wider text-slate-400">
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
                      className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-sm hover:bg-slate-100 dark:hover:bg-slate-800"
                    >
                      <span className="flex items-center gap-2">
                        <BookOpen className="h-4 w-4 text-indigo-500" />
                        <span
                          className="rounded-full px-2 py-0.5 text-[10px] font-semibold text-white"
                          style={{ backgroundColor: t.subject_color }}
                        >
                          {t.subject_name}
                        </span>
                        <span className="font-semibold text-slate-800 dark:text-slate-100">
                          <HighlightMatch text={t.name} query={query} />
                        </span>
                      </span>
                      <span className="text-xs text-slate-400">{t.concept_count} concepts</span>
                    </button>
                  ))}
                </div>
              )}

              {results.concepts?.length > 0 && (
                <div>
                  <div className="px-2.5 py-1 text-[11px] font-bold uppercase tracking-wider text-slate-400">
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
                      className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-sm hover:bg-slate-100 dark:hover:bg-slate-800"
                    >
                      <span className="flex items-center gap-2">
                        <FileText className="h-4 w-4 text-emerald-500" />
                        <span className="font-medium text-slate-800 dark:text-slate-100">
                          <HighlightMatch text={c.title} query={query} />
                        </span>
                        <span className="text-xs text-slate-400">in {c.topic_name}</span>
                      </span>
                      <span className="text-xs text-indigo-600 dark:text-indigo-400">Study →</span>
                    </button>
                  ))}
                </div>
              )}

              {results.logs?.length > 0 && (
                <div>
                  <div className="px-2.5 py-1 text-[11px] font-bold uppercase tracking-wider text-slate-400">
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
                      className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-sm hover:bg-slate-100 dark:hover:bg-slate-800"
                    >
                      <span className="flex items-center gap-2">
                        <Calendar className="h-4 w-4 text-sky-500" />
                        <span className="font-medium text-slate-800 dark:text-slate-100">
                          <HighlightMatch text={l.title} query={query} />
                        </span>
                      </span>
                      <span className="font-mono text-xs text-slate-400">{l.learned_date}</span>
                    </button>
                  ))}
                </div>
              )}

              {!results.topics?.length && !results.concepts?.length && !results.logs?.length && (
                <div className="px-3 py-6 text-center text-sm text-slate-500">
                  No matches found for &ldquo;{query}&rdquo;
                </div>
              )}

              <button
                type="button"
                onClick={handleSubmit}
                className="flex w-full items-center justify-center gap-1.5 border-t border-slate-200 py-2.5 text-xs font-semibold text-indigo-600 hover:bg-indigo-50/50 dark:border-slate-800 dark:text-indigo-400 dark:hover:bg-slate-800"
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
