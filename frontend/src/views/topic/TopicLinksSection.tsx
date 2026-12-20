import { ExternalLink, Link2, Plus } from "lucide-react";
import { api, errorMessage, safeUrl } from "../../lib/api";
import type { NavigateFn, ShowToastFn, TopicDetail } from "../../types";

export interface TopicLinksSectionProps {
  topic: TopicDetail;
  onNavigate: NavigateFn;
  onOpenResourceModal: (topicId: number) => void;
  onOpenLinkTopicModal: (topic: TopicDetail) => void;
  onRefresh: () => void;
  showToast: ShowToastFn;
}

export default function TopicLinksSection({
  topic,
  onNavigate,
  onOpenResourceModal,
  onOpenLinkTopicModal,
  onRefresh,
  showToast,
}: TopicLinksSectionProps) {
  const deleteResource = async (resId: number) => {
    try {
      await api(`/api/resources/${resId}`, { method: "DELETE" });
      showToast("Resource removed");
      onRefresh();
    } catch (err) {
      showToast(errorMessage(err), true);
    }
  };

  const unlinkTopic = async (relatedId: number) => {
    try {
      await api(`/api/topics/${topic.id}/relations/${relatedId}`, { method: "DELETE" });
      showToast("Topic unlinked");
      onRefresh();
    } catch (err) {
      showToast(errorMessage(err), true);
    }
  };

  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
      <section className="rounded-2xl border border-sand-200 bg-white p-5 shadow-xs dark:border-obsidian-700 dark:bg-obsidian-900">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-base font-bold text-stone-900 dark:text-[#f3f1ec]">
            Related Resources ({topic.resources.length})
          </h2>
          <button
            type="button"
            onClick={() => onOpenResourceModal(topic.id)}
            className="inline-flex items-center gap-1 rounded-xl border border-sand-200 bg-sand-50 px-3 py-1.5 text-xs font-semibold text-stone-700 hover:bg-sand-100 dark:border-obsidian-700 dark:bg-obsidian-800 dark:text-stone-200 dark:hover:bg-obsidian-700"
          >
            <Plus className="h-3.5 w-3.5" />
            Add Resource
          </button>
        </div>
        {topic.resources.length === 0 ? (
          <p className="text-sm text-stone-400">No links, books, or code references attached yet.</p>
        ) : (
          <div className="space-y-2">
            {topic.resources.map((r) => {
              const url = safeUrl(r.url);
              return (
                <div
                  key={r.id}
                  className="flex items-start justify-between gap-2 rounded-xl border border-sand-200 bg-sand-50/70 p-3 dark:border-obsidian-700 dark:bg-obsidian-800/75"
                >
                  <div className="min-w-0">
                    <span className="mr-2 rounded-full bg-sand-200 px-2 py-0.5 text-[10px] font-bold uppercase text-stone-700 dark:bg-obsidian-700 dark:text-stone-200">
                      {r.kind}
                    </span>
                    {url ? (
                      <a
                        href={url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-sm font-semibold text-sage-700 hover:underline dark:text-sage-300"
                      >
                        {r.title}
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    ) : (
                      <span className="text-sm font-semibold text-stone-800 dark:text-[#eceae4]">
                        {r.title}
                      </span>
                    )}
                    {r.notes && (
                      <p className="mt-1 text-xs text-stone-500 dark:text-stone-400">{r.notes}</p>
                    )}
                  </div>
                  <button
                    type="button"
                    aria-label={`Delete resource ${r.title}`}
                    title="Delete resource"
                    onClick={() => deleteResource(r.id)}
                    className="rounded-lg px-2 py-0.5 text-xs text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-500/15"
                  >
                    ✕
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </section>

      <section className="rounded-2xl border border-sand-200 bg-white p-5 shadow-xs dark:border-obsidian-700 dark:bg-obsidian-900">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-base font-bold text-stone-900 dark:text-[#f3f1ec]">
            Related Topics ({topic.related_topics.length})
          </h2>
          <button
            type="button"
            onClick={() => onOpenLinkTopicModal(topic)}
            className="inline-flex items-center gap-1 rounded-xl border border-sand-200 bg-sand-50 px-3 py-1.5 text-xs font-semibold text-stone-700 hover:bg-sand-100 dark:border-obsidian-700 dark:bg-obsidian-800 dark:text-stone-200 dark:hover:bg-obsidian-700"
          >
            <Link2 className="h-3.5 w-3.5" />
            Link Topic
          </button>
        </div>
        {topic.related_topics.length === 0 ? (
          <p className="text-sm text-stone-400">No cross-linked topics yet.</p>
        ) : (
          <div className="space-y-2">
            {topic.related_topics.map((rt) => (
              <div
                key={rt.id}
                className="flex items-center justify-between gap-2 rounded-xl border border-sand-200 bg-sand-50/70 p-3 dark:border-obsidian-700 dark:bg-obsidian-800/75"
              >
                <button
                  type="button"
                  onClick={() => onNavigate("topic", { topicId: rt.id })}
                  className="min-w-0 flex-1 text-left"
                >
                  <div className="flex items-center gap-2">
                    <span
                      className="rounded-full px-2 py-0.5 text-[10px] font-semibold text-white"
                      style={{ backgroundColor: rt.subject_color }}
                    >
                      {rt.subject_name}
                    </span>
                    <span className="truncate text-sm font-semibold text-stone-800 hover:text-sage-700 dark:text-[#eceae4] dark:hover:text-sage-300">
                      {rt.name}
                    </span>
                  </div>
                  {rt.relation_note && (
                    <p className="mt-1 text-xs text-stone-500 dark:text-stone-400">
                      {rt.relation_note}
                    </p>
                  )}
                </button>
                <button
                  type="button"
                  aria-label={`Unlink topic ${rt.name}`}
                  title="Unlink topic"
                  onClick={() => unlinkTopic(rt.id)}
                  className="rounded-lg px-2 py-0.5 text-xs text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-500/15"
                >
                  ✕
                </button>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
