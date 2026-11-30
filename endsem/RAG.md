# Code RAG

## Pipeline

```
User question → API Gateway → Orchestrator → rag-service
  → embedding-service (embed query) → ChromaDB (search)
  → ranked chunks → Orchestrator → llm-service (grounded answer)
```

Every answer cites the source file(s) it came from — never a bare
statement. See `orchestrator/main.py`'s `/workflow/ask` and
`llm-service`'s `code_qa` system prompt, which explicitly instructs the
model to say when the context doesn't contain the answer rather than
guess.

## Indexed content and metadata

`rag-service/chunking.py` walks the demo repo and classifies each file:

| `type` | Matched by |
|---|---|
| `source_code` | any other `.py` file |
| `test_code` | path containing "test" |
| `documentation` | `.md` files |

Each chunk is stored in ChromaDB with:

```json
{
  "repository": "changeguard-demo",
  "type": "source_code",
  "language": "python",
  "file": "services/auth/middleware.py",
  "line_range": "34-58"
}
```

Two collections exist per repo — one per chunking strategy
(`changeguard-demo_fixed`, `changeguard-demo_structure`) — so both can
be indexed and compared without overwriting each other.

## Chunking strategies (compared in EVALUATION.md)

- **fixed**: 800-character windows, 150-character overlap. Cheap,
  language-agnostic, can split a function mid-body.
- **structure**: Python files split by `ast`-parsed function/class
  boundaries; Markdown split by `##` headers. Falls back to fixed
  chunking on a parse error so an unparseable file never breaks
  indexing.

## Retrieval

`rag-service` asks `embedding-service` to embed the query and search
the selected collection, then re-shapes the ChromaDB result into
`{chunk_id, file, line_range, type, relevance_score, text}` —
`relevance_score` is derived from ChromaDB's L2 distance
(`1 - distance/2`, clamped to `[0,1]`) so the Frontend can show a
plain percentage instead of a raw distance.

Optional `content_type` filtering (e.g. restrict to `source_code`) uses
ChromaDB's `where` clause — this is the "metadata filtering" retrieval
method compared in `/evaluate/retrieval`. See EVALUATION.md for the
measured result: filtering to `source_code` actually *hurt* precision
on this ground-truth set, because two of the five questions are
legitimately answered by a doc/test file, not a source file — a real
finding, not the flattering story a filter's name suggests.

## Example questions this supports

- "Where is authentication implemented?"
- "What services depend on this module?"
- "Which tests cover this function?"
- "What could this PR affect?"

Try them from the Assistant page or the Code Workspace's "Ask about
this code" panel.
