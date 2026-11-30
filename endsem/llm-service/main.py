"""LLM Service

Why it exists: the only service that talks to a model. Prompt templates,
model selection per task, and response parsing all live here so the
model can be swapped (or a task reassigned to a different model)
without touching the Orchestrator or any other caller.

Receives: task name + structured inputs (diff analysis, retrieved
context, code snippet, failing test log) from the Orchestrator or
Test Generation Service.
Produces: task-appropriate structured output — a risk explanation, a
generated test file, a grounded RAG answer, or a CI failure explanation.
Called by: Orchestrator, Test Generation Service, RAG Service (indirectly,
via Orchestrator), API Gateway (developer assistant chat).
Calls: Ollama (local) at OLLAMA_HOST. A second provider can be added by
implementing `_call_provider` for it — nothing else in the codebase
hardcodes "ollama".
Failure mode: model unreachable/timeout -> 502 with detail, explicit
`model_used` and `elapsed_seconds` are always returned on success so
callers/evaluation can compare tasks and models honestly.
"""
import os
import time

import httpx
import ollama
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

OLLAMA_HOST = os.environ.get("OLLAMA_HOST", "http://ollama:11434")

# --- Optional cloud model, for a fair model-comparison experiment --------
# Disabled by default (local Ollama keeps working with zero config). Set
# CLOUD_API_KEY (+ optionally CLOUD_PROVIDER/CLOUD_MODEL_NAME/CLOUD_API_BASE)
# in .env to enable it. Requesting model "cloud" routes here; nothing else
# in the codebase needs to know a cloud provider exists.
CLOUD_PROVIDER = os.environ.get("CLOUD_PROVIDER", "openai")  # "openai" (or any OpenAI-compatible API) | "anthropic"
CLOUD_API_KEY = os.environ.get("CLOUD_API_KEY") or os.environ.get("OPENAI_API_KEY") or os.environ.get("ANTHROPIC_API_KEY")
CLOUD_MODEL_NAME = os.environ.get("CLOUD_MODEL_NAME", "gpt-4o-mini")
CLOUD_API_BASE = os.environ.get("CLOUD_API_BASE") or (
    "https://api.anthropic.com/v1" if CLOUD_PROVIDER == "anthropic" else "https://api.openai.com/v1"
)

# --- Configurable model layer -----------------------------------------
# Per-task model assignment, overridable via env vars. Nothing else in
# the codebase should hardcode a model name — this is the single place.
# Rationale for the default assignment (documented per spec section 12):
#   - risk_analysis needs the most reasoning -> larger/default model
#   - test_generation benefits from a code-oriented model when available
#   - code_qa (RAG chat) favors low latency for an interactive feel
MODEL_CONFIG = {
    "risk_analysis": os.environ.get("MODEL_RISK_ANALYSIS", "llama2"),
    "test_generation": os.environ.get("MODEL_TEST_GENERATION", "llama2"),
    "code_qa": os.environ.get("MODEL_CODE_QA", "llama2"),
    "ci_failure_explanation": os.environ.get("MODEL_CI_EXPLAIN", "llama2"),
    "code_summarization": os.environ.get("MODEL_SUMMARY", "llama2"),
}

client = ollama.Client(host=OLLAMA_HOST)
app = FastAPI(title="llm-service")
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"])

SYSTEM_PROMPTS = {
    "risk_analysis": (
        "You are ChangeGuard, an AI code-review assistant. You are given a "
        "structured code-analysis result and retrieved repository context for "
        "a pull request. Explain the risk in plain terms grounded ONLY in the "
        "evidence given. List concrete reasons as bullet points, each tied to "
        "a specific file. Do not invent files or facts not present in the input. "
        "End with a one-line recommendation (APPROVE, APPROVE_WITH_CHANGES, or "
        "REQUEST_CHANGES)."
    ),
    "test_generation": (
        "You are a senior engineer writing pytest regression tests. You are "
        "given a diff and the missing-coverage areas identified by static "
        "analysis. Generate pytest test functions that cover the missing "
        "behavior. Output valid Python only, no markdown fences, no prose "
        "outside code comments. Add a short comment above each test explaining "
        "what it covers."
    ),
    "code_qa": (
        "You are ChangeGuard's developer assistant. Answer the developer's "
        "question about this repository using ONLY the retrieved context "
        "provided. Cite the file path for every claim. If the context does "
        "not contain the answer, say so explicitly instead of guessing."
    ),
    "ci_failure_explanation": (
        "You are ChangeGuard's CI assistant. You are given pytest failure "
        "output. Explain what failed and why in plain terms, then suggest a "
        "concrete fix. Be specific about which function/assertion failed."
    ),
    "code_summarization": (
        "Summarize the given code or module in 2-4 sentences for a developer "
        "who has not read it before. Be concrete about what it does, not what "
        "it 'could' do."
    ),
}


class TaskRequest(BaseModel):
    model_config = {"protected_namespaces": ()}

    task: str
    input: str
    model_override: str | None = None
    max_tokens: int | None = None  # optional generation cap (Ollama num_predict);
    # unset by default so normal app behavior is unchanged — used by the
    # Week 4 evaluation harness to bound runaway/non-chat-tuned models.


def _call_cloud_openai(system: str, user_input: str) -> str:
    """OpenAI-compatible /chat/completions — also works for Groq, Together,
    Fireworks, OpenRouter, etc. by pointing CLOUD_API_BASE at them."""
    r = httpx.post(
        f"{CLOUD_API_BASE}/chat/completions",
        headers={"Authorization": f"Bearer {CLOUD_API_KEY}", "Content-Type": "application/json"},
        json={
            "model": CLOUD_MODEL_NAME,
            "messages": [
                {"role": "system", "content": system},
                {"role": "user", "content": user_input},
            ],
        },
        timeout=120,
    )
    r.raise_for_status()
    return r.json()["choices"][0]["message"]["content"]


def _call_cloud_anthropic(system: str, user_input: str) -> str:
    r = httpx.post(
        f"{CLOUD_API_BASE}/messages",
        headers={
            "x-api-key": CLOUD_API_KEY,
            "anthropic-version": "2023-06-01",
            "Content-Type": "application/json",
        },
        json={
            "model": CLOUD_MODEL_NAME,
            "max_tokens": 1024,
            "system": system,
            "messages": [{"role": "user", "content": user_input}],
        },
        timeout=120,
    )
    r.raise_for_status()
    return "".join(block.get("text", "") for block in r.json().get("content", []))


def _call_cloud(system: str, user_input: str) -> str:
    if not CLOUD_API_KEY:
        raise HTTPException(
            status_code=503,
            detail="cloud model not configured — set CLOUD_API_KEY in .env to enable it",
        )
    if CLOUD_PROVIDER == "anthropic":
        return _call_cloud_anthropic(system, user_input)
    return _call_cloud_openai(system, user_input)


def _call(task: str, user_input: str, model_override: str | None = None, max_tokens: int | None = None):
    if task not in SYSTEM_PROMPTS:
        raise HTTPException(status_code=422, detail=f"unknown task '{task}'. valid: {list(SYSTEM_PROMPTS)}")
    model = model_override or MODEL_CONFIG[task]
    start = time.time()
    try:
        if model == "cloud":
            output = _call_cloud(SYSTEM_PROMPTS[task], user_input)
            model_used = f"cloud:{CLOUD_PROVIDER}:{CLOUD_MODEL_NAME}"
        else:
            response = client.chat(
                model=model,
                messages=[
                    {"role": "system", "content": SYSTEM_PROMPTS[task]},
                    {"role": "user", "content": user_input},
                ],
                options={"num_predict": max_tokens} if max_tokens else None,
            )
            output = response["message"]["content"]
            model_used = model
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"model '{model}' call failed: {exc}")
    elapsed = time.time() - start
    return {
        "task": task,
        "model_used": model_used,
        "output": output,
        "elapsed_seconds": round(elapsed, 2),
    }


@app.get("/health")
def health():
    try:
        available = [m["model"] for m in client.list().get("models", [])]
        ok = True
    except Exception:
        available = []
        ok = False
    return {
        "status": "ok" if ok else "degraded",
        "ollama_reachable": ok,
        "available_models": available,
        "model_config": MODEL_CONFIG,
        "cloud_configured": bool(CLOUD_API_KEY),
        "cloud_provider": CLOUD_PROVIDER if CLOUD_API_KEY else None,
        "cloud_model": CLOUD_MODEL_NAME if CLOUD_API_KEY else None,
    }


@app.post("/generate")
def generate(req: TaskRequest):
    return _call(req.task, req.input, req.model_override, req.max_tokens)


class CompareRequest(BaseModel):
    task: str
    input: str
    models: list[str]


@app.post("/compare")
def compare_models(req: CompareRequest):
    """Runs the same task+input across several models for the Evaluation
    page's model-comparison table (spec section 12). Real latency, real
    output length; accuracy/quality still needs a human or rubric pass,
    which the Evaluation page's per-run notes are for."""
    results = []
    for model in req.models:
        try:
            result = _call(req.task, req.input, model_override=model)
            results.append({
                "model": model,
                "elapsed_seconds": result["elapsed_seconds"],
                "output_chars": len(result["output"]),
                "output": result["output"],
                "error": None,
            })
        except HTTPException as exc:
            results.append({"model": model, "elapsed_seconds": None, "output_chars": 0, "output": None, "error": exc.detail})
    return {"task": req.task, "results": results}


JUDGE_SYSTEM_PROMPT = (
    "You are a strict grading judge for a code-assistant's answers. You "
    "are given a question, a gold (reference) answer, and a candidate "
    "model's answer. Score the candidate answer against the gold answer "
    "ONLY — do not reward style or length. Reply with ONLY a JSON object, "
    "no prose before or after, no markdown fences, in exactly this shape:\n"
    '{"correctness": <0.0-1.0>, "relevance": <0.0-1.0>, '
    '"hallucination": <true|false>, "reasoning": "<one sentence>"}\n'
    "correctness: does the candidate answer state the same facts as the "
    "gold answer? relevance: does it actually address the question asked? "
    "hallucination: does the candidate state something as fact that is not "
    "supported by the gold answer (e.g. invented file names, line numbers, "
    "function behavior)?"
)


class JudgeRequest(BaseModel):
    question: str
    gold_answer: str
    candidate_output: str
    candidate_model: str
    jury_model: str = "gemma:2b"


def _parse_judge_json(raw: str) -> dict:
    """Local models rarely emit perfectly clean JSON even when told to —
    pull out the first {...} block and fall back to a clearly-flagged
    unparseable result rather than crashing the whole jury run."""
    import json
    import re

    match = re.search(r"\{.*\}", raw, re.DOTALL)
    if not match:
        return {"correctness": None, "relevance": None, "hallucination": None,
                 "reasoning": "jury model did not return parseable JSON", "raw": raw}
    try:
        parsed = json.loads(match.group(0))
        return {
            "correctness": parsed.get("correctness"),
            "relevance": parsed.get("relevance"),
            "hallucination": parsed.get("hallucination"),
            "reasoning": parsed.get("reasoning", ""),
            "raw": raw,
        }
    except Exception:
        return {"correctness": None, "relevance": None, "hallucination": None,
                 "reasoning": "jury model returned malformed JSON", "raw": raw}


@app.post("/judge")
def judge(req: JudgeRequest):
    """LLM-as-judge: a separate model scores a candidate model's answer
    against the gold answer, one call at a time (live, not batched) —
    replaces/supplements the manual grading pass in grading_worksheet.json.
    The jury model should not be one of the candidates under test, to avoid
    a model favoring its own output."""
    prompt = (
        f"Question: {req.question}\n\n"
        f"Gold (reference) answer: {req.gold_answer}\n\n"
        f"Candidate answer (from {req.candidate_model}): {req.candidate_output}"
    )
    start = time.time()
    try:
        response = client.chat(
            model=req.jury_model,
            messages=[
                {"role": "system", "content": JUDGE_SYSTEM_PROMPT},
                {"role": "user", "content": prompt},
            ],
            options={"num_predict": 200},
        )
        raw = response["message"]["content"]
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"jury model '{req.jury_model}' call failed: {exc}")
    elapsed = time.time() - start
    verdict = _parse_judge_json(raw)
    return {
        "candidate_model": req.candidate_model,
        "jury_model": req.jury_model,
        "elapsed_seconds": round(elapsed, 2),
        **verdict,
    }


@app.get("/config")
def get_config():
    try:
        local_models = sorted({m["model"] for m in client.list().get("models", [])})
    except Exception:
        local_models = []
    return {
        "model_config": MODEL_CONFIG,
        "tasks": list(SYSTEM_PROMPTS),
        # What the Evaluation page's model-comparison checkboxes should
        # offer — never a hardcoded list, always what's actually installed
        # and actually configured right now.
        "local_models": local_models,
        "cloud_configured": bool(CLOUD_API_KEY),
        "cloud_provider": CLOUD_PROVIDER if CLOUD_API_KEY else None,
        "cloud_model": CLOUD_MODEL_NAME if CLOUD_API_KEY else None,
    }
