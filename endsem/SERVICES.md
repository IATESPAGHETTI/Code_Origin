# Services

Each service's own README covers the same ground in more depth. This
is the one-page summary for viva prep — see §34 of the build spec:
why does it exist, what does it receive/produce, who calls it, what
does it call, why isn't this in another service, what happens if it
fails, how is it containerized, how is it tested.

## api-gateway

Why: single entry point; the Frontend has one URL to know about.
Receives: every `/api/*` request from the Frontend.
Produces: pass-through JSON, `/api/system/health`.
Calls: orchestrator (workflows), git/data/rag/llm-service (direct reads).
Fails: 502 naming the downstream service.
Container: `python:3.11-slim`, port 8000 (mapped to host 8100).
Tested: manually via the demo + `/health`; see TESTING.md.

## orchestrator

Why: the one place that knows the full PR-analysis workflow.
Receives: `/workflow/analyze|generate-tests|run-ci/{pr_id}`, `/workflow/ask`.
Produces: aggregated workflow result + `trace_id`.
Calls: git, code-analysis, rag, llm, test-generation, data services.
Fails: 502 naming the failing service; failed step still recorded in trace.
Container: `python:3.11-slim`, port 8001 (host 8101).
Tested: `orchestrator/tests/test_workflow.py` — success path, RAG
failure, LLM failure (each mocked via monkeypatched `httpx.request`).

## code-analysis-service

Why: structured, machine-readable risk signal computed *before* the LLM.
Receives: `{pr_id, diff, changed_files}`.
Produces: `{risk, risk_score, affected_modules, missing_test_areas, ...}`.
Calls: nothing over HTTP — reads the mounted repo directly.
Fails: unreadable file skipped + noted in `warnings`, never a hard crash.
Container: `python:3.11-slim`, port 8002 (host 8102).
Tested: `tests/test_analyze.py` — small/large diff, risk keyword
detection, missing-test-area detection.

## rag-service

Why: owns chunking-strategy choice, query processing, retrieval ranking.
Receives: `/index {strategy}`, `/retrieve {query, top_k, content_type}`.
Produces: ranked chunks with `{file, line_range, chunk_id, relevance_score}`.
Calls: embedding-service only.
Fails: 502 if embedding-service is unreachable (never a fake empty result).
Container: `python:3.11-slim`, port 8003 (host 8103).
Tested: `tests/test_chunking.py` — both chunking strategies, syntax-error
fallback, content-type classification.

## embedding-service

Why: the only service that runs the embedding model or talks to ChromaDB.
Receives: `/embed`, `/upsert`, `/query` from rag-service.
Produces: vectors, or ranked ChromaDB matches with metadata.
Calls: ChromaDB (HTTP), local SentenceTransformer model (CPU).
Fails: `/health` reports `chromadb_reachable: false`; `/query` returns 503.
Container: `python:3.11-slim` (+CPU torch), port 8004 (host 8104).

## llm-service

Why: the only service that talks to a model; per-task configurable model layer.
Receives: `{task, input, model_override?}`.
Produces: `{task, model_used, output, elapsed_seconds}`.
Calls: Ollama.
Fails: 502 on model error; 422 on unknown task.
Container: `python:3.11-slim`, port 8005 (host 8105).

## data-service

Why: one schema owner for durable state, separate from retrieval logic.
Receives: writes from orchestrator/test-generation-service; reads from Gateway.
Produces: stored records, `/stats` for the dashboard.
Calls: nothing (leaf service, SQLite).
Fails: 500 on DB error, 404 on unknown id.
Container: `python:3.11-slim`, port 8006 (host 8106).
Tested: `tests/test_api.py` — valid save/fetch, 404 on missing, 422 on
missing required fields.

## test-generation-service

Why: owns prompt assembly + validation for exactly one task.
Receives: `{pr_id, diff, missing_test_areas, rag_context?}`.
Produces: candidate test(s) with a real `compiles` flag (ast.parse check).
Calls: llm-service (task=test_generation).
Fails: 502 if llm-service unreachable; a non-compiling candidate is
still returned, flagged, never hidden.
Container: `python:3.11-slim`, port 8007 (host 8107).
Tested: `tests/test_generate.py` — no-missing-areas case, compiling
output, syntax-error output, llm-service-down case.

## git-service

Why: the only service that needs a git binary / GitHub credentials.
Receives: PR ids.
Produces: PR metadata, diffs, file contents at a branch, CI (pytest) results.
Calls: the mounted git repo via GitPython; optionally the GitHub API.
Fails: 404 unknown PR, 422 on git error, CI result always includes
exit_code + captured output.
Container: `python:3.11-slim` + `git`, port 8008 (host 8108).
