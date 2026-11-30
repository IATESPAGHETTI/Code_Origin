import { useState } from "react";
import { CheckCircle2, XCircle, Loader2, MinusCircle, ChevronDown, ExternalLink, Sparkles } from "lucide-react";
import { usePoll, since } from "../hooks/usePoll.js";
import { URLS } from "../data/projects.js";

// CI/CD from GitHub Actions: what passed, what failed, and for a failed run, why (steps, annotations, telling log lines).
const TONE = {
  passed: { icon: CheckCircle2, color: "#1a7f3c", bg: "rgba(48,180,85,.14)", label: "Passed" },
  failed: { icon: XCircle, color: "#c0262f", bg: "rgba(255,69,58,.14)", label: "Failed" },
  running: { icon: Loader2, color: "#0066cc", bg: "rgba(0,113,227,.12)", label: "Running" },
  other: { icon: MinusCircle, color: "#6b6b72", bg: "rgba(0,0,0,.07)", label: "Skipped / cancelled" },
};
const dur = (s) => (s == null ? "" : s < 60 ? `${s}s` : `${Math.floor(s / 60)}m ${s % 60}s`);

function Why({ runId, repo }) {
  const q = repo ? `?repo=${encodeURIComponent(repo)}` : "";
  const { data, error, loading } = usePoll(`/ci/runs/${runId}${q}`, 120000);
  const [ai, setAi] = useState({ busy: false, text: null, error: null, model: null });
  const explain = async () => {
    setAi({ busy: true, text: null, error: null });
    try {
      const r = await fetch(`${URLS.insights}/ci/runs/${runId}/explain${q}`, { method: "POST" });
      const body = await r.json();
      if (!r.ok) throw new Error(body.detail || r.status);
      setAi({ busy: false, text: body.explanation, model: body.model, basis: body.based_on, error: null });
    } catch (e) { setAi({ busy: false, text: null, error: String(e.message || e) }); }
  };
  if (loading && !data) return <div className="skeleton mt-2 h-16" />;
  if (!data) return <p className="mt-2 text-xs" style={{ color: "var(--bad)" }}>{error}</p>;
  const failed = data.jobs.filter((j) => j.why);
  const passed = data.jobs.filter((j) => j.conclusion === "success").length;
  return (
    <div className="mt-3 space-y-2.5">
      {data.jobs.length === 0 ? <p className="text-xs muted">GitHub recorded no jobs for this run, so it stopped before any job started (often a problem in the workflow file or a run that was never approved). Open the run on GitHub for its message.</p> : <p className="text-xs muted">{data.jobs.length} jobs: {passed} passed, {failed.length} failed{data.jobs.length - passed - failed.length > 0 ? `, ${data.jobs.length - passed - failed.length} other` : ""}</p>}
      {failed.map((j) => (
        <div key={j.id} className="rounded-xl p-3" style={{ background: "rgba(255,69,58,.06)", boxShadow: "inset 0 0 0 1px rgba(255,69,58,.18)" }}>
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <span className="text-sm font-semibold">{j.name}</span>
            <a href={j.url} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1 text-xs muted hover:text-ink">open job <ExternalLink size={11} /></a>
          </div>
          <p className="mt-1 text-sm" style={{ color: "#9f1d26" }}><b>Why:</b> {j.why.headline}</p>
          {j.why.failed_steps.length > 0 && <p className="mt-1 break-words text-xs muted">Failed step: <code>{j.why.failed_steps.join(" · ")}</code></p>}
          {j.why.log_lines.length > 0 && <pre className="mt-2 max-h-44 overflow-auto rounded-lg bg-black/80 p-2.5 text-[0.6875rem] leading-relaxed text-white/90">{j.why.log_lines.join("\n")}</pre>}
          {j.why.log_lines.length === 0 && j.why.annotations.length > 0 && <ul className="mt-1 list-disc pl-4 text-xs muted">{j.why.annotations.map((a, i) => <li key={i}>{a}</li>)}</ul>}
          {j.why.log_note && <p className="mt-1.5 text-xs" style={{ color: "#9a5b00" }}>{j.why.log_note}</p>}
        </div>
      ))}
      {failed.length > 0 && (
        <div>
          <button type="button" onClick={explain} disabled={ai.busy} className="btn-ghost !px-3 !py-1.5 !text-xs"><Sparkles size={13} /> {ai.busy ? "Reading the failure..." : "Explain in plain English"}</button>
          {ai.text && <div className="mt-2 whitespace-pre-wrap rounded-xl p-3 text-sm" style={{ background: "var(--accent-soft)" }}>{ai.text}<div className="mt-1.5 text-[0.6875rem] muted">Written by {ai.model} from the {ai.basis}. Check it against the job.</div></div>}
          {ai.error && <p className="mt-1 text-xs" style={{ color: "var(--bad)" }}>{ai.error}</p>}
        </div>
      )}
    </div>
  );
}

export default function CiPanel({ repo }) {
  const q = repo ? `?repo=${encodeURIComponent(repo)}` : "";
  const { data, error, loading } = usePoll(`/ci/summary${q}`, 20000);
  const [filter, setFilter] = useState("all");
  const [open, setOpen] = useState(undefined); // undefined: show the newest failure; null: all closed

  if (loading && !data) return <div className="skeleton h-40" aria-busy="true" />;
  if (!data) return <p className="text-sm" style={{ color: "var(--bad)" }}>{error}</p>;
  const runs = data.runs.filter((r) => filter === "all" || r.outcome === filter);
  const opened = open === undefined ? data.runs.find((r) => r.outcome === "failed")?.id : open;
  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center gap-2 text-xs muted" role="status">
        <span className={`h-2 w-2 rounded-full ${error ? "bg-amber-500" : "bg-emerald-500 live-dot"}`} />
        <span>{data.repo} · GitHub Actions · updated {since(data.fetched_at)}, every {Math.round(data.refresh_seconds)}s</span>
        {data.github?.token === "rejected" && <span style={{ color: "#9a5b00" }}>GitHub token expired: using the anonymous limit, logs unavailable</span>}
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[["passed", data.totals.passed], ["failed", data.totals.failed], ["running", data.totals.running]].map(([k, v]) => {
          const T = TONE[k];
          return (
            <button key={k} type="button" onClick={() => setFilter(filter === k ? "all" : k)} aria-pressed={filter === k} className="rounded-2xl p-3 text-left transition"
              style={{ background: T.bg, boxShadow: filter === k ? `inset 0 0 0 2px ${T.color}` : "none" }}>
              <div className="flex items-center gap-1.5 text-xs font-semibold" style={{ color: T.color }}><T.icon size={13} /> {T.label}</div>
              <div className="mt-1 text-3xl font-semibold tabular-nums">{v}</div>
            </button>
          );
        })}
        <div className="rounded-2xl p-3" style={{ background: "rgba(0,0,0,.04)" }}>
          <div className="text-xs font-semibold muted">Pass rate</div>
          <div className="mt-1 text-3xl font-semibold tabular-nums">{data.pass_rate == null ? "-" : `${Math.round(data.pass_rate * 100)}%`}</div>
        </div>
      </div>
      {data.runs.length > 0 && (
        <div className="mt-3 flex items-end gap-1" aria-label="Recent runs, oldest to newest">
          {[...data.runs].reverse().map((r) => (
            <button key={r.id} type="button" onClick={() => { setFilter("all"); setOpen(r.id); }} title={`${r.workflow} · ${r.branch} · ${TONE[r.outcome].label} ${dur(r.duration_s)}`}
              className="min-w-0 flex-1 rounded transition hover:opacity-70" style={{ height: 10 + Math.min(34, (r.duration_s ?? 20) / 4), background: TONE[r.outcome].color }} />
          ))}
        </div>
      )}
      {data.runs.length === 0 && <p className="mt-3 text-sm muted">No workflow runs in this repository.</p>}
      <ul className="mt-3 max-h-[30rem] divide-y overflow-auto">
        {runs.map((r) => {
          const T = TONE[r.outcome];
          const isOpen = opened === r.id;
          return (
            <li key={r.id} className="py-2.5" style={{ borderColor: "var(--line)" }}>
              <button type="button" onClick={() => setOpen(isOpen ? null : r.id)} aria-expanded={isOpen} className="flex w-full items-center gap-3 text-left">
                <T.icon size={17} style={{ color: T.color }} className={r.outcome === "running" ? "animate-spin" : ""} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium">{r.title || r.workflow}</span>
                  <span className="block truncate text-xs muted">{r.workflow} #{r.number} · {r.event} · {r.branch} · {r.sha} · {since(r.created_at)} {r.duration_s != null && `· took ${dur(r.duration_s)}`}</span>
                </span>
                <span className="hidden rounded-full px-2.5 py-0.5 text-xs font-medium sm:inline" style={{ background: T.bg, color: T.color }}>{T.label}</span>
                <ChevronDown size={15} className={`shrink-0 transition ${isOpen ? "rotate-180" : ""}`} />
              </button>
              {isOpen && (<div className="pl-8">
                <a href={r.url} target="_blank" rel="noopener noreferrer" className="mt-1.5 inline-flex items-center gap-1 text-xs hover:underline" style={{ color: "var(--accent)" }}>Open run on GitHub <ExternalLink size={11} /></a>
                <Why runId={r.id} repo={repo} />
              </div>)}
            </li>
          );
        })}
        {runs.length === 0 && data.runs.length > 0 && <li className="py-3 text-sm muted">No {filter} runs.</li>}
      </ul>
    </div>
  );
}
