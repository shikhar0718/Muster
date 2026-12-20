import { useState } from "react";
import { BookOpen, FileText, Plus } from "lucide-react";
import { api, errorMessage } from "../../lib/api";
import { MasteryBadge } from "../../components/common/Cards";
import ConfirmModal from "../../components/common/ConfirmModal";
import MarkdownRenderer from "../../components/common/MarkdownRenderer";
import type { Concept, MasteryLevel, NavigateFn, ShowToastFn } from "../../types";

export interface TopicConceptsSectionProps {
  topicId: number;
  concepts: Concept[];
  onNavigate: NavigateFn;
  onOpenConceptModal: (topicId: number, existing: Concept | null) => void;
  onRefresh: () => void;
  showToast: ShowToastFn;
}

export default function TopicConceptsSection({
  topicId,
  concepts,
  onNavigate,
  onOpenConceptModal,
  onRefresh,
  showToast,
}: TopicConceptsSectionProps) {
  const [confirmConcept, setConfirmConcept] = useState<Concept | null>(null);

  const cycleMastery = async (concept: Concept) => {
    const order: MasteryLevel[] = ["learning", "familiar", "mastered"];
    const next = order[(order.indexOf(concept.mastery) + 1) % order.length];
    try {
      await api(`/api/concepts/${concept.id}`, { method: "PATCH", body: { mastery: next } });
      onRefresh();
    } catch (err) {
      showToast(errorMessage(err), true);
    }
  };

  const deleteConcept = async (conceptId: number) => {
    try {
      await api(`/api/concepts/${conceptId}`, { method: "DELETE" });
      showToast("Concept deleted");
      setConfirmConcept(null);
      onRefresh();
    } catch (err) {
      showToast(errorMessage(err), true);
    }
  };

  return (
    <section className="rounded-2xl border border-sand-200 bg-white p-5 shadow-xs dark:border-obsidian-700 dark:bg-obsidian-900">
      <div className="mb-4 flex items-center justify-between gap-2">
        <h2 className="text-base font-bold text-stone-900 dark:text-[#f3f1ec]">
          Concepts ({concepts.length})
        </h2>
        <button
          type="button"
          onClick={() => onOpenConceptModal(topicId, null)}
          className="inline-flex items-center gap-1.5 rounded-xl bg-sage-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-sage-700 dark:hover:bg-sage-500"
        >
          <Plus className="h-3.5 w-3.5" />
          Add Concept
        </button>
      </div>

      {concepts.length === 0 ? (
        <p className="text-sm text-stone-400">No concepts added to this topic yet.</p>
      ) : (
        <div className="space-y-3">
          {concepts.map((c) => (
            <div
              key={c.id}
              className="rounded-xl border border-sand-200 bg-sand-50/70 p-4 dark:border-obsidian-700 dark:bg-obsidian-800/75"
            >
              <div className="mb-2 flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h3 className="text-base font-bold text-stone-900 dark:text-[#f3f1ec]">{c.title}</h3>
                  <div className="mt-1 flex flex-wrap items-center gap-2">
                    {c.log_date && (
                      <button
                        type="button"
                        onClick={() => onNavigate("daily", { date: c.log_date || undefined })}
                        className="text-xs text-stone-500 hover:text-sage-700 dark:text-stone-400 dark:hover:text-sage-300"
                      >
                        Learned on <span className="font-mono">{c.log_date}</span>
                      </button>
                    )}
                    {c.note_file && (
                      <span className="inline-flex items-center gap-1 rounded-md border border-sand-200 bg-white px-2 py-0.5 font-mono text-[11px] text-stone-600 dark:border-obsidian-700 dark:bg-obsidian-900 dark:text-stone-300">
                        <FileText className="h-3 w-3 text-sage-600 dark:text-sage-400" />
                        {c.note_file}
                      </span>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() =>
                      onNavigate("study", {
                        studyKind: "concept",
                        studyId: c.id,
                        topicId,
                        studyMode: c.has_markdown ? "read" : "edit",
                      })
                    }
                    className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-semibold transition ${
                      c.has_markdown
                        ? "bg-sage-600 text-white hover:bg-sage-700 dark:hover:bg-sage-500"
                        : "border border-sand-200 bg-white text-stone-700 hover:bg-sand-100 dark:border-obsidian-700 dark:bg-obsidian-900 dark:text-stone-200 dark:hover:bg-obsidian-700"
                    }`}
                  >
                    <BookOpen className="h-3.5 w-3.5" />
                    {c.has_markdown ? "Open & Study .md" : "＋ Add .md Study Note"}
                  </button>
                  <MasteryBadge mastery={c.mastery} onClick={() => cycleMastery(c)} />
                  <button
                    type="button"
                    onClick={() => onOpenConceptModal(topicId, c)}
                    className="rounded-lg px-2 py-1 text-xs font-medium text-stone-600 hover:bg-sand-200/70 dark:text-stone-300 dark:hover:bg-obsidian-700"
                  >
                    Edit
                  </button>
                  <button
                    type="button"
                    aria-label={`Delete concept ${c.title}`}
                    title="Delete concept"
                    onClick={() => setConfirmConcept(c)}
                    className="rounded-lg px-2 py-1 text-xs font-medium text-rose-600 hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-500/15"
                  >
                    ✕
                  </button>
                </div>
              </div>

              {c.explanation ? (
                <MarkdownRenderer content={c.explanation} />
              ) : (
                <p className="text-xs text-stone-400">No short summary added.</p>
              )}

              {c.example && (
                <pre className="mt-2.5 overflow-x-auto rounded-xl border border-sage-800/30 bg-[#18221e] p-3 font-mono text-xs text-[#eaf2ee] dark:border-obsidian-700 dark:bg-[#0b0d0c]">
                  {c.example}
                </pre>
              )}
            </div>
          ))}
        </div>
      )}

      <ConfirmModal
        open={Boolean(confirmConcept)}
        title="Delete Concept"
        message={
          confirmConcept
            ? `Delete concept "${confirmConcept.title}"? Any linked Markdown file on disk stays unless removed separately.`
            : ""
        }
        confirmLabel="Delete Concept"
        destructive
        onCancel={() => setConfirmConcept(null)}
        onConfirm={() => (confirmConcept ? deleteConcept(confirmConcept.id) : undefined)}
      />
    </section>
  );
}
