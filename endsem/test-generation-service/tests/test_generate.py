"""Test-generation tests (§17): compiles, executes-shape, no-missing-areas case."""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from fastapi.testclient import TestClient
import httpx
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


def test_no_missing_areas_returns_no_candidates():
    r = client.post("/generate", json={"pr_id": "1", "diff": "", "missing_test_areas": []})
    assert r.status_code == 200
    assert r.json()["candidates"] == []


def test_generated_candidate_compiles(monkeypatch):
    valid_code = "def test_example():\n    assert 1 + 1 == 2\n"
    monkeypatch.setattr(
        httpx, "post",
        lambda *a, **k: FakeResponse({"task": "test_generation", "model_used": "llama2", "output": valid_code, "elapsed_seconds": 0.1}),
    )
    r = client.post("/generate", json={"pr_id": "142", "diff": "diff", "missing_test_areas": ["services/api/routes.py"]})
    body = r.json()
    assert body["candidates"][0]["compiles"] is True
    assert body["candidates"][0]["status"] == "candidate"


def test_generated_candidate_flags_syntax_error(monkeypatch):
    broken_code = "def test_broken(:\n  pass"
    monkeypatch.setattr(
        httpx, "post",
        lambda *a, **k: FakeResponse({"task": "test_generation", "model_used": "llama2", "output": broken_code, "elapsed_seconds": 0.1}),
    )
    r = client.post("/generate", json={"pr_id": "142", "diff": "diff", "missing_test_areas": ["services/api/routes.py"]})
    body = r.json()
    assert body["candidates"][0]["compiles"] is False
    assert body["candidates"][0]["compile_error"] is not None


def test_llm_service_unreachable_returns_502(monkeypatch):
    def raise_error(*a, **k):
        raise httpx.ConnectError("connection refused")

    monkeypatch.setattr(httpx, "post", raise_error)
    r = client.post("/generate", json={"pr_id": "1", "diff": "d", "missing_test_areas": ["a.py"]})
    assert r.status_code == 502
