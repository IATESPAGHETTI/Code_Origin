"""API tests (§17): valid request, missing fields, not-found (§missing service handled elsewhere via httpx errors)."""
import os
import sys
import tempfile

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
os.environ["DATA_DB_PATH"] = os.path.join(tempfile.mkdtemp(), "test.db")

from fastapi.testclient import TestClient
from main import app

client = TestClient(app)


def test_health():
    assert client.get("/health").status_code == 200


def test_save_and_fetch_analysis():
    r = client.post("/analyses", json={"id": "t1", "pr_id": "142", "risk": "HIGH", "payload": {"foo": "bar"}})
    assert r.status_code == 200
    r2 = client.get("/analyses/142/latest")
    assert r2.status_code == 200
    assert r2.json()["risk"] == "HIGH"


def test_missing_analysis_returns_404():
    r = client.get("/analyses/does-not-exist/latest")
    assert r.status_code == 404


def test_invalid_request_missing_fields():
    r = client.post("/analyses", json={"id": "t2"})  # missing pr_id, risk, payload
    assert r.status_code == 422


def test_stats_reflects_saved_analysis():
    stats = client.get("/stats").json()
    assert stats["analyses"] >= 1
    assert stats["high_risk"] >= 1
