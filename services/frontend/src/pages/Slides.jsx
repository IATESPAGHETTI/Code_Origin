import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { AnimatePresence, motion } from "framer-motion";
import { ArrowLeft, ArrowRight, Maximize2, Home, StickyNote } from "lucide-react";
import {
  ResponsiveContainer, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend,
} from "recharts";
import BackgroundBlobs from "../components/BackgroundBlobs.jsx";
import { EVAL, MODES, GUARDS } from "../data/evalSnapshot.js";
import { CODEORIGIN } from "../data/codeoriginSnapshot.js";
import { ENDSEM } from "../data/endsemSnapshot.js";
import { SHOTS } from "../data/monitoring.js";
import { HELDOUT } from "../data/heldoutSnapshot.js";
import { DS } from "../data/deepseekSnapshot.js";

const MODEL_COLOR = { llama2: "#0a84ff", "codellama:7b": "#5e5ce6", "starcoder2:3b": "#ff9f0a" };
const MODE_COLOR = { no_context: "#a1a1a6", code_only: "#8ec5ff", code_history: "#0a84ff", oracle: "#30b455" };
const MODELS = Object.keys(HELDOUT.models);
const pct = (v) => `${Math.round(v * 100)}%`;
const label = (s) => s.replace(/_/g, " ");
const axis = { tick: { fontSize: 13, fill: "#55555b" }, axisLine: false, tickLine: false };
const tip = {
  contentStyle: { fontSize: 13, borderRadius: 14, border: "none", background: "rgba(255,255,255,.95)", boxShadow: "0 10px 30px -10px rgba(30,40,90,.3)" },
  cursor: { fill: "rgba(0,113,227,.06)" },
};

/* ---------------------------------------------------------------- building blocks */

function Frame({ eyebrow, title, children, wide }) {
  return (
    <div className={`mx-auto flex h-full w-full flex-col justify-center px-6 sm:px-12 ${wide ? "max-w-[1400px]" : "max-w-6xl"}`}>
      {eyebrow && <p className="eyebrow !text-sm">{eyebrow}</p>}
      {title && <h2 className="gradient-text mt-2 text-3xl font-semibold leading-[1.08] sm:text-5xl">{title}</h2>}
      <div className="mt-7 min-h-0">{children}</div>
    </div>
  );
}

function Stat({ value, caption, tone }) {
  return (
    <div className="panel !p-6 text-center">
      <div className="text-5xl font-semibold tabular-nums sm:text-6xl" style={{ color: tone ?? "var(--text)" }}>{value}</div>
      <div className="mt-2 text-sm muted">{caption}</div>
    </div>
  );
}

function Card({ title, children, accent }) {
  return (
    <div className="panel !p-5">
      <div className="flex items-center gap-2 text-base font-semibold">
        {accent && <span className="h-2.5 w-2.5 rounded-full" style={{ background: accent }} />}
        {title}
      </div>
      <div className="mt-2 text-[0.95rem] leading-relaxed muted">{children}</div>
    </div>
  );
}

function Step({ n, title, children }) {
  return (
    <div className="panel !p-5">
      <div className="flex h-8 w-8 items-center justify-center rounded-full text-sm font-semibold text-white" style={{ background: "var(--accent)" }}>{n}</div>
      <div className="mt-3 text-base font-semibold">{title}</div>
      <div className="mt-1 text-sm leading-relaxed muted">{children}</div>
    </div>
  );
}

function Box({ x, y, w = 150, h = 54, title, sub, color = "#0071e3" }) {
  return (
    <g>
      <rect x={x} y={y} width={w} height={h} rx="14" fill="rgba(255,255,255,.85)" stroke={color} strokeOpacity=".55" strokeWidth="1.5" />
      <text x={x + w / 2} y={y + (sub ? 23 : h / 2 + 5)} textAnchor="middle" fontSize="15" fontWeight="600" fill="#1d1d1f">{title}</text>
      {sub && <text x={x + w / 2} y={y + 42} textAnchor="middle" fontSize="12" fill="#55555b">{sub}</text>}
    </g>
  );
}

function Arrow({ x1, y1, x2, y2, dashed }) {
  return <line x1={x1} y1={y1} x2={x2} y2={y2} stroke="#0071e3" strokeOpacity=".7" strokeWidth="2" strokeDasharray={dashed ? "6 5" : undefined} markerEnd="url(#arr)" />;
}

/* ------------------------------------------------------------------------ slides */

const byMode = MODES.map((m) => ({ mode: m.label, ...Object.fromEntries(MODELS.map((k) => [k, HELDOUT.models[k].scores[m.key]])) }));
const catRows = HELDOUT.categories.map((c) => ({ category: label(c.category), "Code only": c.code_only, "Code + history": c.code_history }));
const catKeys = Object.keys(ENDSEM.correctness);
const esByCat = catKeys.map((c) => ({ category: label(c), ...ENDSEM.correctness[c] }));
const esModels = Object.keys(ENDSEM.latency);

const SLIDES = [
  {
    notes: "Open with the two questions: why is the code like this, and what will this change break. Two projects answer them; this dashboard is where they meet.",
    render: () => (
      <Frame>
        <p className="eyebrow !text-sm">End-semester project</p>
        <h1 className="mt-3 text-4xl font-semibold leading-[1.04] sm:text-7xl">
          <span className="gradient-text">Why was it built this way, </span>
          <span className="live-color">and what will this change break?</span>
        </h1>
        <p className="mt-8 max-w-3xl text-xl muted sm:text-2xl">
          ChangeGuard and CodeOrigin, one platform: evidence-backed pull-request risk analysis and a repository-history assistant that cites its sources.
        </p>
        <div className="mt-10 flex flex-wrap gap-3">
          <span className="chip !font-sans">ChangeGuard</span><span className="chip !font-sans">CodeOrigin</span>
          <span className="chip !font-sans">Discord</span><span className="chip !font-sans">Live dashboard</span>
        </div>
      </Frame>
    ),
  },
  {
    notes: "Code only shows what a system is. Reviewers also can't trace the blast radius of a change by eye in a large repo.",
    render: () => (
      <Frame eyebrow="The problem" title="Code shows what exists. It doesn't say why, or what a change touches.">
        <div className="grid gap-5 sm:grid-cols-2">
          <Card title="Before a merge" accent="#0071e3">A reviewer has to guess the blast radius of a pull request: which files depend on it, what tests cover it, what could break.</Card>
          <Card title="Months later" accent="#5e5ce6">The reasons behind a design live in commits, issues, pull requests and reviews. Nobody reads all of them, so the "why" gets lost.</Card>
        </div>
        <p className="mt-8 text-xl muted">Two tools, one workflow: <b className="text-[color:var(--text)]">understand the change</b> and <b className="text-[color:var(--text)]">understand the history</b>.</p>
      </Frame>
    ),
  },
  {
    notes: "Walk left to right. The bridge is the only thing the Discord bot and dashboard talk to. Everything runs against local Ollama models.",
    render: () => (
      <Frame eyebrow="Architecture" title="One bridge in front of two independent systems" wide>
        <svg viewBox="0 0 980 360" className="w-full">
          <defs>
            <marker id="arr" markerWidth="10" markerHeight="10" refX="8" refY="5" orient="auto"><path d="M0,0 L10,5 L0,10 z" fill="#0071e3" /></marker>
          </defs>
          <Box x={20} y={40} title="Discord bot" sub="/analyze /why /prs" color="#5e5ce6" />
          <Box x={20} y={150} title="This dashboard" sub="live view" color="#5e5ce6" />
          <Box x={20} y={260} title="Web apps" sub="5174 · 5180" color="#5e5ce6" />
          <Box x={300} y={150} w={170} h={64} title="Platform bridge" sub="port 8300 · events + SSE" />
          <Box x={610} y={40} w={190} h={64} title="ChangeGuard" sub="gateway 8100 · 8 services" color="#30b455" />
          <Box x={610} y={250} w={190} h={64} title="CodeOrigin" sub="gateway 8200 · 6 services" color="#30b455" />
          <Box x={840} y={40} w={120} title="Ollama" sub="local models" color="#ff9f0a" />
          <Box x={840} y={250} w={120} title="Chroma" sub="vectors + git" color="#ff9f0a" />
          <Arrow x1={170} y1={67} x2={298} y2={170} /><Arrow x1={170} y1={177} x2={298} y2={182} /><Arrow x1={170} y1={287} x2={298} y2={200} dashed />
          <Arrow x1={470} y1={170} x2={608} y2={80} /><Arrow x1={470} y1={200} x2={608} y2={270} />
          <Arrow x1={800} y1={72} x2={838} y2={72} /><Arrow x1={800} y1={282} x2={838} y2={282} />
        </svg>
        <p className="mt-2 text-center text-sm muted">Dashed line: the web apps are also used directly. Solid: everything Discord and the dashboard see goes through the bridge.</p>
      </Frame>
    ),
  },
  {
    notes: "Emphasise that every claim is tied to retrieved evidence, and that tests actually run in CI rather than being described.",
    render: () => (
      <Frame eyebrow="ChangeGuard" title="From a pull request to an evidence-backed verdict">
        <div className="grid gap-4 sm:grid-cols-5">
          <Step n="1" title="Retrieve">RAG pulls the relevant code, docs and tests for the files a PR touches.</Step>
          <Step n="2" title="Assess risk">A structured risk analysis with a LOW to CRITICAL level.</Step>
          <Step n="3" title="Explain">An LLM explains the risk, grounded in the cited source files.</Step>
          <Step n="4" title="Test">Candidate regression tests are generated for review.</Step>
          <Step n="5" title="Run CI">pytest really runs on the PR branch; failures are explained.</Step>
        </div>
        <div className="mt-6 flex flex-wrap gap-2">
          {["api-gateway", "orchestrator", "rag-service", "embedding-service", "llm-service", "code-analysis", "test-generation", "git-service"].map((s) => <span key={s} className="chip">{s}</span>)}
        </div>
      </Frame>
    ),
  },
  {
    notes: "Hybrid retrieval means exact SHAs and issue numbers still match. The guardrails are enforced in code, not by asking the model nicely.",
    render: () => (
      <Frame eyebrow="CodeOrigin" title="Answers the question the code can't, and cites it" wide>
        <div className="grid gap-4 sm:grid-cols-4">
          <Step n="1" title="Ingest">Commits, diffs, issues, PRs, reviews and releases, cross-linked.</Step>
          <Step n="2" title="Retrieve">Vector search plus BM25, fused. Every score is visible.</Step>
          <Step n="3" title="Answer">A cited prompt; refs like <span className="chip">commit:69e7bbd</span> are validated.</Step>
          <Step n="4" title="Abstain">If the history doesn't say, it says so instead of guessing.</Step>
        </div>
        <div className="mt-6 grid grid-cols-2 gap-2 sm:grid-cols-5">
          {[...GUARDS, ["G7", "Input limits, rate limit, API key"], ["G8", "Repo isolation"], ["G9", "Webhook HMAC"], ["G10", "Unsafe-request refusal"]].map(([id, name]) => (
            <div key={id} className="panel !rounded-2xl !p-3 text-sm"><b style={{ color: "var(--accent)" }}>{id}</b> <span className="muted">{name}</span></div>
          ))}
        </div>
      </Frame>
    ),
  },
  {
    notes: "The decision rule was fixed before the runs. That is what makes the result mean something.",
    render: () => (
      <Frame eyebrow="Evaluation design" title="Does repository history actually help?">
        <div className="grid gap-3 sm:grid-cols-4">
          {[
            ["No context", "The model sees only the question.", "no_context"],
            ["Code only", "Question plus retrieved current code and docs.", "code_only"],
            ["Code + history", "Plus commits, diffs, issues and PRs.", "code_history"],
            ["Oracle", "Gold evidence, no retrieval: a diagnostic.", "oracle"],
          ].map(([t, d, k]) => (
            <div key={k} className="panel !p-5">
              <div className="h-1.5 w-10 rounded-full" style={{ background: MODE_COLOR[k] }} />
              <div className="mt-3 text-lg font-semibold">{t}</div>
              <div className="mt-1 text-sm muted">{d}</div>
            </div>
          ))}
        </div>
        <div className="panel mt-5 !p-5 text-[0.95rem] leading-relaxed">
          <b>Pre-registered rule.</b> History counts as useful only if <span className="chip !font-sans">code + history</span> beats <span className="chip !font-sans">code only</span> on the history questions by at least <b>0.10</b>, with a 95% bootstrap CI that excludes 0, and the control category loses no more than <b>0.05</b>. Same prompt shape, same context budget, temperature 0, fixed seed.
        </div>
      </Frame>
    ),
  },
  {
    notes: "This is run #8 on a real repository (pallets/itsdangerous), held out from threshold tuning. llama2 and codellama both clear the pre-registered rule; starcoder2 is inconclusive. The same test on the fictional demo repo gave a bigger effect (+0.42), which we treat as a pipeline check because its history was authored with the questions.",
    render: () => (
      <Frame eyebrow="Result · CodeOrigin" title="On a real repository, history lifts llama2 from 46% to 78%" wide>
        <div className="grid items-center gap-6 lg:grid-cols-[1.5fr_1fr]">
          <div className="panel !p-4">
            <ResponsiveContainer width="100%" height={330}>
              <BarChart data={byMode} margin={{ left: -8, right: 8, top: 8 }}>
                <CartesianGrid strokeDasharray="3 6" stroke="rgba(0,0,0,.07)" vertical={false} />
                <XAxis dataKey="mode" {...axis} /><YAxis {...axis} domain={[0, 1]} tickFormatter={pct} />
                <Tooltip {...tip} formatter={(v) => pct(v)} /><Legend iconType="circle" wrapperStyle={{ fontSize: 13 }} />
                {MODELS.map((k) => <Bar key={k} dataKey={k} fill={MODEL_COLOR[k]} radius={[6, 6, 0, 0]} />)}
              </BarChart>
            </ResponsiveContainer>
          </div>
          <div className="space-y-3">
            {MODELS.map((k) => {
              const m = HELDOUT.models[k];
              const good = m.verdict === "history is useful";
              return (
                <div key={k} className="panel !p-4">
                  <div className="flex items-center justify-between text-sm font-semibold">
                    <span className="flex items-center gap-2"><span className="h-2 w-2 rounded-full" style={{ background: MODEL_COLOR[k] }} />{k}</span>
                    <span className="rounded-full px-2.5 py-0.5 text-xs" style={{ background: good ? "rgba(48,180,85,.15)" : "rgba(255,159,10,.16)", color: good ? "#1a7f3c" : "#9a5b00" }}>{m.verdict}</span>
                  </div>
                  <div className="mt-1 text-2xl font-semibold tabular-nums">{m.diff >= 0 ? "+" : ""}{m.diff.toFixed(2)} <span className="text-xs font-normal muted">95% CI [{m.ci[0].toFixed(2)}, {m.ci[1].toFixed(2)}]</span></div>
                </div>
              );
            })}
          </div>
        </div>
        <p className="mt-3 text-sm muted">Held-out run #8: {HELDOUT.repo}, {HELDOUT.answers} answers, {HELDOUT.historyQuestions} history questions, automatic key-fact scoring. On the fictional demo repo the same test gave +0.42 for llama2, a pipeline check because that history was authored with the questions.</p>
      </Frame>
    ),
  },
  {
    notes: "History matters most for 'who changed this' and 'which issue led to this' questions, where code alone scores zero.",
    render: () => (
      <Frame eyebrow="Result · CodeOrigin" title="Where history helps most" wide>
        <div className="panel !p-4">
          <ResponsiveContainer width="100%" height={340}>
            <BarChart data={catRows} margin={{ left: -8, right: 8, top: 8 }}>
              <CartesianGrid strokeDasharray="3 6" stroke="rgba(0,0,0,.07)" vertical={false} />
              <XAxis dataKey="category" {...axis} /><YAxis {...axis} domain={[0, 1]} tickFormatter={pct} />
              <Tooltip {...tip} formatter={(v) => pct(v)} /><Legend iconType="circle" wrapperStyle={{ fontSize: 13 }} />
              <Bar dataKey="Code only" fill="#a1a1a6" radius={[6, 6, 0, 0]} /><Bar dataKey="Code + history" fill="#0a84ff" radius={[6, 6, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
        <p className="mt-3 text-sm muted">llama2, correctness per question category. The "current state" control category does not get worse with history added.</p>
      </Frame>
    ),
  },
  {
    notes: "Hand-graded against gold answers. codellama wins most categories; llama2 wins bug analysis and docs questions. starcoder2 is last everywhere.",
    render: () => (
      <Frame eyebrow="Result · ChangeGuard" title="Which model is best depends on the task" wide>
        <div className="panel !p-4">
          <ResponsiveContainer width="100%" height={350}>
            <BarChart data={esByCat} margin={{ left: -8, right: 8, top: 8, bottom: 30 }}>
              <CartesianGrid strokeDasharray="3 6" stroke="rgba(0,0,0,.07)" vertical={false} />
              <XAxis dataKey="category" {...axis} interval={0} angle={-18} textAnchor="end" height={64} /><YAxis {...axis} domain={[0, 1]} tickFormatter={pct} />
              <Tooltip {...tip} formatter={(v) => pct(v)} /><Legend iconType="circle" wrapperStyle={{ fontSize: 13 }} />
              {esModels.map((k) => <Bar key={k} dataKey={k} fill={MODEL_COLOR[k]} radius={[5, 5, 0, 0]} />)}
            </BarChart>
          </ResponsiveContainer>
        </div>
        <p className="mt-3 text-sm muted">{ENDSEM.questions} questions across 8 categories on the demo repo's auth module, hand-graded 0 to 1. Reported per category, never as one blended score.</p>
      </Frame>
    ),
  },
  {
    notes: "A useful negative result: fixed-size chunks scored higher on 5 questions, but structure-aware chunks send half the context. Be honest that n=5.",
    render: () => (
      <Frame eyebrow="Result · ChangeGuard" title="Chunking and retrieval: honest trade-offs">
        <div className="grid gap-5 sm:grid-cols-2">
          <Card title="Chunking" accent="#5e5ce6">
            <ul className="space-y-1.5">
              {ENDSEM.chunking.map((c) => <li key={c.strategy}><b className="text-[color:var(--text)]">{c.strategy}</b>: precision@5 {pct(c.precision)}, {c.context} chars of context per query</li>)}
            </ul>
            <p className="mt-3">Fixed windows scored higher on this tiny set, but structure-aware chunks send about half the context to the model.</p>
          </Card>
          <Card title="Retrieval method" accent="#30b455">
            <ul className="space-y-1.5">
              {ENDSEM.retrieval.map((c) => <li key={c.method}><b className="text-[color:var(--text)]">{c.method}</b>: precision@5 {pct(c.precision)}, {c.latency}s</li>)}
            </ul>
            <p className="mt-3">Filtering to source code is faster but misses answers that live in docs and tests, so the filter is a per-query option, not a default.</p>
          </Card>
        </div>
        <p className="mt-5 text-sm muted">5 ground-truth questions only: differences are indicative, not conclusive.</p>
      </Frame>
    ),
  },
  {
    notes: "These are real Grafana captures from the CodeOrigin stack. Left: live service metrics scraped by Prometheus. Right: the same history-effect quantity the decision rule tests. Full set is on the Evaluation page.",
    render: () => {
      const live = SHOTS.find((x) => x.id === "live");
      const effect = SHOTS.find((x) => x.id === "effect");
      return (
        <Frame eyebrow="Monitoring" title="Prometheus and Grafana watch the system and the experiments" wide>
          <div className="grid items-start gap-5 lg:grid-cols-[1.35fr_1fr]">
            <figure className="panel !p-3">
              <img src={live.src} alt={live.title} className="w-full rounded-xl" />
              <figcaption className="px-2 pb-1 pt-3 text-sm muted"><b className="text-[color:var(--text)]">{live.title}.</b> {live.caption}</figcaption>
            </figure>
            <figure className="panel !p-3">
              <img src={effect.src} alt={effect.title} className="w-full rounded-xl" />
              <figcaption className="px-2 pb-1 pt-3 text-sm muted"><b className="text-[color:var(--text)]">{effect.title}.</b> {effect.caption}</figcaption>
            </figure>
          </div>
          <p className="mt-3 text-sm muted">Real captures, 2026-10-06, from the held-out run #8 on a real repository. More on the <Link to="/evaluation" className="underline">Evaluation page</Link>.</p>
        </Frame>
      );
    },
  },
  {
    notes: "This is the part to demo live: type /why in Discord and show the event appear here.",
    render: () => (
      <Frame eyebrow="Live platform" title="Ask in Discord. Watch it happen here.">
        <div className="grid items-center gap-4 sm:grid-cols-[1fr_auto_1fr_auto_1fr]">
          <Card title="Discord" accent="#5e5ce6">/why, /analyze, /prs, /tests, /ci, /status</Card>
          <ArrowRight className="mx-auto hidden text-[color:var(--accent)] sm:block" />
          <Card title="Bridge" accent="#0071e3">Logs every step as an event and serves it over Server-Sent Events.</Card>
          <ArrowRight className="mx-auto hidden text-[color:var(--accent)] sm:block" />
          <Card title="Dashboard" accent="#30b455">Questions, analyses, risk and approvals appear instantly. No refresh.</Card>
        </div>
        <ul className="mt-6 grid gap-2 text-lg sm:grid-cols-2">
          {["Live feed of every command", "Risk badge updates the moment a report lands", "Latest commits for the active repo", "Approve or request changes, recorded with who and when"].map((t) => (
            <li key={t} className="flex items-start gap-2"><span className="mt-2 h-2 w-2 shrink-0 rounded-full" style={{ background: "var(--accent)" }} />{t}</li>
          ))}
        </ul>
      </Frame>
    ),
  },
  {
    notes: "Switch to the dashboard tab here for a minute of live demo, then come back.",
    render: () => (
      <Frame eyebrow="The merged dashboard" title="Everything in one view">
        <div className="grid gap-4 sm:grid-cols-3">
          <Card title="Dashboard" accent="#0071e3">Open PRs, high-risk PRs, repos indexed, history gain; the live Discord feed; latest commits; PR list with risk and review badges.</Card>
          <Card title="Analytics" accent="#5e5ce6">Charts for both projects' evaluations: correctness by mode, category, model; failure types; latency; chunking and retrieval.</Card>
          <Card title="Slides" accent="#30b455">This deck, built from the same data as the charts, so the numbers can't drift apart.</Card>
        </div>
        <div className="mt-8 flex flex-wrap gap-3">
          <Link to="/dashboard" className="btn-primary !px-6 !py-3">Open the dashboard</Link>
          <Link to="/analytics" className="btn-ghost !px-6 !py-3">Open analytics</Link>
        </div>
      </Frame>
    ),
  },
  {
    notes: "Say these out loud before anyone asks. It builds trust in the numbers that are good.",
    render: () => (
      <Frame eyebrow="Limitations" title="What these results do not show">
        <ul className="space-y-3 text-lg">
          {[
            "CodeOrigin's headline result is one real repository (pallets/itsdangerous), 35 questions with 24 on history, so the intervals are wide (llama2 +0.32, 95% CI +0.07 to +0.55).",
            "The questions and gold answers were drafted by the project team from real issue and PR threads. An independent review after the freeze found 2 of 35 items weak; excluding them changes nothing (llama2 +0.33, codellama +0.27), but no second human reviewer's sheet exists.",
            "Scoring is automatic key-fact matching. It agrees with an LLM judge at kappa 0.75 and with a hand check on 18 of 18 factual rows, but the 36-row blind sheet for the held-out run is still empty (0 of 36 graded), so the technical answers have no human grades.",
            "The refusal gate G2 does not transfer to a real repository: unanswerable but on-topic questions are only refused when the model itself abstains.",
            "The demo-repository results are circular by construction (history written with the questions), so they are shown as a pipeline check.",
            "ChangeGuard's chunking and retrieval comparison uses 5 questions and its model comparison 27, on one small demo repo; its code-generation test-pass is 0 of 12 meaningful passes.",
          ].map((t) => (
            <li key={t} className="flex items-start gap-3"><span className="mt-2.5 h-2 w-2 shrink-0 rounded-full bg-amber-500" /><span className="muted">{t}</span></li>
          ))}
        </ul>
      </Frame>
    ),
  },
  {
    notes: "Frame next steps as concrete and ordered; the first two are what turn the pilot into a result.",
    render: () => (
      <Frame eyebrow="What's next" title="From a working pipeline to a defensible result">
        <div className="grid gap-4 sm:grid-cols-2">
          <Step n="1" title="A second human reviews the 35 gold answers">Today there is a one-off independent review and an errata log, but no second reviewer's sheet.</Step>
          <Step n="2" title="Fill in the 36-row blind grading sheet">Then measure agreement (kappa) with the automatic and judge scores on the technical answers.</Step>
          <Step n="3" title="Add a second real repository">About 40 more questions with verified gold evidence.</Step>
          <Step n="4" title="Fix the two exposed weaknesses">Retrieval for vague phrasings, and recalibrate the refusal gate on negatives from several repositories.</Step>
        </div>
      </Frame>
    ),
  },
  {
    notes: "The same questions and scoring for every model. DeepSeek is an API model, so it is a different class from the three laptop models: say what it adds, not that it wins a fair 7B-against-7B contest. About 11 US cents for the whole evaluation.",
    render: () => {
      const K = "deepseek-flash";
      const cols = ["llama2", "codellama:7b", "starcoder2:3b", K];
      const h = DS.heldout, d = DS.demo, cg = DS.changeguard;
      const sg = (v) => `${v >= 0 ? "+" : ""}${v.toFixed(2)}`;
      const rows = [
        ["History gain, real repository (24 questions)", cols.map((m) => sg(h[m].diff))],
        ["History gain, demo repository (13 questions)", cols.map((m) => sg(d[m].diff))],
        ["Made-up claims in answers (lower is better)", cols.map((m) => `${Math.round(h[m].quality.code_history.unsupported * 100)}%`)],
        ["PR review score (automatic key facts)", cols.map((m) => cg.keyfacts[m].overall.toFixed(2))],
        ["Seconds per history answer", cols.map((m) => h[m].quality.code_history.latency_s.toFixed(1))],
        ["Seconds per PR review", cols.map((m) => String(Math.round(cg.keyfacts[m].latency_mean_s)))],
        ["Cost of the whole evaluation", ["free", "free", "free", "about 11 US cents"]],
      ];
      return (
        <Frame eyebrow="Frontier model" title="DeepSeek against the three local models">
          <div className="panel !p-0 overflow-hidden">
            <table className="w-full text-left text-base sm:text-lg">
              <thead><tr><th className="th">Same questions, same scoring</th>{cols.map((m, k) => <th key={m} className="th" style={k === 3 ? { color: "#0d9488" } : undefined}>{m === K ? "DeepSeek (API)" : m}</th>)}</tr></thead>
              <tbody>
                {rows.map(([name, vals]) => (
                  <tr key={name} className="border-t border-black/5"><td className="td">{name}</td>{vals.map((v, k) => <td key={k} className="td tabular-nums" style={k === 3 ? { fontWeight: 600, color: "#0d9488", background: "rgba(20,184,166,.07)" } : undefined}>{v}</td>)}</tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-4 text-base muted sm:text-lg">DeepSeek is a cloud model, so it sends repository text to a third party; the other three run on one 6 GB laptop GPU. The 3B model gains nothing from history: grounding cannot rescue a model that is too small.</p>
        </Frame>
      );
    },
  },
  {
    notes: "Leave this up during questions.",
    render: () => (
      <Frame>
        <h2 className="text-center text-5xl font-semibold sm:text-8xl"><span className="gradient-text">Questions?</span></h2>
        <div className="mt-10 grid gap-3 sm:grid-cols-3">
          <Stat value={`+${HELDOUT.models.llama2.diff.toFixed(2)}`} caption="history gain, llama2 (real repo, held-out)" tone="var(--accent)" />
          <Stat value="10" caption="guardrails enforced in code" />
          <Stat value={ENDSEM.questions} caption="graded ChangeGuard questions" />
        </div>
      </Frame>
    ),
  },
];

/* ------------------------------------------------------------------------- deck */

export default function Slides() {
  const total = SLIDES.length;
  const initial = () => {
    const n = parseInt(window.location.hash.replace("#", ""), 10);
    return Number.isFinite(n) && n >= 1 && n <= total ? n - 1 : 0;
  };
  const [[index, dir], setState] = useState(() => [initial(), 1]);
  const [notes, setNotes] = useState(false);

  const go = useCallback((to) => {
    setState(([cur]) => {
      const next = Math.max(0, Math.min(total - 1, to));
      return next === cur ? [cur, 1] : [next, next > cur ? 1 : -1];
    });
  }, [total]);

  useEffect(() => { window.history.replaceState(null, "", `#${index + 1}`); }, [index]);

  // links like /slides#7 and browser back/forward must move the deck, not just the first load
  useEffect(() => {
    const onHash = () => {
      const n = parseInt(window.location.hash.replace("#", ""), 10);
      if (Number.isFinite(n) && n >= 1 && n <= total) go(n - 1);
    };
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, [go, total]);

  useEffect(() => {
    const onKey = (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (["ArrowRight", "PageDown", " ", "Enter"].includes(e.key)) { e.preventDefault(); go(index + 1); }
      else if (["ArrowLeft", "PageUp", "Backspace"].includes(e.key)) { e.preventDefault(); go(index - 1); }
      else if (e.key === "Home") go(0);
      else if (e.key === "End") go(total - 1);
      else if (e.key.toLowerCase() === "f") { document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.(); }
      else if (e.key.toLowerCase() === "n") setNotes((v) => !v);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [go, index, total]);

  const slide = SLIDES[index];
  const variants = useMemo(() => ({
    enter: (d) => ({ opacity: 0, x: d * 70, scale: 0.985 }),
    center: { opacity: 1, x: 0, scale: 1 },
    exit: (d) => ({ opacity: 0, x: d * -70, scale: 0.985 }),
  }), []);

  return (
    <div className="relative h-screen w-screen overflow-hidden isolate" style={{ background: "var(--bg)" }}>
      <BackgroundBlobs />

      <div className="absolute left-0 right-0 top-0 z-20 flex items-center justify-between px-5 py-3 text-sm muted">
        <Link to="/dashboard" className="flex items-center gap-1.5 hover:text-[color:var(--text)]"><Home size={15} /> Dashboard</Link>
        <div className="flex items-center gap-4">
          <button onClick={() => setNotes((v) => !v)} className="flex items-center gap-1.5 hover:text-[color:var(--text)]" title="Presenter notes (N)"><StickyNote size={15} /> Notes</button>
          <button onClick={() => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.())} className="flex items-center gap-1.5 hover:text-[color:var(--text)]" title="Fullscreen (F)"><Maximize2 size={15} /> Fullscreen</button>
          <span className="tabular-nums">{index + 1} / {total}</span>
        </div>
      </div>

      <div className="absolute inset-0 pb-16 pt-12">
        <AnimatePresence mode="wait" custom={dir} initial={false}>
          <motion.div key={index} custom={dir} variants={variants} initial="enter" animate="center" exit="exit" transition={{ duration: 0.28, ease: [0.32, 0.72, 0, 1] }} className="h-full overflow-y-auto">
            {slide.render()}
          </motion.div>
        </AnimatePresence>
      </div>

      {notes && (
        <div className="panel glass-strong absolute bottom-16 left-1/2 z-20 w-[min(780px,92vw)] -translate-x-1/2 !p-4 text-sm">
          <b className="eyebrow">Presenter note</b>
          <p className="mt-1 leading-relaxed">{slide.notes}</p>
        </div>
      )}

      <div className="absolute inset-x-0 bottom-0 z-20 flex items-center justify-between px-5 pb-4">
        <button onClick={() => go(index - 1)} disabled={index === 0} className="btn-ghost !px-3 !py-2" aria-label="Previous slide"><ArrowLeft size={16} /></button>
        <div className="flex items-center gap-1.5" role="tablist" aria-label="Slides">
          {SLIDES.map((_, i) => (
            <button key={i} onClick={() => go(i)} aria-label={`Go to slide ${i + 1}`} aria-current={i === index}
              className="h-2 rounded-full transition-all" style={{ width: i === index ? 26 : 8, background: i === index ? "var(--accent)" : "rgba(0,0,0,.18)" }} />
          ))}
        </div>
        <button onClick={() => go(index + 1)} disabled={index === total - 1} className="btn-primary !px-3 !py-2" aria-label="Next slide"><ArrowRight size={16} /></button>
      </div>
    </div>
  );
}
