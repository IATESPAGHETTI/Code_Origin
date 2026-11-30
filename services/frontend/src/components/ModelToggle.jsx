import { useCallback, useEffect, useState } from "react";
import { Cpu, Cloud } from "lucide-react";
import { URLS } from "../data/projects.js";

// Switches ChangeGuard and CodeOrigin between local Ollama and the DeepSeek API through the
// llm-router container (llm-router/). The API key lives in llm-router/.env, never in the browser.
async function router(path, init) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), init?.timeoutMs ?? 6000);
  try {
    const res = await fetch(`${URLS.llmRouter}${path}`, { ...init, signal: ctrl.signal, headers: { "Content-Type": "application/json" } });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(typeof body.detail === "string" ? body.detail : `router answered ${res.status}`);
    return body;
  } finally {
    clearTimeout(timer);
  }
}

const OPTIONS = [
  { id: "local", label: "Local", sub: "Ollama on this laptop", Icon: Cpu },
  { id: "deepseek", label: "DeepSeek API", sub: "cloud, much faster", Icon: Cloud },
];

export default function ModelToggle({ compact = false }) {
  const [info, setInfo] = useState(null);
  const [offline, setOffline] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [test, setTest] = useState(null);

  const refresh = useCallback(() => router("/provider")
    .then((d) => { setInfo(d); setOffline(false); })
    .catch(() => setOffline(true)), []);

  useEffect(() => {
    refresh();
    const id = setInterval(refresh, 15000);
    return () => clearInterval(id);
  }, [refresh]);

  async function choose(provider) {
    if (busy || info?.provider === provider) return;
    setBusy(true); setError(""); setTest(null);
    try {
      setInfo(await router("/provider", { method: "POST", body: JSON.stringify({ provider }) }));
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  async function runTest() {
    setBusy(true); setError(""); setTest(null);
    try {
      setTest(await router("/provider/test", { method: "POST", body: JSON.stringify({}), timeoutMs: 30000 }));
    } catch (e) {
      setTest({ ok: false, error: e.message });
    } finally {
      setBusy(false);
    }
  }

  if (offline && !info) {
    return <span className="panel !rounded-full !px-3.5 !py-2 text-xs muted" title="Start it with llm-router/up.ps1">Model router not running</span>;
  }
  const current = info?.provider ?? "local";
  const noKey = info && !info.deepseek_configured;

  const segments = (
    <div role="group" aria-label="AI model" className="inline-flex rounded-full p-0.5" style={{ background: "rgba(120,120,128,.14)" }}>
      {OPTIONS.map(({ id, label, Icon }) => {
        const on = current === id;
        const disabled = busy || (id === "deepseek" && noKey);
        return (
          <button key={id} type="button" onClick={() => choose(id)} disabled={disabled} aria-pressed={on}
            title={id === "deepseek" && noKey ? "Add DEEPSEEK_API_KEY to llm-router/.env, then run llm-router/up.ps1" : undefined}
            className="inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-medium transition disabled:opacity-50"
            style={on ? { background: "var(--accent, #0a84ff)", color: "#fff" } : undefined}>
            <Icon size={13} /> {label}
          </button>
        );
      })}
    </div>
  );

  if (compact) {
    return (
      <div className="flex flex-col items-start gap-1">
        {segments}
        {error && <span className="text-[0.6875rem]" style={{ color: "var(--bad)" }}>{error}</span>}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {segments}
      <ul className="space-y-1 text-[0.8125rem] muted">
        <li>Applies to both ChangeGuard and CodeOrigin, from the next question on.</li>
        <li>Local: {info?.local_reachable ? "Ollama is reachable." : "Ollama is not reachable."}</li>
        <li>
          DeepSeek: {info?.deepseek_configured ? `key loaded, model ${info.deepseek_model}.` : "no key yet. Copy llm-router/.env.example to llm-router/.env, add your key, then run llm-router/up.ps1."}
        </li>
        {info?.usage?.requests > 0 && (
          <li>This session on DeepSeek: {info.usage.requests} calls, {info.usage.tokens_in.toLocaleString()} tokens in, {info.usage.tokens_out.toLocaleString()} out{info.usage.errors ? `, ${info.usage.errors} errors` : ""}.</li>
        )}
      </ul>
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" onClick={runTest} disabled={busy} className="btn-ghost !px-4 !py-2 text-xs disabled:opacity-50">
          {busy ? "Working…" : `Test ${current === "deepseek" ? "DeepSeek" : "local model"}`}
        </button>
        {test && (
          <span className="text-xs" style={{ color: test.ok ? "#1a7f3c" : "var(--bad)" }} role="status">
            {test.ok ? `Works (${test.latency_ms} ms): ${test.reply}` : `Failed: ${test.error}`}
          </span>
        )}
        {error && <span className="text-xs" style={{ color: "var(--bad)" }}>{error}</span>}
      </div>
    </div>
  );
}
