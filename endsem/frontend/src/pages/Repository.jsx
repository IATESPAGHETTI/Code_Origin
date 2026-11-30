import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { api } from "../lib/api.js";
import LoadingState from "../components/LoadingState.jsx";
import ErrorBanner from "../components/ErrorBanner.jsx";
import ChunkCard from "../components/ChunkCard.jsx";

export default function Repository() {
  const { file } = useParams();
  const navigate = useNavigate();
  const [tree, setTree] = useState([]);
  const [content, setContent] = useState("");
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(true);
  const [question, setQuestion] = useState("");
  const [asking, setAsking] = useState(false);
  const [answer, setAnswer] = useState(null);

  useEffect(() => {
    api.repoTree().then((d) => setTree(d.files)).catch(setError).finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    if (!file) {
      setContent("");
      return;
    }
    api.repoFile(decodeURIComponent(file)).then((d) => setContent(d.content)).catch(setError);
  }, [file]);

  async function askAboutCode() {
    if (!question.trim()) return;
    setAsking(true);
    setAnswer(null);
    try {
      const q = file ? `${question} (regarding ${decodeURIComponent(file)})` : question;
      const result = await api.ask(q);
      setAnswer(result);
    } catch (e) {
      setError(e);
    } finally {
      setAsking(false);
    }
  }

  if (loading) return <LoadingState />;

  return (
    <div>
      <div className="mb-4">
        <h1 className="text-xl font-semibold">Code Workspace</h1>
        <p className="text-sm text-muted mt-1">Browse demo-repo and ask the assistant about any file.</p>
      </div>
      <ErrorBanner error={error} />
      <div className="grid grid-cols-[220px_1fr_320px] gap-4 h-[calc(100vh-160px)]">
        <div className="card p-3 overflow-y-auto">
          <div className="text-xs uppercase text-muted mb-2 px-1">Files</div>
          {tree.map((f) => (
            <button
              key={f}
              onClick={() => navigate(`/repository/${encodeURIComponent(f)}`)}
              className={`block w-full text-left px-2 py-1.5 rounded-md text-xs mono truncate ${
                file && decodeURIComponent(file) === f ? "bg-surface2 text-ink" : "text-muted hover:text-ink hover:bg-surface2/60"
              }`}
              title={f}
            >
              {f}
            </button>
          ))}
        </div>

        <div className="card overflow-hidden flex flex-col">
          <div className="px-4 py-2.5 border-b border-border text-xs mono text-muted">
            {file ? decodeURIComponent(file) : "Select a file"}
          </div>
          <pre className="flex-1 overflow-auto p-4 text-xs mono leading-relaxed">{content || "// select a file from the tree"}</pre>
        </div>

        <div className="card p-4 flex flex-col">
          <div className="text-sm font-medium mb-2">Ask about this code</div>
          <textarea
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="e.g. Where is this function called?"
            className="bg-surface2 border border-border rounded-lg p-2.5 text-sm resize-none h-20 mb-2 outline-none focus:border-accent"
          />
          <button
            onClick={askAboutCode}
            disabled={asking}
            className="px-3 py-1.5 rounded-lg bg-accent hover:bg-accentdark text-ink text-sm font-medium disabled:opacity-50 mb-3"
          >
            {asking ? "Asking…" : "Ask"}
          </button>
          <div className="flex-1 overflow-y-auto">
            {answer && (
              <div>
                <div className="text-sm whitespace-pre-wrap mb-3">{answer.answer}</div>
                <div className="text-xs uppercase text-muted mb-1.5">
                  Retrieved context ({answer.retrieval?.results?.length ?? answer.sources.length} chunks, strategy: {answer.retrieval?.strategy ?? "?"})
                </div>
                <div className="space-y-1.5">
                  {(answer.retrieval?.results ?? answer.sources).map((s, i) => (
                    <ChunkCard key={s.chunk_id ?? i} result={{ rank: i + 1, ...s }} />
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
