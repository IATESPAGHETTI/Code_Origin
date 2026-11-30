// The two projects this dashboard merges. `probe` is pinged no-cors (any HTTP
// response counts as "up"); `href` is the in-app page the card opens.
const host = typeof window !== "undefined" ? window.location.hostname : "localhost";

export const URLS = {
  bridge: import.meta.env.VITE_BRIDGE_URL || `http://${host}:8300`,
  changeguardApi: import.meta.env.VITE_CHANGEGUARD_API_URL || `http://${host}:8100`,
  codeoriginApi: import.meta.env.VITE_CODEORIGIN_API_URL || `http://${host}:8200`,
  insights: import.meta.env.VITE_INSIGHTS_URL || `http://${host}:8500`,
  llmRouter: import.meta.env.VITE_LLM_ROUTER_URL || `http://${host}:8400`,
  changeguardWeb: `http://${host}:5174`,
  codeoriginWeb: `http://${host}:5180`,
};

export const PROJECTS = [
  {
    id: "changeguard",
    name: "ChangeGuard",
    tagline: "Analyzes a pull request before merge: RAG context, structured risk, generated tests and CI.",
    stack: "RAG · risk analysis · CI",
    href: "/changeguard/dashboard",
    internal: true,
    probe: `${URLS.changeguardApi}/api/system/health`,
    accent: "#0071e3",
  },
  {
    id: "codeorigin",
    name: "CodeOrigin",
    tagline: "Answers “why was it built this way?” from commits, issues and PRs, with citations.",
    stack: "History RAG · 10 guardrails",
    href: "/codeorigin",
    internal: true,
    probe: `${URLS.codeoriginApi}/api/health/all`,
    accent: "#5e5ce6",
  },
];

export const USER = { name: "Deepu James", role: "Engineer", initials: "DJ" };
