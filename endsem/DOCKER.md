# Docker

## Start everything

```bash
cd endsem
docker compose up --build
```

No service needs to be started by hand. `changeguard-frontend` waits on
`changeguard-gateway`; `changeguard-embedding` and `changeguard-rag`
wait on ChromaDB being healthy; `changeguard-llm` waits on Ollama being
healthy.

## Port map (offset from the sibling ProcureFlow stack so both can run at once)

| Service | Host port | Container port |
|---|---|---|
| frontend | 5174 | 5174 |
| api-gateway | 8100 | 8000 |
| orchestrator | 8101 | 8001 |
| code-analysis-service | 8102 | 8002 |
| rag-service | 8103 | 8003 |
| embedding-service | 8104 | 8004 |
| llm-service | 8105 | 8005 |
| data-service | 8106 | 8006 |
| test-generation-service | 8107 | 8007 |
| git-service | 8108 | 8008 |
| chromadb | 8110 | 8000 |
| ollama | (internal only) | 11434 |

## Notable choices

- **ChromaDB health check** uses `bash -c 'echo > /dev/tcp/localhost/8000'`
  instead of curl/python, because the `chromadb/chroma` image has
  neither on `PATH` (confirmed via `docker exec` — same finding
  documented in the sibling ProcureFlow stack's compose file).
- **Ollama GPU passthrough** reserves the RTX 3060 via
  `deploy.resources.reservations.devices` and mounts the host's
  `.ollama` directory so already-pulled models (llama2) don't need
  re-downloading. Two Ollama containers (this stack's and
  ProcureFlow's) can both read that directory concurrently.
- **embedding-service** installs CPU-only `torch` via
  `--extra-index-url https://download.pytorch.org/whl/cpu` — the
  MiniLM model it runs is small enough that CPU inference is already
  fast; the GPU is reserved for `llm-service`'s Ollama calls instead.
- **repo storage is a shared named volume, not a bind mount**:
  `changeguard-git`, `changeguard-code-analysis`, and `changeguard-rag`
  all mount `changeguard-repo-vol:/repo` (read-write for git-service,
  since it needs to `git checkout`/clone into it; read-only for the
  other two). `changeguard-git` also bind-mounts the bundled
  `./demo-repo` read-only at `/demo-repo-seed` and, on first boot only
  (its compose `command` checks for `/repo/.git`), copies that content
  into the shared volume — so out of the box you get the same PR #142
  demo as before. Calling `POST /repo/configure` (from Settings → Test
  repositories → Analyze in the UI, or directly against git-service)
  clones a real GitHub repo into that same volume instead, which the
  other two services immediately see with no rebuild. See "Pointing the
  stack at a real repo" below.
- **data-service** persists to a named volume (`changeguard-data-vol`)
  so analysis history survives a `docker compose restart`.

## Known constraints, found by actually running the stack

- **chromadb client/server version pin**: `embedding-service` pins
  `chromadb==1.0.0` (not the newer 0.5.x that ships by default) to
  match the `chromadb/chroma:latest` server image's v2-only API —
  verified by hitting `/upsert` and getting a real 500 until the
  versions were aligned. `fastapi` is pinned to `0.115.9` in the same
  service because `chromadb==1.0.0` requires it exactly.
- **LLM latency on this host**: with `llama2` sharing an RTX 3060 with
  the sibling ProcureFlow stack's Ollama container, a single
  `risk_analysis` generation took 40–65s in testing, and test
  generation up to ~70s. `orchestrator`, `api-gateway`, and
  `test-generation-service` all use a 240s HTTP timeout to accommodate
  this rather than fail workflows that are just slow, not broken.
- **git-service needs `pytest` in its own image** (not just in
  `demo-repo/requirements.txt`) because `/ci/run` invokes
  `python -m pytest` using the container's own Python — confirmed by
  running `/ci/run` and getting `No module named pytest` before this
  was added to `git-service/requirements.txt`.

## Pointing the stack at a real repo

By default the stack ships with a small bundled demo repo (`demo-repo/`,
its own real git repository) and one fake, hardcoded PR ("142") against
it — that's what powers the out-of-the-box demo. To make it analyze a
real GitHub repository instead:

```bash
curl -X POST http://localhost:8100/api/repo/configure \
  -H "Content-Type: application/json" \
  -d '{"repo_url": "https://github.com/<owner>/<repo>", "github_token": "<optional>"}'
```

or use Settings → Test repositories → Analyze in the frontend. This has
git-service clone the repo into the shared `changeguard-repo-vol` volume
(replacing whatever was there), switches it into "custom" mode so
`/prs`, `/prs/{id}`, `/prs/{id}/diff`, and `/ci/run` all fetch real PR
data from the GitHub REST API and operate on real locally-fetched PR
refs, and best-effort triggers a rag-service re-index scoped to the new
repo's own ChromaDB collection (so the Assistant doesn't keep citing the
old repo). `GET /api/repo/current` reports which repo/mode is active —
the frontend sidebar shows this too. An unauthenticated call is subject
to GitHub's public rate limit (60 req/hr per IP); pass `github_token`
for a higher limit or a private repo.

## Rebuilding a single service

```bash
docker compose up --build changeguard-rag
```

## Logs

```bash
docker compose logs -f changeguard-orchestrator
```
