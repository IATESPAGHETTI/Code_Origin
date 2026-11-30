"""LLM router: one Ollama-compatible endpoint that forwards to local Ollama or to the DeepSeek API.

Receives: Ollama HTTP calls (/api/chat, /api/generate, /api/tags) from changeguard-llm and
codeorigin-llm, which are pointed here through OLLAMA_HOST. Neither service is modified.
Produces: the same Ollama response shapes, so callers cannot tell which provider answered.
Calls: Ollama at OLLAMA_URL (provider "local") or the DeepSeek chat API (provider "deepseek").
Failure mode: DeepSeek problems (bad key, no balance, network) are a 502 with a plain reason, which the
callers surface as "model call failed". The key is read from the environment and is never returned.
"""
import json
import os
import socket
import sys
import threading
import time
from datetime import datetime, timezone
from functools import lru_cache
from pathlib import Path

import httpx
from fastapi import FastAPI, HTTPException, Request, Response
from fastapi.middleware.cors import CORSMiddleware
from starlette.concurrency import run_in_threadpool

sys.path.insert(0, str(Path(__file__).resolve().parent))
import telemetry  # noqa: E402

OLLAMA_URL = os.environ.get("OLLAMA_URL", "http://changeguard-ollama:11434").rstrip("/")
DEEPSEEK_KEY = os.environ.get("DEEPSEEK_API_KEY", "").strip()
DEEPSEEK_BASE = os.environ.get("DEEPSEEK_API_BASE", "https://api.deepseek.com").rstrip("/")
DEEPSEEK_MODEL = os.environ.get("DEEPSEEK_MODEL", "deepseek-chat")
STATE_PATH = os.environ.get("ROUTER_STATE", "/data/provider.json")
DEFAULT_PROVIDER = os.environ.get("LLM_PROVIDER", "local")
LOCAL_TIMEOUT = float(os.environ.get("LOCAL_TIMEOUT", "900"))
CLOUD_TIMEOUT = float(os.environ.get("CLOUD_TIMEOUT", "120"))
PROVIDERS = ("local", "deepseek")

app = FastAPI(title="llm-router")
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"])

telemetry.setup()
_lock = threading.Lock()
_usage = {"requests": 0, "tokens_in": 0, "tokens_out": 0, "errors": 0}


def _load_provider() -> str:
    try:
        with open(STATE_PATH, encoding="utf-8") as f:
            saved = json.load(f).get("provider")
    except (OSError, ValueError):
        saved = None
    provider = saved if saved in PROVIDERS else DEFAULT_PROVIDER
    if provider not in PROVIDERS or (provider == "deepseek" and not DEEPSEEK_KEY):
        provider = "local"
    return provider


_provider = _load_provider()


def _save_provider(provider: str):
    try:
        os.makedirs(os.path.dirname(STATE_PATH), exist_ok=True)
        with open(STATE_PATH, "w", encoding="utf-8") as f:
            json.dump({"provider": provider}, f)
    except OSError:
        pass  # the choice still applies until restart


def _now() -> str:
    return datetime.now(timezone.utc).isoformat()


# ------------------------------------------------------------------ DeepSeek
def _deepseek_chat(messages: list[dict], options: dict | None, json_mode: bool) -> dict:
    """OpenAI-style chat completion. Returns {"text", "tokens_in", "tokens_out"}."""
    if not DEEPSEEK_KEY:
        raise HTTPException(503, "DEEPSEEK_API_KEY is not set in llm-router/.env")
    opts = options or {}
    body: dict = {"model": DEEPSEEK_MODEL, "messages": messages, "stream": False}
    if opts.get("temperature") is not None:
        body["temperature"] = opts["temperature"]
    cap = opts.get("num_predict")
    if isinstance(cap, int) and cap > 0:
        body["max_tokens"] = min(cap, 8192)
    if json_mode:
        body["response_format"] = {"type": "json_object"}
        if not any("json" in str(m.get("content", "")).lower() for m in messages):
            messages[-1] = {**messages[-1], "content": f"{messages[-1].get('content', '')}\nRespond in JSON."}
    try:
        r = httpx.post(f"{DEEPSEEK_BASE}/chat/completions", timeout=CLOUD_TIMEOUT,
                       headers={"Authorization": f"Bearer {DEEPSEEK_KEY}", "Content-Type": "application/json"}, json=body)
    except httpx.HTTPError as exc:
        with _lock:
            _usage["errors"] += 1
        raise HTTPException(502, f"DeepSeek unreachable: {exc}")
    if r.status_code >= 400:
        with _lock:
            _usage["errors"] += 1
        reason = {401: "DeepSeek rejected the API key", 402: "DeepSeek account has no balance",
                  429: "DeepSeek rate limit hit"}.get(r.status_code, f"DeepSeek error {r.status_code}")
        raise HTTPException(502, f"{reason}: {r.text[:200]}")
    data = r.json()
    usage = data.get("usage") or {}
    text = (((data.get("choices") or [{}])[0]).get("message") or {}).get("content") or ""
    with _lock:
        _usage["requests"] += 1
        _usage["tokens_in"] += usage.get("prompt_tokens", 0)
        _usage["tokens_out"] += usage.get("completion_tokens", 0)
    return {"text": text, "tokens_in": usage.get("prompt_tokens", 0), "tokens_out": usage.get("completion_tokens", 0)}


def _chat_reply(text: str, tin: int, tout: int, t0: float) -> dict:
    return {"model": DEEPSEEK_MODEL, "created_at": _now(), "message": {"role": "assistant", "content": text},
            "done": True, "done_reason": "stop", "total_duration": int((time.time() - t0) * 1e9),
            "prompt_eval_count": tin, "eval_count": tout}


def _generate_reply(text: str, tin: int, tout: int, t0: float) -> dict:
    return {"model": DEEPSEEK_MODEL, "created_at": _now(), "response": text, "done": True, "done_reason": "stop",
            "total_duration": int((time.time() - t0) * 1e9), "prompt_eval_count": tin, "eval_count": tout}


# --------------------------------------------------------------------- local
async def _forward_local(request: Request, path: str) -> Response:
    body = await request.body()
    try:
        async with httpx.AsyncClient(timeout=LOCAL_TIMEOUT) as client:
            r = await client.request(request.method, f"{OLLAMA_URL}{path}", content=body or None,
                                     headers={"content-type": "application/json"} if body else None)
    except httpx.HTTPError as exc:
        raise HTTPException(503, f"ollama unreachable: {exc}")
    return Response(content=r.content, status_code=r.status_code,
                    media_type=r.headers.get("content-type", "application/json"))


# ----------------------------------------------------------------- telemetry
@lru_cache(maxsize=64)
def _caller(host: str) -> str:
    """The container that made the call ("codeorigin-llm"), from reverse DNS on the docker network."""
    try:
        return socket.gethostbyaddr(host)[0].split(".")[0]
    except OSError:
        return host or "unknown"


def _caller_of(request: Request) -> str:
    return _caller(request.client.host if request.client else "")


def _local_usage(content: bytes) -> tuple[int, int]:
    """Token counts from an Ollama reply: the single JSON object, or the last line of a stream."""
    try:
        last = json.loads(content.strip().splitlines()[-1])
        return last.get("prompt_eval_count", 0), last.get("eval_count", 0)
    except (ValueError, IndexError, AttributeError):
        return 0, 0


async def _local_call(request: Request, path: str) -> Response:
    t0, caller = time.time(), _caller_of(request)
    try:
        model = (await request.json()).get("model", "local")
    except ValueError:
        model = "local"
    try:
        resp = await _forward_local(request, path)
    except HTTPException as exc:
        telemetry.record(caller=caller, provider="local", model=model, endpoint=path, started=t0, error=str(exc.detail))
        raise
    tin, tout = _local_usage(resp.body)
    telemetry.record(caller=caller, provider="local", model=model, endpoint=path, started=t0, tokens_in=tin, tokens_out=tout,
                     error=None if resp.status_code < 400 else f"ollama {resp.status_code}")
    return resp


async def _cloud_call(request: Request, path: str, messages: list[dict], body: dict) -> dict:
    t0, caller = time.time(), _caller_of(request)
    try:  # in a worker thread, so a slow model call does not freeze /telemetry and /provider
        out = await run_in_threadpool(_deepseek_chat, messages, body.get("options"), body.get("format") == "json")
    except HTTPException as exc:
        telemetry.record(caller=caller, provider="deepseek", model=DEEPSEEK_MODEL, endpoint=path, started=t0, error=str(exc.detail))
        raise
    telemetry.record(caller=caller, provider="deepseek", model=DEEPSEEK_MODEL, endpoint=path, started=t0,
                     tokens_in=out["tokens_in"], tokens_out=out["tokens_out"])
    return out


@app.get("/metrics")
def metrics():
    return Response(telemetry.prometheus_text(), media_type="text/plain; version=0.0.4")


@app.get("/telemetry")
def get_telemetry(minutes: int = 15):
    return telemetry.snapshot(minutes=max(1, min(minutes, 240)), bucket_s=30 if minutes <= 30 else 300)


# --------------------------------------------------------- Ollama-compatible
@app.post("/api/chat")
async def api_chat(request: Request):
    if _provider != "deepseek":
        return await _local_call(request, "/api/chat")
    body = await request.json()
    t0 = time.time()
    out = await _cloud_call(request, "/api/chat", [dict(m) for m in body.get("messages", [])], body)
    return _chat_reply(out["text"], out["tokens_in"], out["tokens_out"], t0)


@app.post("/api/generate")
async def api_generate(request: Request):
    if _provider != "deepseek":
        return await _local_call(request, "/api/generate")
    body = await request.json()
    t0 = time.time()
    messages = []
    if body.get("system"):
        messages.append({"role": "system", "content": body["system"]})
    messages.append({"role": "user", "content": body.get("prompt", "")})
    out = await _cloud_call(request, "/api/generate", messages, body)
    return _generate_reply(out["text"], out["tokens_in"], out["tokens_out"], t0)


@app.get("/api/tags")
async def api_tags(request: Request):
    if _provider != "deepseek":
        return await _forward_local(request, "/api/tags")
    try:  # keep the callers' health checks happy even if the local Ollama is stopped
        return await _forward_local(request, "/api/tags")
    except HTTPException:
        return {"models": [{"name": DEEPSEEK_MODEL, "model": DEEPSEEK_MODEL}]}


# -------------------------------------------------------------------- control
def _local_reachable() -> bool:
    try:
        httpx.get(f"{OLLAMA_URL}/api/tags", timeout=2).raise_for_status()
        return True
    except httpx.HTTPError:
        return False


@app.get("/health")
def health():
    return {"status": "ok", "provider": _provider}


@app.get("/provider")
def get_provider():
    return {"provider": _provider, "providers": list(PROVIDERS), "deepseek_configured": bool(DEEPSEEK_KEY),
            "deepseek_model": DEEPSEEK_MODEL, "local_reachable": _local_reachable(), "usage": dict(_usage)}


@app.post("/provider")
def set_provider(body: dict):
    global _provider
    wanted = body.get("provider")
    if wanted not in PROVIDERS:
        raise HTTPException(422, f"provider must be one of {list(PROVIDERS)}")
    if wanted == "deepseek" and not DEEPSEEK_KEY:
        raise HTTPException(400, "DEEPSEEK_API_KEY is not set in llm-router/.env, so DeepSeek cannot be used")
    _provider = wanted
    _save_provider(wanted)
    return get_provider()


@app.post("/provider/test")
def test_provider(body: dict | None = None):
    """One tiny real call to the chosen provider, so a bad key shows up before the demo."""
    which = (body or {}).get("provider") or _provider
    if which not in PROVIDERS:
        raise HTTPException(422, f"provider must be one of {list(PROVIDERS)}")
    t0 = time.time()
    try:
        if which == "deepseek":
            out = _deepseek_chat([{"role": "user", "content": "Reply with the single word: ok"}], {"num_predict": 8}, False)
            detail = out["text"].strip()[:60]
        else:
            httpx.get(f"{OLLAMA_URL}/api/tags", timeout=5).raise_for_status()
            detail = "Ollama answered"
    except HTTPException as exc:
        return {"ok": False, "provider": which, "error": exc.detail}
    except httpx.HTTPError as exc:
        return {"ok": False, "provider": which, "error": f"ollama unreachable: {exc}"}
    return {"ok": True, "provider": which, "latency_ms": round((time.time() - t0) * 1000), "reply": detail}
