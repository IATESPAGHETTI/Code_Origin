import { useEffect, useState } from "react";
import { URLS } from "../data/projects.js";

/** Polls the insights service. Keeps the last good answer when a refresh fails, and pauses while the tab is hidden. */
export function usePoll(path, ms) {
  const [state, setState] = useState({ data: null, error: null, loading: true });
  useEffect(() => {
    let alive = true;
    let timer = null;
    setState({ data: null, error: null, loading: true });
    const tick = async () => {
      if (!document.hidden) {
        try {
          const r = await fetch(`${URLS.insights}${path}`);
          const body = await r.json().catch(() => ({}));
          if (!r.ok) throw new Error(body.detail || `insights answered ${r.status}`);
          if (alive) setState({ data: body, error: null, loading: false });
        } catch (e) {
          const msg = e instanceof TypeError ? "The insights service is not reachable (port 8500)." : e.message;
          if (alive) setState((s) => ({ ...s, error: msg, loading: false }));
        }
      }
      if (alive) timer = setTimeout(tick, ms);
    };
    tick();
    return () => { alive = false; clearTimeout(timer); };
  }, [path, ms]);
  return state;
}

export function since(ts) {
  const s = Math.max(0, Math.round((Date.now() - (typeof ts === "number" ? ts * 1000 : Date.parse(ts))) / 1000));
  if (s < 5) return "just now";
  if (s < 60) return `${s}s ago`;
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return `${Math.floor(s / 86400)}d ago`;
}
