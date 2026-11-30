# code-analysis-service

**Why it exists:** produces the *structured* risk signal (keywords,
import graph, missing tests) before the LLM ever sees the diff — so the
LLM is explaining a real computed result, not guessing from raw text.

**Receives:** `{pr_id, diff, changed_files}` from the Orchestrator.

**Produces:** `{risk, risk_score, affected_modules,
potentially_affected_endpoints, missing_test_areas, reasons, ...}`.

**Called by:** Orchestrator.

**Calls:** nothing — reads the mounted repo's `.py` files directly to
build a reverse import graph (who imports the changed module).

**Failure mode:** an unreadable source file is skipped and does not
fail the whole analysis; returns `warnings` for anything skipped.
