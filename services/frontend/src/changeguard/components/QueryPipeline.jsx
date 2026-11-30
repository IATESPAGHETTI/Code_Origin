import { useEffect, useRef, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Sparkles, Database, ListOrdered, Layers, BrainCircuit, Check } from "lucide-react";

// Purely a visualization of a real, already-sequential pipeline (rag-service
// docstring: embed -> ChromaDB vector search -> rank -> assemble context ->
// LLM generate) — see rag-service/main.py and embedding-service/main.py.
// api.ask() is one request/response, so the exact per-stage backend timing
// isn't streamed to the client; the first four stages are paced on a fixed
// clock as a best-effort depiction of what's actually happening server-side
// in that order, and the final "Generating" stage is the only one that runs
// for the true, unfaked duration — it holds (with a live elapsed-time
// counter) for exactly as long as the real POST /api/ask is in flight, and
// only advances to "done" when the actual response comes back.
const STAGES = [
  { key: "embed", label: "Embedding your question", detail: "all-MiniLM-L6-v2 · 384 dims", icon: Sparkles, holdMs: 450 },
  { key: "search", label: "Searching ChromaDB", detail: "cosine similarity over indexed chunks", icon: Database, holdMs: 600 },
  { key: "rank", label: "Ranking retrieved chunks", detail: "top-k by relevance score", icon: ListOrdered, holdMs: 450 },
  { key: "context", label: "Assembling LLM context", detail: "evidence + question -> prompt", icon: Layers, holdMs: 400 },
  { key: "generate", label: "Generating with llama2", detail: null, icon: BrainCircuit, holdMs: null },
];

export default function QueryPipeline({ active }) {
  const [stepIndex, setStepIndex] = useState(0);
  const [elapsed, setElapsed] = useState(0);
  const timers = useRef([]);

  useEffect(() => {
    if (!active) return;
    setStepIndex(0);
    setElapsed(0);
    timers.current.forEach(clearTimeout);
    timers.current = [];

    let cumulative = 0;
    for (let i = 1; i < STAGES.length; i++) {
      cumulative += STAGES[i - 1].holdMs;
      timers.current.push(setTimeout(() => setStepIndex(i), cumulative));
    }

    const start = Date.now();
    const tick = setInterval(() => setElapsed((Date.now() - start) / 1000), 100);
    timers.current.push(tick);

    return () => {
      timers.current.forEach((t) => {
        clearTimeout(t);
        clearInterval(t);
      });
    };
  }, [active]);

  if (!active) return null;

  return (
    <div className="card p-4 mb-2">
      <div className="space-y-2.5">
        {STAGES.map((stage, i) => {
          const state = i < stepIndex ? "done" : i === stepIndex ? "active" : "pending";
          const Icon = stage.icon;
          return (
            <div key={stage.key} className="flex items-center gap-3">
              <div
                className={`relative shrink-0 w-7 h-7 rounded-full flex items-center justify-center transition-colors duration-300 ${
                  state === "done"
                    ? "bg-accent text-white"
                    : state === "active"
                    ? "bg-ink text-white"
                    : "bg-surface2 text-muted"
                }`}
              >
                {state === "active" && (
                  <motion.span
                    className="absolute inset-0 rounded-full bg-ink"
                    animate={{ opacity: [0.5, 0, 0.5], scale: [1, 1.5, 1] }}
                    transition={{ duration: 1.4, repeat: Infinity, ease: "easeInOut" }}
                  />
                )}
                <span className="relative z-10">
                  {state === "done" ? <Check size={14} /> : <Icon size={14} />}
                </span>
              </div>
              <div className="min-w-0 flex-1">
                <div className={`text-xs font-medium transition-colors ${state === "pending" ? "text-muted" : "text-ink"}`}>
                  {stage.label}
                  {stage.key === "generate" && state === "active" && (
                    <span className="mono text-muted font-normal"> · {elapsed.toFixed(1)}s</span>
                  )}
                </div>
                <AnimatePresence>
                  {state !== "pending" && stage.detail && (
                    <motion.div
                      initial={{ opacity: 0, height: 0 }}
                      animate={{ opacity: 1, height: "auto" }}
                      exit={{ opacity: 0, height: 0 }}
                      className="text-[11px] text-muted overflow-hidden"
                    >
                      {stage.detail}
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
