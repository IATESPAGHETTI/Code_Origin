import { useState } from "react";
import { motion } from "framer-motion";
import { api } from "../lib/api.js";
import PageHeader from "../components/PageHeader.jsx";
import ErrorBanner from "../components/ErrorBanner.jsx";
import ChunkCard from "../components/ChunkCard.jsx";
import QueryPipeline from "../components/QueryPipeline.jsx";

const SUGGESTIONS = [
  "Where is authentication implemented?",
  "What services depend on the auth middleware?",
  "Which tests cover the authenticate function?",
  "What could PR #142 affect?",
];

export default function Assistant() {
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  async function send(q) {
    const question = q || input;
    if (!question.trim()) return;
    setInput("");
    setError(null);
    setMessages((m) => [...m, { role: "user", text: question }]);
    setBusy(true);
    try {
      const result = await api.ask(question);
      setMessages((m) => [...m, { role: "assistant", text: result.answer, sources: result.sources, retrieval: result.retrieval }]);
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col h-[calc(100vh-100px)]">
      <PageHeader title="Developer Assistant" subtitle="Ask about the codebase — every answer is grounded in retrieved source, never a guess." />
      <ErrorBanner error={error} />

      {messages.length === 0 && (
        <div className="flex flex-wrap gap-2 mb-4">
          {SUGGESTIONS.map((s) => (
            <button key={s} onClick={() => send(s)} className="text-xs px-3 py-1.5 rounded-full border border-border text-muted hover:text-ink hover:border-accent">
              {s}
            </button>
          ))}
        </div>
      )}

      <div className="flex-1 overflow-y-auto space-y-4 mb-4">
        {messages.map((m, i) => (
          <div key={i} className={m.role === "user" ? "flex justify-end" : ""}>
            <motion.div
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.25 }}
              className={`max-w-2xl rounded-xl p-3.5 text-sm ${m.role === "user" ? "bg-accent text-ink" : "card"}`}
            >
              <div className="whitespace-pre-wrap">{m.text}</div>
              {m.sources && (
                <div className="mt-3 space-y-1.5">
                  {(m.retrieval?.results ?? m.sources).map((s, j) => (
                    <motion.div
                      key={s.chunk_id ?? j}
                      initial={{ opacity: 0, x: -8 }}
                      animate={{ opacity: 1, x: 0 }}
                      transition={{ duration: 0.25, delay: j * 0.08 }}
                    >
                      <ChunkCard result={{ rank: j + 1, ...s }} />
                    </motion.div>
                  ))}
                </div>
              )}
            </motion.div>
          </div>
        ))}
        <QueryPipeline active={busy} />
      </div>

      <div className="flex gap-2">
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && send()}
          placeholder="Ask about the repository…"
          className="flex-1 bg-surface2 border border-border rounded-lg px-3.5 py-2.5 text-sm outline-none focus:border-accent"
        />
        <button onClick={() => send()} disabled={busy} className="px-4 py-2.5 rounded-lg bg-accent hover:bg-accentdark text-ink text-sm font-medium disabled:opacity-50">
          Ask
        </button>
      </div>
    </div>
  );
}
