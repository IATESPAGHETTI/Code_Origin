// CodeOrigin dev-split detail (llama2 by category; failure taxonomy and mean latency across all 3 models), from CodeOrigin/reports/dev_full_3models.json.
export const CODEORIGIN = {
  "categories": [
    {
      "category": "design_rationale",
      "no_context": 0.5,
      "code_only": 0.62,
      "code_history": 0.75,
      "oracle": 1.0
    },
    {
      "category": "bug_origin",
      "no_context": 0.5,
      "code_only": 0.75,
      "code_history": 1.0,
      "oracle": 1.0
    },
    {
      "category": "change_attribution",
      "no_context": 0.0,
      "code_only": 0.0,
      "code_history": 0.67,
      "oracle": 1.0
    },
    {
      "category": "issue_linkage",
      "no_context": 0.0,
      "code_only": 0.0,
      "code_history": 1.0,
      "oracle": 1.0
    },
    {
      "category": "evolution",
      "no_context": 0.0,
      "code_only": 0.75,
      "code_history": 1.0,
      "oracle": 1.0
    },
    {
      "category": "current_state",
      "no_context": 0.33,
      "code_only": 1.0,
      "code_history": 1.0,
      "oracle": 1.0
    }
  ],
  "failures": {
    "no_context": {
      "ok": 26,
      "no_evidence_given": 28,
      "under_refused": 15
    },
    "code_only": {
      "ok": 48,
      "retrieval_miss": 20,
      "hallucinated": 1
    },
    "code_history": {
      "ok": 57,
      "model_ignored_evidence": 4,
      "hallucinated": 8
    },
    "oracle": {
      "ok": 35,
      "model_ignored_evidence": 2,
      "hallucinated": 11
    }
  },
  "latency": {
    "no_context": 2.58,
    "code_only": 6.5,
    "code_history": 5.89,
    "oracle": 4.82
  }
};
