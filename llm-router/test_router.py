"""Router tests: no network. httpx is replaced by a fake, so these run anywhere with fastapi + httpx."""
import importlib
import importlib.util
import json
import sys
from pathlib import Path

import httpx
import pytest
from fastapi.testclient import TestClient

sys.path.insert(0, str(Path(__file__).parent))


class FakeResp:
    def __init__(self, status=200, payload=None, text=""):
        self.status_code, self._payload, self.text = status, payload or {}, text or json.dumps(payload or {})
        self.content = self.text.encode()
        self.headers = {"content-type": "application/json"}

    def json(self):
        return self._payload

    def raise_for_status(self):
        if self.status_code >= 400:
            raise httpx.HTTPStatusError("bad", request=None, response=None)


def load(monkeypatch, tmp_path, key="sk-test", provider="local"):
    monkeypatch.setenv("DEEPSEEK_API_KEY", key)
    monkeypatch.setenv("ROUTER_STATE", str(tmp_path / "provider.json"))
    monkeypatch.setenv("LLM_PROVIDER", provider)
    # load this folder's main.py under its own name: the GitHub watcher also has a main.py
    spec = importlib.util.spec_from_file_location("llm_router_main", Path(__file__).parent / "main.py")
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def deepseek_ok(content="hello", pin=11, pout=3):
    return FakeResp(200, {"choices": [{"message": {"content": content}}], "usage": {"prompt_tokens": pin, "completion_tokens": pout}})


def test_default_is_local_and_deepseek_needs_key(monkeypatch, tmp_path):
    m = load(monkeypatch, tmp_path, key="")
    c = TestClient(m.app)
    assert c.post("/provider", json={"provider": "deepseek"}).status_code == 400
    assert m._provider == "local"
    assert c.post("/provider", json={"provider": "nope"}).status_code == 422


def test_saved_deepseek_without_key_falls_back_to_local(monkeypatch, tmp_path):
    (tmp_path / "provider.json").write_text(json.dumps({"provider": "deepseek"}))
    assert load(monkeypatch, tmp_path, key="")._provider == "local"
    assert load(monkeypatch, tmp_path, key="sk-x")._provider == "deepseek"


def test_toggle_persists_and_never_leaks_key(monkeypatch, tmp_path):
    m = load(monkeypatch, tmp_path)
    c = TestClient(m.app)
    monkeypatch.setattr(m.httpx, "get", lambda *a, **k: FakeResp(200, {"models": []}))
    body = c.post("/provider", json={"provider": "deepseek"}).json()
    assert body["provider"] == "deepseek" and body["deepseek_configured"] is True
    assert "sk-test" not in json.dumps(body) and "sk-test" not in c.get("/provider").text
    assert json.loads((tmp_path / "provider.json").read_text()) == {"provider": "deepseek"}


def test_chat_in_deepseek_mode_returns_ollama_shape(monkeypatch, tmp_path):
    m = load(monkeypatch, tmp_path, provider="deepseek")
    sent = {}

    def fake_post(url, **kw):
        sent.update(url=url, **kw)
        return deepseek_ok("risk is high")

    monkeypatch.setattr(m.httpx, "post", fake_post)
    r = TestClient(m.app).post("/api/chat", json={"model": "llama2", "messages": [
        {"role": "system", "content": "s"}, {"role": "user", "content": "u"}], "options": {"num_predict": 50}})
    assert r.status_code == 200
    d = r.json()
    assert d["message"] == {"role": "assistant", "content": "risk is high"} and d["done"] is True
    assert d["prompt_eval_count"] == 11 and d["eval_count"] == 3
    assert sent["url"].endswith("/chat/completions") and sent["json"]["max_tokens"] == 50
    assert sent["headers"]["Authorization"] == "Bearer sk-test"
    assert m._usage["requests"] == 1 and m._usage["tokens_in"] == 11


def test_generate_maps_system_prompt_and_json_mode(monkeypatch, tmp_path):
    m = load(monkeypatch, tmp_path, provider="deepseek")
    sent = {}
    monkeypatch.setattr(m.httpx, "post", lambda url, **kw: (sent.update(kw), deepseek_ok('{"correctness": 2}'))[1])
    r = TestClient(m.app).post("/api/generate", json={"model": "gemma:2b", "prompt": "grade this", "system": "judge",
                                                      "format": "json", "options": {"temperature": 0, "seed": 42}})
    assert r.json()["response"] == '{"correctness": 2}'
    assert sent["json"]["messages"][0] == {"role": "system", "content": "judge"}
    assert sent["json"]["response_format"] == {"type": "json_object"}
    assert "json" in sent["json"]["messages"][-1]["content"].lower()  # DeepSeek requires the word json
    assert "seed" not in sent["json"] and sent["json"]["temperature"] == 0


@pytest.mark.parametrize("status,words", [(401, "rejected the API key"), (402, "no balance"), (429, "rate limit")])
def test_deepseek_errors_become_clear_502(monkeypatch, tmp_path, status, words):
    m = load(monkeypatch, tmp_path, provider="deepseek")
    monkeypatch.setattr(m.httpx, "post", lambda *a, **k: FakeResp(status, text="nope"))
    r = TestClient(m.app).post("/api/chat", json={"messages": [{"role": "user", "content": "hi"}]})
    assert r.status_code == 502 and words in r.json()["detail"]
    assert m._usage["errors"] == 1


def test_local_mode_passes_through_to_ollama(monkeypatch, tmp_path):
    m = load(monkeypatch, tmp_path, provider="local")
    seen = {}

    class FakeClient:
        def __init__(self, *a, **k): pass
        async def __aenter__(self): return self
        async def __aexit__(self, *a): return False
        async def request(self, method, url, content=None, headers=None):
            seen.update(method=method, url=url, content=content)
            return FakeResp(200, {"message": {"content": "from ollama"}})

    monkeypatch.setattr(m.httpx, "AsyncClient", FakeClient)
    body = {"model": "llama2", "messages": [{"role": "user", "content": "hi"}]}
    r = TestClient(m.app).post("/api/chat", json=body)
    assert r.json()["message"]["content"] == "from ollama"
    assert seen["url"].endswith("/api/chat") and json.loads(seen["content"]) == body


def test_provider_test_endpoint(monkeypatch, tmp_path):
    m = load(monkeypatch, tmp_path)
    c = TestClient(m.app)
    monkeypatch.setattr(m.httpx, "post", lambda *a, **k: deepseek_ok("ok"))
    ok = c.post("/provider/test", json={"provider": "deepseek"}).json()
    assert ok["ok"] is True and ok["reply"] == "ok"
    monkeypatch.setattr(m.httpx, "post", lambda *a, **k: FakeResp(401, text="bad key"))
    bad = c.post("/provider/test", json={"provider": "deepseek"}).json()
    assert bad["ok"] is False and "rejected the API key" in bad["error"]


# ------------------------------------------------------------------ telemetry
def test_deepseek_call_is_recorded_with_tokens_and_cost_and_no_text(monkeypatch, tmp_path):
    m = load(monkeypatch, tmp_path, provider="deepseek")
    m.telemetry.EVENTS.clear()
    monkeypatch.setattr(m.httpx, "post", lambda *a, **k: deepseek_ok("secret answer", 1000, 200))
    c = TestClient(m.app)
    assert c.post("/api/chat", json={"messages": [{"role": "user", "content": "secret question"}]}).status_code == 200
    snap = c.get("/telemetry").json()
    e = snap["recent"][0]
    assert (e["tokens_in"], e["tokens_out"], e["ok"], e["provider"]) == (1000, 200, True, "deepseek")
    assert abs(e["cost_usd"] - (1000 * 0.30 + 200 * 1.20) / 1e6) < 1e-12
    assert snap["window"]["calls"] == 1 and sum(b["calls"] for b in snap["series"]) == 1
    assert "secret" not in json.dumps(snap)


def test_failed_call_is_recorded_as_an_error(monkeypatch, tmp_path):
    m = load(monkeypatch, tmp_path, provider="deepseek")
    m.telemetry.EVENTS.clear()
    monkeypatch.setattr(m.httpx, "post", lambda *a, **k: FakeResp(402, {"error": "no balance"}))
    c = TestClient(m.app)
    assert c.post("/api/generate", json={"prompt": "x"}).status_code == 502
    snap = c.get("/telemetry").json()
    assert snap["window"]["errors"] == 1 and "balance" in snap["recent"][0]["error"]


def test_local_token_counts_come_from_ollama(monkeypatch, tmp_path):
    m = load(monkeypatch, tmp_path)
    assert m._local_usage(b'{"response":"a","done":false}\n{"done":true,"prompt_eval_count":7,"eval_count":3}') == (7, 3)
    assert m._local_usage(b"not json") == (0, 0)


def test_traces_go_to_jaeger_and_also_to_langfuse_when_keys_are_set(monkeypatch, tmp_path):
    t = load(monkeypatch, tmp_path).telemetry
    assert t.otlp_targets({}) == []
    jaeger = {"OTEL_EXPORTER_OTLP_ENDPOINT": "http://jaeger:4318/"}
    assert [x["url"] for x in t.otlp_targets(jaeger)] == ["http://jaeger:4318/v1/traces"]
    both = t.otlp_targets({**jaeger, "LANGFUSE_PUBLIC_KEY": "pk", "LANGFUSE_SECRET_KEY": "sk"})
    assert [x["name"] for x in both] == ["otlp", "langfuse"]
    assert both[1]["url"] == "https://cloud.langfuse.com/api/public/otel/v1/traces" and both[1]["headers"]["Authorization"].startswith("Basic ")
    assert both[0]["headers"] == {}  # the Langfuse keys are never sent to the other backend
    assert [x["name"] for x in t.otlp_targets({**jaeger, "LANGFUSE_PUBLIC_KEY": "pk"})] == ["otlp"]


def test_metrics_are_served_in_prometheus_format_without_any_text(monkeypatch, tmp_path):
    m = load(monkeypatch, tmp_path, provider="deepseek")
    for store in (m.telemetry._requests, m.telemetry._tokens, m.telemetry._cost, m.telemetry._latency):
        store.clear()
    monkeypatch.setattr(m.httpx, "post", lambda *a, **k: deepseek_ok("secret answer", 1000, 200))
    c = TestClient(m.app)
    c.post("/api/chat", json={"messages": [{"role": "user", "content": "secret question"}]})
    text = c.get("/metrics").text
    assert 'provider="deepseek"' in text and 'status="ok"} 1' in text and "secret" not in text
    assert 'llm_router_tokens_total{provider="deepseek",direction="input"} 1000' in text
    assert 'llm_router_request_seconds_bucket{provider="deepseek",le="+Inf"} 1' in text
