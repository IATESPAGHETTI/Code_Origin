import { useState } from "react";
import { motion } from "framer-motion";
import StatusBadge from "./StatusBadge.jsx";

// Which tab (per PullRequestDetail's TabBar) shows this service's own
// detail view, if any — spec section 13: clicking a step should open its
// details rather than just sitting there as a static list.
const SERVICE_TAB = {
  "rag-service": "Retrieval Trace",
  "llm-service": "LLM Context",
};

export default function TracePanel({ events, onOpenTab }) {
  const [expanded, setExpanded] = useState(null);

  if (!events || events.length === 0) {
    return <div className="text-sm text-muted">No trace events yet — run Analyze to generate one.</div>;
  }

  return (
    <div className="space-y-0">
      {events.map((ev, i) => {
        const key = ev.id || i;
        const isOpen = expanded === key;
        const hasMetadata = ev.metadata && Object.keys(ev.metadata).length > 0;
        const detailTab = SERVICE_TAB[ev.service];

        return (
          <motion.div
            key={key}
            initial={{ opacity: 0, x: -6 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ duration: 0.2, delay: i * 0.03 }}
            className="flex gap-3"
          >
            <div className="flex flex-col items-center">
              <span
                className={`w-2.5 h-2.5 rounded-full mt-1.5 ${
                  ev.status === "success" ? "bg-low" : ev.status === "failed" ? "bg-critical" : "bg-muted"
                }`}
              />
              {i < events.length - 1 && <span className="w-px flex-1 bg-border" />}
            </div>
            <div className="pb-4 flex-1">
              <button
                onClick={() => hasMetadata && setExpanded(isOpen ? null : key)}
                className="flex items-center gap-2 text-left"
              >
                <span className="text-sm font-medium text-ink">{ev.service}</span>
                <StatusBadge value={ev.status} kind="generic" />
                {hasMetadata && <span className="text-muted text-xs">{isOpen ? "▲" : "▼"}</span>}
              </button>
              <div className="text-xs text-muted mt-0.5">
                {ev.duration_ms != null ? `${ev.duration_ms} ms` : ""}
                {ev.started_at ? ` · ${new Date(ev.started_at * 1000).toLocaleTimeString()}` : ""}
              </div>
              {ev.metadata?.error && (
                <div className="text-xs text-critical mt-1 mono">{ev.metadata.error}</div>
              )}
              {isOpen && hasMetadata && (
                <div className="mt-2 rounded-lg bg-surface2 p-2.5">
                  <pre className="mono text-[11px] whitespace-pre-wrap overflow-x-auto text-ink/80">
                    {JSON.stringify(ev.metadata, null, 2)}
                  </pre>
                  {detailTab && onOpenTab && (
                    <button
                      onClick={() => onOpenTab(detailTab)}
                      className="mt-2 text-xs text-ink underline"
                    >
                      Open in {detailTab} tab →
                    </button>
                  )}
                </div>
              )}
            </div>
          </motion.div>
        );
      })}
    </div>
  );
}
