# Category-wise Model Comparison — Week 4 (Complete)

All 27 of 27 dataset questions graded, all 8 categories (7 map onto Kiran's
list exactly; `repo_level_understanding` is a bonus 8th we added). Every
number below comes from real captured outputs in `results.json` — run via
`run_eval.py` against the live `rag-service` + `llm-service` pipeline, same
retrieved context per question, same 3 models — graded by hand against
`dataset.json`'s `gold_answer` for each question.

Models: `llama2`, `codellama:7b`, `starcoder2:3b`.
Scale: correctness 0.0–1.0 (does it match gold_answer's facts), relevance
(does it answer the actual question), hallucination (does it assert
something not supported by the retrieved context, presented as fact).

---

## 1. `code_explanation` (Q01–Q03) — winner: **codellama:7b**

| Model | Correctness | Relevance | Hallucination |
|---|---|---|---|
| codellama:7b | 0.67 | High | Low |
| llama2 | 0.67 | High (2/3) | Low–moderate |
| starcoder2:3b | 0.17 | Low | High |

Tie on raw correctness; codellama:7b wins on zero fabricated citations
(llama2 invents specific line numbers not in the retrieved context).

## 2. `code_retrieval` (Q04–Q08) — winner: **codellama:7b**

| Model | Correctness | Relevance | Hallucination |
|---|---|---|---|
| codellama:7b | 0.75 | High | Low |
| llama2 | 0.70 | High | Low–moderate |
| starcoder2:3b | 0.30 | Low | High |

Q07 ("what's the TTL constant and where is it defined?") is a trap
question: the module-level constant `TOKEN_TTL_SECONDS` is never indexed
by the chunker (see `EXERCISE5_RAG_ANALYSIS.md` Trace 1), so all 3 models
correctly failed to state a value — llama2 explicitly said so rather than
guessing, codellama:7b invented a wrong answer instead (fabricated that
the TTL constant was `expires_at`/`exp` claim), starcoder2 went off-topic
entirely.

## 3. `dependency_understanding` (Q09–Q11) — winner: **codellama:7b**

| Model | Correctness | Relevance | Hallucination |
|---|---|---|---|
| codellama:7b | 0.45 | Moderate | Moderate |
| llama2 | 0.20 | Low–moderate | High |
| starcoder2:3b | 0.03 | Low | High |

**All three models failed Q11** ("if TOKEN_TTL_SECONDS changed, what
breaks?" — correct answer: *nothing*, it's unused). Every model invented
functions that would supposedly be affected instead of recognizing the
constant is dead code. This confirms the exact blind spot flagged in
`EXERCISE6_REPO_UNDERSTANDING.md`: vector retrieval can find what's
similar, not reason about absence. No amount of prompting fixed it for
any of the 3 models.

## 4. `bug_analysis` (Q12–Q14) — winner: **llama2** (its only category win)

| Model | Correctness | Relevance | Hallucination |
|---|---|---|---|
| llama2 | 0.67 | High | Low |
| codellama:7b | 0.55 | Moderate | Low–moderate |
| starcoder2:3b | 0.07 | Low | Extreme |

llama2's answers on Q12/Q13 closely tracked the actual root cause
(`expires_at=None` on every seeded token, so the expiry check never
fires). starcoder2:3b's Q12 output was a completely unrelated bash script
about installing `gensim` — a clean example of a base model losing the
thread entirely under a longer prompt.

## 5. `rag_documentation` (Q15–Q17) — winner: **llama2**

| Model | Correctness | Relevance | Hallucination |
|---|---|---|---|
| llama2 | 0.78 | High | Low |
| codellama:7b | 0.62 | Moderate–high | Low–moderate |
| starcoder2:3b | 0.32 | Low | High |

Notable: starcoder2:3b scored 0.95 on Q16 alone by directly quoting the
architecture doc verbatim (no synthesis, just literal recall), then
scored 0 on the other two by going completely off-topic (Ruby/Rails code
on Q17). Its correctness numbers per-question swing wildly — it isn't a
reliably *worse* model so much as a model with **no floor**, which is
arguably worse for a production assistant than being consistently
mediocre.

## 6. `code_generation` (Q18–Q21) — winner by rubric: codellama:7b, but the real finding is below

| Model | Correctness (on-topic/plausible) | **Test-pass rate (actually ran)** |
|---|---|---|
| codellama:7b | 0.275 | **0/4 (0%)** |
| llama2 | 0.16 | **0/4 (0%)** |
| starcoder2:3b | 0.04 | **0/4 (0%)** |

**Every single generated test, from every model, failed to actually run**
(measured, not estimated — `run_eval.py` writes each generated test to
disk and executes it with `pytest` against the real repo). The common
failure mode: none of the models reused the codebase's actual
`FakeRequest` test helper pattern (visible in the real
`tests/auth/test_middleware.py`) — they each invented a plausible-looking
but wrong test double (`MagicMock`, Flask's `app.get(...)`, FastAPI's
`TestClient`, a generic `User` class). **The subjective correctness
ranking above is close to meaningless next to a 0% objective pass rate
across the board** — this is the strongest, most defensible finding in
the whole evaluation, and it's a retrieval/prompting gap (no example test
shown to imitate), not a model-capability gap.

## 7. `refactoring` (Q22–Q24) — winner: **codellama:7b**

| Model | Correctness | Relevance | Hallucination |
|---|---|---|---|
| codellama:7b | 0.32 | Low–moderate | Moderate |
| llama2 | 0.17 | Low | Moderate–high |
| starcoder2:3b | 0.00 | Low | High |

Weakest category for every model. llama2's Q22 answer invented a
completely different authentication system (JWT, username/password,
30-day TTL) that doesn't match this codebase at all — a clear
hallucination triggered by an open-ended "suggest an improvement" prompt
with insufficient grounding in the retrieved context.

## 8. `repo_level_understanding` (Q25–Q27, bonus category) — winner: **codellama:7b**

| Model | Correctness | Relevance | Hallucination |
|---|---|---|---|
| codellama:7b | 0.32 | Moderate | Moderate |
| llama2 | 0.27 | Moderate | Moderate–high |
| starcoder2:3b | 0.00 | Low | Extreme |

Q26/Q27 (both requiring the model to recognize a *gap* or *absence* —
untested `require_role`, and reasoning about a hypothetical code removal)
tripped both llama2 and codellama:7b into inventing test/file names that
don't exist in the repo. Same underlying weakness as Q11's dependency
question: absence/negative reasoning is hard for retrieval-grounded LLMs
generally, not just this dataset's harder questions.

---

## Overall picture

| | code_explanation | code_retrieval | dependency | bug_analysis | rag_docs | code_gen | refactoring | repo_level |
|---|---|---|---|---|---|---|---|---|
| **winner** | codellama:7b | codellama:7b | codellama:7b | **llama2** | **llama2** | (see note) | codellama:7b | codellama:7b |

- **codellama:7b wins 6 of 8 categories** — it's code-tuned, and it shows
  most on tasks requiring precise code-structure recall.
- **llama2 wins exactly where the answer lives in prose/documentation**
  (bug analysis reasoning, doc-grounded Q&A) rather than code structure —
  a genuinely different strength profile, not just "worse."
- **starcoder2:3b never wins a single category**, is fastest across the
  board (~2x faster than the other two), and has no floor — it swings
  from perfect literal quoting to complete non-sequiturs question to
  question. Not usable as a QA assistant in its current (non-chat-tuned)
  form, though its raw speed might matter for a different use case
  (autocomplete, not Q&A).
- **The single most important number in this whole evaluation is the
  code_generation test-pass rate: 0% for all three models.** That's not
  a "which model is better" finding — it's a pipeline finding: the
  test-generation prompt needs to show the model a real example test to
  imitate the codebase's actual test-double pattern, regardless of which
  model is used.
- **Absence/negative reasoning is a universal blind spot** (Q11, Q26): no
  model, regardless of size or tuning, correctly recognized "nothing
  references this" or "this is untested" without being handed the fact
  explicitly. This is a retrieval-architecture limitation (vector search
  can't prove a negative), not something a better model fixes.
