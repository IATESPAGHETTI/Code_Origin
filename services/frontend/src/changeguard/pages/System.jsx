import { useEffect, useState } from "react";
import { api } from "../lib/api.js";
import PageHeader from "../components/PageHeader.jsx";
import LoadingState from "../components/LoadingState.jsx";
import ErrorBanner from "../components/ErrorBanner.jsx";
import StatusBadge from "../components/StatusBadge.jsx";

const DEPENDS_ON = {
  "api-gateway": ["orchestrator", "git-service", "data-service", "rag-service", "llm-service"],
  orchestrator: ["git-service", "code-analysis-service", "rag-service", "llm-service", "test-generation-service", "data-service"],
  "rag-service": ["embedding-service"],
  "embedding-service": ["ChromaDB"],
  "llm-service": ["Ollama"],
  "test-generation-service": ["llm-service"],
  "code-analysis-service": [],
  "git-service": [],
  "data-service": [],
};

export default function System() {
  const [health, setHealth] = useState(null);
  const [traces, setTraces] = useState([]);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    Promise.all([api.systemHealth(), api.recentTraces(10)])
      .then(([h, t]) => {
        setHealth(h.services);
        setTraces(t.traces);
      })
      .catch(setError)
      .finally(() => setLoading(false));
  }, []);

  if (loading) return <LoadingState />;

  return (
    <div>
      <PageHeader title="System" subtitle="Live health, dependencies, and recent traces for every service." />
      <ErrorBanner error={error} />

      <div className="card overflow-hidden mb-6">
        <table className="w-full text-sm">
          <thead className="bg-surface2 text-muted text-xs uppercase">
            <tr>
              <th className="text-left px-4 py-3 font-medium">Service</th>
              <th className="text-left px-4 py-3 font-medium">Status</th>
              <th className="text-left px-4 py-3 font-medium">Depends on</th>
            </tr>
          </thead>
          <tbody>
            {Object.entries(health || {}).map(([name, info]) => (
              <tr key={name} className="border-t border-border">
                <td className="px-4 py-3 mono">{name}</td>
                <td className="px-4 py-3">
                  <StatusBadge value={info.reachable ? "success" : "failed"} kind="generic" />
                </td>
                <td className="px-4 py-3 text-xs text-muted">{(DEPENDS_ON[name] || []).join(", ") || "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="card p-5">
        <div className="text-sm font-medium mb-3">Recent traces</div>
        {traces.length === 0 ? (
          <div className="text-sm text-muted">No workflow runs yet.</div>
        ) : (
          <div className="space-y-1.5">
            {traces.map((t) => (
              <div key={t.trace_id} className="flex items-center justify-between text-xs px-3 py-2 rounded-lg bg-surface2/50">
                <span className="mono text-ink font-medium">{t.trace_id}</span>
                <span className="text-muted">{t.steps} steps</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
