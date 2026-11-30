# Merged Dashboard: ChangeGuard + CodeOrigin

One dashboard for the two end-sem projects:

- **ChangeGuard** (`endsem/`): analyzes a pull request before merge (RAG context, structured risk, generated tests, CI).
- **CodeOrigin** (`CodeOrigin/`): answers "why was it built this way?" from commits, issues and PRs, with citations.

> The earlier ProcureFlow procurement UI (requests, vendors, approvals, spend) has been
> removed from the frontend. Its backend folders under `services/` and the original
> notes (`PROJECT_OVERVIEW.md`, `PROCUREFLOW_SPEC.md`) are kept for history only.

The UI lives in `services/frontend` (React, Vite, Tailwind, Recharts) and reuses CodeOrigin's
"liquid glass" design language: `#f5f5f7` canvas, one blue accent, translucent panels with a
specular rim and pointer spotlight, animated pastel backdrop, count-up numbers.

## Pages

| Route | What it shows |
|---|---|
| `/dashboard` | Hero and KPIs (open PRs, high-risk PRs, repos indexed, history gain); **live Discord activity feed**; latest commits; ChangeGuard PR list with risk and review badges; CodeOrigin correctness chart, indexed repos and guardrails; links to both apps with up/down status |
| `/analytics` | Charts for both projects' evaluation results (see below) |
| `/evaluation` | Method and decision rule, the 5 real Prometheus/Grafana captures (click to enlarge) with what Prometheus scrapes and alerts on, result summaries, and limitations |
| `/slides` | Full-screen 16-slide presentation built from the same data as the charts. Arrow keys / space to move, `F` fullscreen, `N` presenter notes, `/slides#7` links to a slide |
| `/settings` | Project Links: GitHub repo bookmarks, stored in this browser's localStorage |

### Demo mode and offline behaviour

The **Demo mode** button on the dashboard plays a scripted session (a `/why` question, an analysis, a HIGH risk report, tests, CI, a review decision) so the page is never blank. Everything it produces is labelled DEMO in the header, the feed and each row; it is not real activity and it never touches the bridge. When the platform is offline and Demo mode is off, the KPI cards show the last values the real platform reported ("last seen ...", stored in this browser) instead of blanks.

### GitHub repo links

The commit panel on the dashboard has an **Add repo** box (owner/name or a github.com URL). It checks the repository exists on GitHub before saving it, stores it in the same list as Settings > Project Links (browser localStorage), and shows it as a chip next to the repositories CodeOrigin has indexed. A missing or private repository is rejected with a message instead of being saved.

### Live from Discord

The dashboard opens a Server-Sent Events connection to the platform bridge
(`GET /events/stream`). Whatever the Discord bot does is logged by the bridge and appears on the
page immediately: `/why` questions, `/analyze` start and report (with risk), tests, CI, approve or
request-changes, and repo switches. Risk badges, the High-risk PRs count and the analyses-run
count update from the same stream. If the stream drops it shows "Bridge offline" and the browser
reconnects on its own.

The commit panel follows the repo set in Discord (`GET /repo/active`) and otherwise falls back to
the GitHub repos CodeOrigin has indexed.

Known gap: the bridge logs the `/why` question but not its answer, so answers do not show live yet.
That needs one more `log_event` call in the bridge's `/why` handler.

### Analytics

All numbers come from the projects' own report files, copied into `src/data/*Snapshot.js`:

- **CodeOrigin** (`CodeOrigin/reports/dev_full_3models.json`): correctness by context mode for
  llama2, codellama:7b and starcoder2:3b; history gain with 95% CI and verdict; llama2 radar by
  question category; failure taxonomy per mode; latency per mode. Dev split only, auto key-fact
  scoring: a pipeline check, not a research result.
- **ChangeGuard** (`endsem/evaluation/results.json`, `CATEGORY_COMPARISON.md`, `EVALUATION.md`):
  hand-graded correctness by category for 3 models (27 questions, 8 categories); retrieval
  precision@5 by category; latency per model; chunking (fixed vs structure) and retrieval
  (vector vs metadata-filtered) comparisons from 5 ground-truth questions.

The snapshots are static; regenerate them if the reports change.

## CodeOrigin results shown

The headline is the **held-out run #8 on a real repository** (`pallets/itsdangerous`, 399 answers; `python eval/export_heldout.py` exports it from CodeOrigin's report): history lifts llama2 from 0.46 to 0.78 and codellama from 0.42 to 0.69 on the 24 history questions, and both pass the pre-registered rule (+0.32 [+0.07, +0.55] and +0.28 [+0.05, +0.49]); starcoder2 is inconclusive. The Analytics page can switch to the fictional demo repository's dev run (+0.42 for llama2), which is circular by construction and is labelled a pipeline check. The Grafana captures on `/evaluation` are from run #8. Validation status, as recorded in CodeOrigin: the hand check covers 18 factual rows only; the 36-row blind sheet (`reports/grading_itsdangerous.csv`) has 0 of 36 rows graded; the gold answers had one independent review (`itsdangerous.errata.md`: 2 of 35 items weak, conclusion unchanged without them) and no second reviewer's sheet exists.

## Offline re-evaluation: code generation

`python eval/rescore_codegen.py` re-scores ChangeGuard's 12 stored code-generation replies (3 models x 4 tasks) after extracting the code from the prose, in a temp copy of `endsem/demo-repo`, with no model run. Results: `eval/results/codegen_rescore.json`, shown on `/analytics` and `/evaluation`. Finding: the original 0 of 12 test-pass rate was partly a measurement artifact (raw replies saved as .py files failed with SyntaxErrors); with extraction codellama gets 1 nominal pass, which is vacuous (the test accepts any exception and passes because it passes a string where a request object is expected), so meaningful passes remain 0 of 12.

## Offline re-evaluation: hallucination and resource metrics

`python eval/changeguard_metrics.py` computes, from the same stored ChangeGuard run (no model):

- **Hallucination (fabricated-reference) rate**: every file, line range and backticked function an answer cites is checked against the real demo repo. Result: llama2 0 of 80 references fabricated, codellama 2 of 82, starcoder2 11 of 60 (25% of its answers). It is a lower bound (a wrong claim that uses real names is not caught) and applies to the six explanation-style categories; code generation is judged by running the tests, and refactoring proposes new names on purpose.
- **Speed and resources**: mean / median / p95 latency, tokens, tokens per second, container CPU and memory per model.

`python -m pytest eval -q` runs the detector's unit tests. Outputs are in `eval/results/` and shown on `/analytics` and `/evaluation` (which also has a table of which metric is measured where, and what is missing).

## Data sources and fallbacks

| Source | Used for | When unavailable |
|---|---|---|
| Platform bridge, `:8300` (`VITE_BRIDGE_URL`) | health, PRs, events, live stream, active repo, decisions | sample PR #142, empty feed, header says "Platform offline: showing sample data" |
| CodeOrigin gateway, `:8200` (`VITE_CODEORIGIN_API_URL`, `VITE_API_KEY` if keyed) | indexed repos | sample repos (Ledgerly, pallets/itsdangerous) |
| GitHub REST API (no token) | latest commits | error line in the commits panel |

GitHub's unauthenticated limit is 60 requests per hour per IP, so commits refresh every 2 minutes.
Private repos would need a token, which is not wired in.

The live endpoints (`/events/stream`, `/repo/active`, `/dashboard/state`) exist in the bridge on the
`reactive-live-page-pipeline` worktree (`platform/bridge/main.py`), not in every checkout. Run that
bridge for the live feed.

## Run it

```bash
cd services/frontend
npm install
npm run dev        # http://localhost:5173
```

Every ChangeGuard and CodeOrigin page now lives inside this site, so the two standalone websites are
optional. In the sidebar:

* **ChangeGuard:** `/changeguard/...` covers Overview, Pull Requests (analyze, generate tests, run CI),
  Code Workspace, Assistant, Tests, CI, System, Evaluation, Week 4 and Repository settings.
* **CodeOrigin:** `/codeorigin/...` covers Home, Ask why, Repositories (index, sync, delete) and
  Evaluation. Present and Story open full screen.

The pages are copies of the originals, in `src/changeguard/` and `src/codeorigin/`. They call the same
gateways: ChangeGuard on 8100, CodeOrigin on 8200 (its `CORS_ORIGINS` must include this site's origin;
the platform `.env` does), and the bridge on 8300. Hosts and ports are defined once in
`src/data/projects.js`.

## Frontend layout

```
services/frontend/src/
├── pages/            Dashboard, Analytics, Settings
├── components/       Sidebar, TopBar, SystemHealth, ProjectHub, BackgroundBlobs (glass backdrop), motion (Reveal, CountUp)
├── services/platform.js   bridge, GitHub and CodeOrigin fetchers + SSE stream
├── data/             projects.js (URLs), evalSnapshot.js, codeoriginSnapshot.js, endsemSnapshot.js
└── index.css         design tokens, glass panels, motion
```

## Code Workspace, live telemetry, commit graph and CI

A small read-only service, `insights/` (port 8500), feeds these. `llm-router\up.ps1` builds and starts it with Jaeger.

| Where | What it does |
|---|---|
| `/changeguard/repository` (Code Workspace) | Pick a repository and branch, browse folders or press `/` to find a file, read it with line numbers, see its last changes. **Add repository** takes any GitHub link; **Set as active** moves pull-request analysis and questions to it (about 2 minutes, because the history index is rebuilt) |
| Ask from workspace (tab) | Click any file on the left to select it, then ask. Each file keeps its own conversation. Sends that file (first 14,000 characters, credential-shaped strings masked) to the active model; works for any listed repository and branch. **Ask why it changed** opens CodeOrigin's history question |
| Repository to analyse and test | A selector on ChangeGuard's Overview, Pull Requests, Assistant, Tests and CI pages. Switching takes up to a minute or two; an already indexed history is reused (`bridge/`) |
| Commit graph | Workspace, Dashboard, ChangeGuard Overview and Pull Requests, CodeOrigin. Re-reads the repository every 15 seconds |
| CI/CD (Dashboard and `/changeguard/ci`) | GitHub Actions runs: passed, failed, the failed step and log lines, and an on-request plain-English explanation |
| Telemetry (Dashboard) | Model calls, latency, tokens, estimated cost, errors, services and guardrail counts, every 3 seconds, with links to the tools below |

Prompts and answers are never stored in telemetry. Reading private repositories and CI logs needs a GitHub token: run
`.\set-github-token.ps1`, which writes it to the git-ignored `.env` files. Tests: `python -m pytest insights`
(from inside `insights/`), `llm-router/test_router.py`, `github-sync/test_sync.py`.

### Monitoring tools

| Tool | Address | What it holds |
|---|---|---|
| Jaeger | `http://localhost:16686` | One trace per model call (in memory, cleared on restart) |
| Langfuse (online, optional) | your Langfuse Cloud project | The same calls with tokens and estimated cost. Set it up with `.\set-langfuse-keys.ps1`, then `llm-router\up.ps1` |
| Prometheus | `http://localhost:9095` | The router's `/metrics` plus CodeOrigin's gateway and evaluation service, 15 days; alert rules show here, nothing sends notifications |
| Grafana | `http://localhost:3005` | "Model calls" and "CodeOrigin overview" dashboards, view only, no login |

Configuration is in `llm-router/monitoring/`. Port 3005 and 9095 are used so another project's 3001 and 9090 are left alone.

### Indexing on the graphics card

When `nvidia-smi` is present, the start scripts add `llm-router/compose.gpu.yml`, which runs CodeOrigin's search service
from `codeorigin/rag:dev-sentence-gpu` (the original image plus the CUDA build of PyTorch, about 4 GB of downloads the
first time). The original image is not changed. To go back to the processor: set `$env:RAG_GPU = "false"` and run the
start script. Answers are unaffected either way; only embedding (indexing and retrieval) moves to the GPU.

## Switching the AI model: local or DeepSeek API

A switch on the Dashboard header (and in Settings) moves **both** ChangeGuard and CodeOrigin between local Ollama and the DeepSeek API, from the next question on. It is built as a small router container (`llm-router/`) that speaks the Ollama API, so neither original project is modified.

- **First time:** copy `llm-router/.env.example` to `llm-router/.env`, put your key in `DEEPSEEK_API_KEY=` (the file is git-ignored; never paste the key in chat), then run `llm-router\up.ps1` (or `llm-router/up.sh`). It starts the router and points the two LLM services at it. Other containers are not touched.
- **Switching:** use the toggle, then press **Test** in Settings to make one real call and confirm the key works before a demo.
- **Local mode** passes every call straight through to Ollama, so the scored evaluation numbers are unaffected. In DeepSeek mode the model name the services ask for (llama2, codellama and so on) is ignored and `deepseek-chat` answers; do not use that mode for evaluation runs.
- **Privacy:** in DeepSeek mode the repository code, diffs and PR text in each prompt are sent to DeepSeek's servers.
- Tests: `python -m pytest llm-router/test_router.py` (no network needed).

## Mirroring Discord decisions to GitHub

`github-sync/` is a small watcher container. It reads the bridge's audit log and, **only for repos you list**, copies Discord button clicks onto GitHub:

| Discord button | On GitHub |
|---|---|
| Approve | an Approve review (GitHub refuses a self-approval, so then a comment) plus an `approved` label; merges only if `GITHUB_AUTO_MERGE=true` |
| Request changes | a Request-changes review (or a comment) plus a `changes-requested` label |
| Generate tests | a new branch with the compiling generated test files and a pull request into the PR's branch |

The same container is also the **repo keeper**: if ChangeGuard drifts off the active repository (it forgets it on restart) it is pointed back within about 30 seconds, without rebuilding the history index, and it waits while a switch is in progress.

Setup: copy `github-sync/.env.example` to `github-sync/.env` (git-ignored), add a fine-grained token limited to the one repo (Pull requests, Contents, Issues: read and write), set `GITHUB_SYNC_REPOS=owner/name`, then run `llm-router\up.ps1`. Set `GITHUB_SYNC_DRY_RUN=true` first to see in `docker logs platform-github-sync` what it would do. Clicks made while any other repo is active are ignored, and history before the watcher started is never replayed. Tests: `python -m pytest github-sync/test_sync.py`.

## DeepSeek comparison and evaluation answers (25 October 2026)

The held-out evaluation was repeated through DeepSeek (`deepseek-flash`) as a separate comparison; the pre-registered local-model results are unchanged. Summary: on the identical dataset and settings DeepSeek's history effect is +0.75 [+0.54, +0.92] against +0.32 for llama2, its hallucination rate 6.5% against 22% to 59%, and it answers about 4.8 times faster, for about 7 US cents. On ChangeGuard's 27 questions it leads every answered category on the automatic key-fact score and answers in 4 s instead of 57 s. It does **not** win code generation: 0 of 4 on the original prompt, 3 of 4 once the retrieved code is in the prompt.

- **Harness flaw found:** `endsem/evaluation/run_eval.py` sends only the question text for the four code-generation questions, so no model was shown the code. `eval/codegen_grounded.py` re-runs them with the retrieved code (done for DeepSeek only).
- **Demo repository too:** the demo-repo dev split (the other run the local models had) was repeated through DeepSeek with `eval/run_demo_deepseek.ps1`: history effect +0.81 [+0.58, +1.00] against +0.42 / +0.42 / +0.08, 4% unsupported claims against 29% to 57%, about 3 US cents. It re-seeds the demo repo through `eval/compose.demo-repo.yml`. Report: `eval/results/demo_dev_deepseek.md`; the local counterpart is `eval/results/demo_dev_local_report.md`.
- **On the website:** Dashboard, Analytics and Evaluation show DeepSeek next to the local models. Their data is `services/frontend/src/data/deepseekSnapshot.js`, generated by `eval/export_site_deepseek.py` (run `export_deepseek_comparison.py` first). Each Grafana capture has a plain-English guide under it (`READ` in `data/monitoring.js`), and DeepSeek's run-10 panels are in their own group.
- **Scripts:** `eval/export_deepseek_comparison.py` gathers every number into `eval/results/deepseek_comparison.json`; `eval/changeguard_keyfacts.py` scores ChangeGuard answers with one automatic rule for all models; `eval/rescore_codegen.py` and `eval/changeguard_metrics.py` accept another results file.
- **Documents:** `python eval/build_summary_pdf.py` writes the 4-page at-a-glance summary (scorecard, best model per task, the seven criteria); `python eval/build_guardrails_pdf.py` writes the guardrails Q&A (what each guardrail does, file and line, tests, likely examiner questions, and the evaluation question sets); `python eval/build_rubric_pdf.py` writes the 18-page full version with every criterion, metric and task question answered.
- **Grafana:** the evaluation panels were recaptured at full size from the stored run #8 (the earlier crops cut off legends); DeepSeek-run panels are in `eval/results/grafana_deepseek_run10/`.
