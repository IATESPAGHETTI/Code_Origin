# ChangeGuard AI

A Dockerized, multi-service AI developer platform that analyzes pull
requests before they're merged: it retrieves relevant repository
context with RAG, computes a structured risk analysis, explains that
risk with an LLM grounded in real evidence, generates candidate
regression tests, runs them through CI, and explains CI failures — all
through one developer-focused interface.

This is **not** a collection of disconnected AI demos. RAG, the LLM,
the services, and Docker only exist to support one real workflow: a
developer opens a PR and needs to understand, before merging, what it
touches and what could break.

## Why this exists

See `PROCUREFLOW_SPEC.md`'s sibling — the brief this was built against
is `CHANGEGUARD_ENDSEM_CLAUDE.md`. In short: modern repositories are too
large for a human to fully trace the blast radius of a change by eye.
ChangeGuard automates the *retrieval and analysis* half of that work
and hands the developer an evidence-backed explanation instead of a
black-box score.

## Quick start

```bash
cd endsem
cp .env.example .env   # optional — defaults work with local Ollama
docker compose up --build
```

Then open:

- Frontend: http://localhost:5174
- API Gateway: http://localhost:8100
- Individual service docs: see each service's own README

First run: index the demo repository so RAG has something to retrieve
(the frontend's Repository page also triggers this automatically on
first search, but you can do it explicitly):

```bash
curl -X POST "http://localhost:8100/api/rag/index?strategy=structure"
```

Then open the Frontend, go to **Pull Requests → #142**, and click
**Analyze**. That one click drives the whole pipeline described below.

## The one demo that proves it all works

1. Dashboard → open PR #142 ("Refactor authentication middleware").
2. Click **Analyze** — watch the real service trace populate.
3. Read the risk assessment and its evidence (cited source files).
4. Click **Generate Tests** — review the candidate test file.
5. Click **Run CI** — pytest actually runs against the PR branch.
6. If it fails, read the AI's failure explanation.
7. Open **Code Workspace**, browse `services/auth/middleware.py`, ask
   the assistant "what does this function do".
8. Open **Evaluation**, run the chunking/retrieval/model comparisons —
   the numbers are computed live, not hardcoded.

## Analyzing a real GitHub repo instead of the demo one

Everything above ships as a small **built-in demo**: `demo-repo/` and one
fixed PR ("142") so there's always something to click through with zero
setup. It is not the limit of what the stack can do. From Settings →
Test repositories, add a real public (or token-accessible private)
GitHub repo and click **Analyze** — this clones it into the shared repo
volume, switches git-service into "custom" mode so PRs/diffs/CI come
from the GitHub API and real fetched PR refs instead of the fake
registry, and re-indexes it for the Assistant so RAG citations come from
the new repo's actual files. See [DOCKER.md](DOCKER.md#pointing-the-stack-at-a-real-repo)
for the direct API call and details on what changes between the two
modes.

## Documentation map

| Doc | Covers |
|---|---|
| [ARCHITECTURE.md](ARCHITECTURE.md) | Service list, call graph, request lifecycle |
| [SERVICES.md](SERVICES.md) | Per-service contract: receives/produces/calls/fails |
| [RAG.md](RAG.md) | Chunking, embeddings, retrieval, citation format |
| [EVALUATION.md](EVALUATION.md) | Chunking/retrieval/model experiments and how to read them |
| [DEVELOPER_WORKFLOW.md](DEVELOPER_WORKFLOW.md) | How AI-assisted dev was used, model config, code-mod workflow |
| [TESTING.md](TESTING.md) | What's tested where, how to run it |
| [DOCKER.md](DOCKER.md) | Compose layout, health checks, GPU passthrough, port map |

## What this is not

`demo-repo/` is its own git repository (with a `master` branch and a
`refactor-auth-middleware` branch standing in for PR #142) — that's
intentional, not an accident: git-service needs real branches to diff.
If you commit the outer `IDT_FULL` repo, git will warn about an
embedded repository; that's expected, and fine to leave as-is or add
as a submodule later.

Not a procurement system, not a chatbot, not a payment/e-commerce app.
See section 4/28 of the build spec. The sibling project at the repo
root (`IDT_FULL/services/*`, ProcureFlow) is a separate, earlier
prototype in a different domain — it was used only as a UI/pattern
reference, never as code shared at runtime.
