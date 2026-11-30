import { URLS } from "../data/projects.js";
import { SAMPLE_REPOS } from "../data/evalSnapshot.js";

// Reads the unified platform bridge (ChangeGuard + CodeOrigin) and the CodeOrigin
// gateway. Each source falls back independently, and `live` says whether the
// bridge answered, so the UI can label sample data honestly.
const API_KEY = import.meta.env.VITE_API_KEY || "";

async function getJson(url, headers) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 5000);
  try {
    const res = await fetch(url, { signal: ctrl.signal, headers });
    if (!res.ok) throw new Error(`${url} -> ${res.status}`);
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

// Registry shipped with ChangeGuard's demo repo (endsem/git-service/main.py).
const SAMPLE_PRS = [
  { id: "142", title: "Refactor authentication middleware", author: "Alex Chen", branch: "refactor-auth-middleware" },
];

export async function loadPlatform() {
  const [health, prs, events, decisions, repos, active] = await Promise.allSettled([
    getJson(`${URLS.bridge}/health/all`),
    getJson(`${URLS.bridge}/prs`),
    getJson(`${URLS.bridge}/events?limit=30`),
    getJson(`${URLS.bridge}/decisions`),
    getJson(`${URLS.codeoriginApi}/api/repos`, API_KEY ? { "X-API-Key": API_KEY } : undefined),
    getJson(`${URLS.bridge}/repo/active`),
  ]);
  const ok = (r) => (r.status === "fulfilled" ? r.value : null);

  const prList = ok(prs);
  const evList = ok(events) ?? [];
  const decList = ok(decisions) ?? [];
  const repoList = ok(repos)?.repos;

  // newest report per PR gives its risk label
  const riskByPr = {};
  for (const e of [...evList].reverse()) {
    if (e.kind === "report" && e.data?.risk) riskByPr[e.pr_id] = e.data.risk;
  }
  const decisionByPr = {};
  for (const d of [...decList].reverse()) decisionByPr[d.pr_id] = d.decision;

  return {
    live: ok(health) !== null,
    activeRepo: ok(active)?.repo ?? null,
    services: ok(health)?.services ?? { changeguard: false, codeorigin: false },
    prsLive: Array.isArray(prList?.prs) || Array.isArray(prList),
    prs: prList?.prs ?? (Array.isArray(prList) ? prList : SAMPLE_PRS),
    events: evList,
    riskByPr,
    decisionByPr,
    analyzed: evList.filter((e) => e.kind === "report").length,
    reposLive: Array.isArray(repoList),
    repos: repoList ?? SAMPLE_REPOS,
  };
}

// Latest commits straight from the GitHub REST API (public repos, no token, CORS-enabled).
// Unauthenticated limit is 60 requests/hour per IP, so callers should refresh slowly.
export async function loadCommits(fullName, limit = 8) {
  const list = await getJson(`https://api.github.com/repos/${fullName}/commits?per_page=${limit}`, {
    Accept: "application/vnd.github+json",
  });
  return list.map((c) => ({
    sha: c.sha.slice(0, 7),
    message: c.commit.message.split("\n")[0],
    author: c.commit.author?.name ?? c.author?.login ?? "unknown",
    date: c.commit.author?.date,
    url: c.html_url,
  }));
}

// CodeOrigin stores GitHub repos as "owner__name"; seeded demo repos have no GitHub counterpart.
export function githubRepos(repos) {
  // the live gateway names the field `id`; the bundled sample snapshot uses `repo_id`
  const found = repos.map((r) => r.id ?? r.repo_id).filter((id) => typeof id === "string" && id.includes("__") && !id.startsWith("local__")).map((id) => id.replace("__", "/"));
  return found.length ? found : ["pallets/itsdangerous"];
}

// Live audit-log stream from the bridge: history first, then Server-Sent Events as Discord
// commands (/analyze, /why, repo switches ...) are logged. `onEvent` gets every new event.
export function openEventStream({ onHistory, onEvent, onState }) {
  let es = null;
  let closed = false;
  getJson(`${URLS.bridge}/events?limit=30`)
    .then((rows) => { if (!closed) onHistory(rows); return rows[0]?.id ?? 0; })
    .catch(() => { if (!closed) onState("down"); return 0; })
    .then((last) => {
      if (closed) return;
      es = new EventSource(`${URLS.bridge}/events/stream?after=${last}`);
      es.onopen = () => onState("live");
      es.onerror = () => onState("down");
      es.onmessage = (m) => onEvent(JSON.parse(m.data));
    });
  return () => { closed = true; es?.close(); };
}
