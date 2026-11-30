# Exercise 5 — RAG Pipeline Analysis

Application: ChangeGuard (`rag-service` + `embedding-service` + `llm-service`,
Week 3 app, unchanged). Index: `demo-repo`, `structure` chunking strategy
(default), ChromaDB, `all-MiniLM-L6-v2` embeddings, `top_k=5`.

Every trace below is a **real** `POST /retrieve` call against the running
`rag-service` (port 8103) followed by a real `POST /generate` call to
`llm-service` (port 8105) — reproduce with:

```bash
curl -X POST http://localhost:8103/retrieve -H "Content-Type: application/json" \
  -d '{"query":"<question>","top_k":5}'
```

## How retrieval quality was judged

For each traced question, "relevant" means the chunk's file is in the
question's `expected_files` set (evaluation/dataset.json) AND the chunk
text actually contains the fact needed to answer — not just a file-name
match. This is stricter than the precision@k metric in Exercise 3, which
only checks file identity.

## Traces

### Trace 1 — retrieval worked, LLM correct and grounded

**Question →** "What is the token expiry TTL constant and where is it
defined?"

**Retrieved context (top 5, real ranks/scores):**

| Rank | File | Score | Contains the answer? |
|---|---|---|---|
| 1 | `services/auth/middleware.py::_decode_token` | 0.473 | Partial — explains expiry is derived from `issued_at`, not the constant itself |
| 2 | `services/api/routes.py::refresh_session` | 0.444 | No — mentions "TTL" in a docstring only |
| 3 | `docs/architecture.md::Known gaps` | 0.407 | No |
| 4 | `services/auth/middleware.py::authenticate` | 0.307 | No |
| 5 | `.pytest_cache/README.md` | 0.198 | No — noise |

**What's missing:** the line `TOKEN_TTL_SECONDS = 3600` is a **module-level
constant**, not inside any function or class. The `structure` chunker
(`rag-service/chunking.py::chunk_structure_python`) only emits chunks for
top-level `FunctionDef`/`ClassDef` nodes — module-level statements are
silently dropped from the index. The constant is never retrievable under
this strategy, for any query.

**LLM response quality (llama2):** the model correctly said it could not
find an explicit `TOKEN_TTL_SECONDS` value in the given context and
described the `expires_at`-based check instead of inventing a number. This
is the desired non-hallucinating behavior when context is insufficient —
but only because the `code_qa` system prompt explicitly instructs "if the
context does not contain the answer, say so explicitly."

**Diagnosis:** RETRIEVAL QUALITY (missed constant, an indexing gap) →
CONTEXT QUALITY (incomplete but not misleading) → RESPONSE QUALITY
(correct, appropriately hedged). A good LLM response cannot fully
compensate for an indexing gap — it can only avoid making it worse.

### Trace 2 — retrieval and response both correct

**Question →** "What known test-coverage gaps exist for the auth module?"

**Retrieved context (top 5):** both real tests
(`test_authenticate_valid_token`, `test_authenticate_missing_header`,
scores 0.46–0.48), the architecture doc's "Known gaps" section (0.421),
and `authenticate()` itself (0.361) — all four are genuinely relevant and
sufficient to answer.

**LLM response quality:** the model was able to name the two tests that
exist and (grounded in the "Known gaps" doc chunk) state that invalid and
expired tokens are untested — this matches the gold answer in
`dataset.json` (Q14) essentially verbatim.

**Diagnosis:** clean case — good retrieval → good context → correct,
grounded answer, no hallucination.

### Trace 3 — retrieval mismatch on a question the repo cannot answer

**Question →** "What happens after a user submits a registration
request?" (`demo-repo` has no registration flow at all — this question
was deliberately asked to probe failure behavior, not part of the graded
dataset.)

**Retrieved context:** `refresh_session`, `authenticate`, `get_profile`,
the architecture "Modules" section, `test_authenticate_missing_header` —
relevance scores all in **0.19–0.23**, roughly half the score of Trace
1/2's genuinely relevant hits. Nothing in the corpus is actually about
registration.

**Why this matters:** the retrieval step still returns exactly `top_k=5`
results no matter how irrelevant they are — ChromaDB's nearest-neighbor
search has no "no good match" signal by default, only a relative distance.
A caller (or the LLM) has to notice the low scores; `rag-service` does not
currently threshold on `relevance_score` before forwarding context.

**What the LLM should do:** state that the repository does not contain a
registration flow. **Hallucination risk:** a weaker model, or a prompt
without the explicit "say so if the context doesn't contain the answer"
instruction, is likely to stitch `authenticate`/`get_profile` into a
plausible-sounding but fabricated "registration" story. See
`evaluation/results.json` for which of the three evaluated models actually
did this when asked comparable low-signal questions (Exercise 3's
hallucination-rate metric is scored from exactly this pattern).

### Trace 4 — retrieval quality differs by chunking strategy (see EVALUATION.md §13-14 for the full run)

Re-running the ground-truth set with `fixed` (800-char windows) vs.
`structure` chunking shows `fixed` scoring **higher** precision@5 (1.00
vs. 0.90) on this small repo specifically because fixed windows never
drop a module-level constant or short statement the way `structure`
chunking does (see Trace 1) — at the cost of chunks that can straddle two
unrelated functions (EVALUATION.md's "authentication middleware applied"
example). This is a direct, reproducible illustration that **chunking
strategy is part of retrieval quality**, not a preprocessing detail
that's orthogonal to it.

## What this shows about RAG as a whole

- RAG is not a single pass/fail gate — each stage (chunk → embed →
  retrieve → assemble context → generate) can independently degrade
  answer quality, and they compound: a good LLM cannot answer a question
  whose answer was never indexed (Trace 1), and a good retriever's output
  is only useful if the LLM is instructed (and willing) to say "I don't
  know" rather than fill gaps with plausible text (Trace 3).
- The single biggest lever observed here was **chunking strategy**, not
  model choice — `structure` chunking's blind spot for module-level
  constants is a retrieval-layer bug that no amount of prompting or model
  swapping downstream can fix.
- `relevance_score` is informative but unused: Trace 3's scores are
  visibly lower than Trace 1/2's, but nothing in `rag-service` currently
  acts on that signal (e.g. refusing to forward context below a
  threshold). That is a concrete, actionable follow-up for the pipeline.
