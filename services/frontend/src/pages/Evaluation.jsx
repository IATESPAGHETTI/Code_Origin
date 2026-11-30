import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { AnimatePresence, motion } from "framer-motion";
import { X, ArrowUpRight } from "lucide-react";
import { Reveal } from "../components/motion.jsx";
import { EVAL, MODES } from "../data/evalSnapshot.js";
import { HELDOUT } from "../data/heldoutSnapshot.js";
import { ENDSEM } from "../data/endsemSnapshot.js";
import { SHOTS, SCRAPED, ALERTS, READ, DS_NUMBERS } from "../data/monitoring.js";
import { DS } from "../data/deepseekSnapshot.js";
import { CODEGEN } from "../data/codegenRescore.js";
import { CG_METRICS } from "../data/changeguardMetrics.js";

const MODELS = Object.keys(EVAL.models);
const pct = (v) => `${Math.round(v * 100)}%`;
const GROUPS = ["Live service", "Evaluation", "Quality and cost", "DeepSeek (same dataset, run #10)"];
const DSK = "deepseek-flash";
const KF_MODELS = ["llama2", "codellama:7b", "starcoder2:3b", DSK];
const nm = (k) => (k === DSK ? "DeepSeek (API)" : k);
const esPct = (h) => `${Math.round(h.answer_rate * 100)}%`;

function Section({ eyebrow, title, children, sub }) {
  return (
    <section>
      <Reveal>
        <p className="eyebrow">{eyebrow}</p>
        <h2 className="mt-1 text-2xl font-semibold sm:text-3xl">{title}</h2>
        {sub && <p className="mt-2 max-w-3xl text-sm muted">{sub}</p>}
      </Reveal>
      <div className="mt-5">{children}</div>
    </section>
  );
}

function Lightbox({ shot, onClose }) {
  useEffect(() => {
    const onKey = (e) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <motion.div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose} role="dialog" aria-modal="true" aria-label={shot.title}>
      <button className="btn-ghost absolute right-4 top-4 !px-3 !py-2" onClick={onClose} aria-label="Close"><X size={16} /></button>
      <div className="max-h-full max-w-[96vw] overflow-auto" onClick={(e) => e.stopPropagation()}>
        <img src={shot.src} alt={shot.title} width={shot.w} height={shot.h} className="mx-auto max-h-[88vh] w-auto rounded-2xl shadow-2xl" />
        <p className="mx-auto mt-3 max-w-3xl text-center text-sm text-white/85">{shot.caption}</p>
      </div>
    </motion.div>
  );
}

export default function Evaluation() {
  const [open, setOpen] = useState(null);
  const llama = HELDOUT.models.llama2;

  return (
    <div className="mx-auto max-w-[1300px] space-y-14 pb-12">
      <header className="pt-2">
        <h1 className="rise gradient-text text-4xl font-semibold leading-tight sm:text-5xl">Evaluation</h1>
        <p className="rise mt-2 max-w-3xl text-base muted" style={{ "--d": "100ms" }}>
          How both projects were measured, the real Prometheus and Grafana views of those runs, and what the numbers do and do not show.
        </p>
      </header>

      {/* ---------------------------------------------------------- headline numbers */}
      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
        {[
          [`+${llama.diff.toFixed(2)}`, "llama2 history gain on a real repository (held-out run)", "var(--accent)"],
          [`+${DS.heldout[DSK].diff.toFixed(2)}`, "DeepSeek history gain, same repository and questions (API model)", "#0d9488"],
          [HELDOUT.answers + EVAL.answers, "answers scored across the local runs", null],
          [ENDSEM.questions, "ChangeGuard questions, hand-graded", null],
          ["10", "guardrails enforced in code", null],
        ].map(([v, c, tone], i) => (
          <Reveal key={c} delay={i * 60}>
            <div className="panel lift !p-5 text-center">
              <div className="text-4xl font-semibold tabular-nums" style={{ color: tone ?? "var(--text)" }}>{v}</div>
              <div className="mt-1.5 text-xs muted">{c}</div>
            </div>
          </Reveal>
        ))}
      </section>

      {/* ----------------------------------------------------------------- method */}
      <Section eyebrow="Method" title="A decision rule fixed before the runs"
        sub="CodeOrigin compares four modes with the same prompt shape and the same context budget, at temperature 0 with a fixed seed.">
        <div className="grid grid-cols-1 gap-4 md:grid-cols-4">
          {MODES.map((m, i) => (
            <Reveal key={m.key} delay={i * 60}>
              <div className="panel h-full !p-5">
                <div className="text-base font-semibold">{m.label}</div>
                <div className="mt-1 text-sm muted">
                  {{ no_context: "The model sees only the question.", code_only: "Question plus retrieved current code and docs.", code_history: "Plus commits, diffs, issues and PRs, cross-linked.", oracle: "Gold evidence with no retrieval: separates retrieval failure from model failure." }[m.key]}
                </div>
              </div>
            </Reveal>
          ))}
        </div>
        <Reveal delay={80}>
          <div className="panel mt-4 !p-5 text-[0.95rem] leading-relaxed">
            <b>Pre-registered rule.</b> History is useful only if code + history beats code only on the history categories by at least <b>0.10</b> correctness, the 95% bootstrap CI excludes 0, and the control category (current state) loses no more than <b>0.05</b>. Paired sign-flip permutation test and Cohen's d_z per category, never a single blended score. Every wrong answer gets a failure label (retrieval miss, model ignored evidence, hallucinated, over- or under-refused).
          </div>
        </Reveal>
      </Section>

      {/* ------------------------------------------------------------------ grafana */}
      <Section eyebrow="Prometheus and Grafana" title="The same runs, as the monitoring stack sees them"
        sub="Real captures from CodeOrigin's Grafana dashboard. Click an image to enlarge. Every panel has a plain-English guide underneath. The first groups are the three local models on the held-out run #8 (pallets/itsdangerous); the last group is DeepSeek on the same dataset (run #10). Axes differ between a local panel and its DeepSeek twin, so compare the numbers, not the bar heights.">
        <Reveal>
          <div className="panel mb-6 !p-5 text-sm leading-relaxed">
            <b>How to read any of these panels.</b> Grafana draws what Prometheus recorded. For the evaluation panels, each bar is one <b>model</b> in one <b>mode</b>: <i>no context</i> (the model only sees the question), <i>code only</i> (plus the current source), <i>code + history</i> (plus commits, issues and PRs) and <i>oracle</i> (the right evidence handed over: the ceiling). The label above each bar is its value, and the legend at the bottom says which colour is which model and mode. We care about two things: does the code + history bar beat the code only bar, and is it low on the bad things (hallucination, failures).
          </div>
        </Reveal>
        {GROUPS.map((g) => (
          <div key={g} className="mb-8">
            <h3 className="mb-3 text-sm font-semibold uppercase tracking-[0.08em] muted">{g}</h3>
            <div className={`grid grid-cols-1 gap-4 ${SHOTS.filter((s) => s.group === g).length > 1 ? "md:grid-cols-2" : ""}`}>
              {SHOTS.filter((s) => s.group === g).map((s, i) => (
                <Reveal key={s.id} delay={i * 70} className="min-w-0">
                  <button type="button" onClick={() => setOpen(s)} className="panel lift group block h-full w-full !p-3 text-left" aria-label={`Enlarge: ${s.title}`}>
                    <img src={s.src} alt={s.title} width={s.w} height={s.h} loading="lazy" className="w-full rounded-xl" />
                    <div className="px-2 pb-2 pt-3">
                      <div className="flex items-center justify-between gap-2 text-sm font-semibold">{s.title}<ArrowUpRight size={15} className="muted transition group-hover:text-[color:var(--text)]" /></div>
                      <p className="mt-1 text-[0.8125rem] leading-relaxed muted">{s.caption}</p>
                      {READ[s.id] && <p className="mt-2 rounded-lg px-3 py-2 text-[0.8125rem] leading-relaxed" style={{ background: "var(--accent-soft)" }}><b>How to read it.</b> {READ[s.id]}</p>}
                    </div>
                  </button>
                </Reveal>
              ))}
            </div>
          </div>
        ))}

        <Reveal>
          <div className="panel mb-8 !p-5">
            <div className="text-sm font-semibold">DeepSeek, for the panels that were not captured</div>
            <p className="mb-3 text-xs muted">Same run (#10), numbers from its report.</p>
            <table className="w-full text-sm"><tbody>
              {DS_NUMBERS.map(([k, v]) => <tr key={k} className="border-t align-top" style={{ borderColor: "var(--line)" }}><td className="td font-medium">{k}</td><td className="td muted">{v}</td></tr>)}
            </tbody></table>
          </div>
        </Reveal>

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <Reveal>
            <div className="panel h-full">
              <div className="text-sm font-semibold">What Prometheus scrapes</div>
              <p className="mb-3 text-xs muted">Targets: the gateway every 15 s, the eval service every 30 s.</p>
              <table className="w-full text-sm">
                <tbody>
                  {SCRAPED.map(([m, d]) => (
                    <tr key={m} className="border-t" style={{ borderColor: "var(--line)" }}>
                      <td className="py-2 pr-3 align-top"><code className="chip">{m}</code></td>
                      <td className="py-2 muted">{d}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Reveal>
          <Reveal delay={80}>
            <div className="panel h-full">
              <div className="text-sm font-semibold">Alert rules</div>
              <p className="mb-3 text-xs muted">Defined in monitoring/alerts.yml.</p>
              <ul className="space-y-3">
                {ALERTS.map(([n, sev, d]) => (
                  <li key={n} className="flex items-start gap-3 text-sm">
                    <span className="mt-0.5 rounded-full px-2.5 py-0.5 text-xs font-medium" style={sev === "critical" ? { background: "rgba(255,69,58,.14)", color: "#c0281f" } : { background: "rgba(255,159,10,.16)", color: "#9a5b00" }}>{sev}</span>
                    <span><b>{n}</b><span className="muted">: {d}</span></span>
                  </li>
                ))}
              </ul>
              <div className="mt-5 text-xs muted">Logs from every container are shipped to Loki and shown in the same dashboard.</div>
            </div>
          </Reveal>
        </div>
      </Section>

      {/* ------------------------------------------------------------- both projects */}
      <Section eyebrow="Results" title="Where to see the numbers">
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <Reveal>
            <div className="panel h-full">
              <div className="text-sm font-semibold">CodeOrigin: history effect (code + history minus code only)</div>
              <table className="mt-3 w-full text-sm">
                <thead><tr><th className="th !px-0">Model</th><th className="th">Real repo, held-out</th><th className="th">Demo repo, dev</th></tr></thead>
                <tbody>
                  {MODELS.map((k) => {
                    const h = HELDOUT.models[k]; const d = EVAL.models[k];
                    return (
                      <tr key={k} className="border-t" style={{ borderColor: "var(--line)" }}>
                        <td className="py-2 pr-2 font-medium">{k}</td>
                        <td className="td">{h.diff >= 0 ? "+" : ""}{h.diff.toFixed(2)} [{h.ci[0].toFixed(2)}, {h.ci[1].toFixed(2)}]<div className="text-xs muted">{h.verdict}</div></td>
                        <td className="td">+{d.diff.toFixed(2)} [{d.ci[0].toFixed(2)}, {d.ci[1].toFixed(2)}]<div className="text-xs muted">{d.verdict}</div></td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              <p className="mt-3 text-xs muted">The real-repository run is the one to quote: llama2 and codellama both pass the pre-registered rule. Excluding the two items an independent review found weak (it06, it35): llama2 +0.33 [+0.09, +0.57], codellama +0.27 [+0.04, +0.51], same conclusion. The demo-repo effect is larger because its history was authored with the questions.</p>
            </div>
          </Reveal>
          <Reveal delay={80}>
            <div className="panel h-full">
              <div className="text-sm font-semibold">ChangeGuard</div>
              <ul className="mt-3 space-y-2 text-sm">
                {Object.keys(ENDSEM.latency).map((k) => (
                  <li key={k} className="flex items-center justify-between gap-3"><span className="font-medium">{k}</span><span className="muted">{ENDSEM.latency[k]} s per answer (6 GB GPU, 7B models partly on CPU)</span></li>
                ))}
              </ul>
              <p className="mt-3 text-xs muted">{ENDSEM.questions} questions in 8 categories, hand-graded; chunking and retrieval comparisons use 5 questions.</p>
            </div>
          </Reveal>
        </div>
        <div className="mt-5 flex flex-wrap gap-3">
          <Link to="/analytics" className="btn-primary !px-5 !py-2.5">Open all charts</Link>
          <Link to="/slides#7" className="btn-ghost !px-5 !py-2.5">See it in the slides</Link>
        </div>
      </Section>

      {/* ------------------------------------------------------------ rubric coverage */}
      <Section eyebrow="Marking criteria" title="Which metric is measured where, and what is missing"
        sub="Every row says how the metric was obtained, so you can tell measured from judged from not done.">
        <Reveal>
          <div className="panel overflow-x-auto !p-0">
            <table className="w-full text-sm">
              <thead><tr><th className="th">Metric</th><th className="th">ChangeGuard (27 questions, 3 models)</th><th className="th">CodeOrigin (history questions)</th></tr></thead>
              <tbody>
                {[
                  ["Correctness", "Hand-graded 0 to 1 against gold answers, per category", "Automatic key-fact scoring, 255 answers; agrees with an LLM judge at kappa 0.75 and with a hand check on 18 of 18"],
                  ["Relevance", "Hand-graded High / Moderate / Low (3 levels only)", "Not scored separately. A stated gap"],
                  ["Hallucination rate", `Fabricated references: ${esPct(CG_METRICS.hallucination["llama2"])} / ${esPct(CG_METRICS.hallucination["codellama:7b"])} / ${esPct(CG_METRICS.hallucination["starcoder2:3b"])} of answers (llama2 / codellama / starcoder2). A lower bound, checked against the real repo`, "Unsupported-claim ratio: llama2 31.2%, codellama 21.9%, starcoder2 59.4% (code + history)"],
                  ["Retrieval quality", "Precision@5 per category; chunking and retrieval comparisons (5 questions)", "Evidence recall and precision by mode"],
                  ["Code test-pass rate", "Measured by running pytest: 0 of 12 meaningful passes (see below)", "Not applicable"],
                  ["Response latency", "Mean, median and p95 per model", "Mean per model and mode, plus p95 per route in Grafana"],
                  ["Tokens and resources", "Tokens, tokens per second, container CPU and memory", "Tokens in and out per mode"],
                ].map(([m, a, b]) => (
                  <tr key={m} className="border-t align-top" style={{ borderColor: "var(--line)" }}><td className="td font-medium">{m}</td><td className="td muted">{a}</td><td className="td muted">{b}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
        </Reveal>
        <Reveal delay={60}>
          <div className="panel mt-4 overflow-x-auto !p-5">
            <div className="text-sm font-semibold">ChangeGuard, all four models on one rule (automatic key-fact score)</div>
            <p className="mb-3 text-xs muted">DeepSeek has no hand-grades, so this is the only like-for-like comparison with it. The same 27 questions, the same scoring rule for every model.</p>
            <table className="w-full text-sm">
              <thead><tr><th className="th">Task</th>{KF_MODELS.map((m) => <th key={m} className="th">{nm(m)}</th>)}</tr></thead>
              <tbody>
                {Object.keys(DS.changeguard.keyfacts[DSK].category).map((c) => {
                  const vals = KF_MODELS.map((m) => DS.changeguard.keyfacts[m].category[c]);
                  const best = Math.max(...vals);
                  return (
                    <tr key={c} className="border-t" style={{ borderColor: "var(--line)" }}>
                      <td className="td font-medium">{c.replace(/_/g, " ")}</td>
                      {vals.map((v, i) => <td key={i} className="td tabular-nums" style={v === best ? { fontWeight: 700, color: "#0d9488" } : undefined}>{v.toFixed(2)}</td>)}
                    </tr>
                  );
                })}
                <tr className="border-t" style={{ borderColor: "var(--line)" }}>
                  <td className="td font-semibold">overall</td>{KF_MODELS.map((m) => <td key={m} className="td font-semibold tabular-nums">{DS.changeguard.keyfacts[m].overall.toFixed(2)}</td>)}
                </tr>
                <tr className="border-t" style={{ borderColor: "var(--line)" }}>
                  <td className="td font-medium">seconds per answer</td>{KF_MODELS.map((m) => <td key={m} className="td tabular-nums">{DS.changeguard.keyfacts[m].latency_mean_s}</td>)}
                </tr>
              </tbody>
            </table>
            <p className="mt-3 text-xs muted">Bold teal is the best in the row. The score is lenient and overstates absolute quality, but it ranks models consistently. DeepSeek: 0 fabricated references out of 167.</p>
          </div>
        </Reveal>
        <Reveal delay={80}>
          <div className="panel mt-4 !p-5">
            <div className="text-sm font-semibold">Best model per task (ChangeGuard, hand-graded correctness)</div>
            <ul className="mt-3 grid grid-cols-1 gap-x-8 gap-y-1.5 text-sm sm:grid-cols-2">
              {[["Explanation", "codellama (tie with llama2 at 0.67; no invented citations)"], ["Code retrieval", "codellama (0.75 vs 0.70)"], ["Dependency understanding", "codellama (0.45 vs 0.20)"], ["Bug analysis", "llama2 (0.67 vs 0.55)"], ["Code generation", "no model passed a meaningful test"], ["Refactoring", "codellama (0.32 vs 0.17)"], ["RAG / documentation", "llama2 (0.78 vs 0.62)"]].map(([t, w]) => (
                <li key={t} className="flex justify-between gap-3"><span className="font-medium">{t}</span><span className="muted text-right">{w}</span></li>
              ))}
            </ul>
            <p className="mt-3 text-xs muted">starcoder2:3b is last in every category. Categories have 3 to 5 questions each, so treat differences as indicative.</p>
          </div>
        </Reveal>
        <Reveal delay={120}>
          <div className="panel mt-4 !p-5">
            <div className="text-sm font-semibold">Best model per task (CodeOrigin, held-out real repository, correctness in the RAG mode)</div>
            <ul className="mt-3 grid grid-cols-1 gap-x-8 gap-y-1.5 text-sm sm:grid-cols-2">
              {[["Explanation (design rationale)", "llama2 0.75, codellama 0.70: a tie"], ["Bug analysis", "llama2 0.69, codellama 0.61: a tie"], ["Dependency understanding (issue to PR links)", "llama2 and codellama 1.00: a tie"], ["Code retrieval (current code)", "codellama 1.00 vs llama2 0.75 (4 questions)"], ["RAG, whole pipeline (28 answerable)", "llama2 0.77, codellama 0.74: a tie"], ["Code generation and refactoring", "not evaluated here; see ChangeGuard above"]].map(([t, w]) => (
                <li key={t} className="flex justify-between gap-3"><span className="font-medium">{t}</span><span className="muted text-right">{w}</span></li>
              ))}
            </ul>
            <p className="mt-3 text-xs muted">starcoder2:3b is far behind on every task it was measured on. A gap under 0.10 is called a tie. The practical difference between the two 7B models is cost: llama2 is faster at the median (8.3 s vs 16.1 s), codellama hallucinated less (22% vs 31%).</p>
          </div>
        </Reveal>
      </Section>

      {/* ------------------------------------------------------------- code generation */}
      <Section eyebrow="Code generation" title="Test-pass rate: what 0% really meant"
        sub="ChangeGuard asks each model to write a pytest test, and the harness really runs it. The first run saved the raw reply as a Python file and got 0 of 12 passing. Re-scoring the same 12 stored replies after extracting the code (no model run) gives a more honest picture. DeepSeek got the same 4 tasks twice: once as the harness sent them, and once with the retrieved code in the prompt, because we found the harness never showed any model the code.">
        <Reveal>
          <div className="panel overflow-x-auto !p-0">
            <table className="w-full text-sm">
              <thead><tr><th className="th">Model</th><th className="th">Passed in the original harness</th><th className="th">Had code</th><th className="th">Code parses</th><th className="th">Tests ran</th><th className="th">All passed</th><th className="th">Passed for the right reason</th></tr></thead>
              <tbody>
                {[...Object.entries(CODEGEN.models), ["DeepSeek (original prompt)", DS.changeguard.codegen_original_prompt], ["DeepSeek (code shown in the prompt)", DS.changeguard.codegen_code_in_prompt]].map(([m, s]) => (
                  <tr key={m} className="border-t" style={{ borderColor: "var(--line)" }}>
                    <td className="td font-medium">{m}</td><td className="td">{s.raw_pass}/{CODEGEN.items}</td><td className="td">{s.had_code}/{CODEGEN.items}</td><td className="td">{s.parses}/{CODEGEN.items}</td><td className="td">{s.collected}/{CODEGEN.items}</td><td className="td">{s.all_tests_pass}/{CODEGEN.items}</td><td className="td font-semibold">{s.meaningful_pass}/{CODEGEN.items}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-3 max-w-3xl text-sm muted">
            The single nominal pass (codellama) is vacuous: its test calls <code className="chip">authenticate("invalid_token")</code> with a string and accepts any exception, so it passes because a string has no <code className="chip">.headers</code>, not because the token was rejected. Meaningful passes are 0 of 12. Of the 8 other replies that ran and failed, 3 used names they never imported (pytest, patch), 3 relied on an app fixture that does not exist, and 2 imported modules that do not exist (app, routes); the remaining 3 had no usable code or invalid syntax. The lesson for the write-up: the model comparison for code generation is a comparison of failure modes (no code, invalid syntax, invented fixtures, wrong assertions), not of success rates. Script: <code className="chip">eval/rescore_codegen.py</code>.
          </p>
        </Reveal>
      </Section>

      {/* ------------------------------------------------------------------ honesty */}
      <Section eyebrow="Read this before quoting a number" title="Limitations">
        <Reveal>
          <ul className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {[
              "The headline result is one real repository (35 questions, 24 on history), so intervals are wide. The demo repository's results are circular by construction and are a pipeline check.",
              "Automatic key-fact scoring. Human validation is partial: 18 of 18 factual rows were hand-checked, but the 36-row blind sheet for the held-out run is empty (0 of 36 graded), so agreement with people on the technical answers is unmeasured.",
              "Gold answers: an independent review after the freeze found 2 of 35 items weak (logged in the errata file). Excluding them leaves the conclusion unchanged (llama2 +0.33, codellama +0.27, starcoder2 -0.02). No second human reviewer's sheet exists.",
              "Small samples: 13 history questions per model, 27 ChangeGuard questions, 5 for chunking and retrieval. Confidence intervals are wide.",
              "Mock-LLM runs exist for CI only and are never evidence about the hypothesis.",
              "The Grafana captures are stored images of run #8 (recaptured 2026-10-25) and DeepSeek run #10; they are not regenerated live by this page. Three DeepSeek panels (retrieval, tokens, unsupported ratio) were not captured, so their numbers are given in a table.",
              "DeepSeek was run on both repositories and on ChangeGuard, but only the automatic score exists for it (no hand-grades), and the local models were not re-run on the corrected code-generation prompt.",
              "The refusal gate G2 does not transfer to a real repository: unanswerable but on-topic questions are refused only when the model itself abstains.",
            ].map((t) => (
              <li key={t} className="panel flex items-start gap-3 !p-4 text-sm"><span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-amber-500" /><span className="muted">{t}</span></li>
            ))}
          </ul>
        </Reveal>
      </Section>

      <AnimatePresence>{open && <Lightbox shot={open} onClose={() => setOpen(null)} />}</AnimatePresence>
    </div>
  );
}
