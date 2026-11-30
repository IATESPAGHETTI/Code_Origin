import { useEffect, useState } from "react";
import { api } from "../lib/api.js";
import PageHeader from "../components/PageHeader.jsx";
import LoadingState from "../components/LoadingState.jsx";
import ErrorBanner from "../components/ErrorBanner.jsx";
import EmptyState from "../components/EmptyState.jsx";
import StatusBadge from "../components/StatusBadge.jsx";

export default function Tests() {
  const [analyses, setAnalyses] = useState([]);
  const [testsByPr, setTestsByPr] = useState({});
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api.listAnalyses()
      .then(async (d) => {
        setAnalyses(d.analyses);
        const entries = await Promise.all(
          [...new Set(d.analyses.map((a) => a.pr_id))].map(async (prId) => [prId, await api.getGeneratedTests(prId)])
        );
        setTestsByPr(Object.fromEntries(entries.map(([id, t]) => [id, t.tests])));
      })
      .catch(setError)
      .finally(() => setLoading(false));
  }, []);

  const allTests = Object.entries(testsByPr).flatMap(([prId, tests]) => tests.map((t) => ({ ...t, prId })));

  if (loading) return <LoadingState />;

  return (
    <div>
      <PageHeader title="Generated Tests" subtitle="Every test here is a candidate — reviewed by a human before it counts as coverage." />
      <ErrorBanner error={error} />
      {allTests.length === 0 ? (
        <EmptyState title="No tests generated yet" hint="Generate tests from a PR's detail page after analyzing it." />
      ) : (
        <div className="space-y-4">
          {allTests.map((t) => (
            <div key={t.id} className="card p-4">
              <div className="flex items-center gap-2 mb-2">
                <span className="mono text-xs text-ink">{t.file_path}</span>
                <StatusBadge value={t.compiles ? "passed" : "failed"} kind="generic" />
                <span className="text-xs text-muted">PR #{t.prId}</span>
              </div>
              <div className="text-xs text-muted mb-2">Covers: {t.covers.join(", ")}</div>
              <pre className="bg-surface2 border border-border rounded-lg p-3 text-xs mono overflow-x-auto">{t.code}</pre>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
