// Scripted session for the dashboard's DEMO MODE. These events are NOT real activity: the
// dashboard labels them "DEMO" everywhere they appear. Offsets are milliseconds from the start
// of a replay. The sequence mirrors what the Discord bot logs through the bridge
// (question, report_started, report, tests, ci, decision), so the page exercises the same
// rendering paths as live data.
export const DEMO_LOOP_MS = 38000;

export const DEMO_SCRIPT = [
  { at: 600, kind: "question", pr_id: "", actor: "demo-user#0001", data: { q: "Why was session-cookie authentication replaced with JWT?", repo: "demo" } },
  { at: 4500, kind: "report_started", pr_id: "142", actor: "demo-user#0001", data: {} },
  { at: 10500, kind: "report", pr_id: "142", actor: "system", data: { risk: "HIGH" } },
  { at: 14000, kind: "question", pr_id: "", actor: "demo-user#0001", data: { q: "Who introduced the login rate limiter and why?", repo: "demo" } },
  { at: 18000, kind: "tests", pr_id: "142", actor: "demo-user#0001", data: {} },
  { at: 22000, kind: "ci", pr_id: "142", actor: "demo-user#0001", data: {} },
  { at: 27000, kind: "decision", pr_id: "142", actor: "demo-lead#0002", data: { decision: "changes_requested" } },
  { at: 33000, kind: "decision", pr_id: "142", actor: "demo-lead#0002", data: { decision: "approved" } },
];
