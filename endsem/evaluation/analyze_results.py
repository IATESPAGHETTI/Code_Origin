"""Turns evaluation/results.json into the summary tables used in
EXERCISE3_4_METRICS_ANALYSIS.md.

Automatically measured (no judgment call):
  - retrieval precision@5 (already in results.json, computed against
    dataset.json's expected_files during the run)
  - latency (elapsed_seconds from llm-service, real wall-clock)
  - output length / approx token count (chars / 4)
  - test-pass rate for code_generation items (actually ran pytest)
  - GPU/CPU/memory (docker stats snapshot after each call)

Requires a human/rubric judgment call (flagged TODO in the output —
fill in manually by reading results.json's raw `output` text against
`gold_answer`, exactly as EVALUATION.md already does for its existing
5-question set):
  - correctness/accuracy (does the answer match gold_answer's facts?)
  - hallucination (did the model state something not present in the
    retrieved context or gold_answer, presented as fact?)
  - relevance (did it actually answer the question asked?)
"""
import json
import statistics as stats
from pathlib import Path

HERE = Path(__file__).parent
results = json.loads((HERE / "results.json").read_text())
models = results["models"]

print(f"# Loaded {len(results['items'])} items x {len(models)} models\n")

# ---- Retrieval quality (same across models — same RAG pipeline) --------
precisions = [it["retrieval"]["precision_at_5"] for it in results["items"]]
lat = [it["retrieval"]["retrieval_latency_s"] for it in results["items"] if it["retrieval"]["retrieval_latency_s"] is not None]
print("## Retrieval (shared pipeline, all models)")
print(f"- mean precision@5: {stats.mean(precisions):.3f}")
print(f"- mean retrieval latency: {stats.mean(lat):.4f}s\n")

# ---- Per-model latency / output-size / test-pass rate -------------------
print("## Per-model performance metrics")
print("| Model | Mean latency (s) | Median latency (s) | Mean approx tokens | Errors | Test-pass rate (code-gen items) |")
print("|---|---|---|---|---|---|")
for model in models:
    lats = []
    toks = []
    errors = 0
    test_total = 0
    test_passed = 0
    for it in results["items"]:
        rec = it["models"][model]
        if rec.get("error"):
            errors += 1
            continue
        if rec.get("elapsed_seconds") is not None:
            lats.append(rec["elapsed_seconds"])
        toks.append(rec["approx_tokens"])
        if "test_run" in rec:
            test_total += 1
            if rec["test_run"].get("passed"):
                test_passed += 1
    mean_lat = stats.mean(lats) if lats else float("nan")
    med_lat = stats.median(lats) if lats else float("nan")
    mean_tok = stats.mean(toks) if toks else float("nan")
    pass_rate = f"{test_passed}/{test_total} ({100*test_passed/test_total:.0f}%)" if test_total else "n/a"
    print(f"| {model} | {mean_lat:.2f} | {med_lat:.2f} | {mean_tok:.0f} | {errors} | {pass_rate} |")

# ---- Per-category breakdown ----------------------------------------------
print("\n## Per-category latency (seconds, mean)")
cats = sorted({it["category"] for it in results["items"]})
header = "| Category | " + " | ".join(models) + " |"
print(header)
print("|---" * (len(models) + 1) + "|")
for cat in cats:
    row = [cat]
    for model in models:
        vals = [it["models"][model]["elapsed_seconds"] for it in results["items"]
                 if it["category"] == cat and it["models"][model].get("elapsed_seconds") is not None]
        row.append(f"{stats.mean(vals):.1f}" if vals else "n/a")
    print("| " + " | ".join(row) + " |")

# ---- Dump a grading worksheet for the manual columns ---------------------
worksheet = []
for it in results["items"]:
    row = {"id": it["id"], "category": it["category"], "question": it["question"], "gold_answer": it["gold_answer"]}
    for model in models:
        row[f"{model}_output"] = it["models"][model].get("output", "")[:500]
    worksheet.append(row)
(HERE / "grading_worksheet.json").write_text(json.dumps(worksheet, indent=2), encoding="utf-8")
print(f"\nWrote grading_worksheet.json ({len(worksheet)} rows) for manual correctness/relevance/hallucination scoring.")
