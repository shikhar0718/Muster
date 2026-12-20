export interface BootErrorCardProps {
  error: string;
  onRetry: () => void;
}

export default function BootErrorCard({ error, onRetry }: BootErrorCardProps) {
  const isStaleBackend = error.includes("/api/time");
  return (
    <div className="mx-auto mt-8 max-w-xl rounded-2xl border border-sand-200 bg-white p-6 shadow-sm dark:border-obsidian-700 dark:bg-obsidian-900">
      <h2 className="text-lg font-bold text-stone-900 dark:text-[#f3f1ec]">
        {isStaleBackend ? "Stale backend process running on port 8000" : "Backend server error"}
      </h2>
      <p className="mt-1 text-sm text-stone-500 dark:text-stone-400">
        {isStaleBackend
          ? "An older server.py process is still listening on port 8000 without /api/time. Close the old terminal/python process, then start python server.py again."
          : `The React UI could not initialize from the Python backend (${error}).`}
      </p>
      <pre className="mt-3 rounded-xl border border-obsidian-700 bg-[#0b0d0c] p-3 font-mono text-xs text-[#eaf2ee]">
        python server.py --open
      </pre>
      <button
        type="button"
        onClick={onRetry}
        className="mt-4 rounded-xl bg-sage-600 px-4 py-2 text-xs font-semibold text-white hover:bg-sage-700 dark:hover:bg-sage-500"
      >
        Retry Connection
      </button>
    </div>
  );
}
