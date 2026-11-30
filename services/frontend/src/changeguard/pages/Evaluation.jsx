import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../lib/api.js";
import PageHeader from "../components/PageHeader.jsx";
import ErrorBanner from "../components/ErrorBanner.jsx";
import LoadingState from "../components/LoadingState.jsx";
import StatusBadge from "../components/StatusBadge.jsx";

function ResultTable({ headers, rows }) {
  return (
    <div className="card overflow-hidden">
      <table className="w-full text-sm">
        <thead className="bg-surface2 text-muted text-xs uppercase">
          <tr>{headers.map((h) => <th key={h} className="text-left px-4 py-2.5 font-medium">{h}</th>)}</tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i} className="border-t border-border">
              {r.map((c, j) => <td key={j} className="px-4 py-2.5">{c}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const DEMO_PR_ID = "142";

export default function Evaluation() {
  const [chunking, setChunking] = useState(null);
  const [retrieval, setRetrieval] = useState(null);
  const [busy, setBusy] = useState({});
  const [error, setError] = useState(null);

  const [llmConfig, setLlmConfig] = useState(null);
  const [selectedModels, setSelectedModels] = useState([]);
  const [modelCompare, setModelCompare] = useState(null);
  const [modelCompareError, setModelCompareError] = useState(null);

  useEffect(() => {
    api.llmConfig()
      .then((cfg) => {
        setLlmConfig(cfg);
        setSelectedModels(cfg.local_models?.length ? [cfg.local_models[0]] : []);
      })
      .catch(() => {});
  }, []);

  async function runChunking() {
    setBusy((b) => ({ ...b, chunking: true }));
    setError(null);
    try {
      setChunking(await api.evalChunking(5));
    } catch (e) { setError(e); } finally { setBusy((b) => ({ ...b, chunking: false })); }
  }

  async function runRetrieval() {
    setBusy((b) => ({ ...b, retrieval: true }));
    setError(null);
    try {
      setRetrieval(await api.evalRetrieval(5));
    } catch (e) { setError(e); } finally { setBusy((b) => ({ ...b, retrieval: false })); }
  }

  function toggleModel(m) {
    setSelectedModels((cur) => (cur.includes(m) ? cur.filter((x) => x !== m) : [...cur, m]));
  }

  async function runModelCompare() {
    if (!selectedModels.length) return;
    setBusy((b) => ({ ...b, models: true }));
    setModelCompareError(null);
    try {
      setModelCompare(await api.compareModelsForPR(DEMO_PR_ID, selectedModels));
    } catch (e) {
      setModelCompareError(e);
    } finally {
      setBusy((b) => ({ ...b, models: false }));
    }
  }

  return (
    <div>
      <PageHeader title="Evaluation" subtitle="Real experiments, run on demand — nothing here is a fabricated number." />
      <ErrorBanner error={error} />

      <div className="card p-5 mb-6">
        <div className="flex items-center justify-between mb-3">
          <div className="text-sm font-medium">Chunking strategy comparison</div>
          <button onClick={runChunking} disabled={busy.chunking} className="px-3 py-1.5 rounded-lg bg-accent hover:bg-accent-strong text-white text-xs font-medium disabled:opacity-50">
            {busy.chunking ? "Running…" : "Run experiment"}
          </button>
        </div>
        <p className="text-xs text-muted mb-3">
          Fixed-size character chunks vs. AST/header-aware structure chunks, evaluated against the ground-truth question set in
          rag-service (precision@5).
        </p>
        {busy.chunking && <LoadingState label="Re-indexing and querying both strategies…" />}
        {chunking && (
          <>
            <ResultTable
              headers={["Strategy", "Precision@5", "Avg context size (chars)", "Avg latency (s)"]}
              rows={chunking.results.map((r) => [r.strategy, r.precision_at_k, r.avg_context_size_chars, r.avg_latency_seconds])}
            />
            <div className="mt-3">
              <div className="text-xs font-medium text-ink mb-2">Per-question breakdown</div>
              <ResultTable
                headers={["Question", ...chunking.results.map((r) => `${r.strategy} precision@5`), ...chunking.results.map((r) => `${r.strategy} latency (s)`)]}
                rows={chunking.results[0]?.per_question.map((_, qi) => [
                  chunking.results[0].per_question[qi].question,
                  ...chunking.results.map((r) => r.per_question[qi].precision_at_k),
                  ...chunking.results.map((r) => r.per_question[qi].latency_seconds),
                ]) ?? []}
              />
            </div>
          </>
        )}
      </div>

      <div className="card p-5 mb-6">
        <div className="flex items-center justify-between mb-3">
          <div className="text-sm font-medium">Retrieval strategy comparison</div>
          <button onClick={runRetrieval} disabled={busy.retrieval} className="px-3 py-1.5 rounded-lg bg-accent hover:bg-accent-strong text-white text-xs font-medium disabled:opacity-50">
            {busy.retrieval ? "Running…" : "Run experiment"}
          </button>
        </div>
        <p className="text-xs text-muted mb-3">Plain vector similarity vs. metadata-filtered retrieval (source_code only).</p>
        {busy.retrieval && <LoadingState label="Querying both methods…" />}
        {retrieval && (
          <ResultTable
            headers={["Method", "Precision@5", "Avg latency (s)"]}
            rows={retrieval.results.map((r) => [r.method, r.precision_at_k, r.avg_latency_seconds])}
          />
        )}
      </div>

      <div className="card p-5">
        <div className="text-sm font-medium mb-1">Model comparison</div>
        <p className="text-xs text-muted mb-3">
          Task: <span className="text-ink">PR risk analysis</span>, PR <span className="mono">#{DEMO_PR_ID}</span>.
          Every selected model gets the exact same retrieved context from the last Analyze run on that PR (spec: only
          the model changes) — go <Link to={`/changeguard/pull-requests/${DEMO_PR_ID}`} className="text-ink underline">analyze it</Link> first
          if you haven't.
        </p>

        <div className="flex flex-wrap gap-3 mb-3">
          {(llmConfig?.local_models?.length ? llmConfig.local_models : ["llama2"]).map((m) => (
            <label key={m} className="flex items-center gap-1.5 text-xs">
              <input type="checkbox" checked={selectedModels.includes(m)} onChange={() => toggleModel(m)} />
              Ollama / {m}
            </label>
          ))}
          {llmConfig?.cloud_configured ? (
            <label className="flex items-center gap-1.5 text-xs">
              <input type="checkbox" checked={selectedModels.includes("cloud")} onChange={() => toggleModel("cloud")} />
              Cloud / {llmConfig.cloud_provider}:{llmConfig.cloud_model}
            </label>
          ) : (
            <span className="text-xs text-muted">
              Cloud model not configured — set <span className="mono">CLOUD_API_KEY</span> in .env to add it here.
            </span>
          )}
        </div>

        <button
          onClick={runModelCompare}
          disabled={busy.models || !selectedModels.length}
          className="px-3 py-1.5 rounded-lg bg-accent hover:bg-accent-strong text-white text-xs font-medium disabled:opacity-50"
        >
          {busy.models ? "Running…" : "Run experiment"}
        </button>

        {busy.models && <LoadingState label="Calling llm-service for each selected model…" />}
        {modelCompareError && (
          <div className="mt-3 text-xs text-critical">
            {modelCompareError.message}
            {modelCompareError.status === 409 && (
              <> — <Link to={`/changeguard/pull-requests/${DEMO_PR_ID}`} className="underline">analyze PR #{DEMO_PR_ID}</Link> first.</>
            )}
          </div>
        )}

        {modelCompare && (
          <div className="mt-4">
            <div className="text-xs text-muted mb-2">
              Expected risk (from code-analysis-service, deterministic): <StatusBadge value={modelCompare.expected_risk} />
              {" · "}Evidence files retrieval returned: {modelCompare.evidence_files.length}
            </div>
            <ResultTable
              headers={["Model", "Latency (s)", "Output length", "Grounding precision", "Risk agreement", "Error"]}
              rows={modelCompare.results.map((r) => [
                r.model,
                r.elapsed_seconds ?? "—",
                r.output_chars,
                r.grounding_precision != null ? `${Math.round(r.grounding_precision * 100)}%` : "—",
                r.risk_agreement ? "✓ agrees" : "✗ disagrees",
                r.error || "—",
              ])}
            />
            <p className="text-[11px] text-muted mt-2">
              Grounding precision = fraction of retrieval's evidence files the model's explanation actually cites by
              name. Risk agreement = whether the model's free-text explanation mentions the same risk label
              code-analysis-service computed deterministically. Neither is "more text = better".
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
