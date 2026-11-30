"""Insights tests: no network."""
import importlib.util
import os
import subprocess
import sys
from pathlib import Path

import httpx
import pytest
from fastapi.testclient import TestClient

HERE = Path(__file__).parent
sys.path.insert(0, str(HERE))
import ci  # noqa: E402
import graph  # noqa: E402

spec = importlib.util.spec_from_file_location("insights_main", HERE / "main.py")  # the router and sync also have a main.py
main = importlib.util.module_from_spec(spec)
spec.loader.exec_module(main)


def c(sha, parents, day):
    return {"sha": sha, "parents": parents, "date": f"2026-10-{day:02d}T00:00:00Z", "message": sha}


# ------------------------------------------------------------------ graph
def test_linear_history_stays_in_one_lane():
    g = graph.layout([c("a", [], 1), c("b", ["a"], 2), c("c", ["b"], 3)])
    assert [x["sha"] for x in g["commits"]] == ["c", "b", "a"] and {x["lane"] for x in g["commits"]} == {0} and g["lanes"] == 1


def test_branch_and_merge_use_two_lanes_and_mark_the_merge_edge():
    g = graph.layout([c("a", [], 1), c("main", ["a"], 2), c("feat", ["a"], 3), c("merge", ["main", "feat"], 4)])
    lane = {x["sha"]: x["lane"] for x in g["commits"]}
    assert lane["merge"] == lane["main"] == 0 and lane["feat"] == 1 and lane["a"] == 0
    assert sum(e["merge"] for e in g["edges"]) == 1 and g["lanes"] == 2


def test_parent_is_never_drawn_above_its_child_even_with_wrong_clocks():
    g = graph.layout([c("old", [], 9), c("child", ["old"], 1)])
    assert [x["sha"] for x in g["commits"]] == ["child", "old"]


def test_parent_outside_the_window_runs_off_the_bottom():
    g = graph.layout([c("b", ["gone"], 2)])
    assert g["edges"][0]["to_row"] == 1


# ------------------------------------------------------------------ CI
LOG = """2026-10-26T08:00:00.1Z ##[group]Run pytest
2026-10-26T08:00:01.1Z \x1b[31mE   ModuleNotFoundError: No module named 'httpx'\x1b[0m
2026-10-26T08:00:02.1Z FAILED tests/test_a.py::test_one - ModuleNotFoundError
2026-10-26T08:00:03.1Z ====== 1 failed, 3 passed in 0.5s ======
2026-10-26T08:00:03.2Z ##[error]Process completed with exit code 1.
"""


def test_log_explanation_finds_the_missing_module_and_the_failed_test():
    r = ci.explain_log(LOG)
    assert r["headline"] == "A Python module is missing: httpx" and r["lines"][0].startswith("FAILED tests/test_a.py")
    assert any("ModuleNotFoundError" in x for x in r["lines"]) and all("\x1b" not in x and not x.startswith("2026-") for x in r["lines"])


def test_log_with_nothing_telling_says_so():
    assert "No error line" in ci.explain_log("all good\nstill good")["headline"]


def run(i, status="completed", conclusion="success", name="tests"):
    return {"id": i, "name": name, "status": status, "conclusion": conclusion, "run_started_at": "2026-10-26T08:00:00Z",
            "updated_at": "2026-10-26T08:01:30Z", "head_sha": "abcdef123456", "actor": {"login": "me"}}


def test_summary_counts_and_pass_rate():
    s = ci.summarise([run(1), run(2, conclusion="failure"), run(3, status="in_progress", conclusion=None), run(4, conclusion="skipped", name="lint")])
    assert s["totals"] == {"passed": 1, "failed": 1, "running": 1, "other": 1} and s["pass_rate"] == 0.5
    assert s["runs"][0]["duration_s"] == 90 and s["runs"][2]["duration_s"] is None and len(s["workflows"]) == 2


# ------------------------------------------------------------------ service
class Resp:
    def __init__(self, status=200, body=None, text="", headers=None):
        self.status_code, self._body, self.text, self.headers = status, body, text, headers or {}

    def json(self):
        return self._body

    def raise_for_status(self):
        if self.status_code >= 400:
            raise httpx.HTTPStatusError("bad", request=None, response=None)


def fake_world(monkeypatch, log_status=200):
    main._cache.clear()

    def get(url, headers=None, timeout=15):
        if url.endswith("/repo/active"):
            return Resp(body={"repo": "me/proj"})
        if url.endswith("/api/repos"):
            return Resp(body={"repos": [{"id": "me__other"}, {"id": "local__repo"}]})
        if url.endswith("/actions/runs/7"):
            return Resp(body=run(7, conclusion="failure"))
        if "/actions/runs/7/jobs" in url:
            return Resp(body={"jobs": [{"id": 70, "name": "unit", "conclusion": "failure", "steps": [{"name": "Run pytest", "conclusion": "failure"}]}]})
        if "/annotations" in url:
            return Resp(body=[{"annotation_level": "failure", "path": ".github", "message": "Process completed with exit code 1."}])
        if "/logs" in url:
            return Resp(status=log_status, text=LOG)
        raise AssertionError(url)

    monkeypatch.setattr(main, "http_get", get)


def test_only_watched_repositories_can_be_read(monkeypatch):
    fake_world(monkeypatch)
    assert main.resolve_repo(None) == "me/proj" and main.resolve_repo("me__other") == "me/other"
    for bad, code in (("someone/private", 403), ("local/repo", 403), ("../etc", 422)):
        with pytest.raises(main.HTTPException) as e:
            main.resolve_repo(bad)
        assert e.value.status_code in (code, 403, 422)


def test_failed_run_explains_why_from_the_log(monkeypatch):
    fake_world(monkeypatch)
    job = TestClient(main.app).get("/ci/runs/7").json()["jobs"][0]
    assert job["why"]["headline"] == "A Python module is missing: httpx" and job["why"]["failed_steps"] == ["Run pytest"] and job["why"]["log_available"]


def test_failed_run_without_log_permission_still_says_something_and_how_to_fix(monkeypatch):
    fake_world(monkeypatch, log_status=403)
    why = TestClient(main.app).get("/ci/runs/7").json()["jobs"][0]["why"]
    assert why["headline"] == 'The tests failed in step "Run pytest" (exit code 1)' and not why["log_available"] and "Actions: Read" in why["log_note"]


def test_metrics_are_parsed_into_routes_and_guardrails():
    text = '''# HELP x
codeorigin_requests_total{route="/api/ask",method="POST",status="200"} 4.0
codeorigin_requests_total{route="/api/ask",method="POST",status="502"} 1.0
codeorigin_request_seconds_sum{route="/api/ask"} 10.0
codeorigin_request_seconds_count{route="/api/ask"} 5.0
codeorigin_requests_total{route="/health",method="GET",status="200"} 99.0
codeorigin_guardrail_triggers_total{guardrail="G2",action="refused"} 2.0
codeorigin_refusals_total{type="insufficient_history"} 2.0
'''
    m = main.codeorigin_metrics(text)
    assert m["routes"] == [{"route": "/api/ask", "requests": 5, "errors": 1, "avg_ms": 2000}]
    assert m["guardrails"] == {"G2 refused": 2} and m["refusals"] == {"insufficient_history": 2}


# ------------------------------------------------------------------ git mirror (against a real local repository)
def git(*args, cwd):
    env = {"GIT_AUTHOR_NAME": "t", "GIT_AUTHOR_EMAIL": "t@example.com", "GIT_COMMITTER_NAME": "t", "GIT_COMMITTER_EMAIL": "t@example.com"}
    subprocess.run(["git", *args], cwd=cwd, check=True, capture_output=True, env={**os.environ, **env})


def test_mirror_sees_branches_merges_and_new_commits(monkeypatch, tmp_path):
    src = tmp_path / "src"
    src.mkdir()
    git("init", "-b", "main", cwd=src)
    git("commit", "--allow-empty", "-m", "first", cwd=src)
    git("checkout", "-b", "feat", cwd=src)
    git("commit", "--allow-empty", "-m", "on feature", cwd=src)
    git("checkout", "main", cwd=src)
    git("merge", "--no-ff", "feat", "-m", "merge feat", cwd=src)
    mirror = main.mirror
    monkeypatch.setattr(mirror, "ROOT", tmp_path / "mirrors")
    monkeypatch.setattr(mirror, "REMOTE", str(src))
    monkeypatch.setattr(mirror, "REFRESH", 0)
    mirror._fetched.clear()
    path, _, stale = mirror.sync("me/proj")
    h = mirror.history(path, 20)
    assert stale is None and h["commits"][0]["message"] == "merge feat" and h["default_branch"] == "main"
    assert len(h["commits"][0]["parents"]) == 2 and {"main", "feat"} == {n for v in h["heads"].values() for n in v}
    git("commit", "--allow-empty", "-m", "brand new", cwd=src)
    assert mirror.history(mirror.sync("me/proj")[0], 20)["commits"][0]["message"] == "brand new"


def test_expired_token_falls_back_to_anonymous(monkeypatch):
    main._cache.clear()
    seen = []

    def get(url, headers=None, timeout=15):
        seen.append("Authorization" in (headers or {}))
        return Resp(401) if seen[-1] else Resp(body={"ok": 1})

    monkeypatch.setattr(main, "http_get", get)
    monkeypatch.setattr(main, "TOKEN", "old")
    main._token["rejected"] = False
    assert main.github("/x") == {"ok": 1} and seen == [True, False] and main._token["rejected"] and main.token() == ""
    main._token["rejected"] = False


# ------------------------------------------------------------------ code workspace
@pytest.fixture
def two_branches(monkeypatch, tmp_path):
    src = tmp_path / "src"
    (src / "pkg").mkdir(parents=True)
    git("init", "-b", "main", cwd=src)
    (src / "README.md").write_text("# Demo\n")
    (src / "pkg" / "a.py").write_text("print(1)\n")
    (src / "logo.bin").write_bytes(b"\x00\x01\x02")
    git("add", "-A", cwd=src)
    git("commit", "-m", "first", cwd=src)
    git("checkout", "-b", "feature/new", cwd=src)
    (src / ".gitattributes").write_text("* text=auto\n")
    git("add", "-A", cwd=src)
    git("commit", "-m", "add attributes", cwd=src)
    git("checkout", "main", cwd=src)
    m = main.mirror
    monkeypatch.setattr(m, "ROOT", tmp_path / "mirrors")
    monkeypatch.setattr(m, "REMOTE", str(src))
    monkeypatch.setattr(m, "REFRESH", 0)
    m._fetched.clear()
    monkeypatch.setattr(main, "resolve_repo", lambda r: "me/proj")
    return TestClient(main.app)


def test_every_listed_file_opens_on_its_own_branch(two_branches):
    c = two_branches
    for branch in ("main", "feature/new"):
        o = c.get("/repo/overview", params={"ref": branch}).json()
        assert o["ref"] == branch and o["default_branch"] == "main" and o["readme"] == "README.md"
        for f in o["files"]:
            assert c.get("/repo/file", params={"ref": branch, "path": f}).status_code == 200, (branch, f)
    assert ".gitattributes" not in c.get("/repo/overview").json()["files"]
    r = c.get("/repo/file", params={"path": ".gitattributes"})
    assert r.status_code == 404 and "not on branch 'main'" in r.json()["detail"]


def test_file_contents_history_and_binary(two_branches):
    c = two_branches
    f = c.get("/repo/file", params={"path": "pkg/a.py"}).json()
    assert f["content"].strip() == "print(1)" and f["history"][0]["message"] == "first"
    assert c.get("/repo/file", params={"path": "logo.bin"}).json()["reason"] == "This is a binary file."


def test_bad_paths_and_branches_are_refused(two_branches):
    c = two_branches
    for p in ("../secret", "/etc/passwd", "-p", "a/../../b"):
        assert c.get("/repo/file", params={"path": p}).status_code == 404, p
    assert c.get("/repo/overview", params={"ref": "--output=x"}).status_code == 404


def test_ask_sends_the_file_numbered_and_with_secrets_masked(two_branches, monkeypatch):
    sent = {}

    class Reply:
        def raise_for_status(self):
            pass

        def json(self):
            return {"model": "m", "message": {"content": " It prints one. (line 1) "}}

    monkeypatch.setattr(main.httpx, "post", lambda url, **kw: sent.update(kw["json"]) or Reply())
    r = two_branches.post("/repo/ask", json={"path": "pkg/a.py", "question": "What does it do?"})
    assert r.json()["answer"] == "It prints one. (line 1)" and "1| print(1)" in sent["messages"][1]["content"]
    assert two_branches.post("/repo/ask", json={"path": "logo.bin", "question": "x"}).status_code == 422
    assert two_branches.post("/repo/ask", json={"path": "pkg/a.py", "question": ""}).status_code == 422
    w = main.workspace
    masked = w.redact('API_KEY = "abcdef123456"\nx = "ghp_' + "a" * 30 + '"\n')
    assert "abcdef123456" not in masked and "ghp_a" not in masked and masked.count("[REDACTED]") == 2


def test_repository_names_use_githubs_spelling_and_survive_an_outage(monkeypatch):
    def fake(path, ttl=None, text=False):
        if path == "/repos/me/thing":
            return {"full_name": "Me/Thing"}
        raise main.HTTPException(502, "down")

    monkeypatch.setattr(main, "github", fake)
    assert main.canonical("me/thing") == "Me/Thing" and main.canonical("me/other") == "me/other"
