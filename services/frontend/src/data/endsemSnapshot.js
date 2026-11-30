// ChangeGuard (endsem) evaluation, from endsem/evaluation/{results.json,CATEGORY_COMPARISON.md} and endsem/EVALUATION.md.
// 27 graded questions on the demo repo's auth module; correctness hand-graded 0-1; chunking/retrieval from 5 ground-truth questions.
export const ENDSEM = {
  "questions": 27,
  "correctness": {
    "code_explanation": {
      "codellama:7b": 0.67,
      "llama2": 0.67,
      "starcoder2:3b": 0.17
    },
    "code_retrieval": {
      "codellama:7b": 0.75,
      "llama2": 0.7,
      "starcoder2:3b": 0.3
    },
    "dependency_understanding": {
      "codellama:7b": 0.45,
      "llama2": 0.2,
      "starcoder2:3b": 0.03
    },
    "bug_analysis": {
      "llama2": 0.67,
      "codellama:7b": 0.55,
      "starcoder2:3b": 0.07
    },
    "rag_documentation": {
      "llama2": 0.78,
      "codellama:7b": 0.62,
      "starcoder2:3b": 0.32
    },
    "code_generation": {
      "codellama:7b": 0.275,
      "llama2": 0.16,
      "starcoder2:3b": 0.04
    },
    "refactoring": {
      "codellama:7b": 0.32,
      "llama2": 0.17,
      "starcoder2:3b": 0.0
    },
    "repo_level_understanding": {
      "codellama:7b": 0.32,
      "llama2": 0.27,
      "starcoder2:3b": 0.0
    }
  },
  "precision": {
    "code_explanation": 1.0,
    "code_retrieval": 0.9,
    "dependency_understanding": 0.33,
    "bug_analysis": 1.0,
    "rag_documentation": 1.0,
    "code_generation": 1.0,
    "refactoring": 1.0,
    "repo_level_understanding": 0.72
  },
  "latency": {
    "llama2": 57.25,
    "codellama:7b": 56.94,
    "starcoder2:3b": 27.8
  },
  "tokens": {
    "llama2": 220,
    "codellama:7b": 192,
    "starcoder2:3b": 354
  },
  "chunking": [
    {
      "strategy": "fixed",
      "precision": 1.0,
      "context": 722,
      "latency": 0.032
    },
    {
      "strategy": "structure",
      "precision": 0.9,
      "context": 350,
      "latency": 0.027
    }
  ],
  "retrieval": [
    {
      "method": "vector similarity",
      "precision": 0.9,
      "latency": 0.052
    },
    {
      "method": "metadata filtered",
      "precision": 0.6,
      "latency": 0.029
    }
  ]
};
