import { URLS } from "../../data/projects.js";

// ChangeGuard gateway (port 8100); every service behind it allows any origin.
const BASE = URLS.changeguardApi;

async function request(method, path, body) {
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: body ? { "Content-Type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) {
    let detail = res.statusText;
    try {
      const data = await res.json();
      detail = data.detail || detail;
    } catch {}
    const err = new Error(detail);
    err.status = res.status;
    throw err;
  }
  return res.json();
}

export const api = {
  systemHealth: () => request("GET", "/api/system/health"),
  listPRs: () => request("GET", "/api/prs"),
  getPR: (id) => request("GET", `/api/prs/${id}`),
  getPRDiff: (id) => request("GET", `/api/prs/${id}/diff`),
  analyze: (id) => request("POST", `/api/analyze/${id}`),
  generateTests: (id) => request("POST", `/api/generate-tests/${id}`),
  runCI: (id) => request("POST", `/api/run-ci/${id}`),
  ask: (question, top_k = 5) => request("POST", "/api/ask", { question, top_k }),
  getTrace: (traceId) => request("GET", `/api/trace/${traceId}`),
  listAnalyses: () => request("GET", "/api/analyses"),
  recentTraces: (limit = 20) => request("GET", `/api/traces?limit=${limit}`),
  getGeneratedTests: (prId) => request("GET", `/api/tests/${prId}`),
  listRagQueries: (limit = 20) => request("GET", `/api/rag-queries?limit=${limit}`),
  stats: () => request("GET", "/api/stats"),
  repoTree: () => request("GET", "/api/repo/tree"),
  repoCurrent: () => request("GET", "/api/repo/current"),
  configureRepo: (repo_url, github_token) =>
    request("POST", "/api/repo/configure", github_token ? { repo_url, github_token } : { repo_url }),
  repoFile: (path, ref) => request("GET", `/api/repo/file?path=${encodeURIComponent(path)}${ref ? `&ref=${ref}` : ""}`),
  ragSearch: (query, top_k = 5, content_type = null) => request("POST", "/api/rag/search", { query, top_k, content_type }),
  ragIndex: (strategy = "structure") => request("POST", `/api/rag/index?strategy=${strategy}`),
  evalChunking: (top_k = 5) => request("POST", `/api/evaluation/chunking?top_k=${top_k}`),
  evalRetrieval: (top_k = 5) => request("POST", `/api/evaluation/retrieval?top_k=${top_k}`),
  evalModels: (task, input, models) => request("POST", "/api/evaluation/models", { task, input, models }),
  evalJudge: (question, gold_answer, candidate_output, candidate_model, jury_model) =>
    request("POST", "/api/evaluation/judge", { question, gold_answer, candidate_output, candidate_model, jury_model }),
  compareModelsForPR: (prId, models) => request("POST", `/api/analyze/${prId}/compare-models`, { models }),
  llmConfig: () => request("GET", "/api/llm/config"),
};

export { BASE as API_BASE };
