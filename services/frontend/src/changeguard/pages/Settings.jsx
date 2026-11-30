import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { motion, AnimatePresence } from "framer-motion";
import { Github, ExternalLink, Plus, Trash2, Loader2, PlayCircle, CheckCircle2 } from "lucide-react";
import { api, API_BASE } from "../lib/api.js";
import PageHeader from "../components/PageHeader.jsx";
import LoadingState from "../components/LoadingState.jsx";
import ErrorBanner from "../components/ErrorBanner.jsx";

export default function Settings() {
  const [config, setConfig] = useState(null);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch(`${API_BASE}/api/llm/config`)
      .then((r) => r.json())
      .then(setConfig)
      .catch(setError)
      .finally(() => setLoading(false));
  }, []);

  return (
    <div>
      <PageHeader title="Settings" subtitle="Configuration is env-var driven — nothing below is editable from the UI on purpose." />
      <ErrorBanner error={error} />

      <div className="card p-5 mb-5">
        <div className="text-sm font-medium mb-3">API Gateway</div>
        <div className="text-xs mono text-muted">{API_BASE}</div>
      </div>

      <div className="card p-5">
        <div className="text-sm font-medium mb-3">Model configuration (per task)</div>
        {loading ? (
          <LoadingState />
        ) : config ? (
          <table className="w-full text-sm">
            <tbody>
              {Object.entries(config.model_config).map(([task, model]) => (
                <tr key={task} className="border-t border-border">
                  <td className="py-2 text-muted">{task}</td>
                  <td className="py-2 mono text-ink">{model}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <div className="text-sm text-muted">llm-service unreachable.</div>
        )}
        <p className="text-xs text-muted mt-3">
          Set via <span className="mono">MODEL_RISK_ANALYSIS</span>, <span className="mono">MODEL_TEST_GENERATION</span>, etc. in
          docker-compose.yml — see DEVELOPER_WORKFLOW.md.
        </p>
      </div>

      <TestRepoLinks />
    </div>
  );
}

const LINKS_STORAGE_KEY = "changeguard.testRepoLinks";

function loadStoredLinks() {
  try {
    const raw = localStorage.getItem(LINKS_STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : null;
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function isLikelyGithubUrl(value) {
  try {
    const url = new URL(value);
    return /(^|\.)github\.com$/i.test(url.hostname);
  } catch {
    return false;
  }
}

const ANALYZE_STEPS = [
  "Cloning repository…",
  "Discovering pull requests…",
  "Indexing for the Assistant…",
];

function TestRepoLinks() {
  const navigate = useNavigate();
  const [links, setLinks] = useState(loadStoredLinks);
  const [label, setLabel] = useState("");
  const [url, setUrl] = useState("");
  const [error, setError] = useState("");

  // Which link's inline "Analyze" panel is open, keyed by link id.
  const [openPanelId, setOpenPanelId] = useState(null);
  // Token lives only in component state, never localStorage, and is
  // cleared the moment the configure call fires (success or failure).
  const [tokenDraft, setTokenDraft] = useState("");
  const [analyzingId, setAnalyzingId] = useState(null);
  const [stepIndex, setStepIndex] = useState(0);
  const [analyzeError, setAnalyzeError] = useState(null);
  const [analyzeResult, setAnalyzeResult] = useState(null);

  useEffect(() => {
    try {
      localStorage.setItem(LINKS_STORAGE_KEY, JSON.stringify(links));
    } catch {
      // localStorage unavailable — links just won't persist across reloads
    }
  }, [links]);

  function addLink(e) {
    e.preventDefault();
    const trimmedUrl = url.trim();
    if (!trimmedUrl) {
      setError("Paste a repo URL first.");
      return;
    }
    if (!isLikelyGithubUrl(trimmedUrl)) {
      setError("That doesn't look like a github.com URL.");
      return;
    }
    setLinks((ls) => [
      {
        id: crypto.randomUUID(),
        label: label.trim() || trimmedUrl.replace(/^https?:\/\/(www\.)?github\.com\//i, ""),
        url: trimmedUrl,
      },
      ...ls,
    ]);
    setLabel("");
    setUrl("");
    setError("");
  }

  function removeLink(id) {
    setLinks((ls) => ls.filter((l) => l.id !== id));
    if (openPanelId === id) setOpenPanelId(null);
  }

  function togglePanel(id) {
    setAnalyzeError(null);
    setAnalyzeResult(null);
    setTokenDraft("");
    setOpenPanelId((cur) => (cur === id ? null : id));
  }

  async function analyzeLink(link) {
    setAnalyzingId(link.id);
    setAnalyzeError(null);
    setAnalyzeResult(null);
    setStepIndex(0);

    const token = tokenDraft.trim() || undefined;
    // Clear the token from state immediately — never persisted, and not
    // needed again once the call is in flight.
    setTokenDraft("");

    const stepTimer = setInterval(() => {
      setStepIndex((i) => Math.min(i + 1, ANALYZE_STEPS.length - 1));
    }, 1400);

    try {
      const result = await api.configureRepo(link.url, token);
      clearInterval(stepTimer);
      setStepIndex(ANALYZE_STEPS.length - 1);
      setAnalyzeResult(result);
      setAnalyzingId(null);
      navigate("/changeguard/pull-requests");
    } catch (e) {
      clearInterval(stepTimer);
      setAnalyzingId(null);
      setAnalyzeError(e);
    }
  }

  return (
    <div className="card p-5 mt-5">
      <div className="text-sm font-medium mb-1">Test repositories</div>
      <p className="text-xs text-muted mb-4">
        Bookmark GitHub repos, then hit Analyze to actually point the running stack at one: git-service clones
        it into the shared repo volume, fetches its real PRs from the GitHub API, and triggers a rag-service
        re-index — all from one click. The active repo is shown at the bottom of the sidebar.
      </p>

      <form onSubmit={addLink} className="flex flex-col sm:flex-row gap-2 mb-2">
        <input
          value={label}
          onChange={(e) => setLabel(e.target.value)}
          placeholder="Label (optional)"
          className="bg-surface2 border border-border rounded-lg px-3 py-2 text-sm text-ink placeholder:text-muted outline-none sm:w-40"
        />
        <input
          value={url}
          onChange={(e) => {
            setUrl(e.target.value);
            if (error) setError("");
          }}
          placeholder="https://github.com/owner/repo"
          className="bg-surface2 border border-border rounded-lg px-3 py-2 text-sm text-ink placeholder:text-muted outline-none flex-1"
        />
        <motion.button
          type="submit"
          whileHover={{ scale: 1.03 }}
          whileTap={{ scale: 0.97 }}
          className="flex items-center justify-center gap-1.5 text-sm font-medium bg-ink text-white px-4 py-2 rounded-lg hover:opacity-85 transition-opacity shrink-0"
        >
          <Plus size={15} />
          Add
        </motion.button>
      </form>
      {error && <p className="text-xs text-red-500 mb-3">{error}</p>}

      <div className="mt-4">
        {links.length === 0 ? (
          <p className="text-sm text-muted py-6 text-center">No repos added yet.</p>
        ) : (
          <ul className="space-y-1">
            <AnimatePresence initial={false}>
              {links.map((l) => (
                <motion.li
                  key={l.id}
                  layout
                  initial={{ opacity: 0, y: -6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, x: -8 }}
                  transition={{ duration: 0.2 }}
                  className="py-2.5 border-t border-border first:border-0"
                >
                  <div className="flex items-center justify-between gap-3">
                    <a
                      href={l.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex items-center gap-2 min-w-0 text-sm text-ink hover:opacity-70 transition-opacity"
                    >
                      <Github size={15} className="shrink-0 text-muted" />
                      <span className="truncate font-medium mono">{l.label}</span>
                      <ExternalLink size={12} className="shrink-0 text-muted" />
                    </a>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        onClick={() => togglePanel(l.id)}
                        className="flex items-center gap-1.5 text-xs font-medium text-ink bg-surface2 hover:bg-border px-2.5 py-1.5 rounded-lg transition-colors"
                      >
                        <PlayCircle size={13} />
                        Analyze
                      </button>
                      <button
                        onClick={() => removeLink(l.id)}
                        className="text-muted hover:text-red-500 transition-colors p-1"
                        aria-label={`Remove ${l.label}`}
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>

                  <AnimatePresence initial={false}>
                    {openPanelId === l.id && (
                      <motion.div
                        initial={{ opacity: 0, height: 0 }}
                        animate={{ opacity: 1, height: "auto" }}
                        exit={{ opacity: 0, height: 0 }}
                        className="overflow-hidden"
                      >
                        <div className="mt-3 mb-1 bg-surface2/60 border border-border rounded-lg p-3">
                          {analyzingId === l.id ? (
                            <div className="flex items-center gap-2 text-sm text-muted">
                              <Loader2 size={14} className="animate-spin" />
                              {ANALYZE_STEPS[stepIndex]}
                            </div>
                          ) : (
                            <div className="flex flex-col sm:flex-row gap-2">
                              <input
                                type="password"
                                value={tokenDraft}
                                onChange={(e) => setTokenDraft(e.target.value)}
                                placeholder="GitHub token (optional, for private/rate-limited repos)"
                                autoComplete="off"
                                className="bg-canvas border border-border rounded-lg px-3 py-2 text-xs text-ink placeholder:text-muted outline-none flex-1"
                              />
                              <button
                                onClick={() => analyzeLink(l)}
                                className="flex items-center justify-center gap-1.5 text-xs font-medium bg-accent hover:bg-accent-strong text-white px-3 py-2 rounded-lg transition-colors shrink-0"
                              >
                                <PlayCircle size={13} />
                                Analyze this repo
                              </button>
                            </div>
                          )}
                          {analyzeError && openPanelId === l.id && (
                            <p className="text-xs text-red-500 mt-2">
                              {analyzeError.message || String(analyzeError)}
                            </p>
                          )}
                          {analyzeResult && openPanelId === l.id && (
                            <div className="flex items-center gap-1.5 text-xs text-green-600 mt-2">
                              <CheckCircle2 size={13} />
                              Now analyzing {analyzeResult.owner}/{analyzeResult.repo}
                              {analyzeResult.reindex_error ? " (re-index failed, see logs)" : ""}
                            </div>
                          )}
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </motion.li>
              ))}
            </AnimatePresence>
          </ul>
        )}
      </div>
    </div>
  );
}
