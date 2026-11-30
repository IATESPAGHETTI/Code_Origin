import RepoGraphCard from "../../components/RepoGraphCard.jsx";
import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { api } from "../lib/api.js";
import PageHeader from "../components/PageHeader.jsx";
import LoadingState from "../components/LoadingState.jsx";
import ErrorBanner from "../components/ErrorBanner.jsx";
import StatusBadge from "../components/StatusBadge.jsx";
import SourceCitation from "../components/SourceCitation.jsx";
import TracePanel from "../components/TracePanel.jsx";
import RetrievalTrace from "../components/RetrievalTrace.jsx";
import LLMContextView from "../components/LLMContextView.jsx";
import EmptyState from "../components/EmptyState.jsx";
import { getCachedAnalysis, setCachedAnalysis } from "../lib/prAnalysisCache.js";

function Section({ title, children }) {
  return (
    <div className="card p-5 mb-5">
      <div className="text-sm font-medium mb-3">{title}</div>
      {children}
    </div>
  );
}

const ANALYSIS_TABS = ["Overview", "Retrieval Trace", "LLM Context", "Service Trace"];

function TabBar({ active, onChange }) {
  return (
    <div className="flex gap-1 mb-4 border-b border-border">
      {ANALYSIS_TABS.map((t) => (
        <button
          key={t}
          onClick={() => onChange(t)}
          className={`px-3.5 py-2 text-sm font-medium border-b-2 -mb-px transition-colors ${
            active === t ? "border-accent text-ink" : "border-transparent text-muted hover:text-ink"
          }`}
        >
          {t}
        </button>
      ))}
    </div>
  );
}

export default function PullRequestDetail() {
  const { id } = useParams();
  const [pr, setPr] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const [analysis, setAnalysis] = useState(null);
  const [analyzing, setAnalyzing] = useState(false);
  const [traceEvents, setTraceEvents] = useState([]);

  const [activeTab, setActiveTab] = useState("Overview");

  const [tests, setTests] = useState(null);
  const [generatingTests, setGeneratingTests] = useState(false);

  const [ci, setCi] = useState(null);
  const [runningCi, setRunningCi] = useState(false);

  useEffect(() => {
    // Restore whatever was already fetched/analyzed/generated/run for this
    // PR instead of starting blank — switching sidebar tabs (or PRs) and
    // coming back should not force a re-fetch / re-analyze / re-test / re-CI.
    const cached = getCachedAnalysis(id);
    setPr(cached?.pr ?? null);
    setAnalysis(cached?.analysis ?? null);
    setTraceEvents(cached?.traceEvents ?? []);
    setTests(cached?.tests ?? null);
    setCi(cached?.ci ?? null);
    setActiveTab("Overview");
    setError(null);
    // Only block the page behind a spinner if we have nothing cached to
    // show meanwhile — otherwise refresh quietly in the background.
    setLoading(!cached?.pr);

    api
      .getPR(id)
      .then((p) => {
        setPr(p);
        setCachedAnalysis(id, { pr: p });
      })
      .catch((e) => {
        // A transient/rate-limited refetch should not blank out a PR the
        // user is already looking at — only surface the error if we have
        // nothing cached to fall back on.
        if (!cached?.pr) setError(e);
      })
      .finally(() => setLoading(false));
  }, [id]);

  async function loadTrace(traceId) {
    try {
      const t = await api.getTrace(traceId);
      setTraceEvents(t.events);
      setCachedAnalysis(id, { traceEvents: t.events });
    } catch {
      /* trace lookup is best-effort for the UI */
    }
  }

  async function runAnalyze() {
    setAnalyzing(true);
    setError(null);
    try {
      const result = await api.analyze(id);
      setAnalysis(result);
      setCachedAnalysis(id, { analysis: result });
      await loadTrace(result.trace_id);
    } catch (e) {
      setError(e);
    } finally {
      setAnalyzing(false);
    }
  }

  async function runGenerateTests() {
    setGeneratingTests(true);
    setError(null);
    try {
      const result = await api.generateTests(id);
      setTests(result);
      setCachedAnalysis(id, { tests: result });
    } catch (e) {
      setError(e);
    } finally {
      setGeneratingTests(false);
    }
  }

  async function runCi() {
    setRunningCi(true);
    setError(null);
    try {
      const result = await api.runCI(id);
      setCi(result);
      setCachedAnalysis(id, { ci: result });
    } catch (e) {
      setError(e);
    } finally {
      setRunningCi(false);
    }
  }

  if (loading) return <LoadingState />;
  if (!pr) return <ErrorBanner error={error} />;

  return (
    <div>
      <PageHeader
        title={`#${pr.id} ${pr.title}`}
        subtitle={`${pr.author} · ${pr.branch} → ${pr.base} · ${pr.files_changed} files, +${pr.additions}/-${pr.deletions}`}
        actions={
          <button
            onClick={runAnalyze}
            disabled={analyzing}
            className="px-3.5 py-2 rounded-lg bg-accent hover:bg-accent-strong text-white text-sm font-medium disabled:opacity-50"
          >
            {analyzing ? "Analyzing…" : "Analyze"}
          </button>
        }
      />
      <ErrorBanner error={error} />

      <Section title="Changed files">
        <div className="space-y-1 max-h-72 overflow-auto">
          {pr.changed_files.map((f) => {
            const repo = pr.html_url?.match(/github\.com\/([^/]+\/[^/]+)\/pull/)?.[1];
            return (
              <div key={f.path} className="flex items-center justify-between gap-3 text-xs mono px-3 py-1.5 rounded-lg bg-surface2/50">
                {repo
                  ? <Link to={`/changeguard/repository?repo=${encodeURIComponent(repo)}&ref=${encodeURIComponent(pr.branch)}&path=${encodeURIComponent(f.path)}`} className="truncate hover:underline" style={{ color: "var(--accent)" }} title="Open in the Code Workspace">{f.path}</Link>
                  : <span className="truncate">{f.path}</span>}
                <span className="shrink-0 text-muted">+{f.additions} / -{f.deletions}</span>
              </div>
            );
          })}
        </div>
      </Section>
      <RepoGraphCard className="mb-6" title="Commit graph: where this branch sits" startOpen={false}
        repo={pr.html_url?.match(/github\.com\/([^/]+\/[^/]+)\/pull/)?.[1]} />

      {analysis && (
        <>
          <Section title="Risk assessment">
            <div className="flex items-center gap-3 mb-4">
              <StatusBadge value={analysis.analysis.risk} />
              <span className="text-xs text-muted">
                score {analysis.analysis.risk_score} · model {analysis.model_used}
              </span>
            </div>
            <div className="grid grid-cols-3 gap-3 mb-4 text-sm">
              <div>
                <div className="text-muted text-xs">Affected modules</div>
                <div>{analysis.analysis.affected_modules_count}</div>
              </div>
              <div>
                <div className="text-muted text-xs">Affected endpoints</div>
                <div>{analysis.analysis.potentially_affected_endpoints.length}</div>
              </div>
              <div>
                <div className="text-muted text-xs">Missing test areas</div>
                <div>{analysis.analysis.missing_test_areas.length}</div>
              </div>
            </div>
            <div className="text-sm whitespace-pre-wrap leading-relaxed border-t border-border pt-4">
              {analysis.ai_explanation}
            </div>
          </Section>

          <div className="card p-5 mb-5">
            <TabBar active={activeTab} onChange={setActiveTab} />

            {activeTab === "Overview" && (
              <div className="space-y-2">
                <div className="text-sm font-medium text-ink mb-1">Evidence (retrieved by rag-service)</div>
                {analysis.evidence.map((e, i) => (
                  <SourceCitation key={i} file={e.file} lineRange={e.line_range} score={e.relevance_score} />
                ))}
              </div>
            )}

            {activeTab === "Retrieval Trace" && <RetrievalTrace retrieval={analysis.retrieval} />}

            {activeTab === "LLM Context" && (
              <LLMContextView llmContext={analysis.llm_context} llmOutput={analysis.llm_output} />
            )}

            {activeTab === "Service Trace" && <TracePanel events={traceEvents} onOpenTab={setActiveTab} />}
          </div>

          <Section
            title="Generated tests"
          >
            <button
              onClick={runGenerateTests}
              disabled={generatingTests}
              className="px-3 py-1.5 rounded-lg bg-surface2 hover:bg-border text-sm mb-3 disabled:opacity-50"
            >
              {generatingTests ? "Generating…" : "Generate Tests"}
            </button>
            {tests?.candidates?.length ? (
              tests.candidates.map((c) => (
                <div key={c.id} className="mb-3">
                  <div className="flex items-center gap-2 text-xs mb-1.5">
                    <span className="mono text-ink font-medium">{c.file_path}</span>
                    <StatusBadge value={c.compiles ? "passed" : "failed"} kind="generic" />
                    <span className="text-muted">candidate — requires review</span>
                  </div>
                  <pre className="bg-surface2 border border-border rounded-lg p-3 text-xs mono overflow-x-auto">{c.code}</pre>
                </div>
              ))
            ) : (
              <div className="text-sm text-muted">{!tests ? "No tests generated yet."
                : pr.changed_files.length === 0 ? "Nothing to test: this pull request has no changed files (usually because it is already merged). Choose a repository with an open pull request."
                : "No tests could be generated from these changes. Test generation works on changed code, not on documents or settings files."}</div>
            )}
          </Section>

          <Section title="CI">
            <button
              onClick={runCi}
              disabled={runningCi}
              className="px-3 py-1.5 rounded-lg bg-surface2 hover:bg-border text-sm mb-3 disabled:opacity-50"
            >
              {runningCi ? "Running…" : "Run CI"}
            </button>
            {ci ? (
              <div>
                <div className="flex items-center gap-2 mb-2">
                  <StatusBadge value={ci.passed ? "passed" : "failed"} kind="generic" />
                  <span className="text-xs text-muted">{ci.duration_seconds}s · exit {ci.exit_code}</span>
                </div>
                <pre className="bg-surface2 border border-border rounded-lg p-3 text-xs mono overflow-x-auto max-h-64">{ci.stdout}</pre>
                {ci.ai_failure_explanation && (
                  <div className="mt-3 border-t border-border pt-3 text-sm whitespace-pre-wrap">
                    <div className="text-xs uppercase text-muted mb-1">AI failure analysis</div>
                    {ci.ai_failure_explanation}
                  </div>
                )}
              </div>
            ) : (
              <div className="text-sm text-muted">CI hasn't run yet.</div>
            )}
          </Section>
        </>
      )}

      {!analysis && <EmptyState title="Not analyzed yet" hint="Click Analyze to run the full pipeline." />}
    </div>
  );
}
