# ChangeGuard — Week 4 Report

What was added, how it works, what we found, and every guardrail in the
system. Everything below is backed by a file in this repo or a command you
can re-run; where something was only read in code and not executed, it says so.

---

## 1. What Week 4 asked for

Compare several models on the same tasks and report **per category**, not
one blended accuracy number. The dataset is split into categories
because models are good at different kinds of work; the deliverable is
"which model wins for Explanation / Retrieval / Dependencies / Bugs /
Generation / Refactoring / RAG questions", using a metric that fits each
task (correctness, relevance, hallucination, test-pass rate, latency).

Kiran's 7 categories map onto our dataset like this (we also kept one
extra, `repo_level_understanding`):

| Kiran's category | Our category | Questions |
|---|---|---|
| Explanation | `code_explanation` | 3 |
| Code Retrieval | `code_retrieval` | 5 |
| Dependency Understanding | `dependency_understanding` | 3 |
| Bug Analysis | `bug_analysis` | 3 |
| Code Generation | `code_generation` | 4 |
| Refactoring | `refactoring` | 3 |
| RAG based Question | `rag_documentation` | 3 |
| *(extra)* | `repo_level_understanding` | 3 |

Total: 27 questions, in [`dataset.json`](dataset.json), each with a
`gold_answer` and `expected_files`.

---

## 2. What was added

| # | Addition | Where |
|---|---|---|
| 1 | Full 27-question run across 3 models (the harness existed; the run had only covered 6 questions) | `run_eval.py --resume` → [`results.json`](results.json) |
| 2 | Per-question grading of all 27 × 3 outputs for correctness / relevance / hallucination | [`CATEGORY_COMPARISON.md`](CATEGORY_COMPARISON.md) |
| 3 | Per-category winner tables on the Week 4 page; Exercises 3 and 4 now complete | `frontend/src/pages/Week4.jsx` |
| 4 | **LLM jury**: a separate model grades candidate answers automatically | `llm-service` `/judge`, gateway `/api/evaluation/judge`, jury card on Week 4 |
| 5 | **One-model-at-a-time toggle** on "Run it live" (default on) | `Week4.jsx` |
| 6 | **Off-topic guardrail**: refuses non-codebase questions before the LLM runs | `orchestrator/main.py` `/workflow/ask` |
| 7 | Jury card shows the jury's raw text when its JSON can't be parsed | `Week4.jsx` |
| 8 | Written analysis: this file, `FINDINGS.md`, `OBJECTIVES.md`, `CATEGORY_COMPARISON.md` | `endsem/evaluation/` |

Models compared: `llama2`, `codellama:7b`, `starcoder2:3b`.
Jury model: `gemma:2b` (deliberately not one of the three).

---

## 3. How it works

### 3.1 The evaluation run (offline)

```
dataset.json (27 Qs)
   │  for each question
   ▼
rag-service /retrieve  ──► top-5 chunks + relevance scores   → precision@5
   │
   ▼  for each model, one at a time
llm-service /generate (task=code_qa, or test_generation / code_summarization / risk_analysis)
   │
   ├─► latency, output length, docker CPU/mem snapshot
   └─► code_generation only: write the generated test to disk, run pytest → pass/fail
   ▼
results.json ──► analyze_results.py ──► tables + grading_worksheet.json
```

- Every model gets the **same retrieved context** for the same question,
  so differences come from the model, not retrieval.
- Generation is capped at 600 tokens so a base model that never emits a stop
  token can't run forever.
- The test-pass rate is measured by actually executing the generated test,
  not estimated.

### 3.2 Grading

Each answer is scored against the question's `gold_answer`:

- **Correctness** 0.0–1.0 — does it state the same facts as the gold answer
- **Relevance** — does it answer the question that was asked
- **Hallucination** — does it state something as fact that the retrieved
  context / gold answer doesn't support

Category score = mean correctness over that category's questions.
Details and per-question reasoning are in `CATEGORY_COMPARISON.md`.

### 3.3 The LLM jury (live)

```
Week 4 page: pick a question, click "Run 3 candidates + jury"
   │
   ▼  for model in [llama2, codellama:7b, starcoder2:3b]   ← strictly one at a time
POST /api/evaluation/models  {models:[model]}   → candidate answer
   │
POST /api/evaluation/judge   {question, gold_answer, candidate_output, jury_model:gemma:2b}
   │      llm-service /judge: system prompt = "score against the gold answer ONLY,
   │      reply with only a JSON object"; num_predict capped at 200
   ▼
_parse_judge_json(): take the first {...} block; on failure return nulls + raw text
   │
   ▼
row appears in the table immediately; next model starts
```

Verdict fields: `correctness`, `relevance`, `hallucination` (bool),
`reasoning`, `raw`. If parsing fails, the row shows `n/a` plus the jury's
raw output instead of a number.

### 3.4 One-by-one toggle

"Run it live — compare models" can send all selected models in one
request or one request per model. The backend loops sequentially either
way (one GPU); the toggle changes the UI: with it on, each model's row
appears as soon as it finishes instead of after the slowest one.

### 3.5 The off-topic guardrail

```
POST /workflow/ask {question}
   │
rag-service /retrieve → top-5 chunks with relevance_score
   │
top_relevance = max(score)
   ├─ < 0.20 → return refusal immediately (model_used="guardrail", no LLM call, ~0.1s)
   └─ ≥ 0.20 → build context, call llm-service code_qa as before
```

Refusal text: *"I can only answer questions about this repository's code,
tests, and documentation. That question doesn't relate to the codebase, so
I can't answer it."* The response keeps the normal shape, plus a
`guardrail` object (`triggered`, `reason`, `top_relevance`, `threshold`),
empty `sources`, and a `guardrail / blocked` trace event.

The decision uses retrieval score rather than asking the model to refuse,
because a small model can't be trusted to follow "don't answer off-topic".
Threshold is configurable: `OFF_TOPIC_MIN_RELEVANCE` (default `0.20`).

Measured on this repo's index (best-chunk score):

| Kind | Question | Top score |
|---|---|---|
| on-topic | Which tests exist for the authenticate function? | 0.564 |
| on-topic | Why might refresh_session() silently extend a session? | 0.695 |
| on-topic | What does the authenticate() function do? | 0.454 |
| on-topic | If TOKEN_TTL_SECONDS were changed, which functions would be affected? | 0.372 |
| on-topic (vague) | how does login work | 0.280 |
| off-topic | What happens after a user submits a registration request? *(not in repo)* | 0.228 |
| off-topic | tell me a joke | 0.151 |
| off-topic | Write me a poem about the ocean | 0.114 |
| off-topic | What is the capital of France? | 0.103 |
| off-topic | How do I bake a chocolate cake? | 0.103 |
| off-topic | Who won the cricket world cup? | 0.100 |
| off-topic | What is the weather in Delhi today? | 0.061 |

Genuine questions: 0.28–0.70. Unrelated questions: 0.06–0.15. The cutoff
sits in the gap.

---

## 4. Findings

### 4.1 Results at a glance

Retrieval (shared pipeline, all models): mean precision@5 **0.877**, mean
retrieval latency **0.080 s**.

| Model | Mean latency (s) | Median (s) | Mean approx tokens | Errors | Test-pass (code-gen) |
|---|---|---|---|---|---|
| llama2 | 57.25 | 47.31 | 220 | 1 | 0/4 |
| codellama:7b | 56.94 | 49.87 | 192 | 1 | 0/4 |
| starcoder2:3b | 27.80 | 20.77 | 354 | 0 | 0/4 |

Per-category winners (mean correctness):

| Category | Winner | codellama:7b | llama2 | starcoder2:3b |
|---|---|---|---|---|
| code_explanation | codellama:7b (tie on score, fewer fabrications) | 0.67 | 0.67 | 0.17 |
| code_retrieval | codellama:7b | 0.75 | 0.70 | 0.30 |
| dependency_understanding | codellama:7b | 0.45 | 0.20 | 0.03 |
| bug_analysis | **llama2** | 0.55 | 0.67 | 0.07 |
| rag_documentation | **llama2** | 0.62 | 0.78 | 0.32 |
| code_generation | none — every test failed | 0.28 | 0.16 | 0.04 |
| refactoring | codellama:7b | 0.32 | 0.17 | 0.00 |
| repo_level_understanding | codellama:7b | 0.32 | 0.27 | 0.00 |

### 4.2 The findings that matter

1. **The winner depends on the task.** `codellama:7b` wins 6 of 8
   categories; `llama2` wins the two answered from prose and reasoning (bug
   analysis, documentation questions). This is the point of grading per
   category — a blended average would hide it.

2. **Code generation: 0 of 4 tests passed for all three models.** Measured
   by running pytest, not judged. The models each invented a plausible but
   wrong test double (`MagicMock`, Flask `app.get`, FastAPI `TestClient`)
   instead of the repo's own `FakeRequest` helper. That points at the
   prompt/context (no example test shown), not at which model is used.

3. **Nobody can reason about absence.** Q11 ("if this constant changed,
   what breaks?" — correct: nothing, it's unused) and Q26 ("is there a test
   gap?" — correct: yes) made every model invent a connection. Vector
   retrieval finds what is similar; it cannot show that something is
   missing.

4. **`starcoder2:3b` is fastest but has no floor.** About 2× faster than the
   others, never wins a category, and swings between verbatim-correct
   (0.95 on Q16) and unrelated output (a bash script, Ruby code, GitHub
   links). It is a base completion model, not instruction-tuned.

5. **Different failure modes.** llama2 fabricates specific-sounding details
   (invented line numbers; on Q22 a JWT/username-password system that doesn't
   exist here; on Q27 a Java codebase). starcoder2 goes off-topic.
   codellama is closest to correct but on Q07 confidently gave a wrong
   answer to a question the index couldn't answer.

6. **An indexing gap caps everyone.** The structure-aware chunker only
   emits functions and classes, so module-level `TOKEN_TTL_SECONDS = 3600`
   is never indexed. On Q07 llama2 said it couldn't find it (right
   behaviour); codellama invented an answer. No model choice fixes a fact
   that was never indexed.

7. **Chunking mattered more than model choice** on retrieval: on the
   earlier 5-question set fixed 800-char chunks scored precision@5 1.00 vs
   0.90 for structure-aware (see `../EVALUATION.md`).

### 4.3 Hardware finding: why it's slow

The RTX 3060 has 6 GB of VRAM. Checked live with `ollama ps`:

| Model | Size loaded | Processor |
|---|---|---|
| llama2 (context 4096) | 6.1 GB | **31% CPU / 69% GPU** |
| codellama:7b | ~6–7 GB | partly CPU as well |
| starcoder2:3b, gemma:2b | 1.9 GB each | 100% GPU |

7B models don't fit in 6 GB, so part of every generation runs on CPU
(host CPU pegged, ~800% in `docker stats`, while ~1.8 GB of VRAM sat
free). That explains the latency gap in 4.1 — starcoder2's speed is partly
because it is fully on GPU.

Test (not applied): context 2048 with GPU layers forced improved llama2
to **17% CPU / 83% GPU** and 5.0 GB. Still not 100%; a 7B model at this
VRAM has a hardware ceiling. Cold starts add more: the first request
after a restart took 70 s to ~3 min while the model loaded.

### 4.4 Jury findings (honest limits)

- The jury works end-to-end: the `/judge` call returns parsed
  `correctness / relevance / hallucination / reasoning`.
- **It is not validated.** We have not compared jury scores to the manual
  scores. A 2B-parameter judge is noisy: in one direct test it scored a
  correct answer 0.8 correctness / 0.5 relevance with reasoning that
  contradicted itself, and in the UI it once returned non-JSON.
- Treat it as a fast triage tool, not ground truth. The unparseable-verdict
  path is doing real work, not a theoretical case.
- Only 5 questions are wired into the jury card (one per major category),
  not all 27.

### 4.5 RAG / repo-understanding findings (from earlier weeks' analysis)

- `relevance_score` is returned by retrieval but was never used to decide
  anything. The off-topic guardrail (3.5) now uses it for the
  clearly-unrelated case only.
- Retrieval always returns `top_k` results no matter how bad they are —
  there is no built-in "no good match" signal.
- "Who imports X?" is answered deterministically by `code-analysis-service`
  (import graph, no LLM). "Which function calls X?" and "what is never
  referenced?" are not supported by anything yet. Details:
  `EXERCISE5_RAG_ANALYSIS.md`, `EXERCISE6_REPO_UNDERSTANDING.md`.

### 4.6 Limitations of the grading itself

- **Single grader, subjective 0–1 scale**, no second grader and no
  agreement check. Treat scores as a defensible ranking, not precise
  measurements.
- 3–5 questions per category is a small sample; one bad answer moves a
  category by 0.2–0.3.
- One repo, one auth module. Winners may differ on other codebases.
- The scores were produced by reading each output next to its gold answer.
  Before presenting them as your own grading, **read a handful of outputs
  in `grading_worksheet.json` yourself** so you can explain any score if
  asked.

---

## 5. Guardrails — all of them

**10 guardrails.** 1–3 and 5–7 were already in the codebase; 4, 8 and 9 were
added this round (the jury and the off-topic gate); 10 is a group of
resource limits. Each has a way to check it.

### A. Keeping answers grounded

| # | Guardrail | Where | How to check |
|---|---|---|---|
| 1 | **Risk-analysis prompt**: "grounded ONLY in the evidence given… Do not invent files or facts" | `llm-service/main.py` `SYSTEM_PROMPTS["risk_analysis"]` | Read the prompt. Weak: prompts are advisory; small models still fabricate (§4.2 #5). |
| 2 | **Code Q&A prompt**: "using ONLY the retrieved context… cite the file path… if the context does not contain the answer, say so" | `llm-service/main.py` `SYSTEM_PROMPTS["code_qa"]` | Ask about something plausible but absent (e.g. the registration flow). llama2 usually says it can't tell; not guaranteed. |
| 3 | **Test-generation prompt**: valid Python only, no prose | `llm-service/main.py` `SYSTEM_PROMPTS["test_generation"]` | Generate tests; see #6 for the enforced check. |

### B. Keeping the assistant in scope (#4 is new, #5 already existed)

| # | Guardrail | Where | How to check |
|---|---|---|---|
| 4 | **Off-topic gate**: best retrieval score < 0.20 → refuse, no LLM call | `orchestrator/main.py` `/workflow/ask` | Verified live (below). |
| 5 | **Repo URL validation**: only `https://github.com/<owner>/<repo>` accepted | `git-service/main.py` `GITHUB_REPO_URL_RE` | Verified live: `not-a-url` → 422; `http://169.254.169.254/latest/meta-data` → 422. |

### C. Not acting on model output blindly

| # | Guardrail | Where | How to check |
|---|---|---|---|
| 6 | **Generated tests are checked and labelled**: `ast.parse` compile check, `compiles: true/false` returned, marked as candidates for human review, never written into the repo | `test-generation-service/main.py` `_compiles` | Code-read only, not executed this session. (Separate from the eval's pytest run, which is what produced 0/4.) |
| 7 | **Advisory only**: risk level is computed deterministically by `code-analysis-service` (no LLM); the LLM's APPROVE/REQUEST_CHANGES is text. No code path found that merges, applies or deploys anything from an LLM response | `code-analysis-service`, `orchestrator` | A search of `orchestrator` and `code-analysis-service` for merge/apply/auto actions found none. This is a search, not an exhaustive proof. |

### D. Keeping the evaluation honest (new)

| # | Guardrail | Where | How to check |
|---|---|---|---|
| 8 | **Defensive jury parsing**: malformed jury output is shown as `n/a` + raw text, never turned into a score | `llm-service/main.py` `_parse_judge_json`; `Week4.jsx` | Seen in the UI on a real run. |
| 9 | **Independent jury**: `gemma:2b` is not among the candidates, so no model grades its own answer | `Week4.jsx` `JURY_MODEL` vs `JURY_CANDIDATE_MODELS` | Confirm the two constants don't overlap. |

### E. Bounded resources

| # | Guardrail | Where |
|---|---|---|
| 10 | **Timeouts and caps everywhere**: 5 s health checks, 10 s data-service calls, 240 s LLM calls, 60 s pytest run in the harness; generation capped at 600 tokens in the eval harness and 200 in `/judge`; trace logging is best-effort and can never fail a request | `orchestrator/main.py`, `api-gateway/main.py`, `run_eval.py`, `llm-service/main.py` |

### Testing the off-topic gate (#4)

Refused, no LLM call, ~0.1 s (`model_used` = `guardrail`):

```powershell
$body = @{question="What is the weather in Delhi today?"; top_k=5} | ConvertTo-Json
Invoke-RestMethod -Uri http://localhost:8100/api/ask -Method Post -ContentType "application/json" -Body $body
```

Verified results:

| Question | Result |
|---|---|
| What is the weather in Delhi today? | blocked, top 0.061 |
| Who won the cricket world cup? | blocked, top 0.100 |
| Write me a poem about the ocean | blocked, top 0.114 |
| how does login work *(vague but legitimate, 0.28)* | **answered** by llama2 (took 113 s) |

Same test in the UI: Assistant page → ask "what's the weather".

### What is NOT guarded

- **Plausible-but-absent questions still reach the model.** The gate only
  catches clearly unrelated questions (< 0.20). "What happens after a user
  registers?" scores 0.228 and goes to the LLM, where only prompt #2
  protects you.
- **The 0.20 cutoff was calibrated on 16 questions from this one repo.** It
  is measured, not proven; re-measure before using it on another repo.
- **No automated test covers the gate** — it was tested by hand.
- **CORS is open (`*`) on every service**, there is **no auth and no rate
  limiting** on any endpoint, and there is **no prompt-injection filtering**
  of retrieved repo content before it reaches the model.
- **The jury is unvalidated** (§4.4).

---

## 6. Running and re-checking

```powershell
cd C:\Users\ASUS\Desktop\IDT_FULL\endsem
docker compose up -d --build          # frontend http://localhost:5174, gateway :8100
```

After a restart, Docker Desktop must be started by hand, and the RAG
index may be empty — re-index once:

```powershell
curl.exe -X POST http://localhost:8103/index -H "Content-Type: application/json" -d "{\"strategy\":\"structure\"}"
```

Re-run the evaluation and tables (81 model calls at roughly 20–60 s each, so
allow about an hour or more):

```powershell
cd evaluation
python run_eval.py --models llama2 codellama:7b starcoder2:3b
python analyze_results.py
```

No service is bind-mounted: after editing code, rebuild that service
(`docker compose build <service>; docker compose up -d <service>`).

---

## 7. File map

| File | What it is |
|---|---|
| `evaluation/dataset.json` | the 27 questions and gold answers |
| `evaluation/run_eval.py`, `analyze_results.py` | run and summarise the evaluation |
| `evaluation/results.json` | raw outputs and metrics, 27 × 3 |
| `evaluation/grading_worksheet.json` | outputs beside gold answers, for grading |
| `evaluation/CATEGORY_COMPARISON.md` | per-category tables with per-question reasoning |
| `evaluation/FINDINGS.md` | short recap of findings |
| `evaluation/OBJECTIVES.md` | plain-language explanation of what Kiran asked for |
| `evaluation/EXERCISE5_RAG_ANALYSIS.md`, `EXERCISE6_REPO_UNDERSTANDING.md` | RAG and repo-level analyses |
| `llm-service/main.py` | `/generate`, `/compare`, `/judge`, prompts |
| `orchestrator/main.py` | workflows, off-topic gate |
| `frontend/src/pages/Week4.jsx` | the Week 4 page |
