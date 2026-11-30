# Week 4 — What We Did and What We Found

One page to get you back up to speed before you talk to Kiran. Everything
here is backed by a real file in this repo — check the pointer if you want
the raw evidence.

## 1. What we built

ChangeGuard already existed as a working app (Weeks 1–3): a PR analyzer
that pulls repo context via RAG, runs risk analysis, and explains it with
an LLM. For Week 4 we didn't change the app — we built an **evaluation
harness on top of it**:

- `evaluation/dataset.json` — 27 fixed questions about the demo repo's auth
  module, tagged into 8 categories (7 of them match Kiran's list exactly:
  explanation, retrieval, dependency, bug analysis, code generation,
  refactoring, RAG/docs — plus one extra we added, repo-level
  understanding).
- `evaluation/run_eval.py` — runs every question through the SAME app
  pipeline (retrieve → generate) for each of 3 local models (`llama2`,
  `codellama:7b`, `starcoder2:3b`), and records real measured numbers:
  retrieval precision@5, latency, output length, docker CPU/mem, and for
  code-generation questions, whether the generated test actually runs and
  passes.
- `evaluation/analyze_results.py` — turns that into tables, including a
  per-category breakdown.
- An **LLM-as-judge endpoint** (`llm-service` `/judge`, wired into the Week
  4 page's "LLM jury" card) — a separate model (`gemma:2b`, kept out of the
  3 candidates so it isn't grading its own work) reads a candidate's
  answer next to the gold answer and returns a correctness/relevance/
  hallucination verdict automatically. Runs live, one candidate model at a
  time, as a faster (if less reliable) substitute for the manual grading
  pass above.

## 2. The mistake we were making (and fixed)

Kiran's feedback: nobody compared models *per category* — everyone reported
one blended accuracy number. We were making the same mistake. The fix
wasn't more code, it was grading the outputs we already had **by category**
instead of pooling them. See `CATEGORY_COMPARISON.md` for the full tables.

## 3. What we actually found

**Category-wise model comparison — all 27 of 27 questions graded, all 8
categories** (7 match Kiran's list; `repo_level_understanding` is a bonus
8th):

- `codellama:7b` wins 6 of 8 categories — code explanation, code
  retrieval, dependency understanding, refactoring, code generation (by
  subjective score, see caveat below), and repo-level understanding.
  Makes sense: it's code-tuned, not general-purpose.
- `llama2` wins the 2 categories that are answered from prose/docs rather
  than code structure — **bug analysis** and **RAG/documentation
  questions**. That's a genuinely different strength profile, not just
  "worse than codellama" — the task type decides the winner, which is
  the entire point Kiran was making.
- `starcoder2:3b` never wins a single category. It's the fastest model
  (~2x the other two) but has **no floor**: it swings between perfect
  verbatim quoting and complete non-sequiturs (a bash script about
  installing `gensim`, Ruby/Rails code, GitHub issue links) question to
  question. Being fast isn't useful if you can't predict whether the
  next answer will be right or garbage.
- `llama2`'s distinct failure mode vs. starcoder2's: it doesn't go
  off-topic, it fabricates specific-sounding details — invented line
  numbers, a completely different auth system (JWT/username-password)
  that doesn't exist in this codebase — presented as fact.

**The single most important finding in the whole evaluation:
code-generation test-pass rate is 0% for all three models, measured, not
estimated** (`run_eval.py` actually executes every generated test with
pytest against the real repo). None of the models reused the codebase's
actual `FakeRequest` test-double pattern — they each invented a
plausible-looking wrong one (`MagicMock`, Flask's `app.get`, FastAPI's
`TestClient`). This isn't a "which model is smarter" result — it's a
pipeline gap: the generation prompt needs to show an example test to
imitate, regardless of which model runs it.

**A second cross-cutting finding: absence/negative reasoning is a
universal blind spot.** Two separate questions (Q11: "if this constant
changed, what breaks?" — correct answer: nothing, it's unused; Q26: "is
there a test gap?" — correct answer: yes) tripped *every* model into
inventing a connection that doesn't exist rather than recognizing
nothing is there. No model size or tuning fixed this — it's a retrieval
architecture limitation (vector search finds what's similar, not what's
missing), matching the same conclusion in `EXERCISE6_REPO_UNDERSTANDING.md`.

**RAG pipeline** (`EXERCISE5_RAG_ANALYSIS.md`, 4 real traces):

- Good case: a question with clean, relevant retrieved context got a
  correct, grounded answer matching the gold answer almost verbatim.
- Found a real indexing bug: our chunker only indexes functions/classes —
  a module-level constant (`TOKEN_TTL_SECONDS`) is never retrievable by
  any query, for any model. No amount of better prompting fixes a fact
  that was never indexed in the first place.
- Hallucination-risk probe: asked a question with no real answer in the
  repo (a registration flow that doesn't exist). Retrieved chunks scored
  half the relevance of genuine matches (~0.2 vs ~0.45) — but the pipeline
  still forwards `top_k=5` results regardless of how irrelevant they are.
  Nothing stops a weaker model from stitching those into a
  plausible-sounding fake answer unless the prompt explicitly says "say so
  if you don't know."
- **The single biggest lever on answer quality was chunking strategy, not
  model choice.** Fixed 800-char chunking scored 1.00 precision@5 vs.
  structure-aware chunking's 0.90 on this repo — because fixed windows
  never silently drop a short statement the way our structure-aware
  chunker does, though they pay for it by occasionally splitting two
  unrelated functions into one chunk.

**Repo-level understanding** (`EXERCISE6_REPO_UNDERSTANDING.md`):

- "Who depends on file X?" is answered **reliably and deterministically**
  by a real static import-graph (`code-analysis-service`), no LLM
  involved — verified against ground truth, including a case where it
  correctly reports *zero* dependents instead of hallucinating one.
- "What's affected across 2 files?" works via RAG pulling chunks from both
  files at once, but whether the LLM actually synthesizes across them
  (rather than just describing one) depends on the model.
- Neither mechanism can answer "which function calls X" (needs a real
  call graph) or "what's never referenced anywhere" (needs absence
  reasoning — vector search can only find what's similar, not what's
  missing). This is the honest gap Sourcegraph-style indexing exists to
  close next.

## 4. What's still open

- The manual correctness/relevance/hallucination grading (all 27
  questions, all 8 categories) is done and written up in
  `CATEGORY_COMPARISON.md`. What's *not* done: this grading was done by
  a person reading outputs, which doesn't scale and isn't fully
  reproducible. The LLM-jury feature (below) is the automated version of
  the same process, but only covers 5 sample questions so far, not the
  full 27.
- Test-pass rate is 0% across the board for code generation — worth
  investigating *why* as a follow-up (show the model an example test?),
  not just reporting the number.

## Where to point her if she wants the receipts

- Full category tables: `evaluation/CATEGORY_COMPARISON.md`
- What Kiran's ask actually means, mapped to our categories:
  `evaluation/OBJECTIVES.md`
- RAG pipeline deep dive: `evaluation/EXERCISE5_RAG_ANALYSIS.md`
- Repo-understanding deep dive: `evaluation/EXERCISE6_REPO_UNDERSTANDING.md`
- Raw dataset: `evaluation/dataset.json`
- Raw per-model outputs: `evaluation/results.json`,
  `evaluation/grading_worksheet.json`
