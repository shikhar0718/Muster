import { useEffect, useId, useState } from "react";

export interface MermaidBlockProps {
  chart: string;
}

export default function MermaidBlock({ chart }: MermaidBlockProps) {
  const rawId = useId();
  const baseId = `mermaid-${rawId.replace(/[^a-zA-Z0-9_-]/g, "")}`;
  const [svg, setSvg] = useState("");
  const [error, setError] = useState("");
  const [isDark, setIsDark] = useState(() =>
    typeof document !== "undefined" && document.documentElement.classList.contains("dark")
  );

  useEffect(() => {
    if (typeof document === "undefined") return;
    const root = document.documentElement;
    const syncTheme = () => setIsDark(root.classList.contains("dark"));
    syncTheme();
    const observer = new MutationObserver(syncTheme);
    observer.observe(root, { attributes: true, attributeFilter: ["class"] });
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    let cancelled = false;
    const trimmed = chart.trim();
    if (!trimmed) {
      setSvg("");
      setError("");
      return;
    }

    (async () => {
      try {
        const mod = await import("mermaid");
        const mermaid = mod.default;
        mermaid.initialize({
          startOnLoad: false,
          securityLevel: "strict",
          theme: isDark ? "dark" : "neutral",
          fontFamily: "Inter, -apple-system, BlinkMacSystemFont, sans-serif",
        });
        const uniqueId = `${baseId}-${Date.now()}-${Math.floor(Math.random() * 10000)}`;
        const result = await mermaid.render(uniqueId, trimmed);
        if (!cancelled) {
          setSvg(result.svg);
          setError("");
        }
      } catch (err) {
        if (!cancelled) {
          setSvg("");
          setError(err instanceof Error ? err.message : "Invalid Mermaid diagram syntax");
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [chart, isDark, baseId]);

  if (error) {
    return (
      <div
        data-highlight-ignore="true"
        className="my-3 rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-950 dark:border-amber-500/40 dark:bg-amber-500/10 dark:text-amber-200"
      >
        <div className="mb-1.5 font-semibold">Mermaid diagram preview error: {error}</div>
        <pre className="overflow-x-auto rounded-lg bg-[#18221e] p-2.5 font-mono text-[11px] text-[#eaf2ee] dark:bg-[#0b0d0c]">
          <code>{chart}</code>
        </pre>
      </div>
    );
  }

  if (!svg) {
    return (
      <div
        data-highlight-ignore="true"
        className="my-3 flex h-24 items-center justify-center rounded-xl border border-sand-200 bg-sand-50 text-xs text-stone-400 dark:border-obsidian-700 dark:bg-obsidian-900"
      >
        Rendering diagram...
      </div>
    );
  }

  return (
    <div
      data-highlight-ignore="true"
      className="my-3 overflow-x-auto rounded-xl border border-sand-200 bg-white p-4 text-center shadow-xs dark:border-obsidian-700 dark:bg-obsidian-900 [&>svg]:mx-auto [&>svg]:max-w-full"
      dangerouslySetInnerHTML={{ __html: svg }}
    />
  );
}
