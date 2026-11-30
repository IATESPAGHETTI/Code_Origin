"""Week 4 multi-model evaluation harness.

Runs the SAME 20-30 question dataset (dataset.json) through the SAME
ChangeGuard application (rag-service retrieve -> llm-service generate)
for each of MODELS, and records real, measured metrics:

  - retrieval: precision@5 against expected_files, retrieval latency
  - generation: elapsed_seconds, output length (proxy for token usage),
    raw output text (for later correctness/hallucination scoring)
  - resource usage: `docker stats` snapshot for changeguard-ollama and
    changeguard-rag around each call

For code_generation questions, the generated pytest code is written to
a temp file and actually executed against demo-repo with pytest to get
a REAL test-pass rate (does it import/run/pass), not a guess.

Usage:
    python run_eval.py --models llama2 codellama:7b starcoder2:3b
"""
import argparse
import json
import os
import subprocess
import sys
import time
from pathlib import Path

import requests

RAG_URL = "http://localhost:8103"
LLM_URL = "http://localhost:8105"
HERE = Path(__file__).parent
DATASET = json.loads((HERE / "dataset.json").read_text())
DEMO_REPO = HERE.parent / "demo-repo"


def docker_stats(container):
    try:
        out = subprocess.check_output(
            ["docker", "stats", container, "--no-stream", "--format",
             "{{.CPUPerc}}|{{.MemUsage}}"],
            timeout=10, text=True,
        ).strip()
        cpu, mem = out.split("|")
        return {"cpu": cpu, "mem": mem}
    except Exception as exc:
        return {"cpu": None, "mem": None, "error": str(exc)}


def retrieve(question, top_k=5):
    r = requests.post(f"{RAG_URL}/retrieve", json={"query": question, "top_k": top_k}, timeout=30)
    r.raise_for_status()
    return r.json()


def precision_at_k(results, expected_files, k):
    top = results[:k]
    hit_files = {r["file"] for r in top}
    hits = len(hit_files & set(expected_files))
    return hits / max(len(expected_files), 1)


def build_qa_prompt(question, retrieved):
    ctx = "\n\n".join(f"[{r['file']} {r['line_range'] or ''}]\n{r['text']}" for r in retrieved["results"])
    return f"Context:\n{ctx}\n\nQuestion: {question}"


def generate(task, prompt, model, max_tokens=600):
    # max_tokens bounds runaway generation from non-chat-tuned base models
    # (observed with starcoder2:3b, which does not reliably emit a stop
    # token) so every model gets a fair, comparable, finite latency
    # measurement instead of a request timeout / crash.
    try:
        r = requests.post(
            f"{LLM_URL}/generate",
            json={"task": task, "input": prompt, "model_override": model, "max_tokens": max_tokens},
            timeout=240,
        )
    except requests.exceptions.RequestException as exc:
        return {"error": f"{type(exc).__name__}: {exc}", "output": "", "elapsed_seconds": None}
    if r.status_code != 200:
        return {"error": r.text, "output": "", "elapsed_seconds": None}
    return r.json()


def run_generated_test(code, item_id):
    """Write generated pytest code into demo-repo/tests/generated_<id>.py
    and actually run pytest against it. Returns (ran_ok, passed, detail)."""
    target = DEMO_REPO / "tests" / f"generated_{item_id}.py"
    # Strip markdown fences if the model added them anyway.
    cleaned = code.strip()
    if cleaned.startswith("```"):
        lines = cleaned.splitlines()
        lines = [l for l in lines if not l.strip().startswith("```")]
        cleaned = "\n".join(lines)
    target.write_text(cleaned, encoding="utf-8")
    try:
        proc = subprocess.run(
            [sys.executable, "-m", "pytest", str(target), "-q"],
            cwd=str(DEMO_REPO), capture_output=True, text=True, timeout=60,
        )
        passed = proc.returncode == 0
        return {"ran": True, "passed": passed, "returncode": proc.returncode,
                "stdout_tail": proc.stdout[-800:], "stderr_tail": proc.stderr[-800:]}
    except Exception as exc:
        return {"ran": False, "passed": False, "error": str(exc)}
    finally:
        try:
            target.unlink()
        except OSError:
            pass


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--models", nargs="+", required=True)
    ap.add_argument("--out", default=str(HERE / "results.json"))
    ap.add_argument("--limit", type=int, default=None)
    ap.add_argument("--resume", action="store_true", help="skip items already present in --out")
    args = ap.parse_args()

    dataset = DATASET[: args.limit] if args.limit else DATASET

    done_ids = set()
    if args.resume and Path(args.out).exists():
        all_results = json.loads(Path(args.out).read_text())
        done_ids = {it["id"] for it in all_results["items"]}
        print(f"Resuming: {len(done_ids)} items already done", flush=True)
    else:
        all_results = {"models": args.models, "items": []}

    for item in dataset:
        if item["id"] in done_ids:
            continue
        print(f"=== {item['id']} [{item['category']}] ===", flush=True)
        retrieved = retrieve(item["question"])
        p_at_5 = precision_at_k(retrieved["results"], item["expected_files"], 5)
        retrieval_record = {
            "precision_at_5": round(p_at_5, 3),
            "retrieval_latency_s": retrieved.get("total_retrieval_seconds"),
            "retrieved_files": [r["file"] for r in retrieved["results"]],
        }

        per_model = {}
        for model in args.models:
            if item["task"] == "code_qa":
                prompt = build_qa_prompt(item["question"], retrieved)
            else:
                prompt = item["question"]

            stats_before = docker_stats("changeguard-ollama")
            t0 = time.time()
            gen = generate(item["task"], prompt, model)
            wall = time.time() - t0
            stats_after = docker_stats("changeguard-ollama")

            rec = {
                "output": gen.get("output", ""),
                "output_chars": len(gen.get("output") or ""),
                "approx_tokens": round(len(gen.get("output") or "") / 4),
                "elapsed_seconds": gen.get("elapsed_seconds"),
                "wall_seconds": round(wall, 2),
                "error": gen.get("error"),
                "docker_stats_after": stats_after,
            }

            if item["task"] == "test_generation" and not gen.get("error"):
                rec["test_run"] = run_generated_test(gen.get("output", ""), item["id"] + "_" + model.replace(":", "_"))

            per_model[model] = rec
            print(f"  {model}: {rec['elapsed_seconds']}s, {rec['output_chars']} chars", flush=True)

        all_results["items"].append({
            "id": item["id"],
            "category": item["category"],
            "task": item["task"],
            "question": item["question"],
            "expected_files": item["expected_files"],
            "gold_answer": item["gold_answer"],
            "retrieval": retrieval_record,
            "models": per_model,
        })

        Path(args.out).write_text(json.dumps(all_results, indent=2), encoding="utf-8")

    print(f"\nWrote {args.out}")


if __name__ == "__main__":
    main()
