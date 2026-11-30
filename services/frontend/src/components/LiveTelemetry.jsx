import { ResponsiveContainer, AreaChart, Area, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip } from "recharts";
import { ExternalLink } from "lucide-react";
import { usePoll, since } from "../hooks/usePoll.js";

// Live telemetry: every model call (OpenTelemetry spans from the model router) plus the gateways' Prometheus counters.
const jaeger = `http://${typeof window !== "undefined" ? window.location.hostname : "localhost"}:16686`;
const traceUrl = import.meta.env.VITE_TRACE_URL || jaeger;
const sec = (ms) => (ms >= 1000 ? `${(ms / 1000).toFixed(1)} s` : `${ms} ms`);
const k = (n) => (n >= 10000 ? `${(n / 1000).toFixed(1)}k` : n.toLocaleString("en-IN"));
const clock = (t) => new Date(t * 1000).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });
const tip = { contentStyle: { fontSize: 12, borderRadius: 14, border: "none", background: "rgba(255,255,255,.95)", boxShadow: "0 10px 30px -10px rgba(30,40,90,.3)" } };
const axis = { tick: { fontSize: 10, fill: "#55555b" }, axisLine: false, tickLine: false };

function Tile({ label, value, hint, bad }) {
  return (
    <div className="rounded-2xl p-3" style={{ background: bad ? "rgba(255,69,58,.1)" : "rgba(0,0,0,.04)" }}>
      <div className="text-[0.6875rem] font-semibold uppercase tracking-[0.06em] muted">{label}</div>
      <div className="mt-1 text-2xl font-semibold tabular-nums">{value}</div>
      <div className="text-[0.6875rem] muted">{hint}</div>
    </div>
  );
}

function Chart({ title, children }) {
  return (
    <div className="min-w-0">
      <div className="mb-1 text-xs font-semibold muted">{title}</div>
      <ResponsiveContainer width="100%" height={150}>{children}</ResponsiveContainer>
    </div>
  );
}

export default function LiveTelemetry() {
  const { data, error, loading } = usePoll("/telemetry/live?minutes=15", 3000);
  if (loading && !data) return <div className="skeleton h-56" aria-busy="true" />;
  if (!data) return <p className="text-sm" style={{ color: "var(--bad)" }}>{error}</p>;
  const llm = data.llm;
  const w = llm?.window;
  const series = (llm?.series ?? []).map((b) => ({ time: clock(b.t), calls: b.calls, errors: b.errors, latency: +(b.latency_avg_ms / 1000).toFixed(2), tokens: b.tokens_in + b.tokens_out }));
  const up = data.services.filter((s) => s.up).length;
  const co = data.codeorigin;
  const guards = Object.entries(co?.guardrails ?? {});
  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center gap-2 text-xs muted" role="status">
        <span className={`h-2 w-2 rounded-full ${error || Object.keys(data.errors).length ? "bg-amber-500" : "bg-emerald-500 live-dot"}`} />
        <b className="text-[color:var(--text)]">{error ? "Reconnecting" : "Live"}</b>
        <span>updated {since(data.at)}, every 3s · last 15 minutes</span>
        <span>· OpenTelemetry {llm?.otel.exporting ? "exporting spans" : "not exporting"}</span>
        {llm?.otel.exporting && <a href={traceUrl} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1 hover:underline" style={{ color: "var(--accent)" }}>Jaeger traces <ExternalLink size={11} /></a>}
        {llm?.otel.langfuse && <a href={llm.otel.langfuse} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1 hover:underline" style={{ color: "var(--accent)" }}>Langfuse <ExternalLink size={11} /></a>}
        {[["Grafana", 3005], ["Prometheus", 9095]].map(([name, port]) => <a key={name} href={`http://${window.location.hostname}:${port}`} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1 hover:underline" style={{ color: "var(--accent)" }}>{name} <ExternalLink size={11} /></a>)}
        {Object.entries(data.errors).map(([n]) => <span key={n} style={{ color: "#9a5b00" }}>{n} unreachable</span>)}
      </div>

      {llm ? (
        <>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">
            <Tile label="Model calls" value={w.calls} hint="last 15 min" />
            <Tile label="Avg latency" value={w.calls ? sec(w.latency_avg_ms) : "-"} hint={w.calls ? `p95 ${sec(w.latency_p95_ms)}` : "no calls yet"} />
            <Tile label="Tokens in" value={k(w.tokens_in)} hint="prompt" />
            <Tile label="Tokens out" value={k(w.tokens_out)} hint="answer" />
            <Tile label="Est. cost" value={`$${w.cost_usd.toFixed(4)}`} hint="DeepSeek list price" />
            <Tile label="Errors" value={w.errors} hint={w.errors ? "see recent calls" : "none"} bad={w.errors > 0} />
          </div>
          <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-3">
            <Chart title="Calls per 30 s">
              <BarChart data={series} margin={{ left: -28, right: 4 }}><CartesianGrid strokeDasharray="3 6" stroke="rgba(0,0,0,.07)" vertical={false} /><XAxis dataKey="time" {...axis} minTickGap={40} /><YAxis {...axis} allowDecimals={false} /><Tooltip {...tip} /><Bar dataKey="calls" fill="#0071e3" radius={[4, 4, 0, 0]} isAnimationActive={false} /><Bar dataKey="errors" fill="#ff453a" radius={[4, 4, 0, 0]} isAnimationActive={false} /></BarChart>
            </Chart>
            <Chart title="Average latency (s)">
              <AreaChart data={series} margin={{ left: -28, right: 4 }}><CartesianGrid strokeDasharray="3 6" stroke="rgba(0,0,0,.07)" vertical={false} /><XAxis dataKey="time" {...axis} minTickGap={40} /><YAxis {...axis} /><Tooltip {...tip} /><Area dataKey="latency" stroke="#5e5ce6" fill="#5e5ce6" fillOpacity={0.18} isAnimationActive={false} /></AreaChart>
            </Chart>
            <Chart title="Tokens per 30 s">
              <AreaChart data={series} margin={{ left: -16, right: 4 }}><CartesianGrid strokeDasharray="3 6" stroke="rgba(0,0,0,.07)" vertical={false} /><XAxis dataKey="time" {...axis} minTickGap={40} /><YAxis {...axis} allowDecimals={false} /><Tooltip {...tip} /><Area dataKey="tokens" stroke="#14b8a6" fill="#14b8a6" fillOpacity={0.2} isAnimationActive={false} /></AreaChart>
            </Chart>
          </div>
          <div className="mt-4 overflow-x-auto">
            <div className="mb-1 text-xs font-semibold muted">Recent model calls</div>
            <table className="w-full text-xs">
              <thead><tr><th className="th">When</th><th className="th">Caller</th><th className="th">Model</th><th className="th">Latency</th><th className="th">Tokens in / out</th><th className="th">Result</th></tr></thead>
              <tbody>
                {llm.recent.slice(0, 8).map((e, i) => (
                  <tr key={`${e.ts}-${i}`} className="border-t" style={{ borderColor: "var(--line)" }}>
                    <td className="td !text-xs">{since(e.ts)}</td><td className="td !text-xs font-medium">{e.caller}</td><td className="td !text-xs">{e.model}</td>
                    <td className="td !text-xs tabular-nums">{sec(e.latency_ms)}</td><td className="td !text-xs tabular-nums">{e.tokens_in} / {e.tokens_out}</td>
                    <td className="td !text-xs">{e.ok ? <span style={{ color: "#1a7f3c" }}>ok</span> : <span style={{ color: "#c0262f" }} title={e.error}>{e.error?.slice(0, 60)}</span>}{e.trace_id && <a href={`${traceUrl}/trace/${e.trace_id}`} target="_blank" rel="noopener noreferrer" className="ml-2 hover:underline" style={{ color: "var(--accent)" }}>trace</a>}</td>
                  </tr>
                ))}
                {llm.recent.length === 0 && <tr><td className="td muted" colSpan={6}>No model calls yet. Ask a question or analyse a pull request and it appears here within seconds.</td></tr>}
              </tbody>
            </table>
          </div>
        </>
      ) : <p className="text-sm" style={{ color: "var(--bad)" }}>The model router is not reachable, so there is no model telemetry.</p>}

      <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-3">
        <div>
          <div className="mb-1.5 text-xs font-semibold muted">Services up: {up} of {data.services.length}</div>
          <div className="flex flex-wrap gap-1.5">
            {data.services.map((s) => <span key={`${s.system}-${s.name}`} title={s.system} className="flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[0.6875rem]" style={{ background: "rgba(0,0,0,.05)" }}><span className={`h-1.5 w-1.5 rounded-full ${s.up ? "bg-emerald-500" : "bg-rose-500"}`} />{s.system === "ChangeGuard" ? "CG" : "CO"} {s.name}</span>)}
          </div>
        </div>
        <div>
          <div className="mb-1.5 text-xs font-semibold muted">CodeOrigin guardrails since start</div>
          {guards.length === 0 && <p className="text-xs muted">None has fired yet.</p>}
          <div className="flex flex-wrap gap-1.5">{guards.map(([g, n]) => <span key={g} className="chip !font-sans">{g}: <b className="ml-1">{n}</b></span>)}</div>
        </div>
        <div>
          <div className="mb-1.5 text-xs font-semibold muted">CodeOrigin requests by route</div>
          <ul className="space-y-1 text-xs">
            {(co?.routes ?? []).slice(0, 5).map((r) => <li key={r.route} className="flex justify-between gap-3"><code className="truncate">{r.route}</code><span className="shrink-0 tabular-nums muted">{r.requests} · {r.avg_ms != null ? sec(r.avg_ms) : "-"}{r.errors ? ` · ${r.errors} errors` : ""}</span></li>)}
            {(!co || co.routes.length === 0) && <li className="muted">No traffic yet.</li>}
          </ul>
        </div>
      </div>
    </div>
  );
}
