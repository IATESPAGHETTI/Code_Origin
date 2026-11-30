import { useEffect, useRef, useState } from "react";
import { usePoll, since } from "../hooks/usePoll.js";

// Live commit graph, drawn from the insights service: one row per commit, one column per line of development.
// The layout (lanes and edges) is computed by the service; this only draws it, and flashes commits that just arrived.
const LANE = ["#0071e3", "#5e5ce6", "#14b8a6", "#ff9f0a", "#ff375f", "#30b455", "#bf5af2", "#8e8e93"];
const ROW = 38;
const STEP = 18;
const color = (lane) => LANE[lane % LANE.length];
const x = (lane) => 12 + lane * STEP;
const y = (row) => ROW / 2 + row * ROW;

function path(e, rows) {
  const y1 = y(e.from_row), y2 = e.to_row >= rows ? rows * ROW : y(e.to_row);
  const x1 = x(e.from_lane), x2 = x(e.to_lane);
  if (x1 === x2) return `M${x1},${y1} L${x2},${y2}`;
  // a branch leaves or joins within one row, then runs straight in its own lane
  return e.merge
    ? `M${x1},${y1} C${x1},${y1 + ROW * 0.7} ${x2},${y1 + ROW * 0.3} ${x2},${y1 + ROW} L${x2},${y2}`
    : `M${x1},${y1} L${x1},${y2 - ROW} C${x1},${y2 - ROW * 0.3} ${x2},${y2 - ROW * 0.7} ${x2},${y2}`;
}

export default function CommitGraph({ repo, limit = 40, height = 440, compact = false }) {
  const query = `/git/graph?limit=${limit}${repo ? `&repo=${encodeURIComponent(repo)}` : ""}`;
  const { data, error, loading } = usePoll(query, 10000);
  const seen = useRef(null);
  const [fresh, setFresh] = useState(new Set());
  const [, setNow] = useState(0);
  useEffect(() => { const id = setInterval(() => setNow((n) => n + 1), 5000); return () => clearInterval(id); }, []);
  useEffect(() => { seen.current = null; setFresh(new Set()); }, [query]);
  useEffect(() => {
    if (!data) return undefined;
    const shas = data.commits.map((c) => c.sha);
    const added = seen.current ? shas.filter((s) => !seen.current.has(s)) : [];
    seen.current = new Set(shas);
    if (!added.length) return undefined;
    setFresh(new Set(added));
    const id = setTimeout(() => setFresh(new Set()), 8000);
    return () => clearTimeout(id);
  }, [data]);

  if (loading && !data) return <div className="space-y-2" aria-busy="true">{[0, 1, 2, 3, 4].map((i) => <div key={i} className="skeleton h-8" />)}</div>;
  if (!data) return <p className="text-sm" style={{ color: "var(--bad)" }}>{error}</p>;

  const rows = data.commits.length;
  const width = 24 + (Math.min(data.lanes, 10) - 1) * STEP;
  return (
    <div>
      <div className="mb-2 flex flex-wrap items-center gap-2 text-xs muted" role="status">
        <span className={`h-2 w-2 rounded-full ${error || data.stale ? "bg-amber-500" : "bg-emerald-500 live-dot"}`} />
        <b className="text-[color:var(--text)]">{error || data.stale ? "Showing the last copy" : "Live"}</b>
        <span>{data.repo} · {rows} commits · {data.branches.length} {data.branches.length === 1 ? "branch" : "branches"} · fetched {since(data.fetched_at)}, checks every {Math.round(data.refresh_seconds)}s</span>
        {fresh.size > 0 && <span className="chip pop !font-sans" style={{ background: "rgba(48,180,85,.16)", color: "#1a7f3c" }}>{fresh.size} new</span>}
      </div>
      <div className="overflow-auto rounded-2xl" style={{ maxHeight: height }}>
        <div className="relative" style={{ height: rows * ROW }}>
          <svg className="absolute left-0 top-0" width={width} height={rows * ROW} role="img" aria-label={`Commit graph of ${data.repo}`}>
            {data.edges.map((e, i) => <path key={i} d={path(e, rows)} fill="none" stroke={color(e.merge ? e.to_lane : e.from_lane)} strokeWidth="2" opacity="0.8" />)}
            {data.commits.map((c) => (
              <g key={c.sha}>
                {fresh.has(c.sha) && <circle cx={x(c.lane)} cy={y(c.row)} r="9" fill={color(c.lane)} opacity="0.25"><animate attributeName="r" values="6;12;6" dur="1.4s" repeatCount="indefinite" /></circle>}
                <circle cx={x(c.lane)} cy={y(c.row)} r={c.parents.length > 1 ? 5.5 : 4.5} fill={c.parents.length > 1 ? "#fff" : color(c.lane)} stroke={color(c.lane)} strokeWidth="2.5" />
              </g>
            ))}
          </svg>
          {data.commits.map((c) => (
            <a key={c.sha} href={c.url} target="_blank" rel="noopener noreferrer" title={`${c.message}\n${c.sha}`}
              className="absolute right-0 flex items-center gap-2 rounded-lg px-2 text-sm hover:bg-black/[0.04]"
              style={{ left: width + 4, top: c.row * ROW + 2, height: ROW - 4, background: fresh.has(c.sha) ? "rgba(48,180,85,.12)" : undefined }}>
              {c.branches.slice(0, compact ? 1 : 2).map((b) => (
                <span key={b} className="max-w-[5rem] sm:max-w-[9rem] shrink-0 truncate rounded-md px-1.5 py-0.5 text-[0.6875rem] font-semibold" style={{ background: `${color(c.lane)}1f`, color: color(c.lane) }}>{b}</span>
              ))}
              <span className="min-w-0 flex-1 truncate">{c.message}</span>
              {!compact && <span className="hidden shrink-0 text-xs muted md:inline">{c.author}</span>}
              <span className="shrink-0 text-xs muted">{since(c.date)}</span>
              <code className="hidden shrink-0 text-xs muted sm:inline">{c.short}</code>
            </a>
          ))}
        </div>
      </div>
      <p className="mt-2 text-[0.6875rem] muted">Hollow dots are merges. Newest at the top; a line leaving the bottom continues into older history.</p>
    </div>
  );
}
