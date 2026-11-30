import CiPanel from "../../components/CiPanel.jsx";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../lib/api.js";
import PageHeader from "../components/PageHeader.jsx";
import LoadingState from "../components/LoadingState.jsx";
import ErrorBanner from "../components/ErrorBanner.jsx";
import StatusBadge from "../components/StatusBadge.jsx";
import EmptyState from "../components/EmptyState.jsx";

export default function CI() {
  const [analyses, setAnalyses] = useState([]);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api.listAnalyses().then((d) => setAnalyses(d.analyses)).catch(setError).finally(() => setLoading(false));
  }, []);

  if (loading) return <LoadingState />;

  return (
    <div>
      <PageHeader title="CI" subtitle="Runs pytest against each PR branch via git-service — real subprocess execution, not simulated." />
      <section className="card p-5 mb-6">
        <h2 className="text-lg font-semibold mb-3">GitHub Actions: runs on this repository</h2>
        <CiPanel />
      </section>
      <h2 className="text-lg font-semibold mb-1">Local CI runs (pytest inside ChangeGuard)</h2>
      <ErrorBanner error={error} />
      {analyses.length === 0 ? (
        <EmptyState title="No PRs analyzed yet" hint="Analyze and run CI from a PR's detail page." />
      ) : (
        <div className="space-y-2">
          {analyses.map((a) => (
            <Link
              key={a.id}
              to={`/changeguard/pull-requests/${a.pr_id}`}
              className="card p-4 flex items-center justify-between hover:border-accent/40 block"
            >
              <div>
                <div className="text-sm font-medium">PR #{a.pr_id}</div>
                <div className="text-xs text-muted">{a.payload.pr.title}</div>
              </div>
              <StatusBadge value={a.risk} />
            </Link>
          ))}
        </div>
      )}
      <div className="text-xs text-muted mt-4">
        Live GitHub Actions integration: see <span className="mono">.github/workflows/ci.yml</span> at the repo root — pushes/PRs against
        this repo trigger lint, unit tests, and an AI failure-explanation step on failure.
      </div>
    </div>
  );
}
