# Testing

## What's covered, per §17, and where

| Category | Where | What it checks |
|---|---|---|
| API tests | `data-service/tests/test_api.py` | valid save/fetch, 404 on missing id, 422 on missing required fields |
| Code analysis tests | `code-analysis-service/tests/test_analyze.py` | small diff, large diff (risk score scales up), auth-keyword-driven risk, missing-test-area detection |
| RAG / chunking tests | `rag-service/tests/test_chunking.py` | fixed vs. structure chunking correctness, syntax-error fallback, content-type classification |
| Test generation tests | `test-generation-service/tests/test_generate.py` | generated code that compiles, generated code that doesn't (flagged, not hidden), no-missing-areas case, llm-service-down case |
| Orchestration tests | `orchestrator/tests/test_workflow.py` | successful end-to-end analyze workflow (mocked downstream), RAG failure propagates as 502, LLM failure propagates as 502 |
| demo-repo tests | `demo-repo/tests/auth/test_middleware.py` | the target repo's own tests — deliberately does NOT cover the expired-token path added in PR #142, which is exactly what ChangeGuard's analysis should flag |

All of the above were actually run with `pytest` during development —
not assumed to pass. Re-run any of them:

```bash
cd endsem/<service>
pip install -r requirements.txt -r requirements-dev.txt
pytest -v
```

## What's intentionally not unit-tested here

- `embedding-service` and `llm-service` need a live ChromaDB/Ollama to
  exercise meaningfully; they're covered by the end-to-end demo instead
  (analyze a real PR, watch the trace) rather than mocked unit tests
  that would just assert the mock was called.
- `git-service` needs a real git repository; it was verified manually
  against `demo-repo` (`git diff master...refactor-auth-middleware`
  matches what `/prs/142` returns) rather than via a fixture repo, to
  keep the test suite fast. A `tmp_path` git fixture is the natural
  next addition if this needs CI coverage.

## Frontend

`npm run build` was run against the full page set and must succeed
with zero errors before a change is considered done. The build was
also loaded in a browser preview to confirm the shell (sidebar, routes,
dashboard) renders and fails gracefully (visible error banners, not a
blank page) when the backend isn't running.

## CI (GitHub Actions)

`.github/workflows/ci.yml` runs, per push/PR: install → lint (ruff,
non-blocking for now) → each service's `pytest` suite → demo-repo's own
tests → frontend build. See DOCKER.md and §19 for how a CI failure
would flow into `llm-service`'s `ci_failure_explanation` task in the
live product (git-service's `/ci/run` already wires this for
developer-triggered runs from the UI).
