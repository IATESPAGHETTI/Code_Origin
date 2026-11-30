import { useEffect, useState } from "react";
import { api } from "../lib/api.js";
import PageHeader from "../components/PageHeader.jsx";
import ErrorBanner from "../components/ErrorBanner.jsx";
import LoadingState from "../components/LoadingState.jsx";

function ResultTable({ headers, rows }) {
  return (
    <div className="card overflow-hidden">
      <table className="w-full text-sm">
        <thead className="bg-surface2 text-muted text-xs uppercase">
          <tr>{headers.map((h) => <th key={h} className="text-left px-4 py-2.5 font-medium">{h}</th>)}</tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i} className="border-t border-border align-top">
              {r.map((c, j) => <td key={j} className="px-4 py-2.5">{c}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function ExerciseCard({ n, title, status, children }) {
  const styles = {
    done: "bg-low/15 text-low border-low/30",
    partial: "bg-medium/15 text-medium border-medium/30",
    missing: "bg-critical/15 text-critical border-critical/30",
  };
  const labels = { done: "Done", partial: "Partial", missing: "Not started" };
  return (
    <div className="card p-5">
      <div className="flex items-center justify-between mb-2">
        <div className="text-sm font-medium">Exercise {n} — {title}</div>
        <span className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md border text-xs font-medium ${styles[status]}`}>
          <span className="w-1.5 h-1.5 rounded-full bg-current" />
          {labels[status]}
        </span>
      </div>
      <div className="text-xs text-muted leading-relaxed">{children}</div>
    </div>
  );
}

// Static counts from evaluation/dataset.json (27 questions, fixed set reused
// across all three models — Exercise 2's requirement).
const CATEGORY_COUNTS = [
  ["code_explanation", 3],
  ["code_retrieval", 5],
  ["dependency_understanding", 3],
  ["bug_analysis", 3],
  ["rag_documentation", 3],
  ["code_generation", 4],
  ["refactoring", 3],
  ["repo_level_understanding", 3],
];

// Snapshot from evaluation/results.json — the full 27/27 dataset run via
// evaluation/run_eval.py --resume, all 3 models.
const RESULTS_SNAPSHOT = {
  itemsRun: 27,
  itemsTotal: 27,
  meanPrecisionAt5: 0.877,
  meanRetrievalLatency: 0.0798,
  perModel: [
    { model: "llama2", meanLatency: 57.25, medianLatency: 47.31, meanTokens: 220, errors: 1 },
    { model: "codellama:7b", meanLatency: 56.94, medianLatency: 49.87, meanTokens: 192, errors: 1 },
    { model: "starcoder2:3b", meanLatency: 27.80, medianLatency: 20.77, meanTokens: 354, errors: 0 },
  ],
  testPassRate: "0/4 (0%) for every model — see evaluation/CATEGORY_COMPARISON.md §6",
};

// Manually graded from the raw outputs in grading_worksheet.json against
// dataset.json's gold_answer for each question — full writeup with the
// per-question reasoning in evaluation/CATEGORY_COMPARISON.md. All 27/27
// questions, all 8 categories, graded.
const CATEGORY_RESULTS = [
  {
    category: "code_explanation",
    questions: "Q01–Q03",
    rows: [
      ["codellama:7b", "0.67", "High", "Low", "Empty response on Q02; otherwise most precise of the three — correctly traces callers without being asked."],
      ["llama2", "0.67", "High (2/3)", "Low–moderate", "Empty response on Q02; invents specific line-number citations not verifiable from context."],
      ["starcoder2:3b", "0.17", "Low", "High", "Echoed the question back on Q01, dumped raw source with no explanation on Q02, went off-topic on Q03."],
    ],
    winner: "codellama:7b",
  },
  {
    category: "code_retrieval",
    questions: "Q04–Q08",
    rows: [
      ["codellama:7b", "0.75", "High", "Low", "Best overall, but invented a wrong TTL value on Q07 (a question no retrieved chunk could actually answer)."],
      ["llama2", "0.70", "High", "Low–moderate", "Correctly admitted it couldn't find the TTL value on Q07 instead of guessing — the more honest failure mode."],
      ["starcoder2:3b", "0.30", "Low", "High", "Dumped unrelated code on 3 of 5 questions."],
    ],
    winner: "codellama:7b",
  },
  {
    category: "dependency_understanding",
    questions: "Q09–Q11",
    rows: [
      ["codellama:7b", "0.45", "Moderate", "Moderate", "Best of the three, but still invented affected functions on Q11."],
      ["llama2", "0.20", "Low–moderate", "High", "Wrongly claimed middleware.py imports from itself on Q09."],
      ["starcoder2:3b", "0.03", "Low", "High", "Off-topic on all 3."],
    ],
    winner: "codellama:7b",
    note: "All 3 models failed Q11 (\"if this unused constant changed, what breaks?\" — correct answer: nothing) by inventing affected functions instead of recognizing it's dead code.",
  },
  {
    category: "bug_analysis",
    questions: "Q12–Q14",
    rows: [
      ["llama2", "0.67", "High", "Low", "Closely tracked the real root cause (expires_at=None on every seeded token) on 2 of 3."],
      ["codellama:7b", "0.55", "Moderate", "Low–moderate", "Directionally right but less precise than llama2 on the actual mechanism."],
      ["starcoder2:3b", "0.07", "Low", "Extreme", "Q12 output was an unrelated bash script for installing a Python package — lost the thread entirely."],
    ],
    winner: "llama2",
    note: "llama2's only category win — where the answer is reasoning over prose rather than code structure.",
  },
  {
    category: "rag_documentation",
    questions: "Q15–Q17",
    rows: [
      ["llama2", "0.78", "High", "Low", "Closely matched the doc's actual wording on 2 of 3."],
      ["codellama:7b", "0.62", "Moderate–high", "Low–moderate", "Correct core facts, adds unverified reasoning."],
      ["starcoder2:3b", "0.32", "Low", "High", "Scored 0.95 on Q16 by quoting the doc verbatim, then 0 on the other two — no floor, not reliably worse."],
    ],
    winner: "llama2",
  },
  {
    category: "code_generation",
    questions: "Q18–Q21",
    rows: [
      ["codellama:7b", "0.28 (on-topic score)", "Low–moderate", "Moderate", "Test-pass rate: 0/4 — same as the other two."],
      ["llama2", "0.16 (on-topic score)", "Low", "Moderate", "Test-pass rate: 0/4 — invented a completely different test framework/pattern each time."],
      ["starcoder2:3b", "0.04 (on-topic score)", "Low", "High", "Test-pass rate: 0/4 — mostly repeated the prompt back instead of writing code."],
    ],
    winner: "none — see note",
    note: "0% test-pass rate for ALL THREE models, measured by actually running pytest — the real finding here isn't a winner, it's that none of them reused the codebase's real FakeRequest test pattern. A pipeline gap (no example shown), not a model gap.",
  },
  {
    category: "refactoring",
    questions: "Q22–Q24",
    rows: [
      ["codellama:7b", "0.32", "Low–moderate", "Moderate", "Weakest category for every model, but closest to on-topic."],
      ["llama2", "0.17", "Low", "Moderate–high", "Q22 invented a completely different, non-existent auth system (JWT/username-password) for this codebase."],
      ["starcoder2:3b", "0.00", "Low", "High", "No on-topic answer across all 3."],
    ],
    winner: "codellama:7b",
  },
  {
    category: "repo_level_understanding",
    questions: "Q25–Q27",
    rows: [
      ["codellama:7b", "0.32", "Moderate", "Moderate", "Same core answer as llama2 on Q25, both invented nonexistent test/file names on Q26/Q27."],
      ["llama2", "0.27", "Moderate", "Moderate–high", "Q27 invented a completely different codebase in a different language (Java) — extreme hallucination."],
      ["starcoder2:3b", "0.00", "Low", "Extreme", "Off-topic on all 3."],
    ],
    winner: "codellama:7b",
    note: "Bonus 8th category, not one of Kiran's 7 — added because it stress-tests multi-file synthesis.",
  },
];

const REPO_UNDERSTANDING_ROWS = [
  ["Who imports/depends on file X?", "code-analysis-service import graph", "Yes — deterministic"],
  ["What does function X do? (single file)", "RAG retrieval + LLM", "Yes, when the fact is indexed"],
  ["What's affected across 2 files?", "RAG retrieval (multi-file) + LLM synthesis", "Partial — retrieval finds both files; synthesis is model-dependent"],
  ["Which function calls X? (call graph)", "Not supported", "No — only module-level import tracking"],
  ["What's not referenced anywhere? (unused code)", "Not supported", "No — needs absence reasoning no component does"],
];

const MODELS = ["llama2", "codellama:7b", "starcoder2:3b", "gemma:2b"];
const DEFAULT_QUESTION =
  "Context:\n[services/auth/middleware.py 1-40]\nTOKEN_TTL_SECONDS = 3600\n\ndef authenticate(request):\n" +
  "    header = request.headers.get('Authorization')\n    if not header or not header.startswith('Bearer '):\n" +
  "        raise AuthError('missing bearer token')\n    ...\n\nQuestion: What does authenticate() do, and is TOKEN_TTL_SECONDS actually enforced?";

// A few real dataset.json questions with their gold_answer, one per
// category — enough to run the jury live without shipping the full
// 27-question set to the browser. Full set stays in evaluation/dataset.json.
const JURY_CANDIDATE_MODELS = ["llama2", "codellama:7b", "starcoder2:3b"];
const JURY_MODEL = "gemma:2b"; // kept separate from the candidates so it isn't grading its own output
const JURY_QUESTIONS = [
  {
    id: "Q01",
    category: "code_explanation",
    question: "What does the authenticate() function in services/auth/middleware.py do?",
    gold_answer: "It reads the Authorization header, requires a 'Bearer ' prefix, decodes the token via _decode_token, raises AuthError if missing/invalid/expired, otherwise attaches the user to request.context and returns the user.",
  },
  {
    id: "Q06",
    category: "code_retrieval",
    question: "Which route requires the admin role?",
    gold_answer: "delete_account, via the @require_role(\"admin\") decorator.",
  },
  {
    id: "Q09",
    category: "dependency_understanding",
    question: "Which files/modules import services.auth.middleware, and would break if its function signatures changed?",
    gold_answer: "services/api/routes.py imports authenticate, require_role, and AuthError from services.auth.middleware.",
  },
  {
    id: "Q12",
    category: "bug_analysis",
    question: "What could cause authenticate() to silently accept an expired token?",
    gold_answer: "_VALID_TOKENS entries currently all have expires_at=None, so the `if expires_at is not None and expires_at < time.time()` check never fires for any seeded token — expiry is effectively unenforced for these tokens.",
  },
  {
    id: "Q15",
    category: "rag_documentation",
    question: "What does the project documentation say about known gaps in the authentication process?",
    gold_answer: "Any token not in _VALID_TOKENS is just \"invalid\" with no distinction between malformed/expired/revoked, and routes.py does not currently handle token expiry at all.",
  },
];

export default function Week4() {
  const [llmConfig, setLlmConfig] = useState(null);
  const [selectedModels, setSelectedModels] = useState(MODELS);
  const [question, setQuestion] = useState(DEFAULT_QUESTION);
  const [compare, setCompare] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [runOneByOne, setRunOneByOne] = useState(true);
  const [compareStep, setCompareStep] = useState("");

  const [juryQuestion, setJuryQuestion] = useState(JURY_QUESTIONS[0]);
  const [juryRows, setJuryRows] = useState([]);
  const [juryBusy, setJuryBusy] = useState(false);
  const [juryStep, setJuryStep] = useState("");
  const [juryError, setJuryError] = useState(null);

  useEffect(() => {
    api.llmConfig().then(setLlmConfig).catch(() => {});
  }, []);

  function toggleModel(m) {
    setSelectedModels((cur) => (cur.includes(m) ? cur.filter((x) => x !== m) : [...cur, m]));
  }

  async function runCompare() {
    if (!selectedModels.length) return;
    setBusy(true);
    setError(null);
    setCompare(null);
    setCompareStep("");

    if (!runOneByOne) {
      // All selected models sent in a single /compare request — llm-service
      // still calls Ollama sequentially under the hood (one GPU, one model
      // loaded at a time), so this mode just means the UI shows nothing
      // until every model is done, instead of updating as each finishes.
      try {
        setCompare(await api.evalModels("code_qa", question, selectedModels));
      } catch (e) {
        setError(e);
      } finally {
        setBusy(false);
      }
      return;
    }

    // One model at a time, live: each result is requested and rendered
    // individually, so you see the table fill in model by model instead of
    // waiting for the slowest one before anything appears.
    const results = [];
    setCompare({ task: "code_qa", results });
    try {
      for (const model of selectedModels) {
        setCompareStep(`Asking ${model}…`);
        const res = await api.evalModels("code_qa", question, [model]);
        results.push(res.results[0]);
        setCompare({ task: "code_qa", results: [...results] });
      }
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
      setCompareStep("");
    }
  }

  // Runs one candidate model at a time (not in parallel) so each answer can
  // be sent straight to the jury model while the next candidate is still
  // running — this is the "live, one model at a time" jury flow, as opposed
  // to the batch run_eval.py script which is offline and graded by hand.
  async function runJury() {
    setJuryBusy(true);
    setJuryError(null);
    setJuryRows([]);
    try {
      for (const model of JURY_CANDIDATE_MODELS) {
        setJuryStep(`Asking ${model}…`);
        const answerRes = await api.evalModels("code_qa", juryQuestion.question, [model]);
        const candidateOutput = answerRes.results[0];

        if (candidateOutput.error) {
          setJuryRows((rows) => [...rows, {
            model, output: null, error: candidateOutput.error, verdict: null,
          }]);
          continue;
        }

        setJuryStep(`${JURY_MODEL} is grading ${model}'s answer…`);
        const verdict = await api.evalJudge(
          juryQuestion.question,
          juryQuestion.gold_answer,
          candidateOutput.output,
          model,
          JURY_MODEL,
        );
        setJuryRows((rows) => [...rows, {
          model, output: candidateOutput.output, error: null, verdict,
        }]);
      }
    } catch (e) {
      setJuryError(e);
    } finally {
      setJuryBusy(false);
      setJuryStep("");
    }
  }

  return (
    <div>
      <PageHeader
        title="Week 4"
        subtitle="Multi-model evaluation, quantitative analysis, RAG diagnosis, and repo-level understanding — same app, same KB as Week 3."
      />
      <ErrorBanner error={error} />

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-6">
        <ExerciseCard n={1} title="Evaluate 3+ LLM/code models" status="done">
          Same app, prompts, questions and knowledge base run against{" "}
          <span className="mono text-ink">llama2</span>, <span className="mono text-ink">codellama:7b</span> and{" "}
          <span className="mono text-ink">starcoder2:3b</span> via <span className="mono">evaluation/run_eval.py</span>.
          {" "}<span className="mono text-ink">gemma:2b</span> is wired into the live comparison below as a fourth
          model — pull it once with <span className="mono">ollama pull gemma:2b</span> and it also appears
          automatically in the checkbox list once Ollama reports it.
        </ExerciseCard>
        <ExerciseCard n={2} title="20–30 question evaluation dataset" status="done">
          27 fixed questions in <span className="mono text-ink">evaluation/dataset.json</span>, covering explanation,
          retrieval, dependency, bug analysis, generation, refactoring, RAG/docs and repo-level categories — identical
          set used for every model.
        </ExerciseCard>
        <ExerciseCard n={3} title="Quantitative evaluation (quality + performance)" status="done">
          Retrieval precision@5, latency, token count, docker CPU/mem, and (for code-generation items) real
          pytest test-pass rate — all {RESULTS_SNAPSHOT.itemsRun}/{RESULTS_SNAPSHOT.itemsTotal} dataset items
          run across all 3 models, plus the manual correctness/relevance/hallucination pass in{" "}
          <span className="mono text-ink">grading_worksheet.json</span> complete for all 8 categories.
        </ExerciseCard>
        <ExerciseCard n={4} title="Analyse the results (trade-offs)" status="done">
          Category-wise comparison complete for all 8 categories (below) — the actual ask is per-category
          winners, not one blended accuracy number. <span className="mono text-ink">codellama:7b</span> wins
          6/8, <span className="mono text-ink">llama2</span> wins 2/8 where the answer lives in prose rather
          than code structure.
        </ExerciseCard>
        <ExerciseCard n={5} title="Analyse the RAG pipeline" status="done">
          4 real traces in <span className="mono text-ink">evaluation/EXERCISE5_RAG_ANALYSIS.md</span> — question →
          retrieved context → LLM response, including a found indexing bug (module-level constants dropped by the
          structure chunker) and a deliberate hallucination-risk probe.
        </ExerciseCard>
        <ExerciseCard n={6} title="Repo-level code understanding" status="done">
          <span className="mono text-ink">evaluation/EXERCISE6_REPO_UNDERSTANDING.md</span> — tests both the static
          import-graph (code-analysis-service) and RAG multi-file synthesis; documents what neither can do yet
          (call-graph, absence reasoning) ahead of next week's Sourcegraph material.
        </ExerciseCard>
      </div>

      <div className="card p-5 mb-6">
        <div className="text-sm font-medium mb-3">Dataset — 27 questions across 8 categories</div>
        <ResultTable
          headers={["Category", "Questions"]}
          rows={CATEGORY_COUNTS.map(([cat, n]) => [cat, n])}
        />
      </div>

      <div className="card p-5 mb-6">
        <div className="text-sm font-medium mb-1">Results so far (evaluation/results.json)</div>
        <p className="text-xs text-muted mb-3">
          {RESULTS_SNAPSHOT.itemsRun} of {RESULTS_SNAPSHOT.itemsTotal} questions run — mean retrieval precision@5{" "}
          <span className="text-ink">{RESULTS_SNAPSHOT.meanPrecisionAt5}</span>, mean retrieval latency{" "}
          <span className="text-ink">{RESULTS_SNAPSHOT.meanRetrievalLatency}s</span> (shared pipeline, all models).
        </p>
        <ResultTable
          headers={["Model", "Mean latency (s)", "Median latency (s)", "Mean approx tokens", "Errors"]}
          rows={RESULTS_SNAPSHOT.perModel.map((m) => [m.model, m.meanLatency, m.medianLatency, m.meanTokens, m.errors])}
        />
        <p className="text-xs text-critical mt-3">
          Code-generation test-pass rate: {RESULTS_SNAPSHOT.testPassRate}
        </p>
      </div>

      <div className="card p-5 mb-6">
        <div className="text-sm font-medium mb-1">Run it live — compare models right now</div>
        <p className="text-xs text-muted mb-3">
          Calls <span className="mono">llm-service /compare</span> with the same task/input across whichever models
          you select below — real latency and output, not a cached number.
        </p>

        <div className="flex flex-wrap gap-3 mb-3">
          {(llmConfig?.local_models?.length ? llmConfig.local_models : MODELS).map((m) => (
            <label key={m} className="flex items-center gap-1.5 text-xs">
              <input type="checkbox" checked={selectedModels.includes(m)} onChange={() => toggleModel(m)} />
              Ollama / {m}
            </label>
          ))}
        </div>

        <label className="flex items-center gap-1.5 text-xs mb-3">
          <input
            type="checkbox"
            checked={runOneByOne}
            onChange={(e) => setRunOneByOne(e.target.checked)}
            disabled={busy}
          />
          Run models one by one (live) instead of all in a single request — only one model can
          actually run on the GPU at a time regardless, this just shows each result as it lands
          instead of waiting for the slowest model before anything appears.
        </label>

        <textarea
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          rows={4}
          className="w-full text-xs mono p-3 rounded-lg bg-surface2 border border-border mb-3"
        />

        <button
          onClick={runCompare}
          disabled={busy || !selectedModels.length}
          className="px-3 py-1.5 rounded-lg bg-accent hover:bg-accent-strong text-white text-xs font-medium disabled:opacity-50"
        >
          {busy ? "Running…" : "Compare selected models"}
        </button>

        {busy && (
          <LoadingState
            label={runOneByOne ? (compareStep || "Starting…") : "Calling llm-service for all selected models…"}
          />
        )}

        {compare && (
          <div className="mt-4">
            <ResultTable
              headers={["Model", "Latency (s)", "Output length (chars)", "Output"]}
              rows={compare.results.map((r) => [
                r.model,
                r.elapsed_seconds ?? "—",
                r.output_chars,
                <span key="o" className="text-xs whitespace-pre-wrap line-clamp-6">{r.error ? `Error: ${r.error}` : r.output}</span>,
              ])}
            />
          </div>
        )}
      </div>

      <div className="card p-5 mb-6">
        <div className="text-sm font-medium mb-1">Category-wise model comparison (Exercise 4)</div>
        <p className="text-xs text-muted mb-4">
          This is the actual point of Week 4 — not one overall accuracy number per model, but who wins per
          task type, with the metric that fits that task. Graded by hand from the raw outputs in{" "}
          <span className="mono text-ink">grading_worksheet.json</span> against{" "}
          <span className="mono text-ink">dataset.json</span>'s gold answers. All 27/27 questions, all 8
          categories graded.
        </p>
        {CATEGORY_RESULTS.map((cat) => (
          <div key={cat.category} className="mb-5 last:mb-0">
            <div className="text-xs font-medium text-ink mb-1">
              {cat.category} <span className="text-muted font-normal">({cat.questions})</span> — winner:{" "}
              <span className="text-low">{cat.winner}</span>
            </div>
            {cat.note && <p className="text-[11px] text-muted mb-2">{cat.note}</p>}
            <ResultTable
              headers={["Model", "Correctness", "Relevance", "Hallucination", "Notes"]}
              rows={cat.rows}
            />
          </div>
        ))}
        <p className="text-xs text-muted mt-2">
          <span className="text-ink">codellama:7b</span> wins 6 of 8 categories — it's code-tuned rather than
          general-purpose, and it shows most on tasks needing precise code-structure recall.{" "}
          <span className="text-ink">llama2</span> wins the 2 categories answered from prose/docs rather than
          code structure (bug analysis, RAG/documentation) — a genuinely different strength profile, which is
          the entire point of grading per category instead of pooling.{" "}
          <span className="text-ink">starcoder2:3b</span> never wins a category — fastest (~2x the other two)
          but has no floor, swinging between perfect verbatim quoting and complete non-sequiturs (a bash
          script, Ruby/Rails code, GitHub issue links) question to question.
        </p>
        <p className="text-xs text-critical mt-2">
          Biggest single finding: 0% code-generation test-pass rate for all 3 models, measured by actually
          running pytest — none of them reused the codebase's real FakeRequest test pattern. A pipeline gap
          (no example test shown to imitate), not a model-capability gap.
        </p>
        <p className="text-xs text-muted mt-2">
          Second cross-cutting finding: every model failed at absence/negative reasoning (Q11, Q26) — none
          recognized "nothing references this" or "this is untested" without being told explicitly. Vector
          retrieval can find what's similar, not prove what's missing — see{" "}
          <span className="mono text-ink">evaluation/EXERCISE6_REPO_UNDERSTANDING.md</span>. Full writeup in{" "}
          <span className="mono text-ink">evaluation/CATEGORY_COMPARISON.md</span>.
        </p>
      </div>

      <div className="card p-5 mb-6">
        <div className="text-sm font-medium mb-1">
          Week 4 subsidiary — LLM jury (automated live grading)
        </div>
        <p className="text-xs text-muted mb-3">
          The category comparison above was graded by hand, one answer at a time. This does the same
          grading with a model instead of a person: <span className="mono text-ink">{JURY_MODEL}</span>{" "}
          (kept out of the candidate pool so it isn't scoring its own answer) reads each candidate's
          output next to the gold answer and returns a correctness/relevance/hallucination verdict.
          Candidates are called <span className="text-ink">one at a time, live</span> — not batched —
          so each model's answer goes to the jury as soon as it's back, before the next model even
          starts. Guardrail note: the jury's own output is parsed defensively — local models don't
          always return clean JSON, so a malformed verdict is shown as "unparseable" instead of being
          silently treated as a score.
        </p>

        <div className="flex flex-wrap items-center gap-2 mb-3">
          <select
            value={juryQuestion.id}
            onChange={(e) => setJuryQuestion(JURY_QUESTIONS.find((q) => q.id === e.target.value))}
            className="text-xs p-2 rounded-lg bg-surface2 border border-border"
            disabled={juryBusy}
          >
            {JURY_QUESTIONS.map((q) => (
              <option key={q.id} value={q.id}>{q.id} · {q.category} — {q.question.slice(0, 60)}…</option>
            ))}
          </select>
          <button
            onClick={runJury}
            disabled={juryBusy}
            className="px-3 py-1.5 rounded-lg bg-accent hover:bg-accent-strong text-white text-xs font-medium disabled:opacity-50"
          >
            {juryBusy ? "Running…" : `Run ${JURY_CANDIDATE_MODELS.length} candidates + jury`}
          </button>
        </div>

        <p className="text-[11px] text-muted mb-3">
          Gold answer: <span className="text-ink">{juryQuestion.gold_answer}</span>
        </p>

        {juryBusy && <LoadingState label={juryStep || "Starting…"} />}
        {juryError && <ErrorBanner error={juryError} />}

        {juryRows.length > 0 && (
          <ResultTable
            headers={["Model", "Correctness", "Relevance", "Hallucination", "Jury reasoning", "Answer"]}
            rows={juryRows.map((r) => {
              if (r.error) {
                return [r.model, "—", "—", "—", <span key="e" className="text-critical">{r.error}</span>, "—"];
              }
              const v = r.verdict;
              const unparsed = v.correctness === null || v.correctness === undefined;
              return [
                r.model,
                unparsed ? "n/a" : v.correctness,
                unparsed ? "n/a" : v.relevance,
                unparsed ? "n/a" : (v.hallucination ? "Yes" : "No"),
                unparsed ? (
                  <span key="r" className="text-xs">
                    <span className="text-critical">Jury response wasn't valid JSON — raw {JURY_MODEL} output:</span>
                    <br />
                    <span className="whitespace-pre-wrap line-clamp-4">{v.raw}</span>
                  </span>
                ) : (
                  <span key="r" className="text-xs">{v.reasoning}</span>
                ),
                <span key="o" className="text-xs whitespace-pre-wrap line-clamp-4">{r.output}</span>,
              ];
            })}
          />
        )}
      </div>

      <div className="card p-5 mb-6">
        <div className="text-sm font-medium mb-3">RAG pipeline — key findings (Exercise 5)</div>
        <ul className="text-xs text-muted space-y-2 list-disc pl-4">
          <li>
            <span className="text-ink">Good case:</span> "What known test-coverage gaps exist for the auth module?" —
            relevant chunks retrieved from both tests and docs, LLM answer matched the gold answer verbatim, no
            hallucination.
          </li>
          <li>
            <span className="text-ink">Indexing gap found:</span> the <span className="mono">structure</span> chunker
            only emits chunks for top-level functions/classes — a module-level constant like{" "}
            <span className="mono">TOKEN_TTL_SECONDS</span> is never indexed under any query, so no LLM can retrieve
            it regardless of model quality.
          </li>
          <li>
            <span className="text-ink">Hallucination risk probe:</span> asking about a registration flow that
            doesn't exist in the repo returned low-relevance chunks (~0.2 vs ~0.45 for genuine matches) — ChromaDB
            always returns top_k results regardless of relevance, so nothing stops a weaker model from stitching a
            plausible-sounding but fabricated answer unless the prompt explicitly instructs "say so if the context
            doesn't contain the answer."
          </li>
          <li>
            <span className="text-ink">Chunking strategy &gt; model choice</span> as the single biggest lever
            observed on retrieval quality (fixed 800-char windows scored 1.00 precision@5 vs. structure's 0.90 on
            this repo, at the cost of chunks straddling two functions).
          </li>
        </ul>
      </div>

      <div className="card p-5">
        <div className="text-sm font-medium mb-3">Repo-level understanding (Exercise 6)</div>
        <ResultTable headers={["Question type", "Current mechanism", "Reliable?"]} rows={REPO_UNDERSTANDING_ROWS} />
        <p className="text-[11px] text-muted mt-3">
          Two real mechanisms exist today: <span className="mono text-ink">code-analysis-service</span>'s
          regex-based reverse import graph (deterministic, module-granularity only) and RAG retrieval across
          multiple files feeding one LLM prompt (works, but synthesis quality is model-dependent). Neither can
          answer "which function calls X" or "what's never referenced" — the gap Sourcegraph-style indexing is
          built to close next week.
        </p>
      </div>
    </div>
  );
}
