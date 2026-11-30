import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { api } from '../api.js'
import EvidenceChain from '../components/EvidenceChain.jsx'

const pct = (v) => (v == null ? '-' : `${Math.round(v * 100)}%`)

const Title = ({ eyebrow, children, sub }) => (
  <div className="mb-8">
    {eyebrow && <div className="eyebrow mb-2 text-base">{eyebrow}</div>}
    <h2 className="gradient-text text-5xl font-semibold leading-tight">{children}</h2>
    {sub && <p className="mt-3 max-w-4xl text-xl muted">{sub}</p>}
  </div>
)

const Box = ({ title, sub, tone = 'default', className = '' }) => (
  <div className={`panel text-center ${className}`} style={tone === 'accent' ? { boxShadow: 'inset 0 0 0 2px var(--accent)' } : undefined}>
    <div className="text-lg font-semibold">{title}</div>
    {sub && <div className="mt-1 text-sm muted">{sub}</div>}
  </div>
)

/* ---------------------------------------------------------------- slides */

function SlideJointQuestion() {
  return (
    <div>
      <Title eyebrow="Research question: ChangeGuard + CodeOrigin" sub="One question that needs both systems: ChangeGuard reviews the pull request, CodeOrigin supplies the repository's history.">
        Can grounding make a code assistant reliable?
      </Title>
      <div className="panel text-2xl leading-snug">
        Can <b>grounding</b> a code assistant in repository evidence (retrieval, history and guardrails) make it reliable on both <b>pull-request review</b> and <b>&ldquo;why was it built this way?&rdquo;</b>, and how much does a <b>frontier model</b> add over small local models?
      </div>
      <div className="mt-6 grid gap-4 md:grid-cols-3">
        <div className="panel"><div className="text-xl font-semibold" style={{ color: 'var(--accent)' }}>Grounding</div><p className="mt-2 text-lg">Hybrid retrieval, repository history (commits, PRs, issues) and ten guardrails that refuse instead of guess.</p></div>
        <div className="panel"><div className="text-xl font-semibold" style={{ color: 'var(--accent)' }}>Two tasks</div><p className="mt-2 text-lg">PR review (ChangeGuard) and history questions (CodeOrigin), scored with the same rules for every model.</p></div>
        <div className="panel"><div className="text-xl font-semibold" style={{ color: 'var(--accent)' }}>Two model classes</div><p className="mt-2 text-lg">llama2, codellama:7b and starcoder2:3b on a laptop GPU, against DeepSeek through an API.</p></div>
      </div>
    </div>
  )
}

function SlideJointAnswer() {
  const head = ['Measured', 'llama2', 'codellama:7b', 'starcoder2:3b', 'DeepSeek']
  const rows = [
    ['History effect on correctness, real repository (24 questions)', '+0.32', '+0.28', '-0.02', '+0.75'],
    ['History effect on correctness, demo repository (13 questions)', '+0.42', '+0.42', '+0.08', '+0.81'],
    ['Correctness with history', '0.78', '0.69', '0.19', '0.85'],
    ['Unsupported claims in answers (lower is better)', '27%', '26%', '37%', '6%'],
    ['Citation validity', '1.00', '0.93', '0.89', '1.00'],
    ['ChangeGuard review quality (automatic key facts)', '0.55', '0.54', '0.35', '0.77'],
    ['Invented files or functions in reviews', '0 of 80', '2 of 82', '11 of 60', '0 of 167'],
    ['Seconds per CodeOrigin answer', '12.0', '14.5', '2.3', '1.6'],
    ['Seconds per ChangeGuard review', '57', '57', '28', '4'],
    ['Cost of the whole evaluation', 'free (own GPU)', 'free (own GPU)', 'free (own GPU)', 'about 11 US cents'],
  ]
  return (
    <div>
      <Title eyebrow="Answer" sub="Same questions, same scoring, every model. DeepSeek is best or tied on every quality and speed row; the price is about 11 US cents.">
        Yes: grounding works, and a frontier model adds a lot
      </Title>
      <div className="panel !p-0 overflow-hidden">
        <table className="w-full text-left text-lg">
          <thead><tr>{head.map((h, k) => <th key={h} className="th" style={k === 4 ? { color: 'var(--accent)' } : undefined}>{h}</th>)}</tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r[0]} className="border-t border-black/5">{r.map((c, k) => <td key={k} className="td" style={k === 4 ? { fontWeight: 600, color: 'var(--accent)', background: 'rgba(0,113,227,.06)' } : undefined}>{c}</td>)}</tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-4 text-lg muted">Limits: one real repository plus one seeded demo, 24 and 13 history questions (wide intervals), automatic scoring, and the blind human-grading sheet is still empty. The 3B model gains nothing from history: grounding cannot rescue a model that is too small.</p>
    </div>
  )
}

function SlideTitle() {
  return (
    <div className="flex h-full flex-col justify-center">
      <div className="eyebrow mb-4 text-lg">College DevOps project</div>
      <h1 className="gradient-text text-8xl font-semibold leading-none">CodeOrigin</h1>
      <p className="mt-6 max-w-4xl text-3xl leading-snug">
        Ask a codebase <em className="not-italic" style={{ color: 'var(--accent)' }}>why</em> it was built this way, and get an answer grounded in its own history.
      </p>
      <p className="mt-6 text-xl muted">A repository-aware RAG system, packaged and delivered as a containerised, tested, monitored DevOps pipeline.</p>
    </div>
  )
}

function SlideProblem() {
  return (
    <div>
      <Title eyebrow="The problem" sub="The current code shows what exists. The reason lives in the history around it.">
        Code can&rsquo;t explain itself
      </Title>
      <div className="panel mb-6 overflow-x-auto !px-12"><EvidenceChain /></div>
      <div className="grid gap-4 md:grid-cols-3 text-lg">
        <div className="panel"><b>Ordinary assistants</b><p className="mt-1 muted">See only today&rsquo;s code, so &ldquo;why?&rdquo; becomes a guess.</p></div>
        <div className="panel"><b>CodeOrigin</b><p className="mt-1 muted">Indexes commits, diffs, issues, PRs and reviews, cross-linked, and cites each claim (<code>commit:69e7bbd</code>).</p></div>
        <div className="panel"><b>If the history is silent</b><p className="mt-1 muted">It says so instead of inventing a story.</p></div>
      </div>
    </div>
  )
}

function SlideResearch() {
  const modes = [
    ['no_context', 'Question only', 'what the model guesses'],
    ['code_only', 'Question + current code and docs', 'how most assistants work'],
    ['code_history', 'Code + commits, diffs, issues, PRs, reviews', 'the hypothesis'],
    ['oracle', 'Question + gold evidence, no retrieval', 'separates retrieval from model failure'],
  ]
  return (
    <div>
      <Title eyebrow="Research question" sub="Does adding repository history to an LLM-RAG pipeline improve the accuracy and usefulness of answers?">
        A fair test, decided in advance
      </Title>
      <div className="grid gap-4 md:grid-cols-4">
        {modes.map(([m, d, why]) => (
          <div key={m} className="panel">
            <div className="font-mono text-base" style={{ color: 'var(--accent)' }}>{m}</div>
            <p className="mt-2 text-lg">{d}</p>
            <p className="mt-1 text-sm muted">{why}</p>
          </div>
        ))}
      </div>
      <div className="panel mt-6 text-lg">
        <b>Decision rule (fixed before running):</b> history is useful only if <code>code_history</code> beats <code>code_only</code> on history questions by at least <b>0.10</b> correctness,
        the 95% bootstrap interval excludes 0, and the control category loses no more than <b>0.05</b>.
        <p className="mt-2 text-base muted">Same prompt shape and context budget in every mode, temperature 0, fixed seed. Results are reported per category, never as one blended score.</p>
      </div>
    </div>
  )
}

function SlideArchitecture() {
  return (
    <div>
      <Title eyebrow="Architecture" sub="Seven containers behind one gateway. Every service has a health check and runs as a non-root user.">
        Small services, one entry point
      </Title>
      <div className="grid gap-4 text-center md:grid-cols-5">
        <Box title="Browser" sub="React + Tailwind (nginx) :5180" />
        <Box title="Gateway :8200" sub="limits, rate limit, request IDs, API key, /metrics" tone="accent" className="md:col-span-1" />
        <div className="grid gap-4 md:col-span-3 md:grid-cols-3">
          <Box title="Ingest :8201" sub="git + GitHub API, SQLite" />
          <Box title="Orchestrator :8204" sub="pipeline + guardrails" />
          <Box title="Eval :8205" sub="runs, stats, report" />
        </div>
      </div>
      <div className="mt-4 grid gap-4 text-center md:grid-cols-4">
        <Box title="RAG :8202" sub="vector + BM25, rank fusion" />
        <Box title="ChromaDB :8206" sub="vector store" />
        <Box title="LLM :8203" sub="Ollama client + jury" />
        <Box title="Ollama (host)" sub="llama2, codellama, starcoder2, gemma" />
      </div>
      <p className="mt-6 text-lg muted">Browser &rarr; Gateway &rarr; Ingest / Orchestrator / Eval &rarr; RAG + LLM &rarr; ChromaDB + Ollama. Shared code lives in one place and is copied into services, with a CI check that fails on drift.</p>
    </div>
  )
}

function SlideGit() {
  const items = [
    ['Git (git_ops.py)', 'Clones the repository and reads the commit log with the git command line. The token is sent as an auth header and scrubbed from logs and errors.'],
    ['GitHub API (github_api.py)', 'Reads issues, pull requests, comments, review comments and review states. Pages through results, waits out the rate limit, uses GITHUB_TOKEN if set.'],
    ['Parsers (parsers.py)', 'Chunks code by function and class (60-line windows, 10 overlap, for other files) and turns commits, issues and PRs into citable chunks.'],
    ['Link graph', 'Links issue, pull request and commit, and keeps who wrote each one. This history is what code_history mode adds. Stored in SQLite.'],
  ]
  return (
    <div>
      <Title eyebrow="Git and GitHub" sub={"All git and GitHub work happens in the ingest service. It only reads: it never pushes code, opens pull requests or comments."}>
        Git services: the ingest service
      </Title>
      <div className="grid gap-4 md:grid-cols-2">
        {items.map(([t, d]) => (
          <div key={t} className="panel"><div className="text-xl font-semibold" style={{ color: 'var(--accent)' }}>{t}</div><p className="mt-1 text-lg">{d}</p></div>
        ))}
      </div>
      <p className="mt-6 text-lg muted">GitHub is also used for CI: GitHub Actions runs lint, tests and the build on every push. The repository is IATESPAGHETTI/Code_Origin.</p>
    </div>
  )
}

function SlideFlow() {
  const steps = [
    ['Safety', 'G10'], ['Retrieve', 'G8'], ['On topic?', 'G1'], ['Enough history?', 'G2'],
    ['Follow links', ''], ['Build context', 'G5'], ['Generate', ''], ['Check citations', 'G3'], ['Check grounding', 'G4'], ['Redact', 'G6'],
  ]
  return (
    <div>
      <Title eyebrow="One question, end to end" sub="Guardrails are enforced in code, not by asking a small model to behave.">
        From question to cited answer
      </Title>
      <div className="flex flex-wrap items-center gap-3">
        {steps.map(([s, g], i) => (
          <div key={s} className="flex items-center gap-3">
            <div className="panel !py-3 text-center">
              <div className="text-lg font-semibold">{s}</div>
              {g && <div className="chip mt-1" style={{ color: 'var(--accent)' }}>{g}</div>}
            </div>
            {i < steps.length - 1 && <span className="text-2xl muted">&rarr;</span>}
          </div>
        ))}
      </div>
      <div className="mt-8 grid gap-3 text-base md:grid-cols-2">
        <div className="panel"><b>G1</b> off-topic refused with no model call &middot; <b>G2</b> says &ldquo;the history doesn&rsquo;t say&rdquo; &middot; <b>G3</b> invented citations stripped &middot; <b>G4</b> unsupported sentences flagged</div>
        <div className="panel"><b>G5</b> commit text is untrusted data (prompt-injection neutralised) &middot; <b>G6</b> secrets redacted at ingest and in output &middot; <b>G7</b> input limits &middot; <b>G8</b> repo isolation &middot; <b>G9</b> signed webhooks &middot; <b>G10</b> unsafe requests refused</div>
      </div>
    </div>
  )
}

function SlideDevOps() {
  const items = [
    ['Containers', '7 multi-stage images, non-root, health checks, read-only filesystems, dropped capabilities'],
    ['Compose', 'One base file plus dev, prod, monitoring and demo overrides; Ollama GPU profile; env-driven config'],
    ['CI', 'Lint, drift checks, 6 test jobs, frontend build, compose smoke test, end-to-end eval gate'],
    ['Security', 'gitleaks secret scan and Trivy dependency/Dockerfile scan on every push; secrets only in .env'],
    ['CD', 'Tag v* builds, scans and publishes every image to GHCR, then cuts a release'],
    ['Monitoring', 'Prometheus + Grafana + Loki run with the demo: live service metrics, alert rules, and the evaluation scores, hallucination rate, retrieval quality, latency and tokens as dashboards'],
  ]
  return (
    <div>
      <Title eyebrow="DevOps" sub="Everything below was run for real: images built, stack healthy, pipeline green on GitHub.">
        Built to be shipped
      </Title>
      <div className="grid gap-4 md:grid-cols-3">
        {items.map(([t, d]) => (
          <div key={t} className="panel"><div className="text-xl font-semibold" style={{ color: 'var(--accent)' }}>{t}</div><p className="mt-2 text-lg">{d}</p></div>
        ))}
      </div>
    </div>
  )
}

function SlideCI() {
  const jobs = ['lint-and-drift', 'test: rag', 'test: llm', 'test: ingest', 'test: orchestrator', 'test: eval', 'test: gateway', 'frontend', 'security (gitleaks + Trivy)', 'compose-smoke', 'eval-gate']
  return (
    <div>
      <Title eyebrow="Pipeline" sub="Latest run on main: all 11 jobs passed.">
        What CI checks on every push
      </Title>
      <div className="grid gap-3 md:grid-cols-4">
        {jobs.map((j) => (
          <div key={j} className="panel flex items-center gap-3 !py-3 text-lg">
            <span className="h-3 w-3 rounded-full bg-emerald-500" /> {j}
          </div>
        ))}
      </div>
      <div className="panel mt-6 text-lg">
        <b>Running it for real found real problems:</b> a HIGH vulnerability in a frontend dependency (fixed), Dockerfiles running as root (fixed), a tool-version drift in the linter (pinned), and a wrong script call in the smoke test (fixed).
      </div>
      <a className="btn-primary mt-6 inline-flex" href="https://github.com/IATESPAGHETTI/Code_Origin/actions" target="_blank" rel="noreferrer">Open the Actions page</a>
    </div>
  )
}

const Shot = ({ src, alt, className = '' }) => (
  <a href={src} target="_blank" rel="noreferrer" title="Open full size" className={`block panel !p-2 ${className}`}>
    <img src={src} alt={alt} className="w-full rounded" />
  </a>
)

const Bullets = ({ items }) => (
  <ul className="list-disc space-y-2 pl-6 text-xl">{items.map((t) => <li key={t}>{t}</li>)}</ul>
)

function SlideRuns() {
  const stats = [['22', 'workflow runs so far'], ['14', 'CI runs passed'], ['1', 'failed (a lint error, fixed in the next commit)'], ['6', 'cancelled: superseded by a newer push'], ['3.1 min', 'median CI run, 11 jobs'], ['1', 'nightly evaluation run, passed']]
  return (
    <div>
      <Title eyebrow="CI and CD" sub="Both are automatic pipelines on GitHub Actions. CI checks every change; CD ships a release.">
        What CI and CD runs are, and what they did
      </Title>
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="space-y-4">
          <div className="panel"><div className="text-xl font-semibold" style={{ color: 'var(--accent)' }}>CI: continuous integration</div>
            <p className="mt-1 text-lg">On every push GitHub starts a run that builds the project and runs all checks without anyone clicking: lint and drift checks, 6 test jobs, frontend build, secret and vulnerability scan, a compose smoke test and an end-to-end evaluation gate. A red run means the change broke something.</p></div>
          <div className="panel"><div className="text-xl font-semibold" style={{ color: 'var(--accent)' }}>CD: continuous delivery</div>
            <p className="mt-1 text-lg">When a version tag (v*) is pushed, the release workflow builds the 7 container images, scans them and publishes them to GHCR, then cuts a GitHub release. <b>It is configured but has not run yet: no tag has been pushed, so nothing was published.</b></p></div>
          <div className="panel"><div className="text-xl font-semibold" style={{ color: 'var(--accent)' }}>Problems the runs caught</div>
            <p className="mt-1 text-lg">A HIGH vulnerability in a frontend dependency, Dockerfiles running as root, a linter version drift, a wrong script argument in the smoke test, a wrong scanner version, and (today) two lint errors in a new script.</p></div>
        </div>
        <div className="grid grid-cols-2 gap-4 content-start">
          {stats.map(([n, t]) => (
            <div key={t} className="panel"><div className="text-4xl font-semibold" style={{ color: 'var(--accent)' }}>{n}</div><p className="mt-1 text-base muted">{t}</p></div>
          ))}
        </div>
      </div>
    </div>
  )
}

function SlidePrometheus() {
  const flow = [['Gateway /metrics', 'requests, latency, guardrails, tokens, refusals; scraped every 15 s'], ['Eval service /metrics', 'evaluation scores computed from stored runs; scraped every 30 s'], ['Prometheus :9090', 'stores the time series for 15 days and evaluates alert rules'], ['Grafana :3000', 'queries Prometheus (and Loki for logs) and draws the dashboard']]
  return (
    <div>
      <Title eyebrow="Prometheus" sub="Prometheus is the metrics database behind the dashboard: it collects numbers from our services on a schedule and keeps them.">
        What Prometheus was used for
      </Title>
      <div className="grid gap-4 md:grid-cols-4">
        {flow.map(([t, d], i) => (
          <div key={t} className="panel" style={i === 2 ? { boxShadow: 'inset 0 0 0 2px var(--accent)' } : undefined}>
            <div className="text-xl font-semibold">{t}</div><p className="mt-1 text-base muted">{d}</p>
          </div>
        ))}
      </div>
      <div className="mt-5 grid gap-4 md:grid-cols-2 text-lg">
        <div className="panel"><b>16 metric families collected</b>
          <ul className="mt-2 list-disc space-y-1 pl-5 muted">
            <li>Gateway (5): requests by route and status, request-time histogram, guardrail triggers (G1 to G10), LLM tokens in and out, refusals by type.</li>
            <li>Evaluation (11): correctness (per category and overall, with CI), history effect, verdict, failure taxonomy, jury score, run progress, quality metrics (hallucination, retrieval, grounding, refusals), latency, tokens.</li>
          </ul></div>
        <div className="panel"><b>3 alert rules (all healthy, none firing)</b>
          <ul className="mt-2 list-disc space-y-1 pl-5 muted">
            <li>GatewayDown: the gateway is unreachable for 1 minute.</li>
            <li>HighErrorRate: more than 5% of gateway requests fail (5xx) over 5 minutes.</li>
            <li>SlowAsk: p95 of /ask latency above 60 s for 10 minutes.</li>
          </ul></div>
      </div>
    </div>
  )
}

function SlideFindings() {
  const cols = [
    ['Evaluation results (run #8)', [
      'Correctness rises no_context to code_only to code_history: llama2 20 / 54 / 82%, codellama 13 / 49 / 68%. starcoder2 14 / 29 / 24%.',
      'History effect: llama2 +0.319, codellama +0.278, starcoder2 -0.021. Verdict: history is useful for the two 7B models, inconclusive for starcoder2.',
      'Retrieval misses dominate code_only (llama2 11, codellama 10, starcoder2 16 of 35) and fall to 3, 2 and 6 with history. starcoder2 still hallucinates (10 answers).',
      'The gemma:2b jury scored about 100% for every model: too lenient, not used.',
    ]],
    ['Quality, retrieval and cost', [
      'Hallucination rate: llama2 31%, codellama 22%, starcoder2 59%, DeepSeek 6.5%.',
      'Evidence recall 0.14 (code only), 0.70 (with history), 1.00 (oracle); precision 0.05, 0.25, 1.00.',
      'Mean latency with history: 12.0 s, 14.5 s, 2.3 s. Mean tokens written: 126, 173, 147.',
      'Refusal correctness: 0.83 with no context, 0.89 to 1.00 with retrieval (llama2 1.00 with history).',
    ]],
    ['Live service metrics (demo traffic)', [
      '5 of 5 /api/ask requests succeeded; no 5xx errors.',
      'p95 /ask latency about 26 s on the 6 GB GPU.',
      '3 generated answers used 6,635 input and 554 output tokens.',
      'Guardrails fired: G1 (off-topic), G10 (unsafe request), G4 (grounding flag); refusals: off_topic and unsafe_request.',
      'No alert firing; 3 alert rules healthy.',
    ]],
  ]
  return (
    <div>
      <Title eyebrow="Grafana" sub="Everything the dashboard showed, with the numbers. Live figures come from a handful of demo questions, not a load test.">
        What the Grafana dashboards showed
      </Title>
      <div className="grid gap-4 lg:grid-cols-3">
        {cols.map(([t, items]) => (
          <div key={t} className="panel"><div className="text-xl font-semibold" style={{ color: 'var(--accent)' }}>{t}</div>
            <ul className="mt-2 list-disc space-y-2 pl-5 text-base">{items.map((x) => <li key={x}>{x}</li>)}</ul></div>
        ))}
      </div>
    </div>
  )
}

function SlideGrafanaEval() {
  return (
    <div>
      <Title eyebrow="Grafana 1 of 4" sub="Run #8, the held-out run on pallets/itsdangerous. Click an image to open it full size.">
        Evaluation results in Grafana
      </Title>
      <div className="grid gap-4 lg:grid-cols-2">
        <Shot src="/codeorigin-img/grafana_eval_overall.jpg" alt="Overall correctness by model and mode" />
        <Shot src="/codeorigin-img/grafana_eval_effect.jpg" alt="History effect per model" />
      </div>
      <p className="mt-4 text-lg muted">Left: correctness per mode (llama2 20 / 54 / 82%, codellama 13 / 49 / 68%, starcoder2 14 / 29 / 24% for no context, code only, code + history; the oracle bars are the ceiling). Right: the history effect, +0.319 and +0.278 for the 7B models and -0.021 for starcoder2.</p>
    </div>
  )
}

function SlideGrafanaQuality() {
  return (
    <div>
      <Title eyebrow="Grafana 2 of 4" sub="Hallucination, retrieval quality and latency per model.">
        Quality, retrieval and cost
      </Title>
      <Shot src="/codeorigin-img/grafana_quality_row1.jpg" alt="Hallucination rate, retrieval quality by mode, mean response latency" />
      <p className="mt-4 text-lg muted">Hallucination: llama2 31.2%, codellama 21.9%, starcoder2 59.4%. Retrieval: recall rises from 14% (code only) to 70% (code + history) to 100% (oracle). Latency: starcoder2 is fastest (2.3 s) but least reliable; the 7B models take 12 to 16 s.</p>
    </div>
  )
}

function SlideGrafanaTokens() {
  return (
    <div>
      <Title eyebrow="Grafana 3 of 4" sub="Output length, grounding and refusal behaviour per model.">
        Tokens, grounding and refusals
      </Title>
      <Shot src="/codeorigin-img/grafana_quality_row2.jpg" alt="Mean tokens per answer, unsupported-sentence ratio, refusal correctness by mode" />
      <p className="mt-4 text-lg muted">Tokens written: 126 (llama2), 173 (codellama), 147 (starcoder2). Unsupported-sentence ratio: 27.1%, 26.1%, 36.7%. Refusal correctness is lowest with no context (the model answers questions it should refuse) and highest with retrieval.</p>
    </div>
  )
}

function SlideGrafanaDeepSeek() {
  return (
    <div>
      <Title eyebrow="Grafana: DeepSeek" sub="Run #10, the same held-out dataset on DeepSeek. Top row: correctness, local models then DeepSeek. Bottom row: DeepSeek's hallucination and latency. The axes differ, so read the numbers.">
        DeepSeek against the local models
      </Title>
      <div className="grid gap-4 lg:grid-cols-2">
        <Shot src="/codeorigin-img/grafana_eval_overall.jpg" alt="Correctness by model and mode, local models" />
        <Shot src="/codeorigin-img/ds_overall.jpg" alt="Correctness by mode, DeepSeek" />
        <Shot src="/codeorigin-img/ds_halluc.jpg" alt="Hallucination rate, DeepSeek (axis to 7%)" />
        <Shot src="/codeorigin-img/ds_latency.jpg" alt="Latency, DeepSeek (axis to 1.8 s)" />
      </div>
      <p className="mt-4 text-lg muted">DeepSeek: code + history 0.85 on history questions, hallucination 6.5% (local models 22 to 59%), 1.6 s per answer (local 2 to 14 s). Its code-only score is low because it refuses to guess without evidence.</p>
    </div>
  )
}

function SlideGrafanaLive() {
  return (
    <div>
      <Title eyebrow="Grafana 4 of 4" sub="Live service panels while five real questions were asked through the Ask API.">
        Live service metrics
      </Title>
      <div className="grid gap-4 lg:grid-cols-[1.7fr_1fr]">
        <Shot src="/codeorigin-img/grafana_live.jpg" alt="p95 latency by route, guardrail triggers, LLM tokens, refusals by type" />
        <div className="panel text-lg"><b>What it shows</b>
          <ul className="mt-2 list-disc space-y-2 pl-5 text-base muted">
            <li>p95 latency of /api/ask about 26 s; health and config routes in milliseconds.</li>
            <li>Guardrails fired: G4 (grounding flag), G1 (off-topic refusal), G10 (unsafe request refused).</li>
            <li>LLM tokens: 6,635 in, 554 out for 3 answers.</li>
            <li>Refusals by type: off_topic, unsafe_request.</li>
            <li>5xx rate: no data (no server errors).</li>
          </ul></div>
      </div>
    </div>
  )
}

function SlideResults() {
  const [state, setState] = useState({ loading: true })
  useEffect(() => {
    let alive = true
    api.evalRuns().then(async (d) => {
      const done = (d.runs || []).filter((r) => r.status === 'done').sort((a, b) => b.total - a.total)
      if (!done.length) return alive && setState({ none: true })
      const body = await api.evalRun(done[0].id)
      if (alive) setState({ run: body.run, rep: body.report })
    }).catch((e) => alive && setState({ error: e.message }))
    return () => { alive = false }
  }, [])
  const { rep, run } = state
  const modes = ['no_context', 'code_only', 'code_history']
  return (
    <div>
      <Title eyebrow="Live from the evaluation service" sub={run ? `Run #${run.id}, ${run.config?.split} split, ${run.total} answers, real local models. Overall correctness per mode.` : ''}>
        What the experiment shows so far
      </Title>
      {state.loading && <p className="text-xl muted">Loading results...</p>}
      {(state.none || state.error) && <p className="text-xl muted">No finished evaluation run is available. {state.error}</p>}
      {rep && (
        <>
          <div className="grid gap-4 md:grid-cols-3">
            {rep.models.map((m) => {
              const d = rep.decisions.find((x) => x.model === m)
              return (
                <div key={m} className="panel">
                  <div className="text-xl font-semibold">{m}</div>
                  <div className="mt-3 space-y-2">
                    {modes.map((mo) => {
                      const v = rep.totals[`${m}|${mo}`]?.correctness
                      return (
                        <div key={mo}>
                          <div className="flex justify-between text-base"><span className="font-mono">{mo}</span><b>{pct(v)}</b></div>
                          <div className="h-3 overflow-hidden rounded bg-black/10"><div className="h-full" style={{ width: `${(v || 0) * 100}%`, background: mo === 'code_history' ? 'var(--accent)' : '#9aa0a6' }} /></div>
                        </div>
                      )
                    })}
                  </div>
                  {d && <p className="mt-3 text-base">History vs code-only: <b>{d.history_diff >= 0 ? '+' : ''}{d.history_diff}</b> <span className="muted">({d.verdict})</span></p>}
                </div>
              )
            })}
          </div>
          <p className="mt-6 text-lg muted">Honest reading: automatic scoring, small samples. On the real held-out repository both 7B models clear the pre-registered rule and the 3B model does not. Human grading is still to come.</p>
        </>
      )}
    </div>
  )
}

function SlideHealth() {
  const [h, setH] = useState(null)
  useEffect(() => {
    let alive = true
    const tick = () => api.healthAll().then((x) => alive && setH(x)).catch(() => alive && setH({ status: 'down', services: {} }))
    tick()
    const id = setInterval(tick, 5000)
    return () => { alive = false; clearInterval(id) }
  }, [])
  const rows = [['gateway', h ? h.status !== 'down' : null], ...Object.entries(h?.services || {})]
  return (
    <div>
      <Title eyebrow="Live system check" sub="Asked through the gateway every few seconds.">
        The running stack
      </Title>
      <div className="grid gap-4 md:grid-cols-3">
        {rows.map(([name, ok]) => (
          <div key={name} className="panel flex items-center gap-3 text-xl">
            <span className={`h-4 w-4 rounded-full ${ok == null ? 'bg-slate-400' : ok ? 'bg-emerald-500 live-dot' : 'bg-rose-500'}`} />
            <span className="capitalize">{name}</span>
            <span className="ml-auto text-base muted">{ok == null ? 'checking' : ok ? 'healthy' : 'down'}</span>
          </div>
        ))}
      </div>
      <div className="mt-6 flex flex-wrap gap-3">
        <Link className="btn-primary" to="/codeorigin/ask">Ask a question live</Link>
        <Link className="btn-ghost" to="/codeorigin/repos">Repositories</Link>
        <Link className="btn-ghost" to="/codeorigin/eval">Evaluation</Link>
      </div>
    </div>
  )
}

function SlideMethod() {
  const cols = [
    ['Data', ['Demo repo: 43 questions (23 dev, 20 test), used to build and tune', 'Held-out real repo: pallets/itsdangerous, 35 questions, 677 commits, 125 issues, 311 PRs', 'Gold evidence + key facts per question; dataset hash b68e5bd36697c3ba committed before the run', 'Categories: design rationale, bug history, evolution, linkage, attribution; current state (control); refusal']],
    ['Metrics', ['Correctness: share of key facts present (refusal scored for unanswerable)', 'Evidence recall / precision of retrieval', 'Citation rate and validity', 'Unsupported-sentence ratio (G4)', 'Failure taxonomy per wrong answer']],
    ['Statistics', ['Bootstrap 95% confidence intervals', 'Paired sign-flip permutation test', "Cohen's d_z effect size", 'Quadratic-weighted kappa + Spearman for judge vs human', 'Reported per category, never one blended score']],
    ['Reproducibility', ['Temperature 0, seed 42, 300-token cap, 6000-char budget, top-k 8', 'Same prompt shape in every mode', 'Models, settings and dataset hash stored with every run', 'One command to start the stack; scripts/run_eval.py to evaluate']],
  ]
  return (
    <div>
      <Title eyebrow="Methodology" sub="Everything that could change the answer is held constant, so a difference can only come from the evidence shown.">
        How the experiment is built
      </Title>
      <div className="grid gap-4 md:grid-cols-4">
        {cols.map(([t, items]) => (
          <div key={t} className="panel">
            <div className="text-xl font-semibold" style={{ color: 'var(--accent)' }}>{t}</div>
            <ul className="mt-2 list-disc space-y-1.5 pl-5 text-base">{items.map((x) => <li key={x}>{x}</li>)}</ul>
          </div>
        ))}
      </div>
      <p className="mt-5 text-base muted">Full write-up: docs/EVALUATION.md in the repository.</p>
    </div>
  )
}

function SlideInterpretation() {
  const head = ['Model', 'Repository', 'No context', 'Code only', 'Code + history', 'History effect [95% CI]', 'Verdict']
  const rows = [
    ['llama2', 'Real (held-out)', '21%', '46%', '78%', '+0.32 [+0.07, +0.55]  p 0.022', 'Useful'],
    ['codellama:7b', 'Real (held-out)', '15%', '42%', '69%', '+0.28 [+0.05, +0.49]  p 0.033', 'Useful'],
    ['starcoder2:3b', 'Real (held-out)', '8%', '21%', '19%', '-0.02 [-0.21, +0.17]', 'No effect'],
    ['DeepSeek (API)', 'Real (held-out)', '6%', '10%', '85%', '+0.75 [+0.54, +0.92]  p 0.0002', 'Useful'],
    ['llama2', 'Demo (dev)', '26%', '67%', '91%', '+0.42 [+0.15, +0.69]  p 0.023', 'Useful'],
    ['codellama:7b', 'Demo (dev)', '30%', '67%', '91%', '+0.42 [0.00, +0.73]', 'Inconclusive'],
    ['starcoder2:3b', 'Demo (dev)', '17%', '41%', '46%', '+0.08 [0.00, +0.19]', 'Inconclusive'],
    ['DeepSeek (API)', 'Demo (dev)', '48%', '54%', '100%', '+0.81 [+0.58, +1.00]  p 0.0016', 'Useful'],
  ]
  return (
    <div>
      <Title eyebrow="Results and interpretation" sub="History effect = code_history minus code_only on history questions: 24 questions on the real repository, 13 on the demo. DeepSeek ran on both repositories, same questions and settings as the local models.">
        What the numbers mean
      </Title>
      <div className="panel overflow-x-auto !p-0">
        <table className="w-full text-left text-base">
          <thead><tr className="muted text-base">{head.map((h) => <th key={h} className="px-3 py-2 font-medium">{h}</th>)}</tr></thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={i} className="border-t" style={{ borderColor: 'var(--line)', background: i === 3 || i === 7 ? 'rgba(0,113,227,.10)' : i < 3 ? 'rgba(16,185,129,.07)' : undefined }}>
                {r.map((c, k) => <td key={k} className={`px-3 py-1.5 ${k === 0 || k === 6 ? 'font-semibold' : ''} ${k === 1 || k === 6 ? 'whitespace-nowrap' : ''}`}>{c || (k > 1 && k < 5 ? '-' : '')}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="mt-4 grid gap-3 text-base md:grid-cols-3">
        <div className="panel"><b>It holds on a real repository.</b><p className="mt-1 text-sm muted">Both 7B models pass the pre-registered rule on history written by strangers, and an independent LLM judge (DeepSeek) confirms it (+0.35). Smaller than on the demo (+0.4), as expected. Caution: on the 4 code-only control questions the judge hints history can hurt.</p></div>
        <div className="panel"><b>Mechanism: retrieval.</b><p className="mt-1 text-sm muted">Evidence recall rises from 0.14 (code only) to 0.70 (with history). Excluding two items an independent review flagged leaves the conclusions unchanged.</p></div>
        <div className="panel"><b>Model size matters.</b><p className="mt-1 text-sm muted">starcoder2:3b gets no benefit on either repository: even with the gold evidence it mostly invents (18 of 28 oracle answers wrong and hallucinated).</p></div>
      </div>
    </div>
  )
}

function SlideTasks() {
  const rows = [
    ['Explanation (why was it built this way)', '10', '0.75 (0.50)', '0.70 (0.45)', '0.15 (0.25)', '0.85', 'DeepSeek'],
    ['Bug analysis', '6', '0.69 (0.58)', '0.61 (0.58)', '0.17 (0.00)', '0.83', 'DeepSeek'],
    ['Dependency understanding (issue / PR / commit links)', '4', '1.00 (1.00)', '1.00 (1.00)', '0.50 (0.25)', '1.00', 'tie of all but starcoder2'],
    ['Code retrieval (look up a fact in current code)', '4', '0.75 (0.38)', '1.00 (0.88)', '0.25 (0.25)', '0.75', 'codellama:7b'],
    ['RAG, whole pipeline (no ctx / code only / code + history)', '28', '0.21 / 0.50 / 0.77', '0.12 / 0.50 / 0.74', '0.14 / 0.25 / 0.20', '0.16 / 0.23 / 0.84', 'DeepSeek'],
    ['Code generation', '-', 'not evaluated', 'not evaluated', 'not evaluated', 'not evaluated', '-'],
    ['Refactoring', '-', 'not evaluated', 'not evaluated', 'not evaluated', 'not evaluated', '-'],
  ]
  const head = ['Task', 'n', 'llama2', 'codellama:7b', 'starcoder2:3b', 'DeepSeek (API)', 'Best']
  return (
    <div>
      <Title eyebrow="Which model for which task" sub="Correctness in the RAG mode (code_history): automatic score, then the DeepSeek judge in brackets for the local models; DeepSeek is scored by the automatic rule only. Under 0.10 apart counts as a tie.">
        Which model is best for what?
      </Title>
      <div className="panel overflow-x-auto !p-0">
        <table className="w-full text-left text-base">
          <thead><tr className="muted text-base">{head.map((h) => <th key={h} className="px-3 py-2 font-medium">{h}</th>)}</tr></thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={i} className="border-t" style={{ borderColor: 'var(--line)', opacity: r[2] === 'not evaluated' ? 0.55 : 1 }}>
                {r.map((c, k) => <td key={k} className={`px-3 py-1.5 ${k === 6 && c !== '-' ? 'font-semibold' : ''}`} style={k === 6 && c !== '-' ? { color: '#047857' } : k === 5 && c !== 'not evaluated' ? { color: 'var(--accent)', fontWeight: 600 } : undefined}>{c}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="mt-4 grid gap-3 text-base md:grid-cols-2">
        <div className="panel"><b>Cost and reliability</b><p className="mt-1 text-sm muted">Hallucination rate: llama2 31%, codellama 22%, starcoder2 59%, DeepSeek 6.5%. Median latency 8.3 s, 16.1 s, 1.4 s (means 12.0, 14.5, 2.3); DeepSeek 1.6 s. The 7B models tie on accuracy; llama2 is faster at the median, codellama hallucinates less. Live in Grafana.</p></div>
        <div className="panel"><b>Not evaluated</b><p className="mt-1 text-sm muted">Code generation, refactoring and a test-pass rate: the system answers questions and does not write code. Relevance is not scored separately.</p></div>
      </div>
    </div>
  )
}

function SlideFailures() {
  const items = [
    ['Retrieval misses unusual phrasing', '"Why was 1.0.0 removed from PyPI?" fetched unrelated issues (#92, #47); recall 0.70 not 1.00 on the real repo. Both 7B models then invented a reason, and code_only happened to score better, so the evolution category (n=2) regresses with history.', 'Query rewriting / commit-aware retrieval (not done).'],
    ['History can distract on code questions', 'With history in the prompt llama2 said the default key derivation is "hmac" and cited an unrelated commit (the code says django-concat). Judge control score drops -0.25 / -0.12 (4 questions, CIs include 0).', 'More control questions; re-rank or filter history for code-only questions.'],
    ['Refusal gate does not transfer', 'Unanswerable but on-topic questions ("who was the first paying customer?") passed the relevance gate; codellama invented "Tristan Escalada, 2014". Only llama2 abstained, by itself.', 'Recalibrate G2 on negatives from several repositories.'],
    ['Model ignores or distorts evidence', 'Evidence retrieved (#111, #112) but codellama said 1.1.0 changed the default to HS512 (that was 1.0). starcoder2:3b: 18 of 28 oracle answers hallucinated.', 'Instruction-tuned models; human grading.'],
    ['Models rarely cite the right source', 'Gold evidence cited in only 1-2% of answers; citation validity is high (0.9-1.0) because invented refs are stripped (G3).', 'Stricter answer format; measure with humans.'],
    ['DeepSeek removes hallucination, not retrieval misses', 'Of 35 code + history answers: llama2 30 ok / 1 hallucinated, codellama 25 / 1, starcoder2 10 / 10, DeepSeek 31 / 0. Its 4 remaining errors are 2 retrieval misses and 2 times it ignored the evidence.', 'A better model does not fix retrieval: that stays the bottleneck.'],
    ['Automatic scoring is generous', 'Key-fact matching gave full credit to 143 answers; the DeepSeek judge rated 42 of them only partly right or wrong. Agreement kappa 0.75 with DeepSeek (399 answers); on 36 answers GPT 0.94, Gemini 0.69; the judges agree with each other at 0.8-0.86. The small gemma:2b jury gave everyone 100%. A hand check of 18 factual rows agreed 18/18; the technical rows are LLM-judged only.', 'Human grading; stricter key facts.'],
  ]
  return (
    <div>
      <Title eyebrow="Failure analysis" sub="Each failure was found in real output, traced to a cause, and either guarded against or listed as future work.">
        Where it goes wrong
      </Title>
      <div className="panel overflow-x-auto !p-0">
        <table className="w-full text-left text-sm">
          <thead><tr className="muted"><th className="px-3 py-2 font-medium">Failure</th><th className="px-3 py-2 font-medium">Evidence</th><th className="px-3 py-2 font-medium">Response</th></tr></thead>
          <tbody>
            {items.map(([f, e, r]) => (
              <tr key={f} className="border-t align-top" style={{ borderColor: 'var(--line)' }}>
                <td className="px-3 py-2 font-semibold">{f}</td><td className="px-3 py-2">{e}</td><td className="px-3 py-2 muted">{r}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}

function SlideEnd() {
  return (
    <div className="flex h-full flex-col justify-center">
      <h2 className="gradient-text text-7xl font-semibold">Questions?</h2>
      <p className="mt-6 text-2xl muted">github.com/IATESPAGHETTI/Code_Origin</p>
      <div className="mt-8 flex gap-3">
        <Link className="btn-primary" to="/codeorigin/ask">Live demo</Link>
        <Link className="btn-ghost" to="/codeorigin">Exit presentation</Link>
      </div>
    </div>
  )
}

const SLIDES = [
  ['Title', SlideTitle], ['Problem', SlideProblem], ['Joint research question', SlideJointQuestion], ['Research design', SlideResearch], ['Methodology', SlideMethod],
  ['Architecture', SlideArchitecture], ['Git services', SlideGit], ['Question flow', SlideFlow], ['DevOps', SlideDevOps], ['CI/CD', SlideCI], ['CI/CD runs', SlideRuns], ['Prometheus', SlidePrometheus], ['Grafana findings', SlideFindings], ['Grafana: evaluation', SlideGrafanaEval], ['Grafana: quality', SlideGrafanaQuality], ['Grafana: tokens', SlideGrafanaTokens], ['Grafana: live', SlideGrafanaLive], ['Grafana: DeepSeek', SlideGrafanaDeepSeek],
  ['Results', SlideResults], ['Interpretation', SlideInterpretation], ['Answer: both projects', SlideJointAnswer], ['Which model?', SlideTasks], ['Failure analysis', SlideFailures],
  ['Live system', SlideHealth], ['Questions', SlideEnd],
]

/* ------------------------------------------------------------------ shell */

export default function Present() {
  const navigate = useNavigate()
  const initial = () => {
    const n = parseInt(window.location.hash.replace('#', ''), 10)
    return Number.isFinite(n) ? Math.min(Math.max(n - 1, 0), SLIDES.length - 1) : 0
  }
  const [i, setI] = useState(initial)
  const go = useCallback((n) => setI((cur) => Math.min(Math.max(typeof n === 'function' ? n(cur) : n, 0), SLIDES.length - 1)), [])

  useEffect(() => { window.history.replaceState(null, '', `#${i + 1}`) }, [i])
  useEffect(() => {
    const onKey = (e) => {
      if (['ArrowRight', 'PageDown', ' ', 'Enter'].includes(e.key)) { e.preventDefault(); go((c) => c + 1) }
      else if (['ArrowLeft', 'PageUp', 'Backspace'].includes(e.key)) { e.preventDefault(); go((c) => c - 1) }
      else if (e.key === 'Home') go(0)
      else if (e.key === 'End') go(SLIDES.length - 1)
      else if (e.key === 'f' || e.key === 'F') {
        if (document.fullscreenElement) document.exitFullscreen?.()
        else document.documentElement.requestFullscreen?.()
      } else if (e.key === 'Escape' && !document.fullscreenElement) navigate('/codeorigin')
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [go, navigate])

  const Slide = SLIDES[i][1]
  const label = useMemo(() => SLIDES[i][0], [i])
  return (
    <div className="fixed inset-0 z-50 flex flex-col" style={{ background: 'var(--bg)' }}>
      <div className="flex items-center justify-between px-8 py-4">
        <Link to="/codeorigin" className="flex items-center gap-2.5" aria-label="Exit presentation">
          <img src="/codeorigin-favicon.svg" alt="" className="h-7 w-7" /><span className="text-lg font-extrabold tracking-tight">CodeOrigin</span>
        </Link>
        <span className="flex items-center gap-3">
          <span className="text-sm muted">{label} &middot; {i + 1} / {SLIDES.length}</span>
          <Link to="/codeorigin/story" className="btn-ghost !py-1 text-xs">Scroll story</Link>
        </span>
      </div>
      <main className="min-h-0 flex-1 overflow-y-auto px-8 pb-6 lg:px-20">
        <div key={i} className="stagger mx-auto h-full max-w-[1500px]">
          <Slide />
        </div>
      </main>
      <div className="flex items-center justify-between px-8 py-4">
        <button className="btn-ghost" onClick={() => go((c) => c - 1)} disabled={i === 0}>&larr; Back</button>
        <div className="flex gap-2" role="tablist" aria-label="Slides">
          {SLIDES.map(([n], k) => (
            <button key={n} role="tab" aria-selected={k === i} aria-label={n} onClick={() => go(k)}
              className="h-2.5 rounded-full transition-all" style={{ width: k === i ? 28 : 10, background: k === i ? 'var(--accent)' : 'rgba(0,0,0,.2)' }} />
          ))}
        </div>
        <button className="btn-primary" onClick={() => go((c) => c + 1)} disabled={i === SLIDES.length - 1}>Next &rarr;</button>
      </div>
      <p className="pb-2 text-center text-xs muted">Arrow keys or space to move &middot; F for full screen &middot; Esc to exit</p>
    </div>
  )
}
