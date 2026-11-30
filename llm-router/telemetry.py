"""Telemetry for every model call that goes through the router (both ChangeGuard and CodeOrigin).

Three outputs from one `record()`:
  * an in-memory ring buffer the website reads live (GET /telemetry);
  * an OpenTelemetry span per call, sent over OTLP to Jaeger (in compose) and also to Langfuse when
    LANGFUSE_PUBLIC_KEY and LANGFUSE_SECRET_KEY are set;
  * running totals in Prometheus' text format (GET /metrics).

Prompts and answers are never stored or exported: only timing, token counts, model, caller and errors.
If the OpenTelemetry packages are missing or the exporter fails, the model call is not affected.
"""
import base64
import json
import logging
import os
import threading
import time
from collections import deque

log = logging.getLogger("telemetry")

# DeepSeek list prices in USD per million tokens (peak, cache miss), read 2026-10-25. An estimate, not a bill.
PRICE_IN, PRICE_OUT = float(os.environ.get("PRICE_IN_PER_M", "0.30")), float(os.environ.get("PRICE_OUT_PER_M", "1.20"))
EVENTS: deque = deque(maxlen=int(os.environ.get("TELEMETRY_BUFFER", "1000")))
_lock = threading.Lock()
_started = time.time()
_tracer = None
_targets: list = []


def cost_usd(provider: str, tokens_in: int, tokens_out: int) -> float:
    return (tokens_in * PRICE_IN + tokens_out * PRICE_OUT) / 1e6 if provider == "deepseek" else 0.0


def otlp_targets(env=os.environ) -> list[dict]:
    """Every place traces are sent: the OTLP endpoint (Jaeger in compose) and, when both keys are set, Langfuse as well."""
    out = []
    base = env.get("OTEL_EXPORTER_OTLP_ENDPOINT", "").strip().rstrip("/")
    if base:
        out.append({"name": "otlp", "url": f"{base}/v1/traces", "headers": {}, "host": base})
    pk, sk = env.get("LANGFUSE_PUBLIC_KEY", "").strip(), env.get("LANGFUSE_SECRET_KEY", "").strip()
    if pk and sk:
        host = (env.get("LANGFUSE_HOST", "").strip() or "https://cloud.langfuse.com").rstrip("/")
        token = base64.b64encode(f"{pk}:{sk}".encode()).decode()
        out.append({"name": "langfuse", "url": f"{host}/api/public/otel/v1/traces", "headers": {"Authorization": f"Basic {token}"}, "host": host})
    return out


def setup():
    global _tracer, _targets
    targets = otlp_targets()
    if not targets:
        return
    try:
        from opentelemetry.exporter.otlp.proto.http.trace_exporter import OTLPSpanExporter
        from opentelemetry.sdk.resources import Resource
        from opentelemetry.sdk.trace import TracerProvider
        from opentelemetry.sdk.trace.export import BatchSpanProcessor

        provider = TracerProvider(resource=Resource.create({"service.name": os.environ.get("OTEL_SERVICE_NAME", "llm-router")}))
        for target in targets:  # one queue each, so a slow or rejected backend never holds up the other
            provider.add_span_processor(BatchSpanProcessor(OTLPSpanExporter(endpoint=target["url"], headers=target["headers"], timeout=5)))
            log.info("exporting traces to %s", target["host"])
        _tracer, _targets = provider.get_tracer("llm-router"), targets
    except Exception as exc:  # missing package or bad config: keep serving, show it in the snapshot
        log.warning("OpenTelemetry export not started: %s", exc)


# ---------------------------------------------------------------- Prometheus counters (totals since the router started)
BUCKETS = (0.5, 1, 2, 5, 10, 30, 60, 120)
_requests: dict = {}
_tokens: dict = {}
_cost: dict = {}
_latency: dict = {}


def _count(event: dict):
    provider, seconds = event["provider"], event["latency_ms"] / 1000
    key = (event["caller"], provider, event["model"], "ok" if event["ok"] else "error")
    _requests[key] = _requests.get(key, 0) + 1
    for direction, n in (("input", event["tokens_in"]), ("output", event["tokens_out"])):
        _tokens[(provider, direction)] = _tokens.get((provider, direction), 0) + n
    _cost[provider] = _cost.get(provider, 0.0) + event["cost_usd"]
    h = _latency.setdefault(provider, {"buckets": [0] * len(BUCKETS), "sum": 0.0, "count": 0})
    for i, limit in enumerate(BUCKETS):
        h["buckets"][i] += seconds <= limit
    h["sum"] += seconds
    h["count"] += 1


def _labels(**kv) -> str:
    return "{" + ",".join(f'{k}="{str(v).replace(chr(92), "/").replace(chr(34), "")}"' for k, v in kv.items()) + "}"


def prometheus_text() -> str:
    with _lock:
        lines = ["# HELP llm_router_requests_total Model calls through the router.", "# TYPE llm_router_requests_total counter"]
        lines += [f"llm_router_requests_total{_labels(caller=c, provider=p, model=m, status=s)} {n}" for (c, p, m, s), n in sorted(_requests.items())]
        lines += ["# HELP llm_router_tokens_total Tokens sent to and received from models.", "# TYPE llm_router_tokens_total counter"]
        lines += [f"llm_router_tokens_total{_labels(provider=p, direction=d)} {n}" for (p, d), n in sorted(_tokens.items())]
        lines += ["# HELP llm_router_cost_usd_total Estimated API cost in US dollars.", "# TYPE llm_router_cost_usd_total counter"]
        lines += [f"llm_router_cost_usd_total{_labels(provider=p)} {v:.8f}" for p, v in sorted(_cost.items())]
        lines += ["# HELP llm_router_request_seconds Time taken by a model call.", "# TYPE llm_router_request_seconds histogram"]
        for p, h in sorted(_latency.items()):
            lines += [f"llm_router_request_seconds_bucket{_labels(provider=p, le=le)} {n}" for le, n in zip(BUCKETS, h["buckets"])]
            lines += [f'llm_router_request_seconds_bucket{_labels(provider=p, le="+Inf")} {h["count"]}',
                      f"llm_router_request_seconds_sum{_labels(provider=p)} {h['sum']:.4f}", f"llm_router_request_seconds_count{_labels(provider=p)} {h['count']}"]
    return "\n".join(lines) + "\n"


def record(*, caller: str, provider: str, model: str, endpoint: str, started: float, tokens_in: int = 0, tokens_out: int = 0,
           error: str | None = None) -> dict:
    ended = time.time()
    event = {"ts": ended, "caller": caller, "provider": provider, "model": model, "endpoint": endpoint,
             "latency_ms": round((ended - started) * 1000), "tokens_in": int(tokens_in or 0), "tokens_out": int(tokens_out or 0),
             "ok": error is None, "error": (error or "")[:200] or None, "cost_usd": cost_usd(provider, tokens_in or 0, tokens_out or 0), "trace_id": None}
    if _tracer is not None:
        try:
            from opentelemetry.trace import Status, StatusCode

            span = _tracer.start_span(f"chat {model}", start_time=int(started * 1e9))
            for k, v in {"gen_ai.operation.name": "chat", "gen_ai.system": "deepseek" if provider == "deepseek" else "ollama",
                         "gen_ai.request.model": model, "gen_ai.usage.input_tokens": event["tokens_in"], "gen_ai.usage.output_tokens": event["tokens_out"],
                         "llm.caller": caller, "llm.endpoint": endpoint, "llm.cost_usd_estimate": event["cost_usd"], "gen_ai.usage.cost": event["cost_usd"], "langfuse.observation.type": "generation", "langfuse.observation.model.name": model,
                         "langfuse.observation.cost_details": json.dumps({"total": round(event["cost_usd"], 8)})}.items():  # the last three are read by Langfuse
                span.set_attribute(k, v)
            if error:
                span.set_status(Status(StatusCode.ERROR, error[:200]))
            event["trace_id"] = format(span.get_span_context().trace_id, "032x")
            span.end(end_time=int(ended * 1e9))
        except Exception as exc:
            log.warning("span not recorded: %s", exc)
    with _lock:
        EVENTS.append(event)
        _count(event)
    return event


def _pct(values: list[int], q: float) -> int:
    if not values:
        return 0
    s = sorted(values)
    return s[min(len(s) - 1, int(round(q * (len(s) - 1))))]


def _summary(events: list[dict]) -> dict:
    lat = [e["latency_ms"] for e in events]
    return {"calls": len(events), "errors": sum(not e["ok"] for e in events), "tokens_in": sum(e["tokens_in"] for e in events),
            "tokens_out": sum(e["tokens_out"] for e in events), "cost_usd": round(sum(e["cost_usd"] for e in events), 6),
            "latency_avg_ms": round(sum(lat) / len(lat)) if lat else 0, "latency_p95_ms": _pct(lat, 0.95)}


def snapshot(minutes: int = 15, bucket_s: int = 30, recent: int = 25, now: float | None = None) -> dict:
    now = now or time.time()
    with _lock:
        events = list(EVENTS)
    window = [e for e in events if e["ts"] >= now - minutes * 60]
    first = int((now - minutes * 60) // bucket_s) + 1
    buckets = {b: [] for b in range(first, int(now // bucket_s) + 1)}
    for e in window:
        buckets.get(int(e["ts"] // bucket_s), []).append(e)
    series = [{"t": b * bucket_s, **_summary(v)} for b, v in sorted(buckets.items())]
    by_caller = {}
    for e in window:
        by_caller.setdefault(e["caller"], []).append(e)
    return {"since": _started, "window_minutes": minutes, "bucket_seconds": bucket_s, "window": _summary(window), "total": _summary(events),
            "series": series, "by_caller": {k: _summary(v) for k, v in sorted(by_caller.items())},
            "recent": list(reversed(events[-recent:])), "otel": {"exporting": _tracer is not None, "to": [x["host"] for x in _targets],
                     "langfuse": next((x["host"] for x in _targets if x["name"] == "langfuse"), None)}}
