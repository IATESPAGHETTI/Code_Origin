import { useState } from "react";
import { Link } from "react-router-dom";
import { motion } from "framer-motion";
import { api } from "../lib/api.js";
import PageHeader from "../components/PageHeader.jsx";
import ErrorBanner from "../components/ErrorBanner.jsx";
import ChunkCard from "../components/ChunkCard.jsx";
import QueryPipeline from "../components/QueryPipeline.jsx";
import StatusBadge from "../components/StatusBadge.jsx";

const SUGGESTIONS = [
  "Where is authentication implemented?",
  "What services depend on the auth middleware?",
  "Which tests cover the authenticate function?",
  "What could PR #142 affect?",
  "What issues do the open pull requests have?",
];

// Questions about pull requests are answered from ChangeGuard's stored analyses: the repository
// search only indexes files, so it cannot see PRs at all.
const PR_QUESTION = /\b(pull[\s-]?requests?|prs?)\b|#\d+/i;

async function answerFromAnalyses(question) {
  const [{ prs }, { analyses }] = await Promise.all([api.listPRs(), api.listAnalyses()]);
  const asked = [...question.matchAll(/#\s*(\d+)|\bpr\s*(\d+)/gi)].map((m) => m[1] ?? m[2]);
  const shown = asked.length ? prs.filter((p) => asked.includes(String(p.id))) : prs;
  // newest analysis of the same PR in the same repo (old demo-repo PRs share ids like "1")
  const latest = (pr) => analyses
    .filter((a) => String(a.pr_id) === String(pr.id) && (a.payload?.pr?.html_url ?? "") === (pr.html_url ?? ""))
    .sort((a, b) => b.created_at - a.created_at)[0];
  return shown.map((pr) => ({ pr, analysis: latest(pr)?.payload?.analysis ?? null }));
}

function PrFindings({ items }) {
  if (!items.length) return <div className="text-muted">No matching open pull request in the active repository.</div>;
  return (
    <div className="mt-3 space-y-2.5">
      {items.map(({ pr, analysis: a }) => (
        <div key={pr.id} className="rounded-lg bg-surface2/60 border border-border p-3">
          <div className="flex items-center justify-between gap-2">
            <Link to={`/changeguard/pull-requests/${pr.id}`} className="font-medium text-ink hover:underline">#{pr.id} {pr.title}</Link>
            {a && <StatusBadge value={a.risk} />}
          </div>
          {a ? (
            <>
              <div className="text-xs text-muted mt-1">risk score {a.risk_score} · {a.changed_files} files · {a.total_lines_changed} lines · {a.missing_test_areas?.length ?? 0} changed files without tests</div>
              <ul className="list-disc ml-4 mt-2 space-y-1 text-xs">
                {[...(a.reasons ?? []), ...(a.warnings ?? [])].map((r, i) => <li key={i} className="line-clamp-2">{r}</li>)}
              </ul>
            </>
          ) : (
            <div className="text-xs text-muted mt-1">Not analyzed yet. Open it and press Analyze.</div>
          )}
        </div>
      ))}
    </div>
  );
}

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
      if (PR_QUESTION.test(question)) {
        const items = await answerFromAnalyses(question);
        const done = items.filter((i) => i.analysis).length;
        setMessages((m) => [...m, { role: "assistant", text: `From ChangeGuard's stored analyses: ${done} of ${items.length} open pull request(s) analyzed.`, prs: items }]);
        return;
      }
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
              className={`max-w-2xl rounded-xl p-3.5 text-sm ${m.role === "user" ? "bg-accent text-white" : "card"}`}
            >
              <div className="whitespace-pre-wrap">{m.text}</div>
              {m.prs && <PrFindings items={m.prs} />}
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
        <button onClick={() => send()} disabled={busy} className="px-4 py-2.5 rounded-lg bg-accent hover:bg-accent-strong text-white text-sm font-medium disabled:opacity-50">
          Ask
        </button>
      </div>
    </div>
  );
}
