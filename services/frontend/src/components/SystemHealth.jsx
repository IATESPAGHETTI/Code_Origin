import { useEffect, useState } from "react";
import { URLS } from "../data/projects.js";

const getHealth = () =>
  fetch(`${URLS.bridge}/health/all`).then((r) => {
    if (!r.ok) throw new Error(r.status);
    return r.json();
  });

// Polls the real gateway so the shell shows whether the RAG backend is reachable.
export default function SystemHealth() {
  const [state, setState] = useState(null);

  useEffect(() => {
    let alive = true;
    const tick = () =>
      getHealth()
        .then((h) => alive && setState(h.status === "ok" ? "ok" : "degraded"))
        .catch(() => alive && setState("down"));
    tick();
    const id = setInterval(tick, 15000);
    return () => {
      alive = false;
      clearInterval(id);
    };
  }, []);

  const color = state === "ok" ? "bg-emerald-500" : state === "down" ? "bg-rose-500" : state === "degraded" ? "bg-amber-500" : "bg-slate-400";
  const label = state === "ok" ? "Platform healthy" : state === "down" ? "Platform offline" : state === "degraded" ? "Partially up" : "Checking…";
  return (
    <span className="hidden md:flex items-center gap-2 text-xs muted" role="status">
      <span className={`h-2 w-2 rounded-full ${color} ${state === "ok" ? "live-dot" : ""}`} />
      {label}
    </span>
  );
}
