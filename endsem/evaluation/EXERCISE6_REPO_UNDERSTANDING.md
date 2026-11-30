# Exercise 6 — Repository-Level Code Understanding

Question: can ChangeGuard's *existing* LLM + RAG system (no Sourcegraph,
not covered until next week) answer questions that require reasoning
across multiple files/modules, not just retrieving one relevant chunk?

ChangeGuard actually has **two** repo-level mechanisms today, and they
answer different classes of question:

1. **RAG retrieval + LLM** (`rag-service` → `llm-service`, `code_qa`
   task) — semantic search over chunked files, then an LLM synthesizes
   an answer from whatever chunks came back.
2. **Static import-graph analysis** (`code-analysis-service`, no LLM
   involved) — parses every `.py` file's `import`/`from...import`
   statements with a regex into a reverse dependency graph, so it can
   answer "who imports module X" deterministically.

## Test 1 — dependency question via static analysis (deterministic, real)

```bash
curl -X POST http://localhost:8102/analyze -H "Content-Type: application/json" -d '{
  "pr_id": "eval-test",
  "diff": "--- a/services/auth/middleware.py\n+++ b/services/auth/middleware.py\n@@ -1,1 +1,1 @@\n-def authenticate(request):\n+def authenticate(request, extra=None):",
  "changed_files": [{"path": "services/auth/middleware.py", "additions": 5, "deletions": 2}]
}'
```

**Real response:**
```json
{
  "affected_modules": ["services.api.routes", "tests.auth.test_middleware"],
  "affected_modules_count": 2,
  "potentially_affected_endpoints": ["services/api/routes.py"],
  "missing_test_areas": ["services/auth/middleware.py"],
  "reasons": [
    "Diff touches sensitive concepts: auth",
    "2 other module(s) import the changed code: services.api.routes, tests.auth.test_middleware",
    "1 changed file(s) have no corresponding test change: services/auth/middleware.py"
  ]
}
```

This correctly identifies **both** cross-file dependents of
`services/auth/middleware.py` — matches the ground truth in
`dataset.json` Q25 exactly. This class of question ("who depends on this
module?", "what's affected if I change this file?") is answered
**reliably and deterministically**, because it doesn't rely on the LLM
at all — it's a real reverse-import graph built by walking the repo.

**Second probe**, changing a leaf module nothing imports:

```bash
curl -X POST http://localhost:8102/analyze ... routes.py::delete_account signature change
```
→ `"affected_modules": [], "affected_modules_count": 0` — correctly
reports **zero** dependents, since nothing in `demo-repo` imports
`services.api.routes`. The system does not hallucinate an affected file
when there genuinely isn't one.

**Known limitation:** the import graph is built with a regex
(`^\s*(?:from\s+([\w.]+)\s+import|import\s+([\w.]+))`) over raw text, at
**module granularity only**. It cannot answer "which *function* calls
`authenticate()`" — only "which *file* imports `services.auth.middleware`".
It also can't resolve re-exports, dynamic imports, or aliased imports
(`import x as y`). This is exactly the gap that a real call-graph/symbol
index (Sourcegraph, or a proper AST-based cross-reference index) is built
to close — the motivation for next week's material.

## Test 2 — dependency/cross-file question via RAG + LLM (dataset Q09, Q10, Q25, Q26, Q27)

These are answered by retrieving chunks from *multiple files at once*
(e.g. both `services/auth/middleware.py` and `services/api/routes.py` for
Q09/Q25) and asking the LLM to synthesize across them. Full per-model
transcripts and correctness scoring are in `results.json` /
`EXERCISE3_4_METRICS_ANALYSIS.md` (category = `dependency_understanding`
/ `repo_level_understanding`). Summary of what was observed:

- Retrieval reliably pulls chunks from **both** relevant files for these
  questions (`precision_at_5` — see results.json) — ChromaDB's
  similarity search does not need to be told "look in 2 files", the
  embedding of a cross-cutting question naturally scores chunks from
  both files highly when both mention the same symbol (`authenticate`,
  `require_role`).
- Whether the LLM correctly **synthesizes** across the two files (vs.
  just describing one of them) varied by model — see the
  `repo_level_understanding` row in the per-category accuracy table.

## Test 3 — a genuinely multi-hop question RAG alone cannot answer

"If `TOKEN_TTL_SECONDS` were changed, which functions would be
affected?" (dataset Q11) requires knowing (a) where the constant is
defined, (b) whether anything actually *reads* it, and (c) that nothing
currently does — a **negative** fact (an unused constant) that requires
noticing an *absence* of a reference, not finding a matching chunk.
Vector retrieval is fundamentally a "find what's similar" operation; it
has no mechanism for "find what's missing". This is a second concrete
argument for pairing RAG with a real static analyzer (or, next week,
Sourcegraph's reference index) rather than relying on embeddings alone
for repository-level reasoning.

## Conclusion

| Question type | Current system | Reliable? |
|---|---|---|
| "Who imports/depends on file X?" | `code-analysis-service` import graph | Yes — deterministic |
| "What does function X do?" (single file) | RAG retrieval + LLM | Yes, when the fact is indexed (see EXERCISE5) |
| "What's affected across 2 files?" | RAG retrieval (multi-file) + LLM synthesis | Partial — retrieval finds both files; synthesis quality is model-dependent |
| "Which function calls X?" (call-graph) | Not supported | No — only module-level import tracking |
| "What's *not* referenced anywhere?" (unused code) | Not supported | No — requires negative/absence reasoning no current component does |

The system already does useful repository-level reasoning for import-level
dependencies and multi-file RAG synthesis, but has no call-graph and no
"absence" reasoning — precisely the capabilities Sourcegraph-style
repository indexing is designed to add, which motivates next week's
material.
