import { useEffect, useState } from "react";
import { Search } from "lucide-react";
import { api, errorMessage } from "../lib/api";
import { MasteryBadge, TopicCard } from "../components/common/Cards";
import { HighlightMatch } from "../components/common/CommandSearchModal";
import type { NavigateFn, SearchResponse, Subject, Topic } from "../types";

export interface SearchViewProps {
  subjects: Subject[];
  initialQuery?: string;
  initialNeedsReview?: boolean;
  onNavigate: NavigateFn;
}

export default function SearchView({
  subjects,
  initialQuery = "",
  initialNeedsReview = false,
  onNavigate,
}: SearchViewProps) {
  const [query, setQuery] = useState(initialQuery);
  const [subjectFilter, setSubjectFilter] = useState<number | null>(null);
  const [includeContent, setIncludeContent] = useState(false);
  const [needsReview, setNeedsReview] = useState(initialNeedsReview);
  const [topicResults, setTopicResults] = useState<Topic[]>([]);
  const [unified, setUnified] = useState<SearchResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    setQuery(initialQuery);
  }, [initialQuery]);

  useEffect(() => {
    setNeedsReview(initialNeedsReview);
  }, [initialNeedsReview]);

  useEffect(() => {
    let cancelled = false;
    const timer = setTimeout(async () => {
      setLoading(true);
      setError("");
      try {
        const params = new URLSearchParams();
        params.set("q", query.trim());
        if (subjectFilter !== null) params.set("subject_id", String(subjectFilter));
        if (includeContent) params.set("include_content", "true");
        if (needsReview) params.set("needs_review", "true");

        const unifiedParams = new URLSearchParams();
        if (query.trim()) unifiedParams.set("q", query.trim());
        if (needsReview) unifiedParams.set("mastery", "learning");
        const shouldFetchUnified = Boolean(query.trim() || needsReview);

        const [tRes, allRes] = await Promise.all([
          api<{ topics?: Topic[] }>(`/api/topics/search?${params.toString()}`),
          shouldFetchUnified
            ? api<SearchResponse>(`/api/search?${unifiedParams.toString()}`)
            : Promise.resolve(null),
        ]);
        if (!cancelled) {
          setTopicResults(tRes.topics || []);
          setUnified(allRes);
          if (query !== initialQuery || needsReview !== initialNeedsReview) {
            onNavigate("search", { query, needsReview, replace: true });
          }
        }
      } catch (err) {
        if (!cancelled) {
          setError(errorMessage(err));
          setTopicResults([]);
          setUnified(null);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }, 120);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [query, subjectFilter, includeContent, needsReview, initialQuery, initialNeedsReview, onNavigate]);

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-extrabold tracking-tight text-stone-900 dark:text-[#f3f1ec]">
          Search Topics
        </h1>
        <p className="mt-0.5 text-sm text-stone-500 dark:text-stone-400">
          Find topics immediately by name, or expand to match concepts, `.md` study files, tags, and notes.
        </p>
      </div>

      <div className="rounded-2xl border border-sand-200 bg-white p-5 shadow-xs dark:border-obsidian-700 dark:bg-obsidian-900">
        <div className="grid grid-cols-1 items-end gap-4 md:grid-cols-2">
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-stone-600 dark:text-stone-300">
              Topic name or keyword
            </label>
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400" />
              <input
                type="search"
                autoFocus
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Type a topic name (e.g. Gossip, Dijkstra, Indexing)..."
                className="w-full rounded-xl border border-sand-200 bg-sand-50 py-2.5 pl-9 pr-3 text-sm text-stone-900 outline-none focus:border-sage-600 focus:ring-2 focus:ring-sage-600/20 dark:border-obsidian-700 dark:bg-obsidian-800 dark:text-[#f3f1ec] dark:placeholder:text-stone-500 dark:focus:border-sage-400"
              />
            </div>
          </div>

          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-5">
            <label className="flex h-10 cursor-pointer items-center gap-2 text-sm text-stone-700 dark:text-stone-300">
              <input
                type="checkbox"
                checked={includeContent}
                onChange={(e) => setIncludeContent(e.target.checked)}
                className="h-4 w-4 rounded border-sand-300 accent-sage-600"
              />
              Search notes &amp; `.md`
            </label>
            <label className="flex h-10 cursor-pointer items-center gap-2 text-sm font-medium text-amber-800 dark:text-amber-300">
              <input
                type="checkbox"
                checked={needsReview}
                onChange={(e) => setNeedsReview(e.target.checked)}
                className="h-4 w-4 rounded border-amber-300 accent-amber-600"
              />
              Needs Review only (learning)
            </label>
          </div>
        </div>

        <div className="mt-4 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setSubjectFilter(null)}
            className={`rounded-full px-3 py-1 text-xs font-semibold transition ${
              subjectFilter === null
                ? "bg-sage-600 text-white"
                : "border border-sand-200 bg-sand-50 text-stone-600 hover:bg-sand-100 dark:border-obsidian-700 dark:bg-obsidian-800 dark:text-stone-300 dark:hover:bg-obsidian-700"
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
                  ? "bg-sage-600 text-white"
                  : "border border-sand-200 bg-sand-50 text-stone-600 hover:bg-sand-100 dark:border-obsidian-700 dark:bg-obsidian-800 dark:text-stone-300 dark:hover:bg-obsidian-700"
              }`}
            >
              <span className="h-2 w-2 rounded-full" style={{ backgroundColor: s.color }} />
              {s.name}
            </button>
          ))}
        </div>
      </div>

      <div className="text-xs text-stone-500 dark:text-stone-400">
        {loading
          ? "Searching..."
          : `Showing ${topicResults.length} ${topicResults.length === 1 ? "topic" : "topics"}${
              query.trim() ? ` matching "${query.trim()}"` : ""
            }`}
      </div>

      {error ? (
        <div
          role="alert"
          className="rounded-2xl border border-rose-200 bg-rose-50 p-5 text-sm text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-300"
        >
          Search failed: {error}
        </div>
      ) : topicResults.length > 0 ? (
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
        <div className="rounded-2xl border border-dashed border-sand-300 bg-white p-10 text-center dark:border-obsidian-700 dark:bg-obsidian-900">
          <h3 className="text-base font-bold text-stone-900 dark:text-[#f3f1ec]">No topics found</h3>
          <p className="mt-1 text-sm text-stone-500 dark:text-stone-400">
            Try another keyword or enable &ldquo;Also search inside concepts, study `.md` files, tags &amp; notes&rdquo;.
          </p>
        </div>
      )}

      {unified && (unified.concepts.length > 0 || unified.logs.length > 0) && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
          <div className="rounded-2xl border border-sand-200 bg-white p-5 shadow-xs dark:border-obsidian-700 dark:bg-obsidian-900">
            <h3 className="mb-3 text-sm font-bold text-stone-900 dark:text-[#f3f1ec]">
              Matching Concepts ({unified.concepts.length})
            </h3>
            {unified.concepts.length === 0 ? (
              <p className="text-xs text-stone-400">None</p>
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
                    className="flex w-full items-start justify-between gap-2 rounded-xl border border-sand-200 bg-sand-50/70 px-3 py-2 text-left hover:border-sage-400 dark:border-obsidian-700 dark:bg-obsidian-800/80 dark:hover:border-sage-500/60 dark:hover:bg-obsidian-800"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-semibold text-stone-900 dark:text-[#f3f1ec]">
                        <HighlightMatch text={c.title} query={query} />
                      </div>
                      <div className="text-xs text-stone-500 dark:text-stone-400">
                        {c.subject_name} / {c.topic_name}
                      </div>
                      {c.match_snippet && (
                        <p className="mt-1 line-clamp-2 text-xs text-stone-600 dark:text-stone-300">
                          <HighlightMatch text={c.match_snippet} query={query} />
                        </p>
                      )}
                    </div>
                    <MasteryBadge mastery={c.mastery} />
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="rounded-2xl border border-sand-200 bg-white p-5 shadow-xs dark:border-obsidian-700 dark:bg-obsidian-900">
            <h3 className="mb-3 text-sm font-bold text-stone-900 dark:text-[#f3f1ec]">
              Matching Daily Logs ({unified.logs.length})
            </h3>
            {unified.logs.length === 0 ? (
              <p className="text-xs text-stone-400">None</p>
            ) : (
              <div className="space-y-2">
                {unified.logs.map((l) => (
                  <button
                    key={l.id}
                    type="button"
                    onClick={() => onNavigate("daily", { date: l.learned_date })}
                    className="flex w-full items-center justify-between rounded-xl border border-sand-200 bg-sand-50/70 px-3 py-2 text-left hover:border-sage-400 dark:border-obsidian-700 dark:bg-obsidian-800/80 dark:hover:border-sage-500/60 dark:hover:bg-obsidian-800"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-semibold text-stone-900 dark:text-[#f3f1ec]">
                        <HighlightMatch text={l.title} query={query} />
                      </div>
                      <div className="font-mono text-xs text-stone-500 dark:text-stone-400">
                        {l.learned_date} · {l.topic_name}
                      </div>
                      {l.match_snippet && (
                        <p className="mt-1 line-clamp-2 text-xs text-stone-600 dark:text-stone-300">
                          <HighlightMatch text={l.match_snippet} query={query} />
                        </p>
                      )}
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
