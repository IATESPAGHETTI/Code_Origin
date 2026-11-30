# rag-service

**Why it exists:** owns query processing, chunking-strategy choice, and
retrieval ranking. It is deliberately *not* the service that talks to
ChromaDB — that boundary lives in embedding-service so retrieval logic
and vector storage can change independently.

**Receives:** `/index {strategy}` and `/retrieve {query, top_k,
content_type, strategy}` from the Orchestrator/API Gateway.

**Produces:** ranked chunks with `{file, line_range, chunk_id,
relevance_score}` — see `RAG.md` at the repo root for the full
contract. Also exposes `/evaluate/chunking` and `/evaluate/retrieval`,
which run the real ground-truth question set in `ground_truth.py`
against both chunking strategies / both retrieval methods and return
measured precision@k, latency, and context size (§13-14).

**Called by:** Orchestrator, API Gateway.

**Calls:** embedding-service only.

**Failure mode:** embedding-service unreachable -> 502 with detail
(never a fabricated empty result).
