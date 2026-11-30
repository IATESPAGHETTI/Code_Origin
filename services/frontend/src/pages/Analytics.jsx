import { useState } from "react";
import {
  ResponsiveContainer, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend, RadarChart, PolarGrid,
  PolarAngleAxis, PolarRadiusAxis, Radar, Cell,
} from "recharts";
import { Reveal } from "../components/motion.jsx";
import { EVAL, MODES } from "../data/evalSnapshot.js";
import { CODEORIGIN } from "../data/codeoriginSnapshot.js";
import { HELDOUT } from "../data/heldoutSnapshot.js";
import { ENDSEM } from "../data/endsemSnapshot.js";
import { CODEGEN } from "../data/codegenRescore.js";
import { CG_METRICS } from "../data/changeguardMetrics.js";
import { DS } from "../data/deepseekSnapshot.js";

const DSK = "deepseek-flash";
const MODEL_COLOR = { llama2: "#0a84ff", "codellama:7b": "#5e5ce6", "starcoder2:3b": "#ff9f0a", [DSK]: "#14b8a6" };
const nm = (k) => (k === DSK ? "DeepSeek (API)" : k);
const MODE_COLOR = { no_context: "#a1a1a6", code_only: "#8ec5ff", code_history: "#0a84ff", oracle: "#30b455" };
const FAIL_COLOR = { ok: "#30b455", retrieval_miss: "#ff9f0a", hallucinated: "#ff453a", model_ignored_evidence: "#bf5af2", no_evidence_given: "#a1a1a6", under_refused: "#ff6482", over_refused: "#64d2ff" };
const MODELS = [...Object.keys(EVAL.models), DSK]; // three local models, then DeepSeek

const axis = { tick: { fontSize: 11, fill: "#55555b" }, axisLine: false, tickLine: false };
const tip = {
  contentStyle: { fontSize: 12, borderRadius: 14, border: "none", background: "rgba(255,255,255,.94)", boxShadow: "0 10px 30px -10px rgba(30,40,90,.3)" },
  cursor: { fill: "rgba(0,113,227,.06)" },
};
const label = (s) => s.replace(/_/g, " ");

function ChartCard({ title, sub, children, className = "", delay = 0 }) {
  return (
    <Reveal className={`min-w-0 ${className}`} delay={delay}>
      <div className="panel h-full">
        <div className="text-sm font-semibold">{title}</div>
        <div className="mb-3 text-xs muted">{sub}</div>
        {children}
      </div>
    </Reveal>
  );
}

function SectionHead({ eyebrow, title, children }) {
  return (
    <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
      <div>
        <p className="eyebrow">{eyebrow}</p>
        <h2 className="mt-1 text-2xl font-semibold">{title}</h2>
      </div>
      <div className="flex flex-wrap gap-2">{children}</div>
    </div>
  );
}

const pct = (v) => `${Math.round(v * 100)}%`;
const Grid = () => <CartesianGrid strokeDasharray="3 6" stroke="rgba(0,0,0,.07)" vertical={false} />;

export default function Analytics() {
  const [ds, setDs] = useState("heldout");
  const dsView = ds === "heldout" ? DS.heldout : DS.demo;
  const view = ds === "heldout"
    ? { models: { ...HELDOUT.models, [DSK]: DS.heldout[DSK] }, cats: HELDOUT.categories, failures: HELDOUT.failures, latency: HELDOUT.latency,
        chips: [`${HELDOUT.repo} · ${HELDOUT.run}`, `${HELDOUT.answers} answers`, `${HELDOUT.historyQuestions} history questions`],
        note: "Held-out run on a real repository (pallets/itsdangerous): the thresholds were never tuned on it. Questions were drafted by the project team from real issue and PR threads; an independent review found 2 of 35 weak, and excluding them leaves the conclusion unchanged (llama2 +0.33, codellama +0.27). Scoring is automatic key-fact matching, partly validated against LLM judges and an 18-row hand check; the 36-row blind human sheet is still empty." }
    : { models: { ...EVAL.models, [DSK]: DS.demo[DSK] }, cats: CODEORIGIN.categories, failures: CODEORIGIN.failures, latency: CODEORIGIN.latency,
        chips: ["Ledgerly demo repo · dev split", `${EVAL.answers} answers`, `${EVAL.historyItems} history questions`],
        note: "Demo repository: its history, code and gold labels were authored together, so history questions are answerable from history by construction. A pipeline check, not a research result." };
  const byMode = MODES.map((m) => ({ mode: m.label, ...Object.fromEntries(MODELS.map((k) => [k, view.models[k].scores[m.key]])) }));
  const dsCat = Object.fromEntries(dsView[DSK].categories.map((c) => [c.category, c]));
  const radar = view.cats.map((c) => ({ category: label(c.category), "Code only": c.code_only, "Code + history": c.code_history, "DeepSeek code + history": dsCat[c.category]?.code_history ?? null }));
  const claims = MODELS.map((k) => ({ model: nm(k), key: k, value: Math.round(dsView[k].quality.code_history.unsupported * 100) }));
  const secs = MODELS.map((k) => ({ model: nm(k), key: k, value: dsView[k].quality.code_history.latency_s }));
  const outcomes = MODELS.map((k) => ({ model: nm(k), ...dsView[k].failures.code_history }));
  const failures = MODES.map((m) => ({ mode: m.label, ...view.failures[m.key] }));
  const failKeys = Object.keys(FAIL_COLOR);
  const latencyCo = MODES.map((m) => ({ mode: m.label, seconds: view.latency[m.key] }));

  const catKeys = Object.keys(ENDSEM.correctness);
  const esByCat = catKeys.map((c) => ({ category: label(c), ...ENDSEM.correctness[c] }));
  const precision = catKeys.map((c) => ({ category: label(c), precision: ENDSEM.precision[c] }));
  const esModels = Object.keys(ENDSEM.latency);
  const dsPerf = DS.changeguard.performance[DSK];
  const esLatency = [...esModels.map((m) => ({ model: m, seconds: ENDSEM.latency[m], tokens: ENDSEM.tokens[m] })), { model: nm(DSK), key: DSK, seconds: dsPerf.latency_mean_s, tokens: dsPerf.tokens_mean }];
  const kfModels = [...esModels, DSK];
  const kfCats = Object.keys(DS.changeguard.keyfacts[DSK].category);
  const kfData = kfCats.map((c) => ({ category: label(c), ...Object.fromEntries(kfModels.map((m) => [m, DS.changeguard.keyfacts[m].category[c]])) }));

  const dsFab = DS.changeguard.fabricated[DSK];
  const halluc = [...esModels.map((m) => ({ model: m, "Answers with a fabricated reference": Math.round(CG_METRICS.hallucination[m].answer_rate * 100), "References that were fabricated": Math.round(CG_METRICS.hallucination[m].reference_rate * 1000) / 10 })),
    { model: nm(DSK), "Answers with a fabricated reference": Math.round(dsFab.answer_rate * 100), "References that were fabricated": Math.round(dsFab.reference_rate * 1000) / 10 }];
  // Each step is a subset of the one before it. Passing under the ORIGINAL harness is a different measurement and is 0 of 4 for every model (stated in the card).
  const stages = [["had_code", "1. Reply had code"], ["parses", "2. Code parses"], ["collected", "3. Tests ran"], ["all_tests_pass", "4. All tests passed"], ["meaningful_pass", "5. Passed for the right reason"]];
  const dsOrig = DS.changeguard.codegen_original_prompt, dsFixed = DS.changeguard.codegen_code_in_prompt;
  const funnel = stages.map(([k, name]) => ({ stage: name, ...Object.fromEntries(esModels.map((m) => [m, CODEGEN.models[m][k]])), "DeepSeek, original prompt": dsOrig[k], "DeepSeek, code in prompt": dsFixed[k] }));

  return (
    <div className="mx-auto max-w-[1400px] space-y-12 pb-10">
      <header className="pt-2">
        <h1 className="rise text-4xl font-semibold leading-tight sm:text-5xl"><span className="gradient-text">Analytics</span></h1>
        <p className="rise mt-2 max-w-2xl text-base muted" style={{ "--d": "100ms" }}>
          Evaluation results from both projects: how much commit and issue history helps CodeOrigin answer, and how ChangeGuard's models and retrieval compare.
        </p>
      </header>

      {/* ------------------------------------------------ CodeOrigin */}
      <section>
        <SectionHead eyebrow="CodeOrigin" title="Does repository history help?">
          {[["heldout", "Real repository (held-out)"], ["dev", "Demo repository (dev)"]].map(([k, name]) => (
            <button key={k} type="button" onClick={() => setDs(k)} aria-pressed={ds === k} className="chip !font-sans transition"
              style={ds === k ? { background: "var(--accent)", color: "#fff", boxShadow: "none" } : undefined}>{name}</button>
          ))}
          {view.chips.map((c) => <span key={c} className="chip !font-sans">{c}</span>)}
        </SectionHead>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {MODELS.map((k, i) => {
            const m = view.models[k];
            const good = m.verdict === "history is useful";
            return (
              <Reveal key={k} delay={i * 70}>
                <div className="panel lift !p-5">
                  <div className="flex items-center justify-between">
                    <span className="flex items-center gap-2 text-xs font-semibold"><span className="h-2 w-2 rounded-full" style={{ background: MODEL_COLOR[k] }} />{nm(k)}</span>
                    <span className="rounded-full px-2.5 py-0.5 text-xs font-medium" style={{ background: good ? "rgba(48,180,85,.15)" : "rgba(255,159,10,.16)", color: good ? "#1a7f3c" : "#9a5b00" }}>{m.verdict}</span>
                  </div>
                  <div className="gradient-text mt-3 text-4xl font-semibold tabular-nums">{m.diff >= 0 ? "+" : ""}{m.diff.toFixed(2)}</div>
                  <div className="mt-1 text-xs muted">history vs code only · 95% CI [{m.ci[0].toFixed(2)}, {m.ci[1].toFixed(2)}]</div>
                </div>
              </Reveal>
            );
          })}
        </div>

        <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-2">
          <ChartCard title="Correctness by context mode" sub="Mean score on history questions, per model">
            <ResponsiveContainer width="100%" height={280}>
              <BarChart data={byMode} margin={{ left: -12, right: 4 }}>
                <Grid /><XAxis dataKey="mode" {...axis} /><YAxis {...axis} domain={[0, 1]} tickFormatter={pct} />
                <Tooltip {...tip} formatter={(v) => pct(v)} /><Legend iconType="circle" wrapperStyle={{ fontSize: 12 }} />
                {MODELS.map((k) => <Bar key={k} dataKey={k} name={nm(k)} fill={MODEL_COLOR[k]} radius={[6, 6, 0, 0]} />)}
              </BarChart>
            </ResponsiveContainer>
          </ChartCard>

          <ChartCard title="Where history helps" sub="llama2 and DeepSeek, correctness per question category (current state is the control)" delay={80}>
            <ResponsiveContainer width="100%" height={280}>
              <RadarChart data={radar} outerRadius="72%">
                <PolarGrid stroke="rgba(0,0,0,.1)" /><PolarAngleAxis dataKey="category" tick={{ fontSize: 11, fill: "#55555b" }} />
                <PolarRadiusAxis domain={[0, 1]} tick={false} axisLine={false} />
                <Radar name="Code only" dataKey="Code only" stroke="#a1a1a6" fill="#a1a1a6" fillOpacity={0.25} />
                <Radar name="Code + history" dataKey="Code + history" stroke="#0a84ff" fill="#0a84ff" fillOpacity={0.3} />
                <Radar name="DeepSeek code + history" dataKey="DeepSeek code + history" stroke="#14b8a6" fill="#14b8a6" fillOpacity={0.25} />
                <Tooltip {...tip} formatter={(v) => pct(v)} /><Legend iconType="circle" wrapperStyle={{ fontSize: 12 }} />
              </RadarChart>
            </ResponsiveContainer>
          </ChartCard>

          <ChartCard title="Why answers go wrong" sub="Failure taxonomy per mode, all models (answer counts)">
            <ResponsiveContainer width="100%" height={260}>
              <BarChart data={failures} margin={{ left: -12, right: 4 }}>
                <Grid /><XAxis dataKey="mode" {...axis} /><YAxis {...axis} allowDecimals={false} />
                <Tooltip {...tip} /><Legend iconType="circle" wrapperStyle={{ fontSize: 11 }} formatter={label} />
                {failKeys.map((k) => <Bar key={k} dataKey={k} stackId="f" fill={FAIL_COLOR[k]} name={k} />)}
              </BarChart>
            </ResponsiveContainer>
          </ChartCard>

          <ChartCard title="Answer latency" sub="Mean seconds per answer, all models" delay={80}>
            <ResponsiveContainer width="100%" height={260}>
              <BarChart data={latencyCo} layout="vertical" margin={{ left: 24, right: 16 }}>
                <CartesianGrid strokeDasharray="3 6" stroke="rgba(0,0,0,.07)" horizontal={false} />
                <XAxis type="number" {...axis} unit="s" /><YAxis type="category" dataKey="mode" {...axis} width={90} />
                <Tooltip {...tip} formatter={(v) => `${v}s`} />
                <Bar dataKey="seconds" radius={[0, 8, 8, 0]}>{latencyCo.map((d) => <Cell key={d.mode} fill="#0a84ff" />)}</Bar>
              </BarChart>
            </ResponsiveContainer>
          </ChartCard>
        </div>
        <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-3">
          <ChartCard title="Made-up claims, per model" sub="Share of answer sentences the retrieved evidence does not support (code + history). Lower is better.">
            <ResponsiveContainer width="100%" height={240}>
              <BarChart data={claims} margin={{ left: -12, right: 4 }}>
                <Grid /><XAxis dataKey="model" {...axis} /><YAxis {...axis} unit="%" />
                <Tooltip {...tip} formatter={(v) => `${v}%`} />
                <Bar dataKey="value" radius={[8, 8, 0, 0]} label={{ position: "top", fontSize: 11, formatter: (v) => `${v}%` }}>{claims.map((d) => <Cell key={d.key} fill={MODEL_COLOR[d.key]} />)}</Bar>
              </BarChart>
            </ResponsiveContainer>
          </ChartCard>
          <ChartCard title="Seconds per answer, per model" sub="Median time for one code + history answer. DeepSeek is an API call; the others run on a 6 GB laptop GPU." delay={80}>
            <ResponsiveContainer width="100%" height={240}>
              <BarChart data={secs} margin={{ left: -12, right: 4 }}>
                <Grid /><XAxis dataKey="model" {...axis} /><YAxis {...axis} unit="s" />
                <Tooltip {...tip} formatter={(v) => `${v}s`} />
                <Bar dataKey="value" radius={[8, 8, 0, 0]} label={{ position: "top", fontSize: 11, formatter: (v) => `${v}s` }}>{secs.map((d) => <Cell key={d.key} fill={MODEL_COLOR[d.key]} />)}</Bar>
              </BarChart>
            </ResponsiveContainer>
          </ChartCard>
          <ChartCard title="What happened to each answer" sub="Outcome of every code + history answer, per model (answer counts)" delay={140}>
            <ResponsiveContainer width="100%" height={240}>
              <BarChart data={outcomes} margin={{ left: -12, right: 4 }}>
                <Grid /><XAxis dataKey="model" {...axis} /><YAxis {...axis} allowDecimals={false} />
                <Tooltip {...tip} /><Legend iconType="circle" wrapperStyle={{ fontSize: 10 }} formatter={label} />
                {failKeys.map((k) => <Bar key={k} dataKey={k} stackId="o" fill={FAIL_COLOR[k]} name={k} />)}
              </BarChart>
            </ResponsiveContainer>
          </ChartCard>
        </div>
        <p className="mt-3 max-w-4xl text-xs muted">{view.note}</p>
      </section>

      {/* ------------------------------------------------ ChangeGuard */}
      <section>
        <SectionHead eyebrow="ChangeGuard (endsem)" title="Which model, which retrieval?">
          <span className="chip !font-sans">{ENDSEM.questions} graded questions</span>
          <span className="chip !font-sans">8 categories</span>
        </SectionHead>

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
          <ChartCard title="Correctness by category" sub="Hand-graded against gold answers, 0 to 1" className="lg:col-span-2">
            <ResponsiveContainer width="100%" height={310}>
              <BarChart data={esByCat} margin={{ left: -12, right: 4, bottom: 28 }}>
                <Grid /><XAxis dataKey="category" {...axis} interval={0} angle={-22} textAnchor="end" height={60} /><YAxis {...axis} domain={[0, 1]} tickFormatter={pct} />
                <Tooltip {...tip} formatter={(v) => pct(v)} /><Legend iconType="circle" wrapperStyle={{ fontSize: 12 }} />
                {esModels.map((k) => <Bar key={k} dataKey={k} fill={MODEL_COLOR[k]} radius={[5, 5, 0, 0]} />)}
              </BarChart>
            </ResponsiveContainer>
          </ChartCard>

          <ChartCard title="Latency and output size" sub="Mean seconds per answer (local models: 6 GB GPU, 7B partly on CPU; DeepSeek: API)" delay={80}>
            <ResponsiveContainer width="100%" height={310}>
              <BarChart data={esLatency} margin={{ left: -12, right: 4 }}>
                <Grid /><XAxis dataKey="model" {...axis} /><YAxis {...axis} unit="s" />
                <Tooltip {...tip} formatter={(v, n) => (n === "seconds" ? `${v}s` : `${v} tokens`)} />
                <Bar dataKey="seconds" radius={[8, 8, 0, 0]}>
                  {esLatency.map((d) => <Cell key={d.model} fill={MODEL_COLOR[d.key ?? d.model]} />)}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </ChartCard>

          <ChartCard title="Review quality, all four models, one scoring rule" sub="Automatic key-fact score (share of the reference answer's names, files and numbers the answer contains). DeepSeek has no hand-grades, so this is the only fair four-way comparison." className="lg:col-span-3">
            <ResponsiveContainer width="100%" height={310}>
              <BarChart data={kfData} margin={{ left: -12, right: 4, bottom: 28 }}>
                <Grid /><XAxis dataKey="category" {...axis} interval={0} angle={-22} textAnchor="end" height={60} /><YAxis {...axis} domain={[0, 1]} tickFormatter={pct} />
                <Tooltip {...tip} formatter={(v) => pct(v)} /><Legend iconType="circle" wrapperStyle={{ fontSize: 12 }} />
                {kfModels.map((k) => <Bar key={k} dataKey={k} name={nm(k)} fill={MODEL_COLOR[k]} radius={[5, 5, 0, 0]} />)}
              </BarChart>
            </ResponsiveContainer>
            <p className="mt-2 text-xs muted">Overall: {kfModels.map((k) => `${nm(k)} ${DS.changeguard.keyfacts[k].overall.toFixed(2)}`).join(" · ")}. The score is lenient (it overstates absolute quality) but ranks models consistently. Code generation and refactoring are scored by the same rule here, so they differ from the pytest results below.</p>
          </ChartCard>

          <ChartCard title="Retrieval precision@5 by category" sub="Share of expected source files found in the top 5 chunks" className="lg:col-span-2">
            <ResponsiveContainer width="100%" height={260}>
              <BarChart data={precision} margin={{ left: -12, right: 4, bottom: 28 }}>
                <Grid /><XAxis dataKey="category" {...axis} interval={0} angle={-22} textAnchor="end" height={60} /><YAxis {...axis} domain={[0, 1]} tickFormatter={pct} />
                <Tooltip {...tip} formatter={(v) => pct(v)} />
                <Bar dataKey="precision" fill="#0a84ff" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </ChartCard>

          <div className="grid min-w-0 gap-4">
            <ChartCard title="Chunking strategy" sub="Precision@5 and context chars per query" delay={80}>
              <ResponsiveContainer width="100%" height={110}>
                <BarChart data={ENDSEM.chunking} layout="vertical" margin={{ left: 20, right: 48 }}>
                  <XAxis type="number" hide domain={[0, 1]} /><YAxis type="category" dataKey="strategy" {...axis} width={70} />
                  <Tooltip {...tip} formatter={(v, n, p) => [`${pct(v)} · ${p.payload.context} chars`, "precision@5"]} />
                  <Bar dataKey="precision" fill="#5e5ce6" radius={[0, 8, 8, 0]} label={{ position: "right", fontSize: 11, formatter: pct }} />
                </BarChart>
              </ResponsiveContainer>
            </ChartCard>
            <ChartCard title="Retrieval method" sub="Precision@5, vector vs metadata-filtered" delay={140}>
              <ResponsiveContainer width="100%" height={110}>
                <BarChart data={ENDSEM.retrieval} layout="vertical" margin={{ left: 40, right: 48 }}>
                  <XAxis type="number" hide domain={[0, 1]} /><YAxis type="category" dataKey="method" {...axis} width={100} />
                  <Tooltip {...tip} formatter={(v) => pct(v)} />
                  <Bar dataKey="precision" fill="#30b455" radius={[0, 8, 8, 0]} label={{ position: "right", fontSize: 11, formatter: pct }} />
                </BarChart>
              </ResponsiveContainer>
            </ChartCard>
          </div>
        </div>
        <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-3">
          <ChartCard title="Code generation: from reply to passing test" sub="4 tasks per model, each step is a subset of the one before. Under the original harness every model passed 0 of 4." className="lg:col-span-2">
            <ResponsiveContainer width="100%" height={300}>
              <BarChart data={funnel} margin={{ left: -12, right: 4, bottom: 28 }}>
                <Grid /><XAxis dataKey="stage" {...axis} interval={0} angle={-14} textAnchor="end" height={70} /><YAxis {...axis} allowDecimals={false} domain={[0, 4]} />
                <Tooltip {...tip} formatter={(v) => `${v} of 4`} /><Legend iconType="circle" wrapperStyle={{ fontSize: 12 }} />
                {esModels.map((k) => <Bar key={k} dataKey={k} fill={MODEL_COLOR[k]} radius={[5, 5, 0, 0]} />)}
                <Bar dataKey="DeepSeek, original prompt" fill="#99e0d6" radius={[5, 5, 0, 0]} />
                <Bar dataKey="DeepSeek, code in prompt" fill={MODEL_COLOR[DSK]} radius={[5, 5, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </ChartCard>
          <ChartCard title="What this shows" sub="Test-pass rate, measured by really running pytest" delay={80}>
            <ul className="space-y-2.5 text-[0.8125rem] leading-relaxed muted">
              <li><b className="text-[color:var(--text)]">DeepSeek: 0 of 4 on the original prompt, 3 of 4 once the code is in the prompt.</b> The evaluation harness never showed any model the code for these four questions, so the first 0 was our harness, not the model. Only DeepSeek was re-run with the fix; the local models were not.</li>
              <li><b className="text-[color:var(--text)]">The original 0 of 12 was partly a measurement artifact.</b> The harness saved each raw reply as a .py file, and replies mix code with prose, so most failed at collection with a SyntaxError.</li>
              <li><b className="text-[color:var(--text)]">With code extracted,</b> codellama gets 1 test to pass, and llama2's tests now run but fail their assertions. starcoder2 mostly returned no usable code.</li>
              <li><b className="text-[color:var(--text)]">That 1 pass is not a real pass.</b> The test calls authenticate() with a string and accepts any exception; it passes because a string has no .headers, not because the token was rejected. Meaningful passes: 0 of 12.</li>
              <li><b className="text-[color:var(--text)]">Why the other 8 replies that ran still failed:</b> 3 used names they never imported (pytest, patch), 3 depended on an <code className="chip">app</code> fixture that does not exist, and 2 imported modules that do not exist (app, routes). The other 3 had no usable code or invalid syntax.</li>
            </ul>
          </ChartCard>
        </div>
        <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-3">
          <ChartCard title="Hallucination: references that do not exist" sub="Files, line ranges and functions cited by an answer, checked against the real demo repo (percent). DeepSeek: 0 of 167 references.">
            <ResponsiveContainer width="100%" height={260}>
              <BarChart data={halluc} margin={{ left: -12, right: 4 }}>
                <Grid /><XAxis dataKey="model" {...axis} /><YAxis {...axis} unit="%" domain={[0, 40]} />
                <Tooltip {...tip} formatter={(v) => `${v}%`} /><Legend iconType="circle" wrapperStyle={{ fontSize: 11 }} />
                <Bar dataKey="Answers with a fabricated reference" fill="#ff9f0a" radius={[5, 5, 0, 0]} />
                <Bar dataKey="References that were fabricated" fill="#ff453a" radius={[5, 5, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
            <p className="mt-2 text-xs muted">A lower bound: it cannot catch a wrong claim that uses real names. Applies to the 6 explanation-style categories; code generation is judged by running the tests, and refactoring proposes new names on purpose. llama2's 8 line citations were also checked: 6 land on a real function, the other 2 are in doc files.</p>
          </ChartCard>
          <ChartCard title="Speed and resource use" sub="All 27 questions per model (RTX 3060 6 GB; 7B models partly on CPU)" className="lg:col-span-2" delay={80}>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead><tr><th className="th">Model</th><th className="th">Mean (s)</th><th className="th">Median (s)</th><th className="th">p95 (s)</th><th className="th">Tokens / answer</th><th className="th">Tokens / s</th><th className="th">CPU %</th><th className="th">Memory (GiB)</th></tr></thead>
                <tbody>
                  <tr className="border-t" style={{ borderColor: "var(--line)", background: "rgba(20,184,166,.08)" }}>
                    <td className="td font-medium">DeepSeek (API)</td><td className="td tabular-nums">{dsPerf.latency_mean_s}</td><td className="td tabular-nums">{dsPerf.latency_median_s}</td><td className="td tabular-nums">{dsPerf.latency_p95_s}</td><td className="td tabular-nums">{dsPerf.tokens_mean}</td><td className="td tabular-nums">{dsPerf.tokens_per_s}</td><td className="td muted">n/a, runs on their servers</td><td className="td muted">n/a</td>
                  </tr>
                  {esModels.map((m) => { const q = CG_METRICS.performance[m]; return (
                    <tr key={m} className="border-t" style={{ borderColor: "var(--line)" }}>
                      <td className="td font-medium">{m}</td><td className="td tabular-nums">{q.latency_mean_s}</td><td className="td tabular-nums">{q.latency_median_s}</td><td className="td tabular-nums">{q.latency_p95_s}</td><td className="td tabular-nums">{q.tokens_mean}</td><td className="td tabular-nums">{q.tokens_per_s}</td><td className="td tabular-nums">{q.cpu_pct_mean}</td><td className="td tabular-nums">{q.mem_gib_mean}</td>
                    </tr>); })}
                </tbody>
              </table>
            </div>
            <p className="mt-3 text-xs muted">Tokens are the harness's approximation. CPU and memory are the Docker snapshot taken after each generation, so they describe the container, not one model in isolation. 7B models do not fit in 6 GB of video memory, so llama2 ran roughly 31% on CPU while starcoder2 ran fully on the GPU, which explains much of its speed. starcoder2 is fastest (about 15 tokens/s) but writes the longest answers and fabricates the most.</p>
          </ChartCard>
        </div>
        <p className="mt-3 text-xs muted">Demo repo auth module only; chunking and retrieval use 5 ground-truth questions, so treat differences as indicative.</p>
      </section>
    </div>
  );
}
