# Developer Workflow

## AI-assisted development, honestly documented (§18, §29)

This codebase was built with Claude Code as a pair-programming tool,
working from a detailed build specification
(`CHANGEGUARD_ENDSEM_CLAUDE.md`). The workflow followed was:

```
Prompt (spec section) → generated service/component → manual review →
corrections (env var names matched across services, port numbering
resolved to not collide with the sibling ProcureFlow stack, pydantic
"model_" namespace warnings fixed, generated code actually run through
pytest) → committed
```

Every service was written with an explicit "why does this exist" doc
comment at the top of `main.py` — not decoration, but a forcing
function: if a service's reason for existing couldn't be stated in two
sentences, its responsibilities were probably wrong.

**What was NOT done:** generated code was not accepted as correct by
assumption. Every backend service's test suite was actually run
(`pytest`) before being called done; the frontend was actually built
(`npm run build`) and rendered in a browser preview before being
called done. See TESTING.md for what was verified and how.

## Controlled AI code modification (§16)

The workflow this codebase itself demonstrates (Code Workspace's "Ask
about this code" + Assistant chat) is intentionally read-only in this
build — it retrieves and explains, it does not write to the repo. The
architecture supports the full write flow described in the spec:

```
Developer: "Add validation for expired tokens."
  → rag-service retrieves relevant code (services/auth/middleware.py)
  → llm-service proposes a diff (a new task, e.g. "code_modification",
    would be added to llm-service's SYSTEM_PROMPTS/MODEL_CONFIG)
  → Frontend shows the diff for explicit approval — never auto-applied
  → on approval, git-service would write the change to a new branch
  → test-generation-service generates tests for the new branch
  → git-service runs CI
```

Everything on the right side of that pipeline already exists (rag,
llm, git, test-generation) — the only missing piece is a
`/workflow/propose-change` orchestrator endpoint that assembles a diff
proposal instead of an analysis, plus a diff-preview component. That
is the natural "Phase 15" extension once the core loop above is
demoed and stable, kept out of this build to avoid an AI-authored
write path shipping without a dedicated review pass.

## Configurable model layer (§12)

Nothing outside `llm-service/main.py` hardcodes a model name. Per-task
assignment lives in `MODEL_CONFIG` and is overridden via environment
variables set in `docker-compose.yml` (`MODEL_RISK_ANALYSIS`,
`MODEL_TEST_GENERATION`, `MODEL_CODE_QA`, `MODEL_CI_EXPLAIN`,
`MODEL_SUMMARY`). Swapping a task to a different model, or adding a
cloud provider, means:

1. Add the provider call in `llm-service/main.py`'s `_call()` (currently
   only implements the Ollama branch).
2. Set the relevant `MODEL_*` env var in `.env` / `docker-compose.yml`.
3. No other service changes — they all just say `task="risk_analysis"`
   and never know which model answered.

## Suggested ownership areas, if teammates join (§29)

| Area | Owns |
|---|---|
| Frontend + IDE interface | `frontend/`, Code Workspace, trace UI |
| RAG + embeddings + evaluation | `rag-service/`, `embedding-service/`, `EVALUATION.md` |
| LLM + orchestration + services | `llm-service/`, `orchestrator/`, `api-gateway/` |
| Testing + CI/CD | `.github/workflows/`, each service's `tests/`, `git-service/` |
| Research + comparisons | `rag-service/ground_truth.py`, `/evaluation` experiments |
