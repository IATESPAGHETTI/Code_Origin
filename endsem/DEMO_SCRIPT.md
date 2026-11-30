# ChangeGuard — Demo Script (PR #142)

Rehearse this end-to-end before the viva. Every step below is a real
service call — nothing is hardcoded in the frontend. Start everything
with:

```bash
docker compose up --build
```

Wait for `changeguard-llm` and `changeguard-rag` to report healthy
(`docker compose ps`) before starting — the first Analyze on a cold Ollama
can take 1-2 minutes.

---

## 1. Repository & PR

1. Open **Pull Requests** → click **PR #142 "Refactor authentication
   middleware"**.
2. Point out the changed-files list — this came from `git-service` running
   a real `git diff` against the demo-repo, not a fixture.

## 2. Analyze

3. Click **Analyze**. While it runs, narrate the chain: git-service →
   code-analysis-service → rag-service → embedding-service → ChromaDB →
   llm-service → data-service.
4. **Risk Assessment** appears: risk label + score (deterministic, from
   `code-analysis-service`'s import-graph + keyword analysis) and the
   AI explanation (from `llm-service`, grounded in retrieved context).

## 3. Retrieval Trace tab

5. Click **Retrieval Trace**. Show, in order:
   - **Query sent to rag-service** — the literal string, not a paraphrase.
   - **Chunking strategy** — `structure` (AST-aware for Python), with the
     real method description pulled from `chunking.py`, not hardcoded.
   - **Vector database** — ChromaDB, collection name, collection size,
     top K, chunks returned, embedding model + dims.
   - **Retrieval timing** — real measured query-embed / vector-search /
     total milliseconds.
   - **Retrieved chunks** — click **Expand all**. Each card is the literal
     `text` ChromaDB returned, with file, line range, content type,
     similarity score, and chunk ID.

## 4. LLM Context tab

6. Click **LLM Context**. Show:
   - Task (`risk_analysis`) and model (`llama2`, or `cloud:...` if you ran
     the cloud comparison).
   - **Exact context sent to the model** — the literal prompt string:
     structured analysis + every retrieved chunk, concatenated. This is
     stored by the orchestrator, never reconstructed in the frontend.
   - Model output underneath, for direct before/after comparison with the
     Risk Assessment section above.

## 5. Service Trace tab

7. Click **Service Trace**. Click the `rag-service` step — its metadata
   (query/strategy/collection/result_count) expands inline, with a link
   that jumps straight back to the Retrieval Trace tab. Do the same for
   `llm-service` → jumps to LLM Context. This proves the trace and the
   detail tabs are reading the same underlying data, not two disconnected
   views.

## 6. Tests & CI

8. Back on Overview, click **Generate Tests** — real candidates from
   `test-generation-service`, each marked `compiles: true/false`.
9. Click **Run CI** — a real `pytest` subprocess run against the PR
   branch. If it fails, the **AI failure analysis** block explains the
   actual pytest output (not a canned message).

## 7. Code Workspace

10. Open **Code Workspace**. Pick a file, ask a question in the side
    panel (or use a suggestion chip on **Assistant**, e.g. "Where is
    authentication implemented?"). The retrieved chunks under the answer
    are expandable the same way as the Retrieval Trace tab — same
    component, same real data, different entry point.

## 8. Evaluation

11. Open **Evaluation**.
    - **Chunking strategy comparison** — Run experiment. Fixed vs.
      structure-aware, precision@5 against the ground-truth question set
      in `rag-service/ground_truth.py`.
    - **Retrieval strategy comparison** — vector similarity vs.
      metadata-filtered.
    - **Model comparison** — check the Ollama model (and the cloud model,
      if `CLOUD_API_KEY` is set in `.env`), click Run experiment. This
      re-uses the *exact* retrieved context from your PR #142 Analyze run
      (same input, only the model changes — fair comparison), and reports
      real latency, output length, **grounding precision** (does the
      model's explanation cite the same evidence files retrieval actually
      returned?) and **risk agreement** (does it mention the same risk
      label code-analysis-service computed deterministically?).

## 9. System

12. Open **System** — live health per service, dependency graph, recent
    traces. If something's down, this table shows exactly which service
    and the rest of the app degrades gracefully around it (RAG-off
    fallback, explicit error banners naming the failing service).

---

## Viva question → where to show it

| Question | Where |
|---|---|
| What did RAG retrieve? | Retrieval Trace tab |
| Where did the result come from? | Retrieval Trace → chunk cards (file + line range) |
| What was sent to the LLM? | LLM Context tab |
| Which model generated the result? | LLM Context tab header |
| Why HIGH/CRITICAL risk? | Overview → Risk Assessment (structured) + AI explanation |
| How does the request travel through services? | Service Trace tab, click any step |
| What happens if RAG fails? | Kill `changeguard-rag`, re-run Analyze, show the named 502 |
| How did you compare chunking/retrieval/models? | Evaluation page, live |
| Where is the code being analyzed? | Code Workspace |
| How are tests generated / validated? | Overview → Generated Tests / CI sections |

## If something fails mid-demo

The failure isolation *is* the feature — narrate it instead of panicking:
- ChromaDB down → embedding-service reports `chromadb_reachable: false`,
  rag-service's `/retrieve` 502s, orchestrator's Retrieval Trace call
  fails and the step shows `status: failed` with the real error.
- Ollama down → same pattern through llm-service.
- Either way, the Service Trace shows exactly which step failed — that's
  the point.
