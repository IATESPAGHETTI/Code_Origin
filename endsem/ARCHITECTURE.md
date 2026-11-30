# Architecture

## Services

| Service | Port (host) | Owns |
|---|---|---|
| frontend | 5174 | UI: dashboard, PR views, Code Workspace, assistant, trace, evaluation |
| api-gateway | 8100 | Single entry point, routing, basic validation |
| orchestrator | 8101 | Coordinates the multi-service PR analysis workflow |
| code-analysis-service | 8102 | Diff parsing, import graph, structured risk signal |
| rag-service | 8103 | Chunking strategy, query processing, retrieval ranking |
| embedding-service | 8104 | Embedding generation, ChromaDB I/O |
| llm-service | 8105 | Model calls, prompt templates, per-task model config |
| data-service | 8106 | Persistence: analyses, trace events, generated tests, RAG logs |
| test-generation-service | 8107 | Candidate test generation + compile validation |
| git-service | 8108 | Git/GitHub-specific logic: diffs, PR metadata, CI (pytest) runs |
| chromadb | 8110 | Vector database |
| ollama | (internal) | Local LLM runtime |

## Request flow: Frontend → Gateway → Orchestrator → services

The Frontend never calls any internal service directly except the API
Gateway. The Gateway either proxies a direct read (e.g. "list PRs" —
just ask git-service) or forwards a **workflow** action to the
Orchestrator, which is the only service that calls the other six in
sequence.

```mermaid
flowchart LR
  FE[Frontend] --> GW[API Gateway]
  GW --> ORCH[Orchestrator]
  GW --> GIT[git-service]
  GW --> DATA[data-service]
  GW --> RAG[rag-service]
  GW --> LLM[llm-service]

  ORCH --> GIT
  ORCH --> CA[code-analysis-service]
  ORCH --> RAG
  ORCH --> LLM
  ORCH --> TG[test-generation-service]
  ORCH --> DATA

  RAG --> EMB[embedding-service]
  EMB --> CHROMA[(ChromaDB)]
  TG --> LLM
  LLM --> OLLAMA[(Ollama)]
```

## What happens to a "PR analysis" request, step by step

1. Frontend: developer clicks **Analyze** on PR #142.
2. Gateway: `POST /api/analyze/142` → forwarded to Orchestrator.
3. Orchestrator: `GET /prs/142` and `GET /prs/142/diff` from git-service
   — real `git diff` output, not a mock.
4. Orchestrator: `POST /analyze` to code-analysis-service with the diff
   and changed-file list → gets back `{risk, affected_modules,
   missing_test_areas, ...}` computed from a real import-graph scan of
   the repo.
5. Orchestrator: builds a query from the PR title + affected modules,
   `POST /retrieve` to rag-service.
6. rag-service: `POST /query` to embedding-service, which embeds the
   query (SentenceTransformer) and searches ChromaDB, returning ranked
   chunks with `{file, line_range, chunk_id, relevance_score}`.
7. Orchestrator: assembles the structured analysis + retrieved evidence
   into one prompt, `POST /generate` (task=risk_analysis) to
   llm-service, which calls Ollama.
8. Orchestrator: saves the result to data-service (`/analyses`) and
   logs every step above as a trace event (`/trace-events`) — this is
   what the Frontend's Service Trace panel renders.
9. Result returns to the Frontend: risk level, evidence citations, and
   the LLM's grounded explanation.

Test generation and CI are separate, explicitly-triggered follow-up
workflows (see `DEVELOPER_WORKFLOW.md`) so a developer reviews the risk
result before more work is spent generating tests or running CI.

## Why each service exists (one line each)

- **api-gateway** — one URL for the Frontend to know about.
- **orchestrator** — the only service that knows the *whole* workflow.
- **code-analysis-service** — turns a diff into structured facts before
  any LLM call, so the LLM explains real evidence instead of guessing.
- **rag-service** — owns "how do we search", independent of "how do we
  embed/store" (that's embedding-service) and "how do we generate"
  (that's llm-service).
- **embedding-service** — the only thing that talks to ChromaDB.
- **llm-service** — the only thing that talks to a model; model choice
  is per-task and configurable, not hardcoded elsewhere.
- **test-generation-service** — owns prompt assembly and validation for
  exactly one task (test generation), separate from the generic model
  layer.
- **git-service** — the only thing that needs git/GitHub credentials.
- **data-service** — one schema owner for durable state, separate from
  retrieval logic.

## Failure isolation

Every downstream call in the Orchestrator is wrapped in `step()`
(`orchestrator/main.py`), which records a trace event whether the call
succeeds or fails, then raises a 502 naming the failing service. A
downstream outage is visible in the trace and in the Frontend's error
banner — never silently swallowed into an empty result.
