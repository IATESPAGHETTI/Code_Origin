# Evaluation

All numbers on the `/evaluation` page (and in this doc, once you run the
experiments) come from real runs against `rag-service`'s
`ground_truth.py` — five hand-written questions about `demo-repo` with
known expected source files. Nothing here is invented; re-run any of
these endpoints yourself and the numbers will regenerate.

```bash
curl -X POST "http://localhost:8100/api/evaluation/chunking?top_k=5"
curl -X POST "http://localhost:8100/api/evaluation/retrieval?top_k=5"
curl -X POST http://localhost:8100/api/evaluation/models \
  -H "Content-Type: application/json" \
  -d '{"task":"code_summarization","input":"Summarize auth middleware.","models":["llama2"]}'
```

## Chunking comparison (§13)

Metric: **precision@5** — of the top-5 retrieved chunks, what fraction
of the ground-truth expected files appear. Also reports average context
size (characters returned per query) and average latency.

| Strategy | What it does | Expected trade-off |
|---|---|---|
| `fixed` | 800-char windows, 150-char overlap | Cheaper to compute, but a chunk can end mid-function, hurting precision on questions about a specific function |
| `structure` | AST-aware Python function/class chunks; header-aware Markdown | Slightly slower to index (parses every file), but each chunk is a complete semantic unit |

Measured (2026-08-23, structure-aware demo-repo index, 5 ground-truth questions, top_k=5):

| Strategy | Precision@5 | Avg context size (chars) | Avg latency (s) |
|---|---|---|---|
| `fixed` | 1.00 | 722 | 0.032 |
| `structure` | 0.90 | 350 | 0.027 |

Reading this honestly: `fixed` scored *higher* on this tiny 5-question
set, not lower — the one place `structure` missed was "Where is
authentication middleware applied?", where the 800-char fixed window
happened to straddle both the `authenticate()` and `require_role()`
functions in one chunk, while structure chunking split them apart and
only ranked one function's chunk high enough. `structure` still wins
on context efficiency (350 vs 722 chars per query — roughly half the
tokens sent to the LLM for the same task), which matters more at real
repository scale than on a 5-question demo set. Re-run
`/api/evaluation/chunking` after indexing a larger repo to see whether
`structure`'s precision advantage shows up once files are large enough
that a fixed window regularly splits a function.

## Retrieval strategy comparison (§14)

Compares, on the `structure` index:

- **vector_similarity** — plain nearest-neighbor search.
- **metadata_filtered_source_code** — same search restricted to
  `type=source_code` via ChromaDB's `where` clause.

Measured (same run):

| Method | Precision@5 | Avg latency (s) |
|---|---|---|
| `vector_similarity` | 0.90 | 0.052 |
| `metadata_filtered_source_code` | 0.60 | 0.029 |

Filtering to `source_code` is *faster* (less to search) but scored
**lower** here — the honest reason is that two of the five ground-truth
questions ("What known gaps exist in the auth module?" →
`docs/architecture.md`, "Which tests cover the authenticate function?"
→ `tests/auth/test_middleware.py`) are legitimately answered by a
non-source-code file, and filtering them out by construction cannot
find them. This is a real, useful result, not a disappointing one: it
shows metadata filtering is only a win when you're confident the
answer lives in the filtered category — e.g. "show me the
*implementation*" vs. "explain this *concept*" are different queries
that deserve different retrieval settings, which is exactly why
`content_type` is exposed as a per-query option in rag-service's
`/retrieve` rather than a fixed default.

## Model comparison (§12)

`llm-service`'s `/compare` endpoint runs the same task+input across a
list of models and reports real latency and output length side by
side. Add a second local model to make this meaningful:

```bash
docker exec -it changeguard-ollama ollama pull codellama
```

then include `"codellama"` in the `models` list on the Evaluation
page. Model assignment per task (documented in `llm-service/main.py`'s
`MODEL_CONFIG`):

- `risk_analysis` — needs the most reasoning, gets the default/larger model.
- `test_generation` — benefits from a code-oriented model when available.
- `code_qa` — favors low latency for an interactive assistant feel.

Accuracy/quality still needs a human judgment pass on top of the
latency numbers — the Evaluation page's model-comparison table shows
raw output side by side for exactly that reason.
