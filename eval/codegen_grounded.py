#!/usr/bin/env python3
"""Re-runs ChangeGuard's four code-generation questions WITH the retrieved code in the prompt.

Why: endsem/evaluation/run_eval.py sends only the question text for the test-generation task
(`prompt = item["question"]`), while the question-answering task gets the retrieved context. So no model
ever saw the function it was asked to test, and the original 0-of-4 test-pass result mixes "the model cannot
write tests" with "the model was never shown the code". This script fixes only that, identically for every
model: the prompt is the same retrieved context (top 5 chunks, same format as the Q&A prompt) followed by the
original question. Nothing else changes (same system prompt, same max_tokens, same scoring).

    python eval/codegen_grounded.py cloud llama2 codellama:7b starcoder2:3b
Writes eval/results/codegen_grounded_results.json (same shape as results.json), then score it with
    python eval/rescore_codegen.py eval/results/codegen_grounded_results.json eval/results/codegen_grounded_rescore.json
The original run is not modified.
"""
import json
import sys
import time
from pathlib import Path

import requests

ROOT = Path(__file__).resolve().parents[1]
MAIN = ROOT.parents[2]
DATASET = json.loads((MAIN / "endsem" / "evaluation" / "dataset.json").read_text(encoding="utf-8"))
OUT = ROOT / "eval" / "results" / "codegen_grounded_results.json"
RAG_URL, LLM_URL = "http://localhost:8103", "http://localhost:8105"


def retrieve(question: str, top_k: int = 5) -> dict:
    r = requests.post(f"{RAG_URL}/retrieve", json={"query": question, "top_k": top_k}, timeout=60)
    r.raise_for_status()
    return r.json()


def grounded_prompt(question: str, retrieved: dict) -> str:
    ctx = "\n\n".join(f"[{r['file']} {r['line_range'] or ''}]\n{r['text']}" for r in retrieved["results"])
    return f"Context:\n{ctx}\n\nTask: {question}"


def main(models: list[str]) -> None:
    items = [i for i in DATASET if i["category"] == "code_generation"]
    results = {"models": [], "note": "code-generation questions re-run with retrieved context in the prompt", "items": []}
    if OUT.exists():  # models are added to an existing file, so runs for different models can be done at different times
        results = json.loads(OUT.read_text(encoding="utf-8"))
    results["models"] = list(dict.fromkeys(results["models"] + models))
    for item in items:
        retrieved = retrieve(item["question"])
        prompt = grounded_prompt(item["question"], retrieved)
        per_model = {}
        for model in models:
            t0 = time.time()
            try:
                r = requests.post(f"{LLM_URL}/generate", timeout=600,
                                  json={"task": item["task"], "input": prompt, "model_override": model, "max_tokens": 600})
                gen = r.json() if r.status_code == 200 else {"error": r.text[:300], "output": ""}
            except requests.RequestException as exc:
                gen = {"error": str(exc), "output": ""}
            out = gen.get("output", "") or ""
            per_model[model] = {"output": out, "output_chars": len(out), "approx_tokens": round(len(out) / 4),
                                "elapsed_seconds": gen.get("elapsed_seconds"), "wall_seconds": round(time.time() - t0, 2),
                                "error": gen.get("error")}
            print(f"{item['id']} {model}: {per_model[model]['elapsed_seconds']}s, {len(out)} chars", flush=True)
        row = next((x for x in results["items"] if x["id"] == item["id"]), None)
        if row is None:
            row = {"id": item["id"], "category": item["category"], "task": item["task"], "question": item["question"],
                   "expected_files": item["expected_files"], "gold_answer": item["gold_answer"], "prompt_chars": len(prompt),
                   "retrieved_files": [r["file"] for r in retrieved["results"]], "models": {}}
            results["items"].append(row)
        row["models"].update(per_model)
        OUT.parent.mkdir(parents=True, exist_ok=True)
        OUT.write_text(json.dumps(results, indent=2), encoding="utf-8")
    print("wrote", OUT)


if __name__ == "__main__":
    main(sys.argv[1:] or ["cloud"])
