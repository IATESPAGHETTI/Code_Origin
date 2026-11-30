# llm-service

**Why it exists:** the single place that knows how to talk to a model.
Model choice is per-task and env-var-configurable (`MODEL_CONFIG` in
`main.py`) — nothing else in the codebase hardcodes a model name.

**Receives:** `{task, input, model_override?}` from Orchestrator / Test
Generation Service / API Gateway (assistant chat).

**Produces:** `{task, model_used, output, elapsed_seconds}`.

**Called by:** Orchestrator, test-generation-service, API Gateway.

**Calls:** Ollama at `OLLAMA_HOST`. `/compare` runs the same
task+input across several models for the Evaluation page (§12) — real
latency and output length, not fabricated numbers.

**Failure mode:** model unreachable -> 502 with detail; unknown task
name -> 422 listing valid tasks.
