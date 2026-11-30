import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { FolderGit2, Loader2, Plus } from "lucide-react";
import { URLS } from "../data/projects.js";
import { usePoll } from "../hooks/usePoll.js";

const same = (a, b) => (a || "").toLowerCase() === (b || "").toLowerCase();

/** Chooses which added repository ChangeGuard analyses and runs tests on. Calls onSwitched() once the new one is ready. */
export default function RepoSwitcher({ onSwitched }) {
  const { data, error } = usePoll("/repos", 10000);
  const [job, setJob] = useState(null);
  const [chosen, setChosen] = useState(null); // shown at once, until the list reports it as active
  const active = chosen ?? data?.active ?? "";
  useEffect(() => { if (chosen && same(chosen, data?.active)) setChosen(null); }, [chosen, data?.active]);

  const choose = async (repo) => {
    if (!repo || same(repo, data?.active)) return;
    setChosen(repo);
    setJob({ busy: true, text: `Switching to ${repo}: ChangeGuard is copying it. This takes one to a few minutes (longer for large repositories). Pull requests, tests and CI are unavailable until it finishes.` });
    try {
      const r = await fetch(`${URLS.bridge}/repo/select`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ repo, actor: "website" }) });
      const body = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(typeof body.detail === "string" ? body.detail : `Request failed (${r.status})`);
      const failed = (body.errors ?? []).filter((x) => !/already running/i.test(x));
      if (failed.some((x) => x.startsWith("changeguard"))) throw new Error(failed.join("; "));
      setJob({ busy: false, text: `Now analysing ${body.repo}.` });
      onSwitched?.();
    } catch (e) {
      setChosen(null);
      setJob({ busy: false, bad: true, text: e instanceof TypeError ? "The platform bridge is not reachable (port 8300)." : e.message });
    }
  };

  const repos = data?.repos ?? [];
  const listed = repos.find((r) => same(r, active)) ?? active;
  return (
    <div className="panel !rounded-2xl !p-3 mb-4">
      <div className="flex flex-wrap items-center gap-2">
        <FolderGit2 size={16} style={{ color: "var(--accent)" }} />
        <label htmlFor="repo-switch" className="text-sm font-semibold">Repository to analyse and test</label>
        <select id="repo-switch" className="input !w-auto !py-1.5 min-w-0 max-w-full" value={listed} disabled={job?.busy || !repos.length} onChange={(e) => choose(e.target.value)}>
          {!listed && <option value="">Choose a repository</option>}
          {repos.map((r) => <option key={r} value={r}>{r}</option>)}
        </select>
        <Link to="/changeguard/repository" className="btn-ghost !px-3 !py-1.5 !text-xs ml-auto"><Plus size={13} /> Add a repository</Link>
      </div>
      {(job || error) && (
        <p className="mt-2 flex items-center gap-2 text-xs" role="status" style={{ color: job?.bad || (!job && error) ? "var(--bad)" : undefined }}>
          {job?.busy && <Loader2 size={13} className="animate-spin" />}<span>{job?.text ?? error}</span>
        </p>
      )}
    </div>
  );
}
