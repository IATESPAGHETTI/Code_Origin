// Real Grafana panel captures from the CodeOrigin monitoring stack (Prometheus + Grafana),
// recaptured 2026-10-25 from the same Grafana dashboard (run #8) at full size so legends and value labels are complete. The evaluation panels show the
// held-out run on a real repository (run #8, pallets/itsdangerous): their values match the run's
// report (history effect +0.32 / +0.28 / -0.02, hallucination 31% / 22% / 59%, 126 / 173 / 147
// output tokens). Captions describe only what each panel itself shows.
export const SHOTS = [
  {
    id: "live",
    src: "/images/grafana/grafana_live.jpg",
    w: 2400, h: 1440,
    title: "Live service metrics",
    caption: "p95 latency by route, guardrail triggers (G1, G4, G10), LLM tokens by direction and refusals by type, scraped from the gateway's /metrics every 15 s.",
    group: "Live service",
  },
  {
    id: "overall",
    src: "/images/grafana/grafana_eval_overall.jpg",
    w: 2156, h: 1324,
    title: "Overall correctness by model and mode",
    caption: "Every model in all four modes, with the full legend. llama2: 20% with no context, 54.3% code only, 81.9% code + history, 71.4% oracle. starcoder2:3b: 13.8%, 28.6%, 24.3%, 17.3%.",
    group: "Evaluation",
  },
  {
    id: "effect",
    src: "/images/grafana/grafana_eval_effect.jpg",
    w: 1756, h: 1044,
    title: "History effect (code + history minus code only)",
    caption: "llama2 +0.319, codellama:7b +0.278, starcoder2:3b -0.021. The same quantity the pre-registered decision rule tests.",
    group: "Evaluation",
  },
  {
    id: "failures",
    src: "/images/grafana/grafana_failures.jpg",
    w: 2156, h: 1324,
    title: "Failure taxonomy (answers)",
    caption: "How the 133 answers per model split by outcome. Answers with no failure: llama2 84, codellama:7b 77, starcoder2:3b 34. starcoder2:3b hallucinated in 30 answers, llama2 and codellama:7b in 4 and 2.",
    group: "Evaluation",
  },
  {
    id: "halluc",
    src: "/images/grafana/grafana_halluc.jpg",
    w: 1756, h: 1084,
    title: "Hallucination rate (code + history)",
    caption: "llama2 31.2%, codellama:7b 21.9%, starcoder2:3b 59.4% of answers cite something the retrieved evidence does not support.",
    group: "Quality and cost",
  },
  {
    id: "retrieval",
    src: "/images/grafana/grafana_retrieval.jpg",
    w: 2156, h: 1204,
    title: "Retrieval quality by mode",
    caption: "Evidence recall and precision per mode. Code only: 14.3% / 4.8%. Code + history: 69.6% / 24.8%. Oracle (the right evidence handed over): 100% / 100%.",
    group: "Quality and cost",
  },
  {
    id: "latency",
    src: "/images/grafana/grafana_latency.jpg",
    w: 2156, h: 1204,
    title: "Mean response latency (s)",
    caption: "Seconds per answer for code only and code + history. llama2 16.5 / 12.0, codellama:7b 14.3 / 14.5, starcoder2:3b 2.19 / 2.25 (a 3B model that fits fully on the GPU).",
    group: "Quality and cost",
  },
  {
    id: "tokens",
    src: "/images/grafana/grafana_tokens.jpg",
    w: 1756, h: 1084,
    title: "Mean tokens written per answer",
    caption: "Code + history answers: llama2 126, codellama:7b 173, starcoder2:3b 147 tokens.",
    group: "Quality and cost",
  },
  {
    id: "unsupported",
    src: "/images/grafana/grafana_unsupported.jpg",
    w: 1756, h: 1084,
    title: "Unsupported-sentence ratio (code + history)",
    caption: "Share of answer sentences with no support in the retrieved evidence: llama2 27.1%, codellama:7b 26.1%, starcoder2:3b 36.7%.",
    group: "Quality and cost",
  },
  {
    id: "refusal",
    src: "/images/grafana/grafana_refusal.jpg",
    w: 2356, h: 1364,
    title: "Refusal correctness by mode",
    caption: "Whether each model refused exactly when it should (unanswerable and off-topic questions), for every model and mode.",
    group: "Quality and cost",
  },
  {
    id: "dsoverall",
    src: "/images/grafana/grafana_ds_overall.jpg",
    w: 1956, h: 1204,
    title: "Overall correctness by mode (DeepSeek)",
    caption: "Correctness of DeepSeek in each mode: no context 18.6%, code only 35.7%, code + history 87.1%, oracle 91.1%. Same dataset and scoring as the local-model panels above, with a single model.",
    group: "DeepSeek (same dataset, run #10)",
  },
  {
    id: "dseffect",
    src: "/images/grafana/grafana_ds_effect.jpg",
    w: 1556, h: 1004,
    title: "History effect (DeepSeek)",
    caption: "DeepSeek's history effect, code + history minus code only on the 24 history questions: +0.75, 95% interval +0.54 to +0.92 (local models: +0.32, +0.28, -0.02).",
    group: "DeepSeek (same dataset, run #10)",
  },
  {
    id: "dsfailures",
    src: "/images/grafana/grafana_ds_failures.jpg",
    w: 1956, h: 1204,
    title: "Failure taxonomy (DeepSeek)",
    caption: "How DeepSeek's 133 answers split by outcome: 77 ok, 23 no evidence given (no-context mode), 23 retrieval misses, 6 under-refused, 4 ignored the evidence and none hallucinated. The local models hallucinated in 2 to 30 answers.",
    group: "DeepSeek (same dataset, run #10)",
  },
  {
    id: "dshalluc",
    src: "/images/grafana/grafana_ds_halluc.jpg",
    w: 1556, h: 1004,
    title: "Hallucination rate (DeepSeek)",
    caption: "6.5% of DeepSeek's code + history answers cite something the evidence does not support (local models: 31%, 22%, 59%). Note this panel's axis tops out near 7%, not 60%.",
    group: "DeepSeek (same dataset, run #10)",
  },
  {
    id: "dslatency",
    src: "/images/grafana/grafana_ds_latency.jpg",
    w: 1756, h: 1084,
    title: "Mean response latency (DeepSeek)",
    caption: "About 1.6 seconds per answer in every mode (local models 2 to 16 seconds). Note this panel's axis tops out near 1.8 s, not 18 s.",
    group: "DeepSeek (same dataset, run #10)",
  },
  {
    id: "dsrefusal",
    src: "/images/grafana/grafana_ds_refusal.jpg",
    w: 1756, h: 1084,
    title: "Refusal correctness by mode (DeepSeek)",
    caption: "DeepSeek refused exactly when it should: 85.7% with no context, 97.1% code only, 100% with history and in oracle mode.",
    group: "DeepSeek (same dataset, run #10)",
  },
];

export const SCRAPED = [
  ["codeorigin_requests_total", "Requests by route and status (gateway)"],
  ["codeorigin_request_seconds", "Request latency histogram per route"],
  ["codeorigin_guardrail_triggers_total", "Which guardrail fired and what it did"],
  ["codeorigin_llm_tokens_total", "Tokens in and out, per mode"],
  ["codeorigin_refusals_total", "Refusals by type (off-topic, unsafe, ...)"],
  ["codeorigin_eval_*", "Evaluation scores, history effect, verdict, failures, quality and cost (eval service)"],
];

export const ALERTS = [
  ["GatewayDown", "critical", "gateway unreachable for 1 minute"],
  ["HighErrorRate", "warning", "more than 5% of gateway requests failing for 5 minutes"],
  ["SlowAsk", "warning", "p95 /ask latency above 60 s for 10 minutes"],
];

// Plain-English "how to read this panel", shown under each capture. Keyed by shot id.
export const READ = {
  live: "This is the 'is the app healthy' view, not accuracy. Four small charts: how slow the slowest 5% of requests are (p95 latency), how often each guardrail fired (G1 off-topic, G4 unsupported claim, G10 unsafe request), how many tokens the model read (in) and wrote (out), and how many questions were refused and why.",
  overall: "Each bar is one model in one mode: the share of questions it answered correctly. Read each model as a group of four bars, left to right: no context, code only, code + history, oracle (the perfect-evidence ceiling). Bars should rise from left to right, and the code + history bar should beat code only. Taller is better.",
  effect: "One number per model: how much better 'code + history' is than 'code only'. Above 0 means history helps. Our rule says it must be at least +0.10 and its 95% interval must stay above 0. A bar near 0 (starcoder2) means history did nothing for that model.",
  failures: "Why answers were wrong, counted per model. 'ok' is a good answer (the tall bar). retrieval_miss: the search did not find the evidence. model_ignored_evidence: the evidence was there and the answer ignored it. hallucinated: it made something up. under_refused: it should have refused but answered. no_evidence_given: no-context mode, so there is nothing to cite. Short non-ok bars are better.",
  halluc: "Of all answers in code + history mode, the share where the model cited something the retrieved evidence does not support. Lower is better. This is the 'does it make things up' number.",
  retrieval: "This scores the SEARCH step, before any model writes anything. Recall: of the evidence needed, how much was found. Precision: of what was fetched, how much was actually needed. Code only finds about 14% of the needed evidence, adding history raises that to about 70%, and oracle is 100% by definition. This is the reason history helps: it puts the right evidence in front of the model.",
  latency: "Seconds to produce one answer, for two modes. Lower is faster. starcoder2 is about 2 s because a 3B model fits entirely on the laptop GPU; the 7B models spill over to the CPU and take 12 to 16 s.",
  tokens: "Average length of an answer in tokens (a token is roughly three quarters of a word). A rough measure of verbosity and cost, not of quality.",
  unsupported: "The sentence-level version of the hallucination chart: of all sentences in the answers, the share with no support in the retrieved evidence. Lower is better.",
  refusal: "Did the model refuse when it should (unanswerable, off-topic, prompt-injection questions) and answer when it should? Taller is better. It shows the guardrails working in each mode.",
  dsoverall: "Same reading as the local-model chart above, for one model. The jump from code only (35.7%) to code + history (87.1%) is the history effect.",
  dseffect: "DeepSeek's history effect: +0.75. Compare with +0.32, +0.28 and -0.02 for the local models. The wide interval is because there are only 24 history questions.",
  dsfailures: "Mostly 'ok'. The remaining misses are the search not finding evidence (23, mostly in code-only mode) and a few ignored-evidence cases. There is no 'hallucinated' bar at all: DeepSeek never made one up.",
  dshalluc: "Careful with the axis: this panel only goes up to about 7%, the local-model panel goes to 60%. 6.5% against 22% to 59% is the gap.",
  dslatency: "Careful with the axis: this panel only goes up to about 1.8 s, the local-model panel goes to 18 s. DeepSeek is an API call, so it does not depend on your laptop.",
  dsrefusal: "It is correct to refuse unanswerable and off-topic questions and to answer the rest. DeepSeek reaches 100% once it has evidence.",
};

// Panels that exist for the local models but were not captured for DeepSeek: the numbers from the same run's report.
export const DS_NUMBERS = [
  ["Retrieval quality (evidence recall / precision)", "Code only 0.14 / 0.05 · code + history 0.70 / 0.25 · oracle 1.00 / 1.00. Retrieval does not depend on the model, so these match the local runs."],
  ["Mean tokens written per answer (code + history)", "124 tokens (local models 126, 173, 147)."],
  ["Unsupported-sentence ratio (code + history)", "6% (local models 27%, 26%, 37%)."],
  ["Gold evidence cited (code + history)", "62% of answers cite the right source (local models 1% to 2%)."],
];
