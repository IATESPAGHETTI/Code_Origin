#!/usr/bin/env python3
"""Deterministic ChangeGuard metrics from the stored evaluation run. No model is called.

1. Hallucination (fabricated-reference) rate.  Every answer is scanned for things it can be
   checked against: file paths, line ranges, and code identifiers written in backticks. Each is
   verified against the real demo repo (endsem/demo-repo):
     - a cited file that does not exist                       -> unsupported
     - a cited line range that runs past the end of the file  -> unsupported
     - a backticked function/class/constant that appears nowhere in the repo -> unsupported
   Reported per model and category as the share of references that are unsupported and the share
   of answers containing at least one. This is a LOWER BOUND on hallucination: it cannot catch a
   wrong claim that happens to use real names, or a line range that is in bounds but wrong.
2. Speed and resource use: latency (mean / median / p95), approximate tokens, tokens per second,
   and the docker CPU / memory snapshot recorded after each generation.

    python eval/changeguard_metrics.py        # prints tables, writes eval/results/changeguard_metrics.json
                                              # and services/frontend/src/data/changeguardMetrics.js
"""
from __future__ import annotations

import ast
import builtins
import json
import re
import statistics
import sys
from collections import defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
MAIN = ROOT.parents[2]
RESULTS = MAIN / "endsem" / "evaluation" / "results.json"
DEMO_REPO = MAIN / "endsem" / "demo-repo"
OUT_JSON = ROOT / "eval" / "results" / "changeguard_metrics.json"
OUT_JS = ROOT / "services" / "frontend" / "src" / "data" / "changeguardMetrics.js"
EXTRA_RUN = len(sys.argv) > 1  # python eval/changeguard_metrics.py <results.json> [out.json]: another model's run; the site data is left alone
if EXTRA_RUN:
    RESULTS = Path(sys.argv[1])
    OUT_JSON = Path(sys.argv[2]) if len(sys.argv) > 2 else ROOT / "eval" / "results" / (RESULTS.stem + "_metrics.json")

FILE_RE = re.compile(r"(?<![\w/.-])((?:[\w.-]+/)*[\w.-]+\.(?:py|md|ini|txt|json|toml|cfg))\b")
LINES_RE = re.compile(r"(?:\[|\(|\blines?\s*|\bL|:)(\d+)\s*[-–]\s*(\d+)(?:\]|\))?", re.IGNORECASE)
TICK_RE = re.compile(r"`([^`\n]{1,80})`")
IDENT_RE = re.compile(r"^[A-Za-z_][A-Za-z0-9_]*(\(\))?$")
WORD_RE = re.compile(r"[A-Za-z_][A-Za-z0-9_]*")
# Names that are not the repo's to define: Python builtins and the test tooling every pytest file uses.
ALLOWED = set(dir(builtins)) | {"pytest", "mock", "patch", "Mock", "MagicMock", "fixture", "raises", "parametrize", "self", "cls"}
# Protocol words and acronyms are vocabulary, not claims about this repo's code.
ALLOWED |= {"GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS", "HTTP", "HTTPS", "JWT", "API", "JSON", "URL", "SQL", "UUID", "REST", "CORS", "TTL", "CPU", "RAG", "LLM"}
# Categories where the model PROPOSES new code, so new names are expected rather than invented:
# code generation is scored by really running the tests instead.
NOT_APPLICABLE = {"code_generation", "refactoring"}
# A bare file name (no directory) is only treated as a file claim for these extensions:
# `request.json` and `response.json` are attribute accesses, not files.
BARE_FILE_EXTS = {"py", "md"}


class RepoIndex:
    def __init__(self, root: Path):
        self.files: dict[str, int] = {}
        self.spans: dict[str, list[tuple[int, int]]] = {}  # (first line, last line) of every def/class in .py files
        self.tokens: set[str] = set()
        for path in sorted(root.rglob("*")):
            rel = path.relative_to(root).as_posix()
            if not path.is_file() or any(p in rel for p in ("__pycache__", ".pytest_cache", "generated_")):
                continue
            try:
                text = path.read_text(encoding="utf-8")
            except UnicodeDecodeError:
                continue
            self.files[rel] = text.count("\n") + 1
            if rel.endswith(".py"):
                try:
                    self.spans[rel] = [(n.lineno, n.end_lineno) for n in ast.walk(ast.parse(text)) if isinstance(n, (ast.FunctionDef, ast.ClassDef))]
                except SyntaxError:
                    self.spans[rel] = []
            self.tokens.update(WORD_RE.findall(text))
            self.tokens.update(WORD_RE.findall(rel.replace("/", " ").replace(".", " ")))
        # `_decode_token` and `decode_token` name the same thing for our purposes
        self.tokens |= {t.lstrip("_") for t in self.tokens}

    def resolve(self, ref: str) -> str | None:
        ref = ref.lstrip("./")
        if ref in self.files:
            return ref
        hits = [f for f in self.files if f == ref or f.endswith("/" + ref)]
        return hits[0] if len(hits) == 1 else None


def check_answer(text: str, repo: RepoIndex) -> dict:
    """Returns {"refs": n, "unsupported": [ {kind, ref, reason} ... ]} for one answer."""
    unsupported: list[dict] = []
    refs = 0
    line_refs = 0
    line_on_definition = 0  # cited range overlaps a real function/class (stronger than "inside the file")
    seen_files: set[str] = set()
    for match in FILE_RE.finditer(text or ""):
        ref = match.group(1)
        resolved = repo.resolve(ref)
        if "/" not in ref and resolved is None and ref.rsplit(".", 1)[-1] not in BARE_FILE_EXTS:
            continue  # e.g. request.json: an attribute, not a file
        if ref not in seen_files:
            seen_files.add(ref)
            refs += 1
            if resolved is None:
                unsupported.append({"kind": "file", "ref": ref, "reason": "no such file in the repo"})
        if resolved:
            window = text[match.end(): match.end() + 28]
            lines = LINES_RE.search(window)
            if lines:
                refs += 1
                line_refs += 1
                if any(a <= int(lines.group(2)) and b >= int(lines.group(1)) for a, b in repo.spans.get(resolved, [])):
                    line_on_definition += 1
                lo, hi = int(lines.group(1)), int(lines.group(2))
                if hi < lo or hi > repo.files[resolved]:
                    unsupported.append({"kind": "lines", "ref": f"{ref} {lo}-{hi}", "reason": f"file has {repo.files[resolved]} lines"})
    seen_names: set[str] = set()
    for match in TICK_RE.finditer(text or ""):
        raw = match.group(1).strip()
        if not IDENT_RE.match(raw):
            continue
        name = raw.removesuffix("()")
        # only names that look like code symbols: calls, snake_case, CamelCase, CONSTANTS
        looks_like_symbol = raw.endswith("()") or "_" in name or (name[:1].isupper() and name != name.upper() and len(name) > 3) or (name.isupper() and len(name) > 2)
        if not looks_like_symbol or name in ALLOWED or name in seen_names or name.startswith("test_"):
            continue  # test_* names are tests the model is writing, not claims about the repo
        seen_names.add(name)
        refs += 1
        if name not in repo.tokens:
            unsupported.append({"kind": "symbol", "ref": name, "reason": "appears nowhere in the repo"})
    return {"refs": refs, "unsupported": unsupported, "line_refs": line_refs, "line_on_definition": line_on_definition}


def parse_mem_gib(s: str) -> float | None:
    m = re.match(r"\s*([\d.]+)\s*(GiB|MiB)", s or "")
    return None if not m else float(m.group(1)) / (1024 if m.group(2) == "MiB" else 1)


def percentile(values: list[float], q: float) -> float:
    ordered = sorted(values)
    return ordered[min(len(ordered) - 1, max(0, int(round(q * (len(ordered) - 1)))))] if ordered else 0.0


def main() -> int:
    data = json.loads(RESULTS.read_text(encoding="utf-8"))
    repo = RepoIndex(DEMO_REPO)
    models = data["models"]
    answers = []  # one row per (item, model)
    for item in data["items"]:
        for model in models:
            rec = item["models"][model]
            if rec.get("error") or not rec.get("output"):
                continue
            check = check_answer(rec["output"], repo) if item["category"] not in NOT_APPLICABLE else {"refs": 0, "unsupported": [], "n_a": True}
            answers.append({"id": item["id"], "category": item["category"], "model": model, **check,
                            "elapsed": rec.get("elapsed_seconds"), "tokens": rec.get("approx_tokens"),
                            "cpu": (rec.get("docker_stats_after") or {}).get("cpu"), "mem": (rec.get("docker_stats_after") or {}).get("mem")})

    hallucination, by_category, perf = {}, defaultdict(dict), {}
    for model in models:
        all_rows = [a for a in answers if a["model"] == model]
        rows = [a for a in all_rows if not a.get("n_a")]
        refs = sum(a["refs"] for a in rows)
        bad = sum(len(a["unsupported"]) for a in rows)
        flagged = sum(1 for a in rows if a["unsupported"])
        with_refs = sum(1 for a in rows if a["refs"])
        line_refs = sum(a.get("line_refs", 0) for a in rows)
        line_on_def = sum(a.get("line_on_definition", 0) for a in rows)
        kinds = defaultdict(int)
        for a in rows:
            for u in a["unsupported"]:
                kinds[u["kind"]] += 1
        hallucination[model] = {
            "answers": len(rows), "answers_with_references": with_refs, "references": refs, "unsupported_references": bad,
            "reference_rate": round(bad / refs, 3) if refs else 0.0,
            "answers_with_unsupported": flagged,
            "answer_rate": round(flagged / len(rows), 3) if rows else 0.0,
            "by_kind": dict(kinds),
            "line_range_citations": line_refs,  # always checked for running past the end of the file
            "line_citations_on_real_definition": line_on_def,  # .py citations that overlap an actual def/class
        }
        for cat in sorted({a["category"] for a in rows}):
            cr = [a for a in rows if a["category"] == cat]
            by_category[cat][model] = round(sum(1 for a in cr if a["unsupported"]) / len(cr), 3)
        lat = [a["elapsed"] for a in all_rows if a["elapsed"]]
        tok = [a["tokens"] for a in all_rows if a["tokens"] is not None]
        tps = [a["tokens"] / a["elapsed"] for a in all_rows if a["elapsed"] and a["tokens"]]
        cpu = [float(a["cpu"].rstrip("%")) for a in all_rows if a["cpu"] and a["cpu"].endswith("%")]
        mem = [m for m in (parse_mem_gib(a["mem"]) for a in all_rows) if m is not None]
        perf[model] = {
            "answers": len(all_rows),
            "latency_mean_s": round(statistics.mean(lat), 1), "latency_median_s": round(statistics.median(lat), 1),
            "latency_p95_s": round(percentile(lat, 0.95), 1),
            "tokens_mean": round(statistics.mean(tok)), "tokens_per_s": round(statistics.mean(tps), 2),
            "cpu_pct_mean": round(statistics.mean(cpu), 1) if cpu else None,
            "mem_gib_mean": round(statistics.mean(mem), 2) if mem else None,
        }
    examples = [{"id": a["id"], "model": a["model"], **u} for a in answers for u in a["unsupported"]]
    result = {"hallucination": hallucination, "by_category": by_category, "performance": perf, "examples": examples,
              "method": "references checked against endsem/demo-repo; lower bound on hallucination"}
    OUT_JSON.parent.mkdir(parents=True, exist_ok=True)
    OUT_JSON.write_text(json.dumps(result, indent=2), encoding="utf-8")
    if not EXTRA_RUN:
        OUT_JS.write_text("// Generated by eval/changeguard_metrics.py from endsem/evaluation/results.json (no model run).\n"
                          "// Hallucination = references (files, line ranges, backticked symbols) that do not exist in the demo repo: a lower bound.\n"
                          "export const CG_METRICS = " + json.dumps(result, indent=2) + ";\n", encoding="utf-8")

    print(f"{'model':16} answers refs unsupported ref-rate answers-with-any (rate)  kinds")
    for m, h in hallucination.items():
        print(f"{m:16} {h['answers']:7} {h['references']:4} {h['unsupported_references']:11} {h['reference_rate']:8.1%} {h['answers_with_unsupported']:9} ({h['answer_rate']:.0%})  {h['by_kind']}")
    print(f"\n{'model':16} mean   median p95   tokens tok/s  cpu%  mem GiB")
    for m, p in perf.items():
        print(f"{m:16} {p['latency_mean_s']:6} {p['latency_median_s']:6} {p['latency_p95_s']:5} {p['tokens_mean']:6} {p['tokens_per_s']:5} {p['cpu_pct_mean']} {p['mem_gib_mean']}")
    print("\nexamples:")
    for e in examples:
        print(f"  {e['id']} {e['model']:14} {e['kind']:6} {e['ref']}  ({e['reason']})")
    return 0


if __name__ == "__main__":
    sys.exit(main())
