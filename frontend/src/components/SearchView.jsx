import React, { useEffect, useState } from "react";
import { Search } from "lucide-react";
import { api } from "../api";
import { MasteryBadge, TopicCard } from "./Cards";
import { HighlightMatch } from "./CommandSearchModal";

export default function SearchView({
  subjects,
  initialQuery = "",
  onNavigate,
}) {
  const [query, setQuery] = useState(initialQuery);
  const [subjectFilter, setSubjectFilter] = useState(null);
  const [includeContent, setIncludeContent] = useState(false);
  const [topicResults, setTopicResults] = useState([]);
  const [unified, setUnified] = useState(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    setQuery(initialQuery);
  }, [initialQuery]);

  useEffect(() => {
    let cancelled = false;
    const timer = setTimeout(async () => {
      setLoading(true);
      try {
        const params = new URLSearchParams();
        params.set("q", query.trim());
        if (subjectFilter !== null) params.set("subject_id", String(subjectFilter));
        if (includeContent) params.set("include_content", "true");

        const [tRes, allRes] = await Promise.all([
          api(`/api/topics/search?${params.toString()}`),
          query.trim() ? api(`/api/search?q=${encodeURIComponent(query.trim())}`) : Promise.resolve(null),
        ]);
        if (!cancelled) {
          setTopicResults(tRes.topics || []);
          setUnified(allRes);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }, 120);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [query, subjectFilter, includeContent]);

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white">
          Search Topics
        </h1>
        <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">
          Find topics immediately by name, or expand to match concepts, `.md` study files, tags, and notes.
        </p>
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
        <div className="grid grid-cols-1 items-end gap-4 md:grid-cols-2">
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-slate-600 dark:text-slate-300">
              Topic name or keyword
            </label>
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                autoFocus
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Type a topic name (e.g. Gossip, Dijkstra, Indexing)..."
                className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2.5 pl-9 pr-3 text-sm text-slate-900 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              />
            </div>
          </div>

          <label className="flex h-10 cursor-pointer items-center gap-2 text-sm text-slate-700 dark:text-slate-300">
            <input
              type="checkbox"
              checked={includeContent}
              onChange={(e) => setIncludeContent(e.target.checked)}
              className="h-4 w-4 rounded border-slate-300 text-indigo-600"
            />
            Also search inside concepts, study `.md` files, tags &amp; notes
          </label>
        </div>

        <div className="mt-4 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setSubjectFilter(null)}
            className={`rounded-full px-3 py-1 text-xs font-semibold transition ${
              subjectFilter === null
                ? "bg-indigo-600 text-white"
                : "border border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
            }`}
          >
            All Subjects
          </button>
          {subjects.map((s) => (
            <button
              key={s.id}
              type="button"
              onClick={() => setSubjectFilter(s.id)}
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold transition ${
                subjectFilter === s.id
                  ? "bg-indigo-600 text-white"
                  : "border border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
              }`}
            >
              <span className="h-2 w-2 rounded-full" style={{ backgroundColor: s.color }} />
              {s.name}
            </button>
          ))}
        </div>
      </div>

      <div className="text-xs text-slate-500 dark:text-slate-400">
        {loading
          ? "Searching..."
          : `Showing ${topicResults.length} ${topicResults.length === 1 ? "topic" : "topics"}${
              query.trim() ? ` matching "${query.trim()}"` : ""
            }`}
      </div>

      {topicResults.length > 0 ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {topicResults.map((t) => (
            <TopicCard
              key={t.id}
              topic={t}
              highlightQuery={query.trim()}
              onOpenTopic={(tid) => onNavigate("topic", { topicId: tid })}
            />
          ))}
        </div>
      ) : (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center dark:border-slate-700 dark:bg-slate-900">
          <h3 className="text-base font-bold text-slate-900 dark:text-white">No topics found</h3>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Try another keyword or enable &ldquo;Also search inside concepts, study `.md` files, tags &amp; notes&rdquo;.
          </p>
        </div>
      )}

      {unified && (unified.concepts?.length > 0 || unified.logs?.length > 0) && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
            <h3 className="mb-3 text-sm font-bold text-slate-900 dark:text-white">
              Matching Concepts ({unified.concepts.length})
            </h3>
            {unified.concepts.length === 0 ? (
              <p className="text-xs text-slate-400">None</p>
            ) : (
              <div className="space-y-2">
                {unified.concepts.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() =>
                      onNavigate("study", {
                        studyKind: "concept",
                        studyId: c.id,
                        topicId: c.topic_id,
                        studyMode: c.note_file || c.study_markdown ? "read" : "edit",
                      })
                    }
                    className="flex w-full items-center justify-between rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2 text-left hover:border-indigo-300 dark:border-slate-800 dark:bg-slate-800/40"
                  >
                    <div>
                      <div className="text-sm font-semibold text-slate-900 dark:text-white">
                        <HighlightMatch text={c.title} query={query} />
                      </div>
                      <div className="text-xs text-slate-500">
                        {c.subject_name} / {c.topic_name}
                      </div>
                    </div>
                    <MasteryBadge mastery={c.mastery} />
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
            <h3 className="mb-3 text-sm font-bold text-slate-900 dark:text-white">
              Matching Daily Logs ({unified.logs.length})
            </h3>
            {unified.logs.length === 0 ? (
              <p className="text-xs text-slate-400">None</p>
            ) : (
              <div className="space-y-2">
                {unified.logs.map((l) => (
                  <button
                    key={l.id}
                    type="button"
                    onClick={() => onNavigate("daily", { date: l.learned_date })}
                    className="flex w-full items-center justify-between rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2 text-left hover:border-indigo-300 dark:border-slate-800 dark:bg-slate-800/40"
                  >
                    <div>
                      <div className="text-sm font-semibold text-slate-900 dark:text-white">
                        <HighlightMatch text={l.title} query={query} />
                      </div>
                      <div className="font-mono text-xs text-slate-500">
                        {l.learned_date} · {l.topic_name}
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
