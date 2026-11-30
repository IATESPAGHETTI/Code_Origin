# data-service

**Why it exists:** separates persistence from retrieval (rag-service)
and from orchestration logic. One place owns the schema for analysis
results, trace events, generated tests, and RAG query logs.

**Receives:** writes from Orchestrator/Test Generation Service; reads
from the Frontend via API Gateway.

**Produces:** stored records + query endpoints (`/analyses`,
`/trace-events`, `/generated-tests`, `/rag-queries`, `/stats`).

**Called by:** Orchestrator, API Gateway.

**Calls:** nothing (leaf service, SQLite file at `DATA_DB_PATH`).

**Failure mode:** DB unavailable -> 500; unknown id -> 404.
