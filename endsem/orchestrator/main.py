"""Orchestrator Service

Why it exists: this is the ONE place that knows the full PR-analysis
workflow and actually calls the other services in order. Nothing here
is faked — every step below is a real HTTP call to a real service, and
every step is recorded as a trace event in data-service so the Frontend
can show a real (not illustrative) trace.

Receives: `/workflow/analyze/{pr_id}`, `/workflow/generate-tests/{pr_id}`,
`/workflow/run-ci/{pr_id}`, `/workflow/ask` from the API Gateway.
Produces: the aggregated result of a workflow (risk analysis + evidence,
generated tests, CI result + AI failure explanation, or a grounded RAG
answer) plus the trace_id used to look up the step-by-step trace.
Called by: API Gateway only (never the Frontend directly).
Calls: git-service, code-analysis-service, rag-service, llm-service,
test-generation-service, data-service.
Failure mode: any downstream call failing raises immediately with the
failing service named in the error; the failed step is still recorded
in the trace with status="failed" before the exception propagates, so
partial trace data is never lost.
"""
import os
import time
import uuid

import httpx
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

GIT_SERVICE_URL = os.environ.get("GIT_SERVICE_URL", "http://git-service:8008")
CODE_ANALYSIS_URL = os.environ.get("CODE_ANALYSIS_URL", "http://code-analysis-service:8002")
RAG_SERVICE_URL = os.environ.get("RAG_SERVICE_URL", "http://rag-service:8003")
LLM_SERVICE_URL = os.environ.get("LLM_SERVICE_URL", "http://llm-service:8005")
TEST_GEN_URL = os.environ.get("TEST_GEN_URL", "http://test-generation-service:8007")
DATA_SERVICE_URL = os.environ.get("DATA_SERVICE_URL", "http://data-service:8006")

app = FastAPI(title="orchestrator")
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"])

TIMEOUT = httpx.Timeout(240.0)  # llama2 on this shared/CPU-contended host can take 2+ minutes

# Scope guardrail for /workflow/ask. Measured on this repo's index: genuine
# codebase questions score 0.28-0.70 on their best chunk, unrelated ones
# (weather, trivia, poems) score 0.06-0.15. 0.20 sits in the gap.
OFF_TOPIC_MIN_RELEVANCE = float(os.environ.get("OFF_TOPIC_MIN_RELEVANCE", "0.20"))
OFF_TOPIC_REPLY = (
    "I can only answer questions about this repository's code, tests, and "
    "documentation. That question doesn't relate to the codebase, so I can't answer it."
)


def log_step(trace_id: str, service: str, status: str, started: float, metadata: dict):
    try:
        httpx.post(
            f"{DATA_SERVICE_URL}/trace-events",
            json={
                "id": str(uuid.uuid4())[:8],
                "trace_id": trace_id,
                "service": service,
                "status": status,
                "duration_ms": round((time.time() - started) * 1000, 1),
                "metadata": metadata,
            },
            timeout=10,
        )
    except Exception:
        pass  # trace logging must never break the workflow itself


def step(trace_id: str, service: str, method: str, url: str, meta_fn=None, **kwargs):
    """Call a downstream service and record the trace event, whether it
    succeeds or fails. `meta_fn(response_json) -> dict`, when given, pulls
    real fields out of the actual response to attach to the trace event
    (e.g. rag-service's query/strategy/collection/result_count) — never
    hardcoded, always derived from what the call actually returned."""
    started = time.time()
    try:
        r = httpx.request(method, url, timeout=TIMEOUT, **kwargs)
        r.raise_for_status()
        data = r.json()
        metadata = {"url": url}
        if meta_fn:
            try:
                metadata.update(meta_fn(data))
            except Exception:
                pass  # metadata enrichment is best-effort, never blocks the workflow
        log_step(trace_id, service, "success", started, metadata)
        return data
    except httpx.HTTPError as exc:
        log_step(trace_id, service, "failed", started, {"url": url, "error": str(exc)})
        raise HTTPException(status_code=502, detail=f"{service} failed: {exc}")


@app.get("/health")
def health():
    return {"status": "ok"}


@app.post("/workflow/analyze/{pr_id}")
def analyze_pr(pr_id: str):
    """PR analysis request -> retrieve PR metadata -> retrieve repository
    context -> call code analysis -> call RAG -> call LLM -> generate
    result -> save. (Test generation and CI are separate endpoints so the
    developer can review the risk result before triggering them — see
    §16's explicit-approval requirement.)"""
    trace_id = f"pr-{pr_id}-{uuid.uuid4().hex[:6]}"

    pr = step(trace_id, "git-service", "GET", f"{GIT_SERVICE_URL}/prs/{pr_id}")
    diff_resp = step(trace_id, "git-service", "GET", f"{GIT_SERVICE_URL}/prs/{pr_id}/diff")

    analysis = step(
        trace_id, "code-analysis-service", "POST", f"{CODE_ANALYSIS_URL}/analyze",
        json={"pr_id": pr_id, "diff": diff_resp["diff"], "changed_files": pr["changed_files"]},
    )

    rag_query = f"{pr['title']}. Affected: {', '.join(analysis['affected_modules']) or 'none'}"
    rag = step(
        trace_id, "rag-service", "POST", f"{RAG_SERVICE_URL}/retrieve",
        json={"query": rag_query, "top_k": 5},
        # Real fields pulled from rag-service's actual response, attached to
        # this trace step so clicking rag-service in the Service Trace shows
        # real retrieval details (spec section 14) instead of just a URL.
        meta_fn=lambda d: {
            "query": d.get("query"),
            "strategy": d.get("strategy"),
            "collection": d.get("collection"),
            "top_k": d.get("top_k"),
            "result_count": d.get("result_count"),
        },
    )
    # Full retrieved chunk text — this is exactly what LLM context is built
    # from below, and it's returned to the frontend verbatim (spec section 7).
    evidence_text = "\n\n".join(f"[{m['file']}]\n{m['text']}" for m in rag["results"])

    llm_input = (
        f"PR title: {pr['title']}\n"
        f"Structured analysis: {analysis}\n\n"
        f"Retrieved repository context:\n{evidence_text}"
    )
    explanation = step(
        trace_id, "llm-service", "POST", f"{LLM_SERVICE_URL}/generate",
        json={"task": "risk_analysis", "input": llm_input},
        meta_fn=lambda d: {"task": d.get("task"), "model": d.get("model_used"), "elapsed_seconds": d.get("elapsed_seconds")},
    )

    result = {
        "pr": pr,
        "analysis": analysis,
        "evidence": [{"file": m["file"], "line_range": m["line_range"], "relevance_score": m["relevance_score"]} for m in rag["results"]],
        # Priority 1+2 (RAG observability spec): the actual ChromaDB
        # retrieval response, and the actual context assembled for the LLM
        # call — kept as two distinct objects since they can differ
        # (truncation, reordering, added structured analysis, etc.).
        "retrieval": rag,
        "llm_context": {
            "task": "risk_analysis",
            "model": explanation["model_used"],
            "context": llm_input,
            "prompt_metadata": {"pr_title": pr["title"], "structured_analysis": analysis},
        },
        "llm_output": {
            "model": explanation["model_used"],
            "elapsed_seconds": explanation["elapsed_seconds"],
            "output": explanation["output"],
        },
        "ai_explanation": explanation["output"],
        "model_used": explanation["model_used"],
        "trace_id": trace_id,
    }

    step(
        trace_id, "data-service", "POST", f"{DATA_SERVICE_URL}/analyses",
        json={"id": trace_id, "pr_id": pr_id, "risk": analysis["risk"], "payload": result},
    )
    return result


@app.post("/workflow/generate-tests/{pr_id}")
def generate_tests(pr_id: str):
    trace_id = f"pr-{pr_id}-tests-{uuid.uuid4().hex[:6]}"

    try:
        latest = httpx.get(f"{DATA_SERVICE_URL}/analyses/{pr_id}/latest", timeout=10).json()
    except Exception:
        raise HTTPException(status_code=409, detail="run /workflow/analyze first for this PR")

    diff_resp = step(trace_id, "git-service", "GET", f"{GIT_SERVICE_URL}/prs/{pr_id}/diff")
    analysis = latest["payload"]["analysis"]

    gen = step(
        trace_id, "test-generation-service", "POST", f"{TEST_GEN_URL}/generate",
        json={"pr_id": pr_id, "diff": diff_resp["diff"], "missing_test_areas": analysis.get("missing_test_areas", [])},
    )

    for c in gen.get("candidates", []):
        step(
            trace_id, "data-service", "POST", f"{DATA_SERVICE_URL}/generated-tests",
            json={
                "id": c["id"], "pr_id": pr_id, "file_path": c["file_path"], "code": c["code"],
                "covers": c["covers"], "compiles": c["compiles"], "model_used": c["model_used"],
            },
        )
    gen["trace_id"] = trace_id
    return gen


class ModelCompareRequest(BaseModel):
    models: list[str]


@app.post("/workflow/compare-models/{pr_id}")
def compare_models_for_pr(pr_id: str, req: ModelCompareRequest):
    """Runs risk_analysis for the SAME PR, on the SAME retrieved context,
    across several models — spec section 17: only the model changes, so
    the comparison is meaningful. Scores real, measurable things (spec
    section 18): latency, output length, whether the model's explanation
    cites the same evidence files retrieval actually returned (grounding),
    and whether it agrees with the deterministic risk label from
    code-analysis-service. Never claims a model is "better" from output
    length alone."""
    try:
        latest = httpx.get(f"{DATA_SERVICE_URL}/analyses/{pr_id}/latest", timeout=10).json()
    except Exception:
        raise HTTPException(status_code=409, detail="run /workflow/analyze first for this PR")

    payload = latest["payload"]
    llm_context = payload.get("llm_context")
    if not llm_context:
        raise HTTPException(
            status_code=409,
            detail="stored analysis predates RAG observability — re-run Analyze for this PR first",
        )
    evidence_files = sorted({e["file"] for e in payload.get("evidence", [])})
    expected_risk = payload["analysis"]["risk"]

    trace_id = f"pr-{pr_id}-modelcmp-{uuid.uuid4().hex[:6]}"
    results = []
    for model in req.models:
        started = time.time()
        try:
            r = httpx.post(
                f"{LLM_SERVICE_URL}/generate",
                json={"task": "risk_analysis", "input": llm_context["context"], "model_override": model},
                timeout=TIMEOUT,
            )
            r.raise_for_status()
            out = r.json()
            output_text = out["output"]
            cited_files = [f for f in evidence_files if f in output_text]
            grounding_precision = round(len(cited_files) / len(evidence_files), 2) if evidence_files else None
            risk_agreement = expected_risk.lower() in output_text.lower()
            log_step(trace_id, "llm-service", "success", started, {"model": out["model_used"], "task": "risk_analysis"})
            results.append({
                "model": out["model_used"],
                "elapsed_seconds": out["elapsed_seconds"],
                "output_chars": len(output_text),
                "output": output_text,
                "cited_files": cited_files,
                "grounding_precision": grounding_precision,
                "risk_agreement": risk_agreement,
                "error": None,
            })
        except httpx.HTTPError as exc:
            log_step(trace_id, "llm-service", "failed", started, {"model": model, "error": str(exc)})
            results.append({
                "model": model, "elapsed_seconds": None, "output_chars": 0, "output": None,
                "cited_files": [], "grounding_precision": None, "risk_agreement": False, "error": str(exc),
            })

    return {
        "pr_id": pr_id,
        "task": "risk_analysis",
        "same_context_used": True,
        "expected_risk": expected_risk,
        "evidence_files": evidence_files,
        "results": results,
        "trace_id": trace_id,
    }


@app.post("/workflow/run-ci/{pr_id}")
def run_ci(pr_id: str):
    trace_id = f"pr-{pr_id}-ci-{uuid.uuid4().hex[:6]}"

    ci_result = step(trace_id, "git-service", "POST", f"{GIT_SERVICE_URL}/ci/run", json={"pr_id": pr_id})

    if not ci_result["passed"]:
        failure_log = (ci_result.get("stdout", "") + "\n" + ci_result.get("stderr", ""))[-4000:]
        explanation = step(
            trace_id, "llm-service", "POST", f"{LLM_SERVICE_URL}/generate",
            json={"task": "ci_failure_explanation", "input": failure_log},
        )
        ci_result["ai_failure_explanation"] = explanation["output"]

    ci_result["trace_id"] = trace_id
    return ci_result


class AssistantQuery(BaseModel):
    question: str
    top_k: int = 5


@app.post("/workflow/ask")
def ask_assistant(req: AssistantQuery):
    """User question -> RAG -> LLM -> grounded answer (spec section 9)."""
    trace_id = f"ask-{uuid.uuid4().hex[:6]}"

    rag = step(
        trace_id, "rag-service", "POST", f"{RAG_SERVICE_URL}/retrieve",
        json={"query": req.question, "top_k": req.top_k},
        meta_fn=lambda d: {
            "query": d.get("query"),
            "strategy": d.get("strategy"),
            "collection": d.get("collection"),
            "top_k": d.get("top_k"),
            "result_count": d.get("result_count"),
        },
    )
    top_relevance = max((m["relevance_score"] for m in rag["results"]), default=0.0)
    if top_relevance < OFF_TOPIC_MIN_RELEVANCE:
        # Refuse without calling the LLM at all: a small model can't be
        # trusted to follow "don't answer off-topic", so this is decided by
        # retrieval score, not by the model.
        guardrail = {
            "triggered": True,
            "reason": "off_topic",
            "top_relevance": round(top_relevance, 3),
            "threshold": OFF_TOPIC_MIN_RELEVANCE,
        }
        log_step(trace_id, "guardrail", "blocked", time.time(), guardrail)
        return {
            "question": req.question,
            "answer": OFF_TOPIC_REPLY,
            "model_used": "guardrail",
            "sources": [],
            "retrieval": {**rag, "results": [], "result_count": 0},
            "llm_context": {"task": "code_qa", "model": "guardrail", "context": "", "prompt_metadata": {"question": req.question}},
            "llm_output": {"model": "guardrail", "elapsed_seconds": 0, "output": OFF_TOPIC_REPLY},
            "guardrail": guardrail,
            "trace_id": trace_id,
        }

    context = "\n\n".join(f"[{m['file']}]\n{m['text']}" for m in rag["results"])
    llm_input = f"Context:\n{context}\n\nQuestion: {req.question}"
    answer = step(
        trace_id, "llm-service", "POST", f"{LLM_SERVICE_URL}/generate",
        json={"task": "code_qa", "input": llm_input},
        meta_fn=lambda d: {"task": d.get("task"), "model": d.get("model_used"), "elapsed_seconds": d.get("elapsed_seconds")},
    )

    try:
        httpx.post(
            f"{DATA_SERVICE_URL}/rag-queries",
            json={"id": trace_id, "query": req.question, "top_k": req.top_k, "results": rag["results"]},
            timeout=10,
        )
    except Exception:
        pass

    return {
        "question": req.question,
        "answer": answer["output"],
        "model_used": answer["model_used"],
        "sources": [{"file": m["file"], "line_range": m["line_range"], "relevance_score": m["relevance_score"]} for m in rag["results"]],
        # Same retrieval/context/output split as /workflow/analyze, for the
        # Assistant page's own retrieval-inspection UI.
        "retrieval": rag,
        "llm_context": {
            "task": "code_qa",
            "model": answer["model_used"],
            "context": llm_input,
            "prompt_metadata": {"question": req.question},
        },
        "llm_output": {
            "model": answer["model_used"],
            "elapsed_seconds": answer["elapsed_seconds"],
            "output": answer["output"],
        },
        "trace_id": trace_id,
    }


@app.get("/workflow/trace/{trace_id}")
def get_trace(trace_id: str):
    try:
        r = httpx.get(f"{DATA_SERVICE_URL}/trace-events/{trace_id}", timeout=10)
        r.raise_for_status()
        return r.json()
    except httpx.HTTPError as exc:
        raise HTTPException(status_code=502, detail=f"data-service failed: {exc}")
