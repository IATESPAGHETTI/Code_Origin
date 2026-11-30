"""Code analysis tests: small diff, large diff, high-risk, low-risk (§17)."""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from fastapi.testclient import TestClient
from main import app

client = TestClient(app)


def test_health():
    r = client.get("/health")
    assert r.status_code == 200


def test_small_low_risk_diff():
    payload = {
        "pr_id": "1",
        "diff": "diff --git a/README.md b/README.md\n+typo fix",
        "changed_files": [{"path": "README.md", "additions": 1, "deletions": 0}],
    }
    r = client.post("/analyze", json=payload)
    assert r.status_code == 200
    body = r.json()
    assert body["risk"] in ("LOW", "MEDIUM")
    assert body["changed_files"] == 1


def test_auth_keyword_raises_risk():
    payload = {
        "pr_id": "142",
        "diff": "adds token expiry check to auth middleware, session handling",
        "changed_files": [{"path": "services/auth/middleware.py", "additions": 20, "deletions": 4}],
    }
    r = client.post("/analyze", json=payload)
    body = r.json()
    assert "auth" in body["matched_risk_keywords"] or "token" in body["matched_risk_keywords"]
    assert body["risk"] in ("MEDIUM", "HIGH", "CRITICAL")


def test_large_diff_increases_risk_score():
    small = client.post("/analyze", json={
        "pr_id": "2", "diff": "", "changed_files": [{"path": "a.py", "additions": 5, "deletions": 0}],
    }).json()
    large = client.post("/analyze", json={
        "pr_id": "3", "diff": "", "changed_files": [{"path": "a.py", "additions": 500, "deletions": 100}],
    }).json()
    assert large["risk_score"] >= small["risk_score"]


def test_missing_test_area_detected_when_no_matching_test_changed():
    payload = {
        "pr_id": "4",
        "diff": "",
        "changed_files": [{"path": "services/api/routes.py", "additions": 10, "deletions": 0}],
    }
    r = client.post("/analyze", json=payload)
    assert "services/api/routes.py" in r.json()["missing_test_areas"]
