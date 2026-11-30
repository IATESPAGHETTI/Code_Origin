#!/usr/bin/env python3
"""Gathers the DeepSeek-versus-local comparison into one file, eval/results/deepseek_comparison.json.

Reads (no model is called):
  eval/results/heldout_run8_report.md        CodeOrigin held-out run #8 (llama2, codellama:7b, starcoder2:3b)
  eval/results/deepseek_run10_report.md      the same dataset and settings through deepseek-flash (run #10)
  eval/results/deepseek_run10_metrics.json   Prometheus values for run #10 (correctness by mode, latency, tokens, quality)
  eval/results/changeguard_keyfacts.json     automatic key-fact coverage on ChangeGuard's 27 questions, same rule for every model
  eval/results/changeguard_deepseek_metrics.json, eval/results/changeguard_metrics.json   fabricated-reference and speed metrics
  eval/results/changeguard_deepseek_codegen_rescore.json, codegen_grounded_deepseek_rescore.json, codegen_rescore.json
Cost figures come from the router's own token counters (llm-router /provider "usage") and DeepSeek's published rates.
"""
import json
import re
from pathlib import Path

R = Path(__file__).resolve().parent / "results"
HISTORY_CATS = ["design_rationale", "bug_origin", "change_attribution", "issue_linkage", "evolution"]


def tables(md: str) -> dict[str, list[list[str]]]:
    """Markdown tables keyed by the heading above them."""
    out, key = {}, None
    for line in md.splitlines():
        if line.startswith("## "):
            key = line[3:].strip()
        elif line.startswith("|") and key:
            cells = [c.strip() for c in line.strip().strip("|").split("|")]
            if set("".join(cells)) <= set("-: "):
                continue
            out.setdefault(key, []).append(cells)
    return out


def num(s: str):
    m = re.match(r"-?\d+(?:\.\d+)?", s.replace("+", ""))
    return float(m.group(0)) if m else None


def parse_report(path: Path) -> dict:
    t = tables(path.read_text(encoding="utf-8"))
    res = {"models": {}}
    for key, rows in t.items():
        m = re.match(r"(.+): correctness by category", key)
        if m:
            cats = {}
            for r in rows[1:]:
                cell = {mode: (num(r[i + 1]), int(re.search(r"n=(\d+)", r[i + 1]).group(1)) if "n=" in r[i + 1] else None)
                        for i, mode in enumerate(["no_context", "code_only", "code_history", "oracle"])}
                cats[r[0]] = cell
            res["models"][m.group(1)] = {"categories": cats}
    for model, d in res["models"].items():
        d["history_means"] = {}
        for mode in ["no_context", "code_only", "code_history", "oracle"]:
            tot = sum(d["categories"][c][mode][1] for c in HISTORY_CATS if d["categories"][c][mode][0] is not None)
            d["history_means"][mode] = round(sum(d["categories"][c][mode][0] * d["categories"][c][mode][1]
                                                 for c in HISTORY_CATS if d["categories"][c][mode][0] is not None) / tot, 3)
    pooled = tables(path.read_text(encoding="utf-8")).get("Retrieval, citations, hallucination and cost (all categories pooled)", [])
    cols = pooled[0] if pooled else []
    res["pooled"] = {}
    for r in pooled[1:]:
        res["pooled"].setdefault(r[0], {})[r[1]] = {c: r[i] for i, c in enumerate(cols) if i > 1}
    verdict = next((v for k, v in t.items() if k.startswith("Verdict")), [])
    res["verdict"] = {r[0]: {"verdict": r[1].strip("*"), "diff_ci": r[2]} for r in verdict[1:]}
    paired = t.get("Paired comparisons (treatment - baseline, correctness)", [])
    res["paired"] = [dict(zip(paired[0], r)) for r in paired[1:]]
    fails = t.get("Failure analysis (why answers were wrong)", [])
    res["failures"] = {}
    for r in fails[1:]:
        res["failures"].setdefault(r[0], {})[r[1]] = {c: int(r[i]) for i, c in enumerate(fails[0]) if i > 1}
    return res


def main():
    local = parse_report(R / "heldout_run8_report.md")
    ds = parse_report(R / "deepseek_run10_report.md")
    # Demo repository, dev split: the three local models (CodeOrigin/reports/dev_full_3models.md) and DeepSeek, same settings.
    demo_local_path = R / "demo_dev_local_report.md"
    demo_ds_path = R / "demo_dev_deepseek.md"
    demo = ({"local": parse_report(demo_local_path), "deepseek": parse_report(demo_ds_path)} if demo_local_path.exists() and demo_ds_path.exists() else None)
    metrics = json.loads((R / "deepseek_run10_metrics.json").read_text(encoding="utf-8"))
    kf = json.loads((R / "changeguard_keyfacts.json").read_text(encoding="utf-8"))
    cg_loc = json.loads((R / "changeguard_metrics.json").read_text(encoding="utf-8"))
    cg_ds = json.loads((R / "changeguard_deepseek_metrics.json").read_text(encoding="utf-8"))
    codegen_orig_ds = json.loads((R / "changeguard_deepseek_codegen_rescore.json").read_text(encoding="utf-8"))["summary"]["cloud"]
    codegen_grounded_ds = json.loads((R / "codegen_grounded_deepseek_rescore.json").read_text(encoding="utf-8"))["summary"]["cloud"]
    codegen_local = json.loads((R / "codegen_rescore.json").read_text(encoding="utf-8"))["summary"]

    # Usage and cost. Tokens are the router's counters for the CodeOrigin runs (smoke test + full run #10).
    usage = {"codeorigin_session": {"requests": 133, "tokens_in": 150014, "tokens_out": 21884},
             "note": "requests excludes answers the guardrails refused before calling the model"}
    price = {"model": "deepseek-flash (the name deepseek-chat is served by it)", "usd_per_million": {"input_cache_miss_peak": 0.30, "output_peak": 1.20},
             "off_peak": "half of the peak rates", "source": "https://api-docs.deepseek.com/quick_start/pricing, read 2026-10-25"}
    cost_codeorigin = usage["codeorigin_session"]["tokens_in"] / 1e6 * 0.30 + usage["codeorigin_session"]["tokens_out"] / 1e6 * 1.20
    out = {
        "codeorigin": {"local": local, "deepseek": ds, "demo_dev": demo, "deepseek_prometheus": metrics,
                       "wall_seconds": {"run8_local_399_answers": 3453, "run10_deepseek_133_answers": 238}},
        "changeguard": {"keyfacts": kf, "fabricated_refs_local": cg_loc["hallucination"], "fabricated_refs_deepseek": cg_ds["hallucination"]["cloud"],
                        "performance_local": cg_loc["performance"], "performance_deepseek": cg_ds["performance"]["cloud"],
                        "codegen_local_original": codegen_local, "codegen_deepseek_original_prompt": codegen_orig_ds,
                        "codegen_deepseek_with_code_in_prompt": codegen_grounded_ds},
        "cost": {"usage": usage, "price": price, "codeorigin_session_usd": round(cost_codeorigin, 4),
                 "changeguard_and_codegen_followup_usd_observed": "about 0.01 (balance 0.80 -> 0.79, shown to the cent)"},
    }
    (R / "deepseek_comparison.json").write_text(json.dumps(out, indent=1), encoding="utf-8")
    print("history means  ds:", ds["models"]["deepseek-flash"]["history_means"])
    print("history means  llama2:", local["models"]["llama2"]["history_means"])
    print("cost, CodeOrigin session (USD, peak rates):", round(cost_codeorigin, 4))
    print("wrote", R / "deepseek_comparison.json")


if __name__ == "__main__":
    main()
