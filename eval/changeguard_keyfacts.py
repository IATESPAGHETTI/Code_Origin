"""Automatic key-fact scoring of ChangeGuard's 27-question evaluation, the same rule for every model.

Receives: endsem/evaluation/results.json (llama2, codellama:7b, starcoder2:3b) and optionally a second results file
          written by run_eval.py for another model (the DeepSeek run).
Produces: eval/results/changeguard_keyfacts.json, with per-category scores per model.
Score of one answer = share of the reference answer's concrete facts (identifiers, file names, numbers, quoted
strings) that appear in the answer, 0 to 1. This is an automatic proxy, not a hand grade: it cannot tell a wrong
statement from a right one, only whether the answer mentions the facts the reference answer names.
Code generation is not scored this way; it uses the real pytest result that run_eval.py records.
"""
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent
LOCAL = Path(r"C:\Users\ASUS\Desktop\IDT_FULL\endsem\evaluation\results.json")
OUT = ROOT / "results" / "changeguard_keyfacts.json"
STOP = set("the and that this with from into have been which their there where when what while about after before also each then than them they will would should could does".split())

TOKEN = re.compile(r"'[^']{2,}'|\"[^\"]{2,}\"|`[^`]+`|[A-Za-z_][\w]*\(\)|[\w./-]+\.(?:py|md|js|json|yml|yaml|txt)|[A-Za-z_]+(?:_[A-Za-z0-9]+)+|[A-Za-z_]+\.[A-Za-z_]+|[A-Z][a-z]+[A-Z]\w*|\b\d+(?:\.\d+)?\b")


def facts(gold: str) -> list[str]:
    """Concrete facts named by the reference answer, lower-cased and de-duplicated."""
    found = []
    for m in TOKEN.finditer(gold):
        t = m.group(0).strip("`'\"").rstrip("()").lower()
        if len(t) >= 2 and t not in found:
            found.append(t)
    if len(found) < 2:  # a gold answer with no concrete tokens: fall back to its longer content words
        for w in re.findall(r"[A-Za-z]{6,}", gold.lower()):
            if w not in STOP and w not in found:
                found.append(w)
    return found


def coverage(gold: str, answer: str) -> float | None:
    fs = facts(gold)
    if not fs:
        return None
    a = (answer or "").lower()
    return sum(f in a for f in fs) / len(fs)


def load(path: Path) -> list[dict]:
    return json.loads(path.read_text(encoding="utf-8"))["items"]


def score(items: list[dict], models: list[str] | None = None) -> dict:
    per_model: dict[str, dict] = {}
    for it in items:
        for m, r in it["models"].items():
            if models and m not in models:
                continue
            d = per_model.setdefault(m, {"cat": {}, "latency": [], "tokens": [], "errors": 0, "codegen": []})
            d["errors"] += bool(r.get("error"))
            if r.get("elapsed_seconds") is not None:
                d["latency"].append(r["elapsed_seconds"])
            d["tokens"].append(r.get("approx_tokens") or 0)
            if it["category"] == "code_generation":
                t = r.get("test_run") or r.get("generated_test") or r.get("test") or {}
                d["codegen"].append(bool(t.get("passed")))
                continue
            c = coverage(it["gold_answer"], r.get("output", ""))
            if c is not None:
                d["cat"].setdefault(it["category"], []).append(c)
    out = {}
    for m, d in per_model.items():
        out[m] = {
            "category": {k: round(sum(v) / len(v), 3) for k, v in d["cat"].items()},
            "category_n": {k: len(v) for k, v in d["cat"].items()},
            "overall": round(sum(x for v in d["cat"].values() for x in v) / max(1, sum(len(v) for v in d["cat"].values())), 3),
            "latency_mean_s": round(sum(d["latency"]) / max(1, len(d["latency"])), 2),
            "latency_median_s": round(sorted(d["latency"])[len(d["latency"]) // 2], 2) if d["latency"] else None,
            "approx_tokens_mean": round(sum(d["tokens"]) / max(1, len(d["tokens"])), 1),
            "errors": d["errors"],
            "codegen_pass": f"{sum(d['codegen'])}/{len(d['codegen'])}",
        }
    return out


def main():
    items = load(LOCAL)
    result = {"local": score(items)}
    if len(sys.argv) > 1:
        extra = load(Path(sys.argv[1]))
        result["extra"] = score(extra)
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(result, indent=2), encoding="utf-8")
    print(json.dumps(result, indent=1)[:2600])


if __name__ == "__main__":
    main()
