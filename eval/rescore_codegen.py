#!/usr/bin/env python3
"""Re-score ChangeGuard's code-generation answers with code extraction. No model is called.

Why: endsem/evaluation/run_eval.py wrote each model's raw reply straight into a .py file and ran
pytest on it. The replies mix code with prose ("Explanation: ..."), so most files failed at
collection with a SyntaxError and the test-pass rate was 0 of 12 for every model. That measures
"did the reply happen to be pure code", not "is the generated test any good". This script
re-scores the SAME stored replies after pulling the code out of them, and reports both numbers.

Extraction (deterministic, applied identically to every model):
  1. if the reply has fenced blocks (```), take the fenced code;
  2. otherwise start at the first line that looks like Python test code
     (import / from / def test_ / class Test / @pytest) and drop trailing lines until it parses.
Each extracted file is written into a TEMP COPY of endsem/demo-repo (the original is never touched)
and run with pytest, 60 s limit. Outcomes: passed / assertion_failed / error / no_tests / syntax / no_code.

    python eval/rescore_codegen.py            # prints a table and writes eval/results/codegen_rescore.json
    python eval/rescore_codegen.py <results.json> [out.json]   # the same for another results file
"""
from __future__ import annotations

import ast
import json
import re
import shutil
import subprocess
import sys
import tempfile
from collections import defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
MAIN = ROOT.parents[2]  # .../IDT_FULL (the worktree lives in IDT_FULL/.claude/worktrees/<name>)
RESULTS = MAIN / "endsem" / "evaluation" / "results.json"
DEMO_REPO = MAIN / "endsem" / "demo-repo"
OUT = ROOT / "eval" / "results" / "codegen_rescore.json"
if len(sys.argv) > 1:  # python eval/rescore_codegen.py <results.json> <out.json>  (e.g. a run for another model)
    RESULTS = Path(sys.argv[1])
    OUT = Path(sys.argv[2]) if len(sys.argv) > 2 else ROOT / "eval" / "results" / (RESULTS.stem + "_codegen_rescore.json")

FENCE = re.compile(r"```(?:python|py)?\s*\n(.*?)```", re.DOTALL | re.IGNORECASE)
START = re.compile(r"^\s*(import |from \S+ import |def test_|class Test|@pytest)")


def parses(code: str) -> bool:
    try:
        ast.parse(code)
        return True
    except (SyntaxError, ValueError):
        return False


def extract_code(reply: str) -> tuple[str, str]:
    """Returns (code, how). `how` is one of fenced / salvaged / none."""
    blocks = FENCE.findall(reply or "")
    if blocks:
        return "\n\n".join(b.rstrip() for b in blocks) + "\n", "fenced"
    lines = (reply or "").splitlines()
    first = next((i for i, ln in enumerate(lines) if START.match(ln)), None)
    if first is None:
        return "", "none"
    body = lines[first:]
    while body and not parses("\n".join(body)):
        body.pop()  # drop trailing prose until what is left is valid Python
    return ("\n".join(body) + "\n", "salvaged") if body else ("", "none")


def run_pytest(code: str, name: str, workdir: Path) -> dict:
    target = workdir / "tests" / f"generated_{name}.py"
    target.write_text(code, encoding="utf-8")
    try:
        proc = subprocess.run(
            [sys.executable, "-m", "pytest", str(target), "-q", "--no-header", "-p", "no:cacheprovider"],
            cwd=workdir, capture_output=True, text=True, timeout=60,
        )
    except subprocess.TimeoutExpired:
        return {"outcome": "error", "detail": "timeout", "passed": 0, "failed": 0, "errors": 1}
    finally:
        target.unlink(missing_ok=True)
    out = proc.stdout + proc.stderr
    counts = {k: int(m.group(1)) if (m := re.search(rf"(\d+) {k}", out)) else 0 for k in ("passed", "failed", "error")}
    if "no tests ran" in out or (proc.returncode == 5):
        outcome = "no_tests"
    elif counts["error"] or proc.returncode == 2:
        outcome = "error"
    elif counts["failed"]:
        outcome = "assertion_failed"
    elif counts["passed"]:
        outcome = "passed"
    else:
        outcome = "error"
    last = next((ln for ln in reversed(out.strip().splitlines()) if ln.strip()), "")
    return {"outcome": outcome, "passed": counts["passed"], "failed": counts["failed"], "errors": counts["error"], "detail": last[:160]}


def main() -> int:
    data = json.loads(RESULTS.read_text(encoding="utf-8"))
    items = [i for i in data["items"] if i["category"] == "code_generation"]
    models = data["models"]
    rows = []
    with tempfile.TemporaryDirectory() as tmp:
        work = Path(tmp) / "demo-repo"
        shutil.copytree(DEMO_REPO, work, ignore=shutil.ignore_patterns("__pycache__", ".pytest_cache", "generated_*"))
        for item in items:
            for model in models:
                rec = item["models"][model]
                reply = rec.get("output", "") or ""
                code, how = extract_code(reply)
                raw_passed = bool((rec.get("test_run") or {}).get("passed"))
                if not code:
                    result = {"outcome": "no_code", "passed": 0, "failed": 0, "errors": 0, "detail": "no Python found in the reply"}
                elif not parses(code):
                    result = {"outcome": "syntax", "passed": 0, "failed": 0, "errors": 0, "detail": "extracted code does not parse"}
                else:
                    result = run_pytest(code, f"{item['id']}_{model.replace(':', '_')}", work)
                # A pass that only catches the bare `Exception` proves nothing: it also "passes" when the
                # code under test crashes for the wrong reason (verified for Q18/codellama, where
                # authenticate("invalid_token") raises AttributeError, not AuthError).
                vacuous = result["outcome"] == "passed" and bool(re.search(r"raises\(\s*Exception\s*\)", code))
                rows.append({"id": item["id"], "model": model, "extraction": how, "raw_run_passed": raw_passed,
                             "reply_chars": len(reply), "vacuous_pass": vacuous, **result})

    summary = {}
    for model in models:
        mine = [r for r in rows if r["model"] == model]
        n = len(mine)
        summary[model] = {
            "items": n,
            "raw_pass": sum(r["raw_run_passed"] for r in mine),
            "had_code": sum(r["extraction"] != "none" for r in mine),
            "parses": sum(r["outcome"] not in ("no_code", "syntax") for r in mine),
            "collected": sum(r["outcome"] in ("passed", "assertion_failed") for r in mine),
            "all_tests_pass": sum(r["outcome"] == "passed" for r in mine),
            "meaningful_pass": sum(r["outcome"] == "passed" and not r["vacuous_pass"] for r in mine),
            "tests_passed": sum(r["passed"] for r in mine),
            "tests_failed": sum(r["failed"] for r in mine),
            "outcomes": {o: sum(r["outcome"] == o for r in mine) for o in ("passed", "assertion_failed", "error", "no_tests", "syntax", "no_code")},
        }
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps({"summary": summary, "rows": rows}, indent=2), encoding="utf-8")

    print(f"{'model':16} items raw-pass had-code parses runs  all-pass meaningful tests(pass/fail)")
    for m, s in summary.items():
        print(f"{m:16} {s['items']:5} {s['raw_pass']:8} {s['had_code']:8} {s['parses']:6} {s['collected']:4} {s['all_tests_pass']:8} {s['meaningful_pass']:10}  {s['tests_passed']}/{s['tests_failed']}")
    print("\nper item:")
    for r in rows:
        print(f"  {r['id']} {r['model']:14} {r['extraction']:8} {r['outcome']:17} p={r['passed']} f={r['failed']} {'VACUOUS' if r['vacuous_pass'] else '':8} {r['detail'][:60]}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
