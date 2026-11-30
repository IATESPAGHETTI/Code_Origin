# PR Control Room: ChangeGuard + CodeOrigin + Discord bot

One connected pipeline. A pull request is analysed for risk (ChangeGuard), explained with the history of
the code it touches (CodeOrigin), and acted on from Discord or a single live web dashboard.

Branch: `claude/reactive-live-page-pipeline-568c59` · everything lives in `platform/`.

---

## 1. What it does

| You want to... | Where | What happens |
|---|---|---|
| See risk for a PR | Discord `/analyze 142` or dashboard "Run analysis" | ChangeGuard scores the diff, retrieves repo context, the LLM explains it. CodeOrigin adds "why was this file built this way" for the top changed files. |
| Ask why code is the way it is | Type a question in `#prs`, `/why`, or the dashboard Ask tab | CodeOrigin answers from commits, issues and PRs, with sources. |
| Approve / request changes | Buttons on the Discord card, or the dashboard | Recorded in the bridge audit log (who, when). Discord restricts it to the `ChangeGuard Lead` role. |
| Generate tests / run CI | `/tests`, `/ci`, or dashboard "Generate tests" | ChangeGuard's test-generation and CI services. |
| Switch repo | Paste `owner/name` or a GitHub URL in `#prs`, `/repo`, or the dashboard "Set repo" box | ChangeGuard clones it for PR analysis, CodeOrigin starts ingesting its history. |
| Watch everything live | http://localhost:8300 | Server-Sent Events push every action to the page as it happens. |

**Not built yet:** merging a PR on GitHub (the Merge button is disabled), a GitHub webhook trigger, buttons that
survive a bot restart, streaming partial answers. Reports on the local model take about 3 minutes.

---

## 2. Architecture

```
                     Discord  <------------------+
                        |                        |
                  platform-discord-bot           |
                        |                        |
Browser --> :8300 --> platform-bridge  (merge, audit log SQLite, SSE, dashboard)
                        |            \
          +-------------+             +----------------+
          v                                              v
 changeguard-gateway :8100                      codeorigin-gateway :8200
   orchestrator -> git / code-analysis /          orchestrator -> rag / llm
   rag / llm / test-gen / data                    ingest (git + GitHub), eval
          |  \                                          |
   embedding + chromadb                            chromadb
          \______________ one shared Ollama (changeguard-ollama) ______________/
```

- **ChangeGuard** (`endsem/`): PR risk analysis, RAG over the repo, test generation, CI explanation.
- **CodeOrigin** (`CodeOrigin/`): repo-history RAG ("why was it built this way"), with guardrails and citations.
- **bridge** (`platform/bridge/`): the only new glue service. FastAPI + SQLite. Both original stacks are unmodified.
- **discord-bot** (`platform/discord-bot/`): talks only to the bridge.
- Both stacks keep their own ChromaDB (different versions, so they are not shared). They share one Ollama.

### Ports

| URL | What |
|---|---|
| http://localhost:8300 | **The dashboard** (and the bridge API) |
| http://localhost:8100 | ChangeGuard gateway (UI at :5174 when the `legacy` profile is on) |
| http://localhost:8200 | CodeOrigin gateway (UI at :5180 when the `legacy` profile is on) |

### Bridge API (what the bot and dashboard use)

`GET /prs` · `POST /pr/{id}/report` · `GET /pr/{id}/report/latest` · `POST /pr/{id}/decision` ·
`POST /pr/{id}/tests` · `POST /pr/{id}/ci` · `POST /why` · `POST /repo/select` · `GET /repo/active` ·
`GET /repo/activity?repo=owner/name` · `GET /repos` · `GET /decisions` · `GET /events` ·
`GET /events/stream` (SSE) · `GET /dashboard/state` · `GET /health/all`

---

## 3. The process, step by step

**New PR to risk card**
1. The bot's watcher polls `/prs` every 30 s (or you run `/analyze`).
2. Bridge logs `report_started` and calls ChangeGuard `/api/analyze/{id}`: git-service fetches the diff, code-analysis
   scores risk (keywords, size, dependents, missing tests), rag-service retrieves context, llm-service writes the explanation.
3. For up to 3 changed files, the bridge asks CodeOrigin "why is this file built this way?" (skipped, with a note, if no repo is indexed).
4. Bridge stores the merged report, logs `report`, and returns it. Discord posts a card; the dashboard updates live.

**Decision**
1. A lead presses Approve / Request changes (Discord role-checked) or uses the dashboard.
2. Bridge writes it to SQLite (`decisions`, `events`), and the SSE stream pushes it to every open page.

**Switching repo**
1. `POST /repo/select` normalises the input to `owner/name`.
2. ChangeGuard `/api/repo/configure` clones it (replacing the previous repo); CodeOrigin `/api/repos` starts ingesting history.
3. The active repo is saved; the dashboard, Ask tab and `/why` follow it.

---

## 4. Setup (first time)

### Requirements
- Windows with **Docker Desktop** running (WSL2 backend).
- About 15 GB of RAM is comfortable. See section 8 if the machine gets slow.
- Ollama models already pulled on the host (`C:\Users\ASUS\.ollama` is mounted into the container): `llama2`, and for CodeOrigin `gemma:2b`, `deepseek-coder:6.7b`.
- The folders `endsem/` and `CodeOrigin/` next to this repo. `platform/docker-compose.yml` currently hardcodes
  `C:/Users/ASUS/Desktop/IDT_FULL/endsem` and `.../CodeOrigin`; change the two `include:` paths if they move.

### Discord bot
1. https://discord.com/developers/applications -> **New Application** -> name it.
2. **Bot** tab: turn on **Message Content Intent**, then **Reset Token** and copy it (shown once).
3. **OAuth2 -> URL Generator**: scopes `bot` + `applications.commands`; permissions Send Messages, Embed Links,
   Read Message History, Use Slash Commands, Attach Files. Open the URL and add the bot to your server.
4. In Discord: **User Settings -> Advanced -> Developer Mode on**. Create a text channel `#prs`.
   Create a role named exactly `ChangeGuard Lead` and give it to yourself.
5. Right-click the server icon -> **Copy Server ID**; right-click `#prs` -> **Copy Channel ID**.

### `platform/.env` (git-ignored; copy from `.env.example`)
```
DISCORD_TOKEN=<bot token>
DISCORD_GUILD_ID=<server id>
DISCORD_PR_CHANNEL_ID=<#prs channel id>
LEAD_ROLE=ChangeGuard Lead
GITHUB_TOKEN=<optional: fine-grained token; needed for private repos, higher API limits, and later for merging>
CODEORIGIN_REPO=
```
No quotes, no spaces around `=`. Never commit or paste these. If a token leaks, reset it.
The file is hidden in Explorer by default; open it with `notepad platform\.env`.

---

## 5. Run it

From the `platform` folder (Docker Desktop must already be running):

```bash
# start everything (builds on first run, which is slow)
docker compose --profile bot up -d --build

# status and logs
docker compose ps
docker logs -f platform-discord-bot     # look for: bot online as <name>

# stop (keeps all data)
docker compose --profile bot stop
```

`docker-compose.override.yml` is picked up automatically. It shares one Ollama, caps CPU and memory on every
container, and keeps the two old web UIs off. To bring the old UIs back:
`docker compose --profile legacy up -d web changeguard-frontend`.

### One-time data setup
- **ChangeGuard needs its search index built** after a fresh start with empty volumes, or analysis fails with a
  `rag-service ... 502`:
  ```bash
  curl -X POST http://localhost:8100/api/rag/index -H "content-type: application/json" -d "{}"
  ```
- **CodeOrigin needs a repo ingested** before it can answer questions: paste a repo in `#prs`, or add one in the CodeOrigin UI.
  Large repos take a few minutes.

---

## 6. Using it

1. Open http://localhost:8300 (the dashboard).
2. In Discord:
   - `/status` shows service health and recent decisions.
   - `/prs` lists PRs. The demo repo has PR `142` ("Refactor authentication middleware").
   - `/analyze 142` takes about 3 minutes; the card has Approve / Request changes / Generate tests buttons.
   - Paste `owner/name` in `#prs` to switch repo (lead only). Any other message in `#prs` is a question to CodeOrigin.
   - `/why <question>`, `/tests <pr>`, `/ci <pr>`, `/repo <owner/name>`.
3. Watch the dashboard react as you click.

Good questions are "why / who / when" about the indexed repo, for example "Why was Grad-CAM explainability added for the fundus images?" for `mm-retina`.

---

## 7. Test checklist

| # | Test | Expect |
|---|---|---|
| 1 | `/status` | `OK changeguard`, `OK codeorigin` |
| 2 | `/prs` | `142 - Refactor authentication middleware` |
| 3 | `/analyze 142` | CRITICAL card after ~3 min; dashboard shows "analyzing..." then the risk |
| 4 | Click Approve | Lead: recorded and visible on the dashboard within seconds. Non-lead: private "only members with the role" message |
| 5 | Ask in `#prs` | Embed with an answer and source links |
| 6 | Paste a repo in `#prs` | "Active repo is now ..."; dashboard Overview shows its commits |

Verified so far: the services, the bridge report/decision/events/SSE, repo activity from GitHub, the dashboard tabs,
the bot logging in, and `/why` through the bridge. Not yet verified end to end: Approve clicks from real Discord,
`/repo` against a real repo, `/ci`, and the merge flow (not built).

---

## 8. Resource limits and performance

- Every container has a CPU and memory cap in `docker-compose.override.yml`. Ollama is capped at 4 GB / 6 CPUs; embedding services at 640 MB;
  everything else at 128-256 MB. `codeorigin-rag` runs close to its 640 MB cap; raise it if it gets killed on a large repo.
- The GPU is an RTX 3060 **Laptop with 6 GB**. Llama 2 does not fit fully, so Ollama splits it ~70% GPU / 30% CPU, which is why a
  report takes ~3 minutes. A smaller model (for example a 3B model) would be much faster but write weaker explanations.
- **If the disk shows 100% and the machine lags:** it is memory pressure, not a full disk. Windows swaps to the page file when the
  Docker VM plus models plus the browser exceed RAM. Stop the stack when you are not demoing (`docker compose --profile bot stop`),
  close heavy apps, and consider capping WSL memory in `C:\Users\ASUS\.wslconfig` (`[wsl2]` / `memory=6GB`, then `wsl --shutdown`).
  `docker builder prune -f` frees ~18 GB of build cache.

---

## 9. Troubleshooting

| Symptom | Cause / fix |
|---|---|
| Docker commands say the engine pipe is missing | Docker Desktop is not running; start it. Containers do not survive a Docker restart: `up -d` again. |
| `/analyze` -> `rag-service ... 502` | ChangeGuard index is empty; run the index command in section 5. |
| `codeorigin-rag` unhealthy, log ends in "Cannot copy out of meta tensor" | Model-load failure, usually when it is recreated; `docker restart codeorigin-rag`. Use `up -d --no-deps <service>` when rebuilding other services so it is not recreated. |
| `codeorigin-web` crash-loops "host not found codeorigin-gateway" | Gateway was down; bring up `gateway` first, then restart web (only matters with the `legacy` profile). |
| Bot online but no slash commands | Wait up to a minute; check `DISCORD_GUILD_ID`. |
| Bot ignores chat messages | **Message Content Intent** is off in the developer portal, or you are not in `#prs` (or did not @mention it). |
| `/why` says no repo indexed | Paste a repo in `#prs` and wait for ingest to finish (dashboard Ask tab shows "Indexing: ..."). |
| GitHub rate-limit message in the dashboard | Set `GITHUB_TOKEN` in `.env` and recreate the bridge. |
| Report cached view says "No analysis yet" | Reports are only cached from the dashboard-era onward; run analysis once. |

---

## 10. Security notes

- `.env` holds the Discord and GitHub tokens: git-ignored, never share it.
- The dashboard has **no login**. Anyone who can reach port 8300 can approve. Fine on localhost; do not expose it.
- Decisions made on the web are recorded as `web`, not as a named person.
- Merging a PR is outward-facing; when it is added it should require the lead role, a confirm step, and a dry-run switch.
- Use a fine-grained GitHub token limited to the demo repo, with only Contents and Pull requests read/write.

---

## 11. Repository map

```
platform/
  docker-compose.yml           includes endsem + CodeOrigin stacks, adds bridge and discord-bot
  docker-compose.override.yml  shared Ollama, CPU/memory caps, legacy UI profile (auto-loaded)
  .env.example                 template for .env (secrets, git-ignored)
  bridge/                      FastAPI service, SQLite audit log, SSE, dashboard (static/index.html)
  discord-bot/                 discord.py bot
  FULL.md                      this file
```

## 12. What is left

1. Merge button: GitHub token, confirm step, lead-only, dry-run switch.
2. Demo repo that mocks one of the team's projects, with a couple of open PRs; point ChangeGuard at it.
3. Speed up reports (smaller model or lower context) and cache already-ingested repos.
4. Optional: GitHub webhook trigger, persistent Discord buttons, named logins on the dashboard.
5. Make the compose `include:` paths relative once `endsem/` and `CodeOrigin/` are committed.
