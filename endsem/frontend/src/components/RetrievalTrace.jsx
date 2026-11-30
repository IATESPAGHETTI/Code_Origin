import { useState } from "react";
import ChunkCard from "./ChunkCard.jsx";
import EmptyState from "./EmptyState.jsx";

function Stat({ label, value }) {
  return (
    <div>
      <div className="text-[11px] uppercase tracking-wide text-muted">{label}</div>
      <div className="text-sm font-medium text-ink mt-0.5">{value ?? "—"}</div>
    </div>
  );
}

// Everything on this panel comes straight from rag-service's /retrieve
// response (via orchestrator -> api-gateway, unmodified) — spec sections
// 3-9: query, chunking strategy, ChromaDB collection, embedding info,
// retrieval timing, and every top-k chunk actually returned.
export default function RetrievalTrace({ retrieval }) {
  const [allOpen, setAllOpen] = useState(null); // null = per-card default, true/false = forced

  if (!retrieval) {
    return <EmptyState title="No retrieval trace yet" hint="Run Analyze to query rag-service and ChromaDB." />;
  }

  const cfg = retrieval.chunking_config;

  return (
    <div className="space-y-5">
      <div className="card p-4">
        <div className="text-[11px] uppercase tracking-wide text-muted mb-1.5">Query sent to rag-service</div>
        <div className="text-sm mono text-ink whitespace-pre-wrap">{retrieval.query}</div>
      </div>

      <div className="card p-4">
        <div className="text-sm font-medium text-ink mb-3">Chunking strategy</div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
          <Stat label="Strategy" value={retrieval.strategy} />
          <Stat label="Method" value={cfg?.method} />
          <Stat label="Chunk size" value={cfg?.chunk_size_chars ? `${cfg.chunk_size_chars} chars` : "n/a"} />
          <Stat label="Overlap" value={cfg?.overlap_chars ? `${cfg.overlap_chars} chars` : "n/a"} />
        </div>
      </div>

      <div className="card p-4">
        <div className="text-sm font-medium text-ink mb-3">Vector database</div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
          <Stat label="Store" value="ChromaDB" />
          <Stat label="Collection" value={retrieval.collection} />
          <Stat label="Collection size" value={retrieval.collection_size != null ? `${retrieval.collection_size} chunks` : null} />
          <Stat label="Top K" value={retrieval.top_k} />
          <Stat label="Returned" value={retrieval.result_count != null ? `${retrieval.result_count} chunks` : null} />
          <Stat
            label="Metadata filter"
            value={retrieval.metadata_filter ? Object.entries(retrieval.metadata_filter).map(([k, v]) => `${k} = ${v}`).join(", ") : "None"}
          />
          <Stat label="Embedding model" value={retrieval.embedding_model} />
          <Stat label="Embedding dims" value={retrieval.query_embedding_dims} />
        </div>
      </div>

      <div className="card p-4">
        <div className="text-sm font-medium text-ink mb-3">Retrieval timing</div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
          <Stat label="Query embedding" value={retrieval.query_embed_seconds != null ? `${Math.round(retrieval.query_embed_seconds * 1000)} ms` : null} />
          <Stat label="Vector search" value={retrieval.vector_search_seconds != null ? `${Math.round(retrieval.vector_search_seconds * 1000)} ms` : null} />
          <Stat label="Total retrieval" value={retrieval.total_retrieval_seconds != null ? `${Math.round(retrieval.total_retrieval_seconds * 1000)} ms` : null} />
        </div>
      </div>

      <div>
        <div className="flex items-center justify-between mb-2">
          <div className="text-sm font-medium text-ink">
            Retrieved chunks ({retrieval.results?.length ?? 0})
          </div>
          <div className="flex gap-2 text-xs">
            <button onClick={() => setAllOpen(true)} className="text-muted hover:text-ink">Expand all</button>
            <span className="text-border">·</span>
            <button onClick={() => setAllOpen(false)} className="text-muted hover:text-ink">Collapse all</button>
          </div>
        </div>
        {retrieval.results?.length ? (
          <div className="space-y-2">
            {retrieval.results.map((r) => (
              <ChunkCard key={r.chunk_id} result={r} forceOpen={allOpen === null ? undefined : allOpen} />
            ))}
          </div>
        ) : (
          <div className="text-sm text-muted">No chunks retrieved for this query.</div>
        )}
      </div>
    </div>
  );
}
