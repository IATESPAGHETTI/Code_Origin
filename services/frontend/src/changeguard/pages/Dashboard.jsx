import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../lib/api.js";
import PageHeader from "../components/PageHeader.jsx";
import MetricCard from "../components/MetricCard.jsx";
import LoadingState from "../components/LoadingState.jsx";
import ErrorBanner from "../components/ErrorBanner.jsx";
import StatusBadge from "../components/StatusBadge.jsx";
import RepoGraphCard from "../../components/RepoGraphCard.jsx";

export default function Dashboard() {
  const [stats, setStats] = useState(null);
  const [prs, setPrs] = useState([]);
  const [traces, setTraces] = useState([]);
  const [health, setHealth] = useState(null);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    Promise.all([api.stats(), api.listPRs(), api.recentTraces(8), api.systemHealth()])
      .then(([s, p, t, h]) => {
        setStats(s);
        setPrs(p.prs);
        setTraces(t.traces);
        setHealth(h.services);
      })
      .catch(setError)
      .finally(() => setLoading(false));
  }, []);

  if (loading) return <LoadingState label="Loading dashboard…" />;

  const servicesUp = health ? Object.values(health).filter((s) => s.reachable).length : 0;
  const servicesTotal = health ? Object.keys(health).length : 0;

  return (
    <div>
      <PageHeader title="Dashboard" subtitle="Engineering activity across the repository ChangeGuard is watching." />
      <ErrorBanner error={error} />

      <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-8">
        <MetricCard label="Active PRs" value={prs.length} hint="from git-service" />
        <MetricCard label="PRs analyzed" value={stats?.analyses ?? 0} />
        <MetricCard label="High-risk PRs" value={stats?.high_risk ?? 0} hint="risk = HIGH or CRITICAL" />
        <MetricCard label="Tests generated" value={stats?.generated_tests ?? 0} />
        <MetricCard label="RAG queries logged" value={stats?.rag_queries ?? 0} />
        <MetricCard
          label="Service health"
          value={`${servicesUp}/${servicesTotal}`}
          hint={servicesUp === servicesTotal ? "all services reachable" : "see /system"}
        />
      </div>

      <RepoGraphCard className="mb-6" />

      <div className="grid grid-cols-2 gap-6">
        <div className="card p-5">
          <div className="text-sm font-medium mb-3">Pull requests</div>
          <div className="space-y-2">
            {prs.map((pr) => (
              <Link
                key={pr.id}
                to={`/changeguard/pull-requests/${pr.id}`}
                className="flex items-center justify-between px-3 py-2 rounded-lg hover:bg-surface2 transition-colors"
              >
                <div>
                  <div className="text-sm">#{pr.id} {pr.title}</div>
                  <div className="text-xs text-muted">{pr.author} · {pr.branch}</div>
                </div>
                <span className="text-ink font-medium text-xs hover:underline">Analyze →</span>
              </Link>
            ))}
          </div>
        </div>

        <div className="card p-5">
          <div className="text-sm font-medium mb-3">Recent traces</div>
          {traces.length === 0 && <div className="text-sm text-muted">No workflow runs yet.</div>}
          <div className="space-y-2">
            {traces.map((t) => (
              <div key={t.trace_id} className="flex items-center justify-between px-3 py-2 rounded-lg bg-surface2/50 text-sm">
                <span className="mono text-xs text-ink">{t.trace_id}</span>
                <span className="text-xs text-muted">{t.steps} steps</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
