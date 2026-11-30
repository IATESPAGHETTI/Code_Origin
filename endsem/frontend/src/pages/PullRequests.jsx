import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../lib/api.js";
import PageHeader from "../components/PageHeader.jsx";
import LoadingState from "../components/LoadingState.jsx";
import ErrorBanner from "../components/ErrorBanner.jsx";

export default function PullRequests() {
  const [prs, setPrs] = useState([]);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api.listPRs().then((d) => setPrs(d.prs)).catch(setError).finally(() => setLoading(false));
  }, []);

  return (
    <div>
      <PageHeader title="Pull Requests" subtitle="Every PR ChangeGuard can analyze in demo-repo." />
      <ErrorBanner error={error} />
      {loading ? (
        <LoadingState />
      ) : (
        <div className="card overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-surface2 text-muted text-xs uppercase">
              <tr>
                <th className="text-left px-4 py-3 font-medium">PR</th>
                <th className="text-left px-4 py-3 font-medium">Author</th>
                <th className="text-left px-4 py-3 font-medium">Branch</th>
                <th className="text-left px-4 py-3 font-medium"></th>
              </tr>
            </thead>
            <tbody>
              {prs.map((pr) => (
                <tr key={pr.id} className="border-t border-border">
                  <td className="px-4 py-3">
                    <div className="font-medium">#{pr.id} {pr.title}</div>
                  </td>
                  <td className="px-4 py-3 text-muted">{pr.author}</td>
                  <td className="px-4 py-3 mono text-xs text-muted">{pr.branch} → {pr.base}</td>
                  <td className="px-4 py-3 text-right">
                    <Link to={`/pull-requests/${pr.id}`} className="text-ink font-medium text-xs hover:underline">Open →</Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
