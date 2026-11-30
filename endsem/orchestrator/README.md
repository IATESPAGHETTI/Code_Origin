# orchestrator

**Why it exists:** the one place that knows the end-to-end PR-analysis
workflow and actually calls the other six services in sequence — see
`ARCHITECTURE.md` at the repo root for the call graph. This is not a
single backend pretending to orchestrate; every `step()` call below is
a real HTTP request to a real service, each recorded as a trace event.

**Receives:** workflow requests from the API Gateway only.

**Produces:** aggregated workflow results (risk analysis, generated
tests, CI result, or a grounded assistant answer) plus a `trace_id`.

**Called by:** API Gateway.

**Calls:** git-service, code-analysis-service, rag-service, llm-service,
test-generation-service, data-service.

**Failure mode:** any downstream failure raises a 502 naming the
failing service; the failed step is still written to the trace (status
`"failed"`) before the exception propagates, so the Frontend can show
exactly where the workflow broke.
