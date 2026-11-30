"""Watcher tests: a fake GitHub records every call, so nothing touches the network."""
import base64
import sys
import time
from pathlib import Path

import pytest

import importlib.util  # noqa: E402

_spec = importlib.util.spec_from_file_location("github_sync_main", Path(__file__).parent / "main.py")  # the router also has a main.py
gs = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(gs)

REPO = "me/nexus_2"


class FakeGH:
    """Answers by (method, path prefix); `refuse_review` makes reviews fail like a self-approval."""

    def __init__(self, pr_state="open", refuse_review=False):
        self.calls, self.pr_state, self.refuse_review = [], pr_state, refuse_review

    def call(self, method, path, **kw):
        self.calls.append((method, path, kw.get("json")))
        if method == "GET" and "/pulls/" in path:
            return 200, {"state": self.pr_state, "head": {"ref": "feature-x", "sha": "abc123"}}
        if path.endswith("/reviews"):
            return (422, {"message": "Can not approve your own pull request"}) if self.refuse_review else (200, {"id": 1})
        if method == "DELETE":
            return 404, {"message": "Label does not exist"}
        if path.endswith("/pulls") and method == "POST":
            return 201, {"number": 9, "html_url": f"https://github.com/{REPO}/pull/9"}
        return 201, {}

    def writes(self):
        return [c for c in self.calls if c[0] != "GET"]


def make(tmp_path, events, gh=None, repos=REPO, active=REPO, data=None, **env):
    cfg = gs.Config({"GITHUB_SYNC_REPOS": repos, "STATE_PATH": str(tmp_path / "s.json"), "GITHUB_WRITE_TOKEN": "t", **env})
    box = {"events": events, "data": data or {"tests": []}}

    def fetch(url):
        if "/events" in url:
            return box["events"]
        if "/repo/active" in url:
            return {"repo": active}
        if "/generated-tests/" in url:
            return box["data"]
        if "/report/latest" in url:
            return {"risk": "HIGH", "analysis": {"risk_score": 7}}
        raise AssertionError(url)

    gh = gh or FakeGH()
    return gs.Syncer(cfg, gh, fetch), gh, box


def ev(i, kind, pr="1", decision=None, ts=None):
    return {"id": i, "kind": kind, "pr_id": pr, "actor": "deepu", "ts": ts or time.time(),
            "data": {"decision": decision} if decision else {}}


def test_first_start_skips_history(tmp_path):
    s, gh, _ = make(tmp_path, [ev(5, "decision", decision="approved")])
    s.poll_once()
    assert s.state["cursor"] == 5 and gh.calls == []


def test_approve_on_own_pr_falls_back_to_comment_and_label(tmp_path):
    s, gh, box = make(tmp_path, [ev(1, "report")], gh=FakeGH(refuse_review=True))
    s.poll_once()
    box["events"] = [ev(1, "report"), ev(2, "decision", decision="approved")]
    s.poll_once()
    assert any(p == f"/repos/{REPO}/pulls/1/reviews" for _, p, _ in gh.writes())  # real review tried first
    assert any(p.endswith("/issues/1/comments") and "Approved" in j["body"] and "HIGH" in j["body"] for _, p, j in gh.writes())
    assert any(p.endswith("/issues/1/labels") and j == {"labels": ["approved"]} for _, p, j in gh.writes())
    assert any(m == "DELETE" and p.endswith("/labels/changes-requested") for m, p, _ in gh.writes())
    assert not any(p.endswith("/merge") for _, p, _ in gh.writes())


def test_real_approval_needs_no_comment(tmp_path):
    s, gh, box = make(tmp_path, [ev(1, "report")])
    s.poll_once()
    box["events"].append(ev(2, "decision", decision="approved"))
    s.poll_once()
    review = next(j for _, p, j in gh.writes() if p.endswith("/reviews"))
    assert review["event"] == "APPROVE" and review["commit_id"] == "abc123"
    assert not any(p.endswith("/comments") for _, p, _ in gh.writes())


def test_changes_requested_flips_labels(tmp_path):
    s, gh, box = make(tmp_path, [ev(1, "report")], gh=FakeGH(refuse_review=True))
    s.poll_once()
    box["events"].append(ev(2, "decision", decision="changes_requested"))
    s.poll_once()
    assert any(p.endswith("/labels") and j == {"labels": ["changes-requested"]} for _, p, j in gh.writes())
    assert any(m == "DELETE" and p.endswith("/labels/approved") for m, p, _ in gh.writes())


def test_auto_merge_only_when_enabled(tmp_path):
    s, gh, box = make(tmp_path, [ev(1, "report")], GITHUB_AUTO_MERGE="true")
    s.poll_once()
    box["events"].append(ev(2, "decision", decision="approved"))
    s.poll_once()
    assert any(m == "PUT" and p.endswith("/pulls/1/merge") for m, p, _ in gh.writes())


def test_repo_not_on_allowlist_is_never_written(tmp_path):
    s, gh, box = make(tmp_path, [ev(1, "report")], active="someone/else")
    s.poll_once()
    box["events"].append(ev(2, "decision", decision="approved"))
    s.poll_once()
    assert gh.calls == []


def test_empty_allowlist_writes_nothing(tmp_path):
    s, gh, box = make(tmp_path, [ev(1, "report")], repos="")
    s.poll_once()
    box["events"].append(ev(2, "decision", decision="approved"))
    s.poll_once()
    assert gh.calls == []


def test_dry_run_reads_but_never_writes(tmp_path):
    s, gh, box = make(tmp_path, [ev(1, "report")], GITHUB_SYNC_DRY_RUN="true")
    s.poll_once()
    box["events"].append(ev(2, "decision", decision="approved"))
    s.poll_once()
    assert gh.writes() == [] and any(m == "GET" for m, _, _ in gh.calls)


def test_closed_pr_is_left_alone(tmp_path):
    s, gh, box = make(tmp_path, [ev(1, "report")], gh=FakeGH(pr_state="closed"))
    s.poll_once()
    box["events"].append(ev(2, "decision", decision="approved"))
    s.poll_once()
    assert gh.writes() == []


def test_each_event_handled_once(tmp_path):
    s, gh, box = make(tmp_path, [ev(1, "report")])
    s.poll_once()
    box["events"].append(ev(2, "decision", decision="approved"))
    s.poll_once()
    n = len(gh.calls)
    s.poll_once()
    assert len(gh.calls) == n


def test_tests_become_a_branch_and_pr_targeting_the_pr_branch(tmp_path):
    t0 = time.time()
    s, gh, box = make(tmp_path, [ev(1, "report")])
    s.poll_once()
    box["events"].append(ev(2, "tests", ts=t0))
    s.poll_once()
    assert len(s.pending) == 1 and gh.writes() == []  # nothing yet: still generating
    box["data"] = {"tests": [
        {"file_path": "tests/test_limits.py", "code": "def test_a():\n    assert True\n", "compiles": True, "covers": ["limits"], "model_used": "llama2", "created_at": t0 + 30},
        {"file_path": "tests/test_bad.py", "code": "def (", "compiles": False, "covers": [], "model_used": "llama2", "created_at": t0 + 30},
        {"file_path": "../../etc/evil.py", "code": "x", "compiles": True, "covers": [], "model_used": "llama2", "created_at": t0 + 30},
        {"file_path": "tests/old.py", "code": "old", "compiles": True, "covers": [], "model_used": "llama2", "created_at": t0 - 500},
    ]}
    s.poll_once()
    w = gh.writes()
    ref = next(j for _, p, j in w if p.endswith("/git/refs"))
    assert ref["sha"] == "abc123" and ref["ref"].startswith("refs/heads/changeguard/tests-pr-1-")
    puts = [(p, j) for m, p, j in w if m == "PUT"]
    assert len(puts) == 1 and puts[0][0].endswith("/contents/tests/test_limits.py")
    assert base64.b64decode(puts[0][1]["content"]).decode().startswith("def test_a")
    pr = next(j for _, p, j in w if p.endswith("/pulls"))
    assert pr["base"] == "feature-x" and pr["head"] == ref["ref"].removeprefix("refs/heads/")
    assert "test_bad.py" in pr["body"] and "evil" in pr["body"]  # reported as not committed
    assert any(p.endswith("/issues/1/comments") and "#9" in j["body"] for _, p, j in w)
    assert s.pending == []


def test_no_compiling_tests_posts_comment_only(tmp_path):
    t0 = time.time()
    s, gh, box = make(tmp_path, [ev(1, "report")])
    s.poll_once()
    box["events"].append(ev(2, "tests", ts=t0))
    s.poll_once()
    box["data"] = {"tests": [{"file_path": "tests/t.py", "code": "def (", "compiles": False, "covers": [], "model_used": "m", "created_at": t0 + 5}]}
    s.poll_once()
    w = gh.writes()
    assert len(w) == 1 and w[0][1].endswith("/issues/1/comments") and "none compiled" in w[0][2]["body"]


def test_waiting_gives_up_after_deadline(tmp_path):
    s, gh, box = make(tmp_path, [ev(1, "report")])
    s.poll_once()
    box["events"].append(ev(2, "tests"))
    s.poll_once()
    s.pending[0]["deadline"] = time.time() - 1
    s.poll_once()
    assert s.pending == [] and gh.writes() == []


@pytest.mark.parametrize("path,ok", [("tests/a.py", True), ("/tests/a.py", True), ("a/../b.py", False), ("", False), ("C:/x.py", False)])
def test_safe_test_path(path, ok):
    assert (gs.safe_test_path(path) is not None) is ok


class ReadOnlyGH(FakeGH):
    """A token that can read but not write: every write is a 403, like a fine-grained token missing permissions."""

    def call(self, method, path, **kw):
        if method == "GET":
            return super().call(method, path, **kw)
        self.calls.append((method, path, kw.get("json")))
        return 403, {"message": "Resource not accessible by personal access token"}


def test_forbidden_writes_are_reported_not_called_success(tmp_path, caplog):
    s, gh, box = make(tmp_path, [ev(1, "report")], gh=ReadOnlyGH())
    s.poll_once()
    box["events"].append(ev(2, "decision", decision="approved"))
    with caplog.at_level("INFO", logger="github-sync"):
        s.poll_once()
    text = caplog.text
    assert "could NOT mirror approval" in text and "403" in text and "Read and write" in text
    assert "mirrored approval" not in text
    assert not any(p.endswith("/labels") for _, p, _ in gh.calls)  # gave up before labelling


# ---- the keeper: ChangeGuard must never sit on the demo repo while another repo is active
def keeper(active, current, events=(), **env):
    cfg = gs.Config({"BRIDGE_URL": "http://b", "CHANGEGUARD_URL": "http://cg", **env})
    posted = []

    def fetch(url):
        if url.startswith("http://b/events"):
            return list(events)
        return {"repo": active} if url == "http://b/repo/active" else current

    result = gs.keep_on_active_repo(cfg, fetch, lambda url, body: posted.append((url, body)))
    return result, posted


def test_keeper_switches_back_from_the_demo_repo():
    result, posted = keeper("me/nexus_2", {"mode": "demo", "owner": "changeguard-ai", "repo": "demo-repo"})
    assert result.startswith("switched") and posted == [("http://cg/api/repo/configure", {"repo_url": "https://github.com/me/nexus_2", "github_token": None})]


def test_keeper_leaves_the_right_repo_alone_whatever_the_case():
    result, posted = keeper("Me/Nexus_2", {"mode": "custom", "owner": "me", "repo": "nexus_2"})
    assert result == "ok" and posted == []


def test_keeper_corrects_a_different_custom_repo():
    result, posted = keeper("me/nexus_2", {"mode": "custom", "owner": "me", "repo": "other"})
    assert result.startswith("switched") and len(posted) == 1


def test_keeper_does_nothing_without_an_active_repo():
    result, posted = keeper(None, {"mode": "demo", "owner": "x", "repo": "y"})
    assert result == "no active repo" and posted == []


def test_keeper_can_be_switched_off_and_defaults_on():
    assert gs.Config({"KEEP_ACTIVE_REPO": "false"}).keep_repo is False and gs.Config({}).keep_repo is True


def test_keeper_waits_while_someone_is_switching_repository():
    import time
    other = {"mode": "custom", "owner": "me", "repo": "new"}
    asking = {"kind": "repo_selecting", "actor": "website", "ts": time.time() - 20, "data": {"repo": "me/new"}}
    result, posted = keeper("me/old", other, events=[asking])
    assert result.startswith("waiting") and posted == []
    finished = {"kind": "repo_selected", "actor": "website", "ts": time.time() - 5, "data": {"repo": "me/new"}}
    assert keeper("me/old", other, events=[asking, finished])[1]  # finished, still out of step: correct it
    assert keeper("me/old", other, events=[{**asking, "ts": time.time() - 3600}])[1]  # a switch that died long ago
    assert keeper("me/old", other, events=[asking], CHANGEGUARD_GITHUB_TOKEN="t")[1] == []

