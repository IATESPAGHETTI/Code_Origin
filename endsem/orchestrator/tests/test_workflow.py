"""Orchestration tests (§17): successful workflow, and a downstream
service failure propagating as a named 502 instead of a silent 200."""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import httpx
from fastapi.testclient import TestClient
import main
from main import app

client = TestClient(app)


class FakeResponse:
    def __init__(self, json_data, status_code=200):
        self._json = json_data
        self.status_code = status_code

    def json(self):
        return self._json

    def raise_for_status(self):
        if self.status_code >= 400:
            raise httpx.HTTPStatusError("error", request=None, response=self)


PR = {"id": "142", "title": "Refactor auth", "author": "Alex", "branch": "b", "base": "master",
      "changed_files": [{"path": "services/auth/middleware.py", "additions": 20, "deletions": 4}]}
ANALYSIS = {"risk": "HIGH", "affected_modules": ["services.api.routes"], "missing_test_areas": []}
RAG = {"results": [{"file": "services/auth/middleware.py", "text": "code", "line_range": "1-10", "relevance_score": 0.9}]}
LLM = {"output": "risky change", "model_used": "llama2"}


def make_router(responses_by_url_substring):
    def fake_request(method, url, timeout=None, **kwargs):
        for substr, resp in responses_by_url_substring.items():
            if substr in url:
                return resp
        raise AssertionError(f"unexpected call to {url}")
    return fake_request


def test_successful_analyze_workflow(monkeypatch):
    monkeypatch.setattr(httpx, "request", make_router({
        "/prs/142/diff": FakeResponse({"diff": "some diff"}),
        "/prs/142": FakeResponse(PR),
        "/analyze": FakeResponse(ANALYSIS),
        "/retrieve": FakeResponse(RAG),
        "/generate": FakeResponse(LLM),
        "/analyses": FakeResponse({"saved": True}),
    }))
    monkeypatch.setattr(httpx, "post", lambda *a, **k: FakeResponse({"saved": True}))

    r = client.post("/workflow/analyze/142")
    assert r.status_code == 200
    body = r.json()
    assert body["analysis"]["risk"] == "HIGH"
    assert body["ai_explanation"] == "risky change"
    assert "trace_id" in body


def test_rag_failure_propagates_as_502(monkeypatch):
    def fake_request(method, url, timeout=None, **kwargs):
        if "/retrieve" in url:
            raise httpx.ConnectError("rag-service down")
        if "/prs/142/diff" in url:
            return FakeResponse({"diff": "d"})
        if "/prs/142" in url:
            return FakeResponse(PR)
        if "/analyze" in url:
            return FakeResponse(ANALYSIS)
        raise AssertionError(url)

    monkeypatch.setattr(httpx, "request", fake_request)
    monkeypatch.setattr(httpx, "post", lambda *a, **k: FakeResponse({"saved": True}))

    r = client.post("/workflow/analyze/142")
    assert r.status_code == 502
    assert "rag-service" in r.json()["detail"]


def test_llm_failure_propagates_as_502(monkeypatch):
    def fake_request(method, url, timeout=None, **kwargs):
        if "/generate" in url:
            raise httpx.ConnectError("llm-service down")
        if "/prs/142/diff" in url:
            return FakeResponse({"diff": "d"})
        if "/prs/142" in url:
            return FakeResponse(PR)
        if "/analyze" in url:
            return FakeResponse(ANALYSIS)
        if "/retrieve" in url:
            return FakeResponse(RAG)
        raise AssertionError(url)

    monkeypatch.setattr(httpx, "request", fake_request)
    monkeypatch.setattr(httpx, "post", lambda *a, **k: FakeResponse({"saved": True}))

    r = client.post("/workflow/analyze/142")
    assert r.status_code == 502
    assert "llm-service" in r.json()["detail"]
