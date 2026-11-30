# test-generation-service

**Why it exists:** owns prompt assembly and validation for exactly one
task — turning missing-coverage areas into candidate pytest tests.
Separate from llm-service so "what makes a good test-gen prompt" and
"is the output even syntactically valid" don't leak into the generic
model layer.

**Receives:** `{pr_id, diff, missing_test_areas, rag_context?}` from
the Orchestrator.

**Produces:** candidate test file(s), each with `compiles` (a real
`ast.parse` check, not a claim) and `status: "candidate"` — never
applied automatically (§9/§16).

**Called by:** Orchestrator.

**Calls:** llm-service (`task=test_generation`).

**Failure mode:** llm-service unreachable -> 502; a candidate that
fails to compile is still returned with `compiles: false` and the
parser error, so the reviewer sees exactly what went wrong.
