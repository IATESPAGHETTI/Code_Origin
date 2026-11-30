import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Play, GitPullRequest, GitCommitHorizontal, ShieldAlert, Database, TrendingUp, ArrowRight, BarChart3 } from "lucide-react";
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Cell } from "recharts";
import ProjectHub from "../components/ProjectHub.jsx";
import LoadingState from "../components/LoadingState.jsx";
import ModelToggle from "../components/ModelToggle.jsx";
import CommitGraph from "../components/CommitGraph.jsx";
import CiPanel from "../components/CiPanel.jsx";
import LiveTelemetry from "../components/LiveTelemetry.jsx";
import { CountUp, Reveal } from "../components/motion.jsx";
import { loadPlatform, loadCommits, githubRepos, openEventStream } from "../services/platform.js";
import { MODES, GUARDS } from "../data/evalSnapshot.js";
import { HELDOUT } from "../data/heldoutSnapshot.js";
import { DS } from "../data/deepseekSnapshot.js";
import { URLS, USER } from "../data/projects.js";
import { DEMO_SCRIPT, DEMO_LOOP_MS } from "../data/demoSession.js";

const RISK_STYLE = {
  LOW: ["rgba(48,180,85,.15)", "#1a7f3c"],
  MEDIUM: ["rgba(255,159,10,.16)", "#9a5b00"],
  HIGH: ["rgba(255,69,58,.14)", "#c0281f"],
  CRITICAL: ["rgba(255,69,58,.22)", "#a01810"],
};
const MODE_COLOR = { no_context: "#a1a1a6", code_only: "#8ec5ff", code_history: "#0a84ff", oracle: "#30b455" };

const DESCRIBE = {
  question: (e) => `${e.actor} asked: “${e.data?.q ?? ""}”`,
  report_started: (e) => `Analyzing PR #${e.pr_id}…`,
  report: (e) => `Report ready for PR #${e.pr_id}${e.data?.risk ? ` (risk ${e.data.risk})` : ""}`,
  tests: (e) => `Tests requested for PR #${e.pr_id}`,
  ci: (e) => `CI run requested for PR #${e.pr_id}`,
  decision: (e) => `${e.actor} ${e.data?.decision === "approved" ? "approved" : "requested changes on"} PR #${e.pr_id}`,
  repo_selecting: (e) => `${e.actor} is switching to ${e.data?.repo}…`,
  repo_selected: (e) => `Active repo is now ${e.data?.repo}`,
};
const KIND_LABEL = { question: "Ask", report_started: "Analyze", report: "Report", tests: "Tests", ci: "CI", decision: "Review", repo_selecting: "Repo", repo_selected: "Repo" };
const describe = (e) => (DESCRIBE[e.kind] ? DESCRIBE[e.kind](e) : e.kind);

// live event log: history, then pushed events; reconnects are handled by EventSource itself
function useLiveEvents(enabled = true) {
  const [events, setEvents] = useState([]);
  const [conn, setConn] = useState("connecting");
  const [fresh, setFresh] = useState(() => new Set());
  useEffect(() => (!enabled ? undefined : openEventStream({
    onHistory: (rows) => setEvents(rows),
    onState: setConn,
    onEvent: (ev) => {
      setEvents((cur) => (cur.some((x) => x.id === ev.id) ? cur : [ev, ...cur].slice(0, 30)));
      setFresh((f) => new Set(f).add(ev.id));
      setTimeout(() => setFresh((f) => { const n = new Set(f); n.delete(ev.id); return n; }), 4000);
    },
  })), [enabled]);
  return { events, conn, fresh };
}

// Scripted replay for DEMO MODE: same event shape as the live stream, flagged `demo: true`.
function useDemoEvents(enabled, restartKey) {
  const [events, setEvents] = useState([]);
  const [fresh, setFresh] = useState(() => new Set());
  useEffect(() => {
    if (!enabled) { setEvents([]); return undefined; }
    let cancelled = false;
    const timers = [];
    let round = 0;
    const play = () => {
      if (cancelled) return;
      round += 1;
      setEvents([]);
      DEMO_SCRIPT.forEach((step, i) => {
        timers.push(setTimeout(() => {
          const ev = { id: `demo-${round}-${i}`, ts: Date.now() / 1000, kind: step.kind, pr_id: step.pr_id, actor: step.actor, data: step.data, demo: true };
          setEvents((cur) => [ev, ...cur].slice(0, 30));
          setFresh((f) => new Set(f).add(ev.id));
          timers.push(setTimeout(() => setFresh((f) => { const n = new Set(f); n.delete(ev.id); return n; }), 4000));
        }, step.at));
      });
      timers.push(setTimeout(play, DEMO_LOOP_MS));
    };
    play();
    return () => { cancelled = true; timers.forEach(clearTimeout); };
  }, [enabled, restartKey]);
  return { events, conn: "demo", fresh };
}

const LINKS_KEY = "platform.projectLinks"; // same list as Settings > Project Links

// "owner/name" from a github.com URL or a bare owner/name; null when it is neither
function parseRepo(input) {
  const m = String(input || "").trim().match(/^(?:https?:\/\/(?:www\.)?github\.com\/)?([\w.-]+)\/([\w.-]+?)(?:\.git)?\/?$/i);
  return m ? `${m[1]}/${m[2]}` : null;
}
const savedRepos = () => {
  const list = JSON.parse(localStorage.getItem(LINKS_KEY) || "[]");
  return (Array.isArray(list) ? list : []).map((l) => parseRepo(l?.url)).filter(Boolean);
};
const DEMO_KEY = "platform.demoMode";
const SNAP_KEY = "platform.lastSnapshot";
const readLS = (k) => { try { return JSON.parse(localStorage.getItem(k) || "null"); } catch { return null; } };
const writeLS = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* storage unavailable */ } };

function ago(ts) {
  const s = Math.max(0, Math.round(Date.now() / 1000 - (typeof ts === "string" ? Date.parse(ts) / 1000 : ts)));
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return `${Math.floor(s / 86400)}d ago`;
}

function Kpi({ label, icon: Icon, children, hint, delay, accent }) {
  return (
    <Reveal delay={delay}>
      <div className="panel lift h-full !p-5">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold uppercase tracking-[0.08em] muted">{label}</span>
          <span className="flex h-8 w-8 items-center justify-center rounded-lg" style={{ background: accent ? "var(--accent)" : "var(--accent-soft)", color: accent ? "#fff" : "var(--accent)" }}>
            <Icon size={15} />
          </span>
        </div>
        <div className="gradient-text mt-4 text-4xl font-semibold tabular-nums">{children}</div>
        <div className="mt-1.5 text-xs muted">{hint}</div>
      </div>
    </Reveal>
  );
}

function Chip({ children, tone }) {
  const [bg, fg] = tone ?? ["rgba(0,0,0,.06)", "#55555b"];
  return <span className="rounded-full px-2.5 py-0.5 text-xs font-medium" style={{ background: bg, color: fg }}>{children}</span>;
}

function CommitFeed({ repos, activeRepo }) {
  const [saved, setSaved] = useState(() => { try { return savedRepos(); } catch { return []; } });
  const [draft, setDraft] = useState("");
  const [formError, setFormError] = useState("");
  // one chip per repository: GitHub names ignore case, and the first spelling (the one set in Discord) wins
  const options = [...[...(activeRepo ? [activeRepo] : []), ...saved, ...githubRepos(repos)]
    .reduce((m, n) => (m.has(n.toLowerCase()) ? m : m.set(n.toLowerCase(), n)), new Map()).values()];
  const [repo, setRepo] = useState(options[0]);
  // links added in Settings (another tab or page) show up here too
  useEffect(() => {
    const sync = () => { try { setSaved(savedRepos()); } catch { /* storage unavailable */ } };
    window.addEventListener("storage", sync);
    window.addEventListener("focus", sync);
    return () => { window.removeEventListener("storage", sync); window.removeEventListener("focus", sync); };
  }, []);
  const addRepo = async (e) => {
    e.preventDefault();
    const name = parseRepo(draft);
    if (!name) { setFormError("Use owner/name or a github.com URL."); return; }
    try {
      await loadCommits(name, 1); // only keep repos GitHub actually knows about
    } catch (err) {
      if (/ 404/.test(String(err?.message))) { setFormError(`${name} was not found on GitHub (or it is private).`); return; }
      // rate limit or offline: keep the link anyway, the feed will say why it cannot load
    }
    try {
      const list = JSON.parse(localStorage.getItem(LINKS_KEY) || "[]");
      const links = Array.isArray(list) ? list : [];
      if (!links.some((l) => parseRepo(l?.url) === name)) {
        links.unshift({ id: crypto.randomUUID(), label: name, url: `https://github.com/${name}` });
        localStorage.setItem(LINKS_KEY, JSON.stringify(links));
      }
    } catch { /* storage unavailable: the repo still works for this session below */ }
    setSaved((cur) => (cur.includes(name) ? cur : [name, ...cur]));
    setRepo(name);
    setDraft("");
    setFormError("");
  };
  // the repo picked in Discord takes over the feed
  useEffect(() => { if (activeRepo) setRepo(activeRepo); }, [activeRepo]);
  const [commits, setCommits] = useState(null);
  const [error, setError] = useState("");
  const [view, setView] = useState("graph");

  useEffect(() => {
    if (view !== "list") return undefined; // the graph has its own live feed; this one would only spend GitHub's hourly limit
    let alive = true;
    setCommits(null);
    setError("");
    const tick = () =>
      loadCommits(repo)
        .then((c) => alive && setCommits(c))
        .catch((e) => alive && setError(/ 404/.test(String(e?.message)) ? `${repo} was not found on GitHub (or it is private).` : "Couldn't reach GitHub (rate limit or offline)."));
    tick();
    const id = setInterval(tick, 120000);
    return () => { alive = false; clearInterval(id); };
  }, [repo, view]);

  return (
    <Reveal className="min-w-0 lg:col-span-3">
      <div className="panel h-full">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="eyebrow">Commit history</p>
            <div className="text-lg font-semibold">{view === "graph" ? "Live commit graph" : "Latest commits"}</div>
            {activeRepo && <div className="text-xs muted">following the repo set in Discord</div>}
          </div>
          <div className="flex flex-wrap gap-1.5">
            {options.map((o) => (
              <button key={o} onClick={() => setRepo(o)} className="chip !font-sans transition"
                style={o === repo ? { background: "var(--accent)", color: "#fff", boxShadow: "none" } : undefined}>{o}</button>
            ))}
          </div>
        </div>
        <form onSubmit={addRepo} className="mb-3 flex gap-2">
          <input value={draft} onChange={(e) => { setDraft(e.target.value); if (formError) setFormError(""); }} aria-label="Add a GitHub repository"
            placeholder="Add a repo: owner/name or github.com URL" className="input !py-1.5 !text-xs" />
          <button type="submit" className="btn-ghost !px-3 !py-1.5 !text-xs">Add</button>
        </form>
        {formError && <p className="mb-2 text-xs" style={{ color: "var(--bad)" }}>{formError}</p>}
        <div className="mb-3 flex gap-1.5" role="tablist" aria-label="History view">
          {[["graph", "Graph"], ["list", "List"]].map(([k, name]) => (
            <button key={k} type="button" role="tab" aria-selected={view === k} onClick={() => setView(k)} className="chip !font-sans transition"
              style={view === k ? { background: "var(--accent)", color: "#fff", boxShadow: "none" } : undefined}>{name}</button>
          ))}
        </div>
        {view === "graph" && repo && <CommitGraph repo={repo} />}
        {view === "list" && error && <p className="text-[0.8125rem]" style={{ color: "var(--bad)" }}>{error}</p>}
        {view === "list" && !commits && !error && <div className="space-y-2">{[0, 1, 2, 3].map((i) => <div key={i} className="skeleton h-10" />)}</div>}
        {view === "list" && commits && (
          <ul className="divide-y">
            {commits.slice(0, 6).map((c) => (
              <li key={c.sha} className="flex items-center gap-3 py-2.5" style={{ borderColor: "var(--line)" }}>
                <GitCommitHorizontal size={16} className="shrink-0" style={{ color: "var(--accent)" }} />
                <div className="min-w-0 flex-1">
                  <a href={c.url} target="_blank" rel="noopener noreferrer" className="block truncate text-sm font-medium hover:underline" title={c.message}>{c.message}</a>
                  <div className="text-xs muted">{c.author} · {c.date ? ago(c.date) : ""}</div>
                </div>
                <code className="chip">{c.sha}</code>
              </li>
            ))}
          </ul>
        )}
      </div>
    </Reveal>
  );
}

function LiveFeed({ events, conn, fresh, onReplay }) {
  const [, setTick] = useState(0);
  useEffect(() => { const id = setInterval(() => setTick((n) => n + 1), 15000); return () => clearInterval(id); }, []);
  const demo = conn === "demo";
  const color = demo ? "bg-violet-500 live-dot" : conn === "live" ? "bg-emerald-500 live-dot" : conn === "down" ? "bg-rose-500" : "bg-slate-400";
  const latest = events[0];
  // an analysis counts as running until its report lands
  const running = latest?.kind === "report_started" || latest?.kind === "repo_selecting" ? latest : null;
  return (
    <Reveal className="min-w-0 lg:col-span-2">
      <div className="panel h-full">
        <div className="mb-3 flex items-center justify-between gap-3">
          <div>
            <p className="eyebrow">{demo ? "Demo replay (scripted, not real activity)" : "Live from Discord"}</p>
            <div className="text-lg font-semibold">What is happening now</div>
          </div>
          <span className="flex items-center gap-2 text-xs muted" role="status">
            <span className={`h-2 w-2 rounded-full ${color}`} />
            {demo ? "DEMO" : conn === "live" ? "Streaming" : conn === "down" ? "Bridge offline" : "Connecting…"}
            {demo && <button type="button" onClick={onReplay} className="chip !font-sans transition" title="Restart the scripted session">Replay</button>}
          </span>
        </div>
        {running && (
          <div className="scanline mb-3 flex items-center gap-3 rounded-2xl px-4 py-3 text-sm font-medium" style={{ background: "var(--accent-soft)", color: "var(--accent-strong)" }}>
            <span className="spinner" /> {describe(running)}
          </div>
        )}
        {events.length === 0 ? (
          <p className="py-6 text-center text-[0.8125rem] muted">
            {demo ? "Starting the demo session…" : conn === "down" ? "The platform bridge is not running, so there is no live activity. Turn on Demo mode above to see how this panel behaves." : "Nothing yet. Try /why, /analyze or /prs in Discord and it will appear here instantly."}
          </p>
        ) : (
          <ul className="max-h-[22rem] space-y-1.5 overflow-auto pr-1">
            {events.map((e) => (
              <li key={e.id} className={`flex items-start gap-3 rounded-xl px-3 py-2 text-[0.8125rem] ${fresh.has(e.id) ? "drop-in flash" : ""}`}
                style={{ background: fresh.has(e.id) ? "var(--accent-soft)" : "rgba(255,255,255,.45)" }}>
                <span className="mt-0.5 shrink-0 rounded-md px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide" style={{ background: "rgba(0,113,227,.12)", color: "var(--accent-strong)" }}>{KIND_LABEL[e.kind] ?? e.kind}</span>
                <span className="min-w-0 flex-1 break-words">{describe(e)}</span>
                <span className="shrink-0 text-xs muted">{e.demo && <b className="mr-1.5 text-[10px] tracking-wide" style={{ color: "#7b4fd6" }}>DEMO</b>}{ago(e.ts)}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </Reveal>
  );
}

export default function Dashboard() {
  const [data, setData] = useState(null);
  const [demo, setDemo] = useState(() => readLS(DEMO_KEY) === true);
  const [replayKey, setReplayKey] = useState(0);
  const real = useLiveEvents(!demo);
  const sim = useDemoEvents(demo, replayKey);
  const { events, conn, fresh } = demo ? sim : real;
  const lastEventId = events[0]?.id ?? 0;
  const toggleDemo = () => setDemo((d) => { writeLS(DEMO_KEY, !d); return !d; });
  const lastKnown = useMemo(() => readLS(SNAP_KEY), []);

  // refetch PRs/repos on a slow timer, and immediately whenever a new event arrives
  useEffect(() => {
    let alive = true;
    loadPlatform().then((d) => alive && setData(d));
    const id = setInterval(() => loadPlatform().then((d) => alive && setData(d)), 30000);
    return () => { alive = false; clearInterval(id); };
  }, [demo ? 0 : lastEventId]);

  // risk and decisions come from the live log, newest wins
  const riskByPr = useMemo(() => {
    const out = {};
    for (const e of [...events].reverse()) if (e.kind === "report" && e.data?.risk) out[e.pr_id] = e.data.risk;
    return out;
  }, [events]);
  const decisionByPr = useMemo(() => {
    const out = {};
    for (const e of [...events].reverse()) if (e.kind === "decision") out[e.pr_id] = e.data?.decision;
    return out;
  }, [events]);

  // remember the last time the real platform answered, so an offline dashboard can say
  // "last seen" instead of showing blanks
  useEffect(() => {
    if (!data?.live || demo) return;
    writeLS(SNAP_KEY, {
      at: Date.now(), prs: data.prs.length, repos: data.repos.length,
      highRisk: Object.values({ ...data.riskByPr, ...riskByPr }).filter((r) => r === "HIGH" || r === "CRITICAL").length,
      analyzed: events.filter((e) => e.kind === "report").length,
    });
  }, [data, demo, riskByPr, events]);

  if (!data) return <LoadingState label="Loading dashboard…" />;

  const hour = new Date().getHours();
  const greeting = hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";
  const highRisk = Object.values({ ...data.riskByPr, ...riskByPr }).filter((r) => r === "HIGH" || r === "CRITICAL").length;
  const llama = HELDOUT.models.llama2;
  const dsHeld = DS.heldout["deepseek-flash"];
  const modeBars = MODES.map((m) => ({ mode: m.label, key: m.key, score: llama.scores[m.key], deepseek: dsHeld.scores[m.key] }));
  const cmpModels = [["llama2", "llama2 (local)"], ["codellama:7b", "codellama:7b (local)"], ["starcoder2:3b", "starcoder2:3b (local)"], ["deepseek-flash", "DeepSeek (API)"]];
  const repoCommits = data.repos.reduce((n, r) => n + (r.counts?.commit ?? 0), 0);
  const nReports = events.filter((e) => e.kind === "report").length;
  const showHighRisk = data.live || demo;
  const seen = lastKnown ? ago(lastKnown.at / 1000) : null;

  return (
    <div className="mx-auto max-w-[1400px] space-y-8 pb-10">
      {/* ---- hero ---- */}
      <section className="flex flex-wrap items-end justify-between gap-6 pt-2">
        <div>
          <div className="rise panel !rounded-full inline-flex items-center gap-2 !px-3.5 !py-1.5 text-xs">
            <span className={`h-1.5 w-1.5 rounded-full ${demo ? "bg-violet-500 live-dot" : conn === "live" ? "live-dot bg-emerald-500" : "bg-amber-500"}`} />
            <span className="muted">{demo ? "DEMO MODE: scripted replay, not real activity" : conn === "live" ? "Streaming live from Discord" : data.live ? "Connecting to the live stream…" : "Platform offline: showing sample data"}</span>
          </div>
          <h1 className="rise mt-4 text-4xl font-semibold leading-[1.05] sm:text-5xl" style={{ "--d": "80ms" }}>
            <span className="gradient-text">{greeting}, </span>
            <span className="live-color">{USER.name.split(" ")[0]}</span>
            <span className="gradient-text">.</span>
          </h1>
          <p className="rise mt-3 max-w-xl text-base muted" style={{ "--d": "160ms" }}>
            What a change might break, and why the code looks the way it does, in one view.
          </p>
        </div>
        <div className="rise flex flex-wrap items-start gap-3" style={{ "--d": "240ms" }}>
          <ModelToggle compact />
          <button type="button" onClick={toggleDemo} aria-pressed={demo} className="btn-ghost !px-5 !py-2.5"
            style={demo ? { background: "rgba(123,79,214,.14)", color: "#6b3fc4", boxShadow: "inset 0 0 0 1px rgba(123,79,214,.4)" } : undefined}>
            <Play size={15} /> Demo mode: {demo ? "on" : "off"}
          </button>
          <Link to="/changeguard/pull-requests" className="btn-primary !px-5 !py-2.5"><GitPullRequest size={15} /> Analyze a PR</Link>
          <Link to="/codeorigin/ask" className="btn-ghost !px-5 !py-2.5">Ask CodeOrigin</Link>
        </div>
      </section>

      {/* ---- KPIs ---- */}
      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-5">
        <Kpi label="Open PRs" icon={GitPullRequest} delay={0} hint={data.prsLive ? "from ChangeGuard git-service" : lastKnown && !demo ? `sample PR list (last live count ${lastKnown.prs}, seen ${seen})` : "sample PR list (platform offline)"}>
          <CountUp to={data.prs.length} />
        </Kpi>
        <Kpi label="High-risk PRs" icon={ShieldAlert} delay={70} accent hint={showHighRisk ? `${nReports} ${nReports === 1 ? "analysis" : "analyses"} run${demo ? " (demo)" : ""}` : lastKnown ? `last seen ${seen} (${lastKnown.analyzed} analyses)` : "needs the platform running"}>
          {showHighRisk ? <CountUp to={highRisk} /> : lastKnown ? <span title="last known value">{lastKnown.highRisk}</span> : "—"}
        </Kpi>
        <Kpi label="Repos indexed" icon={Database} delay={140} hint={`${repoCommits.toLocaleString("en-IN")} commits${data.reposLive ? "" : " (sample)"}`}>
          <CountUp to={data.repos.length} />
        </Kpi>
        <Kpi label="History gain, llama2" icon={TrendingUp} delay={210} hint="local model vs code only, real repo, held-out">
          +{llama.diff.toFixed(2)}
        </Kpi>
        <Kpi label="History gain, DeepSeek" icon={TrendingUp} delay={280} accent hint="API model, same repo and questions">
          +{dsHeld.diff.toFixed(2)}
        </Kpi>
      </section>

      {/* ---- live telemetry ---- */}
      <section>
        <Reveal>
          <div className="panel">
            <p className="eyebrow">Telemetry</p>
            <div className="mb-3 text-lg font-semibold">Live: model calls, latency, tokens, cost and guardrails</div>
            <LiveTelemetry />
          </div>
        </Reveal>
      </section>

      <section className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <LiveFeed events={events} conn={conn} fresh={fresh} onReplay={() => setReplayKey((k) => k + 1)} />
        <CommitFeed repos={data.repos} activeRepo={data.activeRepo} />
      </section>

      {/* ---- CI/CD ---- */}
      <section>
        <Reveal>
          <div className="panel">
            <p className="eyebrow">CI/CD</p>
            <div className="mb-3 text-lg font-semibold">Pipeline runs: what passed, what failed, and why</div>
            <CiPanel repo={data.activeRepo || undefined} />
          </div>
        </Reveal>
      </section>

      {/* ---- ChangeGuard ---- */}
      <section>
        <Reveal className="min-w-0">
          <div className="panel h-full">
            <div className="mb-1 flex items-center justify-between">
              <div>
                <p className="eyebrow">ChangeGuard</p>
                <div className="text-lg font-semibold">Pull requests</div>
              </div>
              <Link to="/changeguard/pull-requests" className="flex items-center gap-1 text-xs muted hover:text-ink">All pull requests <ArrowRight size={12} /></Link>
            </div>
            <ul className="mt-3 divide-y" style={{ borderColor: "var(--line)" }}>
              {data.prs.map((pr) => {
                const risk = riskByPr[pr.id] ?? data.riskByPr[pr.id];
                const decision = decisionByPr[pr.id] ?? data.decisionByPr[pr.id];
                return (
                  <li key={pr.id} className="flex flex-wrap items-center justify-between gap-3 py-3" style={{ borderColor: "var(--line)" }}>
                    <div className="min-w-0">
                      <div className="truncate text-sm font-medium">#{pr.id} {pr.title}</div>
                      <div className="text-xs muted">{pr.author} · <span className="font-mono">{pr.branch}</span></div>
                    </div>
                    <div className="flex items-center gap-2">
                      {risk ? <Chip tone={RISK_STYLE[risk]}>{risk} risk</Chip> : <Chip>Not analyzed</Chip>}
                      {decision && <Chip tone={decision === "approved" ? RISK_STYLE.LOW : RISK_STYLE.MEDIUM}>{decision === "approved" ? "Approved" : "Changes requested"}</Chip>}
                      <Link to={`/changeguard/pull-requests/${pr.id}`} className="text-xs font-medium" style={{ color: "var(--accent)" }}>Analyze →</Link>
                    </div>
                  </li>
                );
              })}
            </ul>
          </div>
        </Reveal>

      </section>

      {/* ---- local models against DeepSeek ---- */}
      <section>
        <Reveal>
          <div className="panel">
            <div className="mb-3 flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="eyebrow">Which model?</p>
                <div className="text-lg font-semibold">Three local models against DeepSeek</div>
                <div className="text-xs muted">Same questions and scoring for every model. The model switch above changes which one answers live.</div>
              </div>
              <span className="flex gap-3 text-xs">
                <Link to="/analytics" className="flex items-center gap-1 muted hover:text-ink"><BarChart3 size={13} /> Charts</Link>
                <Link to="/evaluation" className="flex items-center gap-1 muted hover:text-ink">Evaluation <ArrowRight size={12} /></Link>
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead><tr><th className="th">Model</th><th className="th">History gain (real repo)</th><th className="th">Made-up claims</th><th className="th">PR review score</th><th className="th">Seconds per answer</th><th className="th">Seconds per review</th></tr></thead>
                <tbody>
                  {cmpModels.map(([k, name]) => {
                    const h = DS.heldout[k];
                    const isDs = k === "deepseek-flash";
                    return (
                      <tr key={k} className="border-t" style={{ borderColor: "var(--line)", background: isDs ? "rgba(20,184,166,.09)" : undefined }}>
                        <td className="td font-semibold">{name}</td>
                        <td className="td tabular-nums">{h.diff >= 0 ? "+" : ""}{h.diff.toFixed(2)}</td>
                        <td className="td tabular-nums">{Math.round(h.quality.code_history.unsupported * 100)}%</td>
                        <td className="td tabular-nums">{DS.changeguard.keyfacts[k].overall.toFixed(2)}</td>
                        <td className="td tabular-nums">{h.quality.code_history.latency_s.toFixed(1)}</td>
                        <td className="td tabular-nums">{DS.changeguard.keyfacts[k].latency_mean_s}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <p className="mt-3 text-xs muted">DeepSeek: about 11 US cents for the whole evaluation, and the repository text in each prompt is sent to its servers. Review score is the automatic key-fact rule (the only one DeepSeek has). Demo repository: +0.81 for DeepSeek against +0.42, +0.42, +0.08.</p>
          </div>
        </Reveal>
      </section>

      {/* ---- CodeOrigin ---- */}
      <section className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <Reveal className="min-w-0 lg:col-span-2">
          <div className="panel h-full">
            <div className="mb-1 flex items-start justify-between gap-3">
              <div>
                <p className="eyebrow">CodeOrigin</p>
                <div className="text-lg font-semibold">History makes answers better</div>
                <div className="text-xs muted">Real repository (held-out): correctness on history questions by context mode, llama2 (local) and DeepSeek (API)</div>
              </div>
              <Link to="/analytics" className="flex items-center gap-1 text-xs muted hover:text-ink"><BarChart3 size={13} /> All analytics</Link>
            </div>
            <ResponsiveContainer width="100%" height={240}>
              <BarChart data={modeBars} margin={{ top: 16, right: 8, left: -12, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 6" stroke="rgba(0,0,0,.07)" vertical={false} />
                <XAxis dataKey="mode" tick={{ fontSize: 12, fill: "#55555b" }} axisLine={false} tickLine={false} />
                <YAxis domain={[0, 1]} tick={{ fontSize: 12, fill: "#55555b" }} axisLine={false} tickLine={false} tickFormatter={(v) => `${Math.round(v * 100)}%`} />
                <Tooltip formatter={(v) => `${Math.round(v * 100)}%`} cursor={{ fill: "rgba(0,113,227,.06)" }} contentStyle={{ fontSize: 12, borderRadius: 14, border: "none", background: "rgba(255,255,255,.94)", boxShadow: "0 10px 30px -10px rgba(30,40,90,.3)" }} />
                <Bar dataKey="score" name="llama2" radius={[10, 10, 0, 0]} label={{ position: "top", fontSize: 11, formatter: (v) => `${Math.round(v * 100)}%` }}>
                  {modeBars.map((b) => <Cell key={b.key} fill={MODE_COLOR[b.key]} />)}
                </Bar>
                <Bar dataKey="deepseek" name="DeepSeek" fill="#14b8a6" radius={[10, 10, 0, 0]} label={{ position: "top", fontSize: 11, formatter: (v) => `${Math.round(v * 100)}%` }} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Reveal>

        <div className="min-w-0 space-y-4">
          <Reveal delay={60}>
            <div className="panel">
              <div className="mb-3 text-sm font-semibold">Indexed repositories</div>
              <ul className="space-y-3">
                {data.repos.map((r) => (
                  <li key={r.id ?? r.repo_id} className="text-[0.8125rem]">
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate font-medium">{r.name ?? r.id ?? r.repo_id}</span>
                      <Chip tone={r.status === "ready" ? RISK_STYLE.LOW : RISK_STYLE.MEDIUM}>{r.status}</Chip>
                    </div>
                    <div className="mt-1 flex flex-wrap gap-1">
                      {Object.entries(r.counts ?? {}).filter(([k]) => !k.startsWith("_")).map(([k, v]) => <span key={k} className="chip">{k} {v}</span>)}
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          </Reveal>
          <Reveal delay={120}>
            <div className="panel">
              <div className="mb-3 text-sm font-semibold">Guardrails, enforced in code</div>
              <div className="flex flex-wrap gap-1.5">
                {GUARDS.map(([id, name]) => <span key={id} className="chip !font-sans" title={name}><b className="mr-1" style={{ color: "var(--accent)" }}>{id}</b>{name}</span>)}
              </div>
            </div>
          </Reveal>
        </div>
      </section>

      <ProjectHub services={data.services} />
    </div>
  );
}
