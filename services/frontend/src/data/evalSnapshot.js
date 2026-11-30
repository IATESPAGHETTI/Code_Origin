// CodeOrigin dev-split evaluation, copied from CodeOrigin/reports/dev_full_3models.json
// (255 answers, 0 errors; mean correctness on the 13 history-category items per model x mode).
// Verdicts are the pre-registered decision rule's output from dev_full_3models.md.
// Dev split only, auto key-fact scoring: a pipeline check, not a research result.
export const MODES = [
  { key: "no_context", label: "No context" },
  { key: "code_only", label: "Code only" },
  { key: "code_history", label: "Code + history" },
  { key: "oracle", label: "Oracle" },
];

export const EVAL = {
  split: "dev",
  answers: 255,
  historyItems: 13,
  models: {
    llama2: {
      scores: { no_context: 0.23, code_only: 0.42, code_history: 0.85, oracle: 1.0 },
      verdict: "history is useful",
      diff: 0.42,
      ci: [0.15, 0.69],
    },
    "codellama:7b": {
      scores: { no_context: 0.31, code_only: 0.42, code_history: 0.85, oracle: 0.85 },
      verdict: "inconclusive",
      diff: 0.42,
      ci: [0.0, 0.73],
    },
    "starcoder2:3b": {
      scores: { no_context: 0.08, code_only: 0.12, code_history: 0.19, oracle: 0.15 },
      verdict: "inconclusive",
      diff: 0.08,
      ci: [0.0, 0.19],
    },
  },
};

// Repositories CodeOrigin has indexed (CODEORIGIN_CONTINUATION.md, section 6-7).
export const SAMPLE_REPOS = [
  { repo_id: "ledgerly", name: "Ledgerly (seeded demo)", status: "ready", counts: { commit: 13 } },
  { repo_id: "pallets__itsdangerous", name: "pallets/itsdangerous", status: "ready", counts: { commit: 150, issue: 9, pr: 8, release: 7 } },
];

export const GUARDS = [
  ["G1", "Off-topic refusal"],
  ["G2", "No evidence, no answer"],
  ["G3", "Citation enforcement"],
  ["G4", "Claim grounding"],
  ["G5", "Injection defence"],
  ["G6", "Secret redaction"],
];
