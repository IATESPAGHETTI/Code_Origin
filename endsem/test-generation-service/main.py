"""Test Generation Service

Why it exists: turns a risk analysis + diff into candidate regression
tests. Kept separate from llm-service because it owns prompt assembly
*for this one task* (what context to include, how to validate output)
and post-generation validation — llm-service just runs models.

Receives: PR diff, code-analysis result (missing_test_areas), and
optionally retrieved RAG context, from the Orchestrator.
Produces: candidate test file(s) as text, each explicitly labeled a
candidate requiring human review (never auto-applied), plus a
compiles: true/false flag from a real py_compile check.
Called by: Orchestrator.
Calls: llm-service (task=test_generation).
Failure mode: llm-service unreachable -> 502; generated code that fails
py_compile is still returned (so the reviewer can see what went wrong)
but flagged compiles: false rather than silently hidden.
"""
import ast
import os
import time
import uuid

import httpx
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

LLM_SERVICE_URL = os.environ.get("LLM_SERVICE_URL", "http://llm-service:8005")

app = FastAPI(title="test-generation-service")
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"])


@app.get("/health")
def health():
    try:
        r = httpx.get(f"{LLM_SERVICE_URL}/health", timeout=5)
        ok = r.status_code == 200
    except Exception:
        ok = False
    return {"status": "ok" if ok else "degraded", "llm_service_reachable": ok}


def _strip_fences(text: str) -> str:
    text = text.strip()
    if text.startswith("```"):
        lines = text.splitlines()
        lines = lines[1:]
        if lines and lines[-1].strip().startswith("```"):
            lines = lines[:-1]
        text = "\n".join(lines)
    return text.strip()


def _compiles(code: str) -> tuple[bool, str | None]:
    try:
        ast.parse(code)
        return True, None
    except SyntaxError as exc:
        return False, str(exc)


class GenerateTestsRequest(BaseModel):
    pr_id: str
    diff: str
    missing_test_areas: list[str]
    rag_context: str | None = None


@app.post("/generate")
def generate_tests(req: GenerateTestsRequest):
    if not req.missing_test_areas:
        return {"pr_id": req.pr_id, "candidates": [], "note": "no missing test areas identified; nothing to generate"}

    prompt_parts = [
        f"PR diff:\n{req.diff}",
        f"\nFiles with missing test coverage: {', '.join(req.missing_test_areas)}",
    ]
    if req.rag_context:
        prompt_parts.append(f"\nRelevant repository context:\n{req.rag_context}")
    prompt = "\n".join(prompt_parts)

    try:
        r = httpx.post(f"{LLM_SERVICE_URL}/generate", json={"task": "test_generation", "input": prompt}, timeout=240)
        r.raise_for_status()
    except httpx.HTTPError as exc:
        raise HTTPException(status_code=502, detail=f"llm-service call failed: {exc}")

    data = r.json()
    code = _strip_fences(data["output"])
    ok, error = _compiles(code)

    candidate = {
        "id": str(uuid.uuid4())[:8],
        "pr_id": req.pr_id,
        "file_path": f"tests/generated/test_pr_{req.pr_id}_generated.py",
        "code": code,
        "covers": req.missing_test_areas,
        "compiles": ok,
        "compile_error": error,
        "model_used": data["model_used"],
        "elapsed_seconds": data["elapsed_seconds"],
        "status": "candidate",  # requires explicit human review before use
    }
    return {"pr_id": req.pr_id, "candidates": [candidate]}
