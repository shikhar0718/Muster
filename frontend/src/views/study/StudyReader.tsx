import { Pencil, Sparkles, Upload } from "lucide-react";
import MarkdownRenderer, { type MarkdownHeading } from "../../components/common/MarkdownRenderer";
import type { StudyDocument } from "../../types";

export interface StudyReaderProps {
  doc: StudyDocument;
  headings: MarkdownHeading[];
  onStartFromTemplate: () => void;
  onTriggerUpload: () => void;
  onSwitchToEdit: () => void;
}

export default function StudyReader({
  doc,
  headings,
  onStartFromTemplate,
  onTriggerUpload,
  onSwitchToEdit,
}: StudyReaderProps) {
  if (doc.content?.trim()) {
    return (
      <div className={headings.length > 0 ? "grid grid-cols-1 gap-5 lg:grid-cols-[240px_1fr]" : ""}>
        {headings.length > 0 && (
          <aside className="rounded-2xl border border-sand-200 bg-white p-4 shadow-xs dark:border-obsidian-700 dark:bg-obsidian-900 lg:sticky lg:top-20 lg:max-h-[calc(100vh-6rem)] lg:overflow-y-auto">
            <div className="mb-2 text-[11px] font-bold uppercase tracking-wider text-stone-400">
              Contents
            </div>
            <div className="space-y-0.5">
              {headings.map((h) => (
                <button
                  key={h.id}
                  type="button"
                  onClick={() =>
                    document.getElementById(h.id)?.scrollIntoView({ behavior: "smooth", block: "start" })
                  }
                  className={`block w-full truncate rounded-lg px-2 py-1 text-left text-xs text-stone-600 hover:bg-sand-100 hover:text-sage-700 dark:text-stone-300 dark:hover:bg-obsidian-800 dark:hover:text-sage-300 ${
                    h.level === 2 ? "pl-4" : h.level === 3 ? "pl-6 text-[11px]" : "font-semibold"
                  }`}
                >
                  {h.text}
                </button>
              ))}
            </div>
          </aside>
        )}

        <article className="rounded-2xl border border-sand-200 bg-white p-6 shadow-xs dark:border-obsidian-700 dark:bg-obsidian-900 sm:p-8">
          <MarkdownRenderer content={doc.content} prose />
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
