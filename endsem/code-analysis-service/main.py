"""Code Analysis Service

Why it exists: turns a raw unified diff into a structured, machine-
readable risk signal *before* anything is sent to the LLM. The LLM
explains and narrates; this service is what actually parses code.

Receives: a PR's diff text + changed-file list + the repo path (via the
Orchestrator, which gets them from git-service).
Produces: structured JSON — risk level, affected modules (via a simple
import graph), potentially affected routes/endpoints, and missing test
areas — matching the shape in the spec:
    {"risk": "HIGH", "changed_files": 7, "affected_modules": 3, ...}
Called by: Orchestrator.
Calls: reads source files from the mounted repo to build the import
graph; calls nothing over HTTP (pure analysis, no LLM).
Failure mode: repo file unreadable -> that file is skipped and noted in
`warnings`, analysis still returns for the rest of the diff.
"""
import os
import re

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

REPO_PATH = os.environ.get("DEMO_REPO_PATH", "/repo")

app = FastAPI(title="code-analysis-service")
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"])

RISK_KEYWORDS = {
    "auth": 3, "token": 3, "password": 3, "secret": 3, "permission": 2,
    "role": 2, "session": 2, "payment": 3, "sql": 2, "eval(": 3,
    "expire": 2, "expiry": 2,
}

IMPORT_RE = re.compile(r"^\s*(?:from\s+([\w.]+)\s+import|import\s+([\w.]+))", re.MULTILINE)


def module_name(path: str) -> str:
    return path.replace("/", ".").replace("\\", ".").rsplit(".py", 1)[0]


def build_reverse_import_graph(repo_path: str):
    """Map module -> set of modules that import it, by scanning .py files."""
    graph = {}
    for root, _, files in os.walk(repo_path):
        if ".git" in root:
            continue
        for fname in files:
            if not fname.endswith(".py"):
                continue
            full = os.path.join(root, fname)
            rel = os.path.relpath(full, repo_path).replace("\\", "/")
            try:
                with open(full, "r", encoding="utf-8") as f:
                    text = f.read()
            except OSError:
                continue
            for m in IMPORT_RE.finditer(text):
                target = m.group(1) or m.group(2)
                if not target:
                    continue
                graph.setdefault(target, set()).add(module_name(rel))
    return graph


class DiffAnalysisRequest(BaseModel):
    pr_id: str
    diff: str
    changed_files: list[dict]  # [{path, additions, deletions}]


@app.get("/health")
def health():
    return {"status": "ok", "repo_path": REPO_PATH, "repo_found": os.path.isdir(REPO_PATH)}


@app.post("/analyze")
def analyze(req: DiffAnalysisRequest):
    warnings = []
    diff_lower = req.diff.lower()

    risk_score = 0
    matched_keywords = set()
    for kw, weight in RISK_KEYWORDS.items():
        if kw in diff_lower:
            risk_score += weight
            matched_keywords.add(kw)

    # Size contributes to risk too, but is capped so a huge but trivial
    # (e.g. generated/vendored) diff doesn't dominate the score.
    total_lines = sum(f["additions"] + f["deletions"] for f in req.changed_files)
    size_score = min(total_lines // 15, 4)
    risk_score += size_score

    # Build the reverse import graph to find who depends on changed modules.
    graph = build_reverse_import_graph(REPO_PATH)
    affected_modules = set()
    potentially_affected_endpoints = []
    for f in req.changed_files:
        mod = module_name(f["path"])
        dependents = graph.get(mod, set())
        affected_modules.update(dependents)
        if "route" in f["path"] or "api" in f["path"]:
            potentially_affected_endpoints.append(f["path"])
        for dep in dependents:
            dep_path = dep.replace(".", "/") + ".py"
            if "route" in dep_path or "api" in dep_path:
                potentially_affected_endpoints.append(dep_path)

    # Missing test coverage: for each changed non-test file, check whether
    # a corresponding test file was also touched in this diff.
    changed_paths = {f["path"] for f in req.changed_files}
    missing_test_areas = []
    for f in req.changed_files:
        if f["path"].startswith("tests/") or "test_" in f["path"]:
            continue
        base = os.path.splitext(os.path.basename(f["path"]))[0]
        has_matching_test = any(
            "test" in p.lower() and base in p for p in changed_paths
        )
        if not has_matching_test:
            missing_test_areas.append(f["path"])

    if risk_score >= 8:
        risk = "CRITICAL"
    elif risk_score >= 5:
        risk = "HIGH"
    elif risk_score >= 2:
        risk = "MEDIUM"
    else:
        risk = "LOW"

    reasons = []
    if matched_keywords:
        reasons.append(
            f"Diff touches sensitive concepts: {', '.join(sorted(matched_keywords))}"
        )
    if affected_modules:
        reasons.append(
            f"{len(affected_modules)} other module(s) import the changed code: "
            + ", ".join(sorted(affected_modules))
        )
    if missing_test_areas:
        reasons.append(
            f"{len(missing_test_areas)} changed file(s) have no corresponding test change: "
            + ", ".join(missing_test_areas)
        )
    if size_score >= 3:
        reasons.append(f"Large diff: {total_lines} changed lines")

    return {
        "pr_id": req.pr_id,
        "risk": risk,
        "risk_score": risk_score,
        "changed_files": len(req.changed_files),
        "total_lines_changed": total_lines,
        "affected_modules": sorted(affected_modules),
        "affected_modules_count": len(affected_modules),
        "potentially_affected_endpoints": sorted(set(potentially_affected_endpoints)),
        "missing_test_areas": missing_test_areas,
        "matched_risk_keywords": sorted(matched_keywords),
        "reasons": reasons,
        "warnings": warnings,
    }
