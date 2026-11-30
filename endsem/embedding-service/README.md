# embedding-service

**Why it exists:** kept as an explicit abstraction (per spec §7.6) even
though it's CPU-only in this deployment — it is the *only* service that
knows about SentenceTransformer or talks to ChromaDB directly.

**Receives:** `/embed` (raw texts -> vectors), `/upsert` (texts+ids+meta
-> stored in a named ChromaDB collection), `/query` (a query string ->
ranked matches with metadata) from rag-service.

**Produces:** embedding vectors, or ranked ChromaDB matches with
`{chunk_id, text, metadata, distance, relevance_score}`.

**Called by:** rag-service (indexing and querying).

**Calls:** ChromaDB (`CHROMA_HOST`/`CHROMA_PORT`) over HTTP; a local
`all-MiniLM-L6-v2` SentenceTransformer model (CPU).

**Failure mode:** ChromaDB unreachable -> `/health` reports
`chromadb_reachable: false` and `/query` returns 503 (never a silent
empty result mistaken for "no matches").
