import { useState } from "react";

// Renders one retrieved chunk exactly as returned by rag-service/ChromaDB —
// the `text` shown here is never reconstructed from the repo in the
// frontend, it's the literal `text` field from the retrieval response
// (spec section 7: "prove what retrieval actually returned").
export default function ChunkCard({ result, forceOpen }) {
  const [open, setOpen] = useState(false);
  const expanded = forceOpen ?? open;

  return (
    <div className="card overflow-hidden">
      <button
        onClick={() => setOpen((o) => !o)}
        className="w-full flex items-center justify-between gap-3 px-3.5 py-2.5 text-left"
      >
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-xs">
            <span className="text-muted shrink-0">#{result.rank}</span>
            <span className="mono text-ink truncate">{result.file}</span>
            {result.line_range && <span className="text-muted shrink-0">:{result.line_range}</span>}
          </div>
          <div className="flex items-center gap-2 mt-1 text-[11px] text-muted">
            {result.type && <span className="px-1.5 py-0.5 rounded bg-surface2">{result.type}</span>}
            {result.chunk_id && <span className="mono truncate max-w-[200px]">{result.chunk_id}</span>}
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <span className="text-xs font-medium text-ink">
            {typeof result.relevance_score === "number" ? `${(result.relevance_score * 100).toFixed(0)}%` : "—"}
          </span>
          <span className="text-muted text-xs">{expanded ? "▲" : "▼"}</span>
        </div>
      </button>
      {expanded && (
        <div className="border-t border-border px-3.5 py-3">
          <pre className="mono text-xs whitespace-pre-wrap overflow-x-auto text-ink/90">{result.text}</pre>
        </div>
      )}
    </div>
  );
}
