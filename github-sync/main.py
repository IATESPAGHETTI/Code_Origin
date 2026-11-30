"""GitHub sync: mirrors Discord button clicks (Approve / Request changes / Generate tests) onto GitHub.

Receives: the bridge's audit log (GET /events), which the Discord bot fills when someone clicks a button.
Produces on GitHub, only for repos listed in GITHUB_SYNC_REPOS:
  Approve          -> an Approve review (or, when GitHub refuses a self-approval, a comment) + "approved" label
  Request changes  -> a Request-changes review (or a comment) + "changes-requested" label
  Generate tests   -> a branch with ChangeGuard's generated test files and a pull request targeting the PR's branch
Calls: the bridge (:8300), ChangeGuard's data service (generated tests), the GitHub REST API.
Failure mode: a GitHub error is logged against that event and skipped, never retried in a loop; nothing
here can crash the platform. With GITHUB_SYNC_DRY_RUN=true it only logs what it would have done.
The token is read from the environment and never logged.
"""
import base64
import json
import logging
import os
import re
import time

import httpx

log = logging.getLogger("github-sync")
API = "https://api.github.com"
LABEL_OK, LABEL_CHANGES = "approved", "changes-requested"
TESTS_WAIT_SECONDS = 20 * 60  # generation on the local models can take several minutes


class Config:
    def __init__(self, env=os.environ):
        self.bridge = env.get("BRIDGE_URL", "http://bridge:8300").rstrip("/")
        self.data = env.get("DATA_URL", "http://changeguard-data:8006").rstrip("/")
        self.token = env.get("GITHUB_WRITE_TOKEN", "").strip()
        self.repos = {r.strip().lower() for r in env.get("GITHUB_SYNC_REPOS", "").split(",") if r.strip()}
        self.auto_merge = env.get("GITHUB_AUTO_MERGE", "false").lower() == "true"
        self.dry_run = env.get("GITHUB_SYNC_DRY_RUN", "false").lower() == "true"
        self.poll = float(env.get("POLL_SECONDS", "5"))
        # Keeps ChangeGuard on the repository the bridge says is active (it falls back to its bundled demo repo after a restart).
        self.cg = env.get("CHANGEGUARD_URL", "http://changeguard-gateway:8000").rstrip("/")
        self.keep_repo = env.get("KEEP_ACTIVE_REPO", "true").lower() != "false"
        self.keep_every = float(env.get("KEEP_REPO_SECONDS", "30"))
        self.cg_token = env.get("CHANGEGUARD_GITHUB_TOKEN", "").strip()  # read access, for ChangeGuard's GitHub calls
        self.state_path = env.get("STATE_PATH", "/data/state.json")


class GitHub:
    """Thin REST client. Returns (status, json) and never raises on an HTTP error status."""

    def __init__(self, token: str):
        self.client = httpx.Client(base_url=API, timeout=30, headers={
            "Authorization": f"Bearer {token}", "Accept": "application/vnd.github+json",
            "X-GitHub-Api-Version": "2022-11-28", "User-Agent": "platform-github-sync"})

    def call(self, method: str, path: str, **kw):
        r = self.client.request(method, path, **kw)
        try:
            data = r.json()
        except ValueError:
            data = {"message": r.text[:200]}
        return r.status_code, data


def fetch_json(url: str):
    r = httpx.get(url, timeout=15)
    r.raise_for_status()
    return r.json()


def post_json(url: str, body: dict):
    r = httpx.post(url, json=body, timeout=170)
    r.raise_for_status()
    return r.json()


SELECT_WAIT_SECONDS = 5 * 60  # a clone plus the indexing request never takes longer than this


def switch_in_progress(events: list[dict], now: float) -> str | None:
    """The repository someone is switching to right now, if any. The bridge only records the new active repository after
    ChangeGuard and CodeOrigin have both answered, so in between, the two look out of step although nothing is wrong."""
    done: dict[str, float] = {}
    for e in events:
        if e.get("kind") == "repo_selected":
            name = str((e.get("data") or {}).get("repo", "")).lower()
            done[name] = max(done.get(name, 0), e.get("ts", 0))
    for e in events:
        if e.get("kind") == "repo_selecting" and now - e.get("ts", 0) < SELECT_WAIT_SECONDS:
            name = str((e.get("data") or {}).get("repo", ""))
            if done.get(name.lower(), 0) < e["ts"]:
                return name
    return None


def keep_on_active_repo(cfg: Config, fetch=fetch_json, post=post_json) -> str:
    """If ChangeGuard is not on the repository the bridge calls active (typically: back on the demo repo after a restart),
    point ChangeGuard at it again. CodeOrigin is left alone on purpose: its index survives restarts, and selecting the
    repository through the bridge would rebuild that index from scratch. Returns what it did."""
    active = (fetch(f"{cfg.bridge}/repo/active") or {}).get("repo")
    if not active:
        return "no active repo"
    cur = fetch(f"{cfg.cg}/api/repo/current") or {}
    current = f"{cur.get('owner', '')}/{cur.get('repo', '')}"
    if cur.get("mode") != "demo" and current.lower() == active.lower():
        return "ok"
    pending = switch_in_progress(fetch(f"{cfg.bridge}/events?limit=50") or [], time.time())
    if pending:
        return f"waiting: a switch to {pending} is in progress"
    post(f"{cfg.cg}/api/repo/configure", {"repo_url": f"https://github.com/{active}", "github_token": cfg.cg_token or None})
    return f"switched {current} ({cur.get('mode')}) to {active}"


def safe_test_path(path: str) -> str | None:
    """A repo-relative path for a generated file, or None if it could escape the repo."""
    p = (path or "").replace("\\", "/").lstrip("/")
    if not p or ".." in p.split("/") or re.match(r"^[A-Za-z]:", p):
        return None
    return p


class Syncer:
    def __init__(self, cfg: Config, gh, fetch=fetch_json):
        self.cfg, self.gh, self.fetch = cfg, gh, fetch
        self.state = self._load()
        self.pending: list[dict] = list(self.state.get("pending", []))

    # ------------------------------------------------------------- state
    def _load(self) -> dict:
        try:
            with open(self.cfg.state_path, encoding="utf-8") as f:
                return json.load(f)
        except (OSError, ValueError):
            return {}

    def _save(self):
        self.state["pending"] = self.pending
        try:
            os.makedirs(os.path.dirname(self.cfg.state_path), exist_ok=True)
            with open(self.cfg.state_path, "w", encoding="utf-8") as f:
                json.dump(self.state, f)
        except OSError:
            log.warning("could not save state; a restart may re-read recent events")

    # ------------------------------------------------------------ GitHub
    def _write(self, method: str, path: str, **kw):
        if self.cfg.dry_run:
            log.info("DRY RUN %s %s %s", method, path, json.dumps(kw.get("json", {}))[:200])
            return 200, {}
        return self.gh.call(method, path, **kw)

    def _comment(self, repo: str, n: int, body: str):
        return self._write("POST", f"/repos/{repo}/issues/{n}/comments", json={"body": body})

    def _label(self, repo: str, n: int, add: str, remove: str):
        status, data = self._write("POST", f"/repos/{repo}/issues/{n}/labels", json={"labels": [add]})
        if status >= 400:
            log.error("could not add label %r to %s#%s: %s %s", add, repo, n, status, data.get("message"))
        self._write("DELETE", f"/repos/{repo}/issues/{n}/labels/{remove}")  # 404 when absent is fine

    def _risk_line(self, pr_id: str) -> str:
        try:
            rep = self.fetch(f"{self.cfg.bridge}/pr/{pr_id}/report/latest")
            risk = rep.get("risk")
            score = (rep.get("analysis") or {}).get("risk_score")
            return f"ChangeGuard risk: **{risk}**" + (f" (score {score})" if score is not None else "") if risk else ""
        except Exception:
            return ""

    # ----------------------------------------------------------- events
    def active_repo(self) -> str:
        return (self.fetch(f"{self.cfg.bridge}/repo/active").get("repo") or "").strip()

    def poll_once(self):
        events = sorted(self.fetch(f"{self.cfg.bridge}/events?limit=50"), key=lambda e: e["id"])
        if self.state.get("cursor") is None:  # first start: never replay history onto GitHub
            self.state["cursor"] = events[-1]["id"] if events else 0
            self._save()
            log.info("starting after event %s", self.state["cursor"])
            return
        for e in events:
            if e["id"] <= self.state["cursor"]:
                continue
            self.state["cursor"] = e["id"]
            if e["kind"] in ("decision", "tests"):
                try:
                    self.handle(e)
                except Exception as exc:  # one bad event must not stop the loop
                    log.error("event %s failed: %s", e["id"], exc)
            self._save()
        self.check_pending()

    def handle(self, e: dict):
        repo = self.active_repo()
        if not repo or repo.lower() not in self.cfg.repos:
            log.info("event %s (%s PR %s): active repo %r is not in GITHUB_SYNC_REPOS, nothing written",
                     e["id"], e["kind"], e["pr_id"], repo)
            return
        n = int(e["pr_id"]) if str(e["pr_id"]).isdigit() else None
        if n is None:
            return
        if e["kind"] == "decision":
            self.on_decision(repo, n, e)
        else:
            self.pending.append({"repo": repo, "pr": n, "since": e["ts"], "deadline": time.time() + TESTS_WAIT_SECONDS,
                                 "actor": e.get("actor", "someone")})
            log.info("waiting for generated tests for %s#%s", repo, n)

    # --------------------------------------------------------- decisions
    def on_decision(self, repo: str, n: int, e: dict):
        status, pr = self.gh.call("GET", f"/repos/{repo}/pulls/{n}")
        if status == 404:
            log.warning("%s#%s does not exist on GitHub", repo, n)
            return
        if pr.get("state") != "open":
            log.info("%s#%s is %s, not touching it", repo, n, pr.get("state"))
            return
        actor, approved = e.get("actor", "someone"), e["data"].get("decision") == "approved"
        risk = self._risk_line(str(n))
        head = (f"{'✅ Approved' if approved else '🛑 Changes requested'} by **{actor}** in Discord via ChangeGuard.")
        body = "\n\n".join(x for x in (head, risk) if x)
        sha = (pr.get("head") or {}).get("sha")
        status, data = self._write("POST", f"/repos/{repo}/pulls/{n}/reviews",
                                   json={"event": "APPROVE" if approved else "REQUEST_CHANGES", "body": body, "commit_id": sha})
        what = "approval" if approved else "change request"
        if status >= 400:  # GitHub refuses reviewing your own PR (422): leave a comment instead
            log.info("review refused (%s: %s); commenting instead", status, str(data.get("message"))[:100])
            status, data = self._comment(repo, n, body)
            if status >= 400:
                return log.error("could NOT mirror %s of %s#%s: GitHub answered %s (%s). If this is 403, the token needs "
                                 "Pull requests, Issues and Contents set to Read and write.", what, repo, n, status, data.get("message"))
        self._label(repo, n, LABEL_OK if approved else LABEL_CHANGES, LABEL_CHANGES if approved else LABEL_OK)
        log.info("mirrored %s of %s#%s", what, repo, n)
        if approved and self.cfg.auto_merge:
            status, data = self._write("PUT", f"/repos/{repo}/pulls/{n}/merge", json={"merge_method": "merge"})
            if status >= 400:
                self._comment(repo, n, f"ChangeGuard could not merge this PR: {data.get('message', status)}")
            log.info("merge of %s#%s: %s", repo, n, status)

    # ------------------------------------------------------------- tests
    def check_pending(self):
        still = []
        for p in self.pending:
            try:
                data = self.fetch(f"{self.cfg.data}/generated-tests/{p['pr']}")
            except Exception:
                data = {"tests": []}
            tests = [t for t in data.get("tests", []) if t.get("created_at", 0) >= p["since"] - 1]
            if tests:
                try:
                    self.open_tests_pr(p["repo"], p["pr"], tests, p["actor"])
                except Exception as exc:
                    log.error("tests PR for %s#%s failed: %s", p["repo"], p["pr"], exc)
            elif time.time() < p["deadline"]:
                still.append(p)
            else:
                log.warning("gave up waiting for tests for %s#%s", p["repo"], p["pr"])
        if len(still) != len(self.pending):
            self.pending = still
            self._save()

    def open_tests_pr(self, repo: str, n: int, tests: list[dict], actor: str):
        status, pr = self.gh.call("GET", f"/repos/{repo}/pulls/{n}")
        if status >= 400:
            return log.warning("cannot read %s#%s: %s", repo, n, status)
        head_ref, head_sha = pr["head"]["ref"], pr["head"]["sha"]
        files, skipped = [], []
        for t in tests:
            path = safe_test_path(t.get("file_path", ""))
            if path and t.get("compiles"):
                files.append((path, t))
            else:
                skipped.append(t.get("file_path") or "(no path)")
        if not files:
            lines = "\n\n".join(f"`{t.get('file_path')}`:\n```\n{(t.get('code') or '')[:1500]}\n```" for t in tests[:3])
            self._comment(repo, n, f"ChangeGuard generated tests for this PR, but none compiled, so no branch was created.\n\n{lines}")
            return log.info("no compiling tests for %s#%s; posted a comment", repo, n)
        branch = f"changeguard/tests-pr-{n}-{int(time.time()) % 100000}"
        status, data = self._write("POST", f"/repos/{repo}/git/refs", json={"ref": f"refs/heads/{branch}", "sha": head_sha})
        if status >= 400:
            return log.error("cannot create branch %s: %s", branch, data.get("message"))
        for path, t in files:
            status, data = self._write("PUT", f"/repos/{repo}/contents/{path}", json={
                "message": f"Add ChangeGuard-generated tests for PR #{n}", "branch": branch,
                "content": base64.b64encode((t.get("code") or "").encode()).decode()})
            if status >= 400:
                log.error("cannot add %s: %s", path, data.get("message"))
        rows = "\n".join(f"- `{p}` (model {t.get('model_used')}; covers: {', '.join(t.get('covers') or []) or 'n/a'})" for p, t in files)
        note = f"\n\nNot committed (did not compile or unsafe path): {', '.join(skipped)}" if skipped else ""
        body = (f"Tests generated by ChangeGuard for #{n}, requested by **{actor}** in Discord.\n\n{rows}{note}\n\n"
                "These were produced by a local language model. Read and run them before merging.")
        status, new = self._write("POST", f"/repos/{repo}/pulls", json={
            "title": f"ChangeGuard: generated tests for PR #{n}", "head": branch, "base": head_ref, "body": body})
        if status >= 400:
            return log.error("cannot open tests PR: %s", new.get("message"))
        self._comment(repo, n, f"ChangeGuard opened #{new.get('number', '?')} with generated tests for this PR.")
        log.info("opened tests PR %s for %s#%s", new.get("html_url", "(dry run)"), repo, n)


def main():
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
    cfg = Config()
    if not cfg.token:
        log.warning("GITHUB_WRITE_TOKEN is not set: watching only, nothing can be written to GitHub")
    if not cfg.repos:
        log.warning("GITHUB_SYNC_REPOS is empty: nothing will be written. Set it to e.g. yourname/nexus_2")
    log.info("allowed repos: %s; auto-merge: %s; dry run: %s", sorted(cfg.repos) or "none", cfg.auto_merge, cfg.dry_run)
    syncer = Syncer(cfg, GitHub(cfg.token))
    next_keep, backoff = 0.0, 0.0
    while True:
        try:
            syncer.poll_once()
        except Exception as exc:
            log.warning("poll failed: %s", exc)
        if cfg.keep_repo and time.time() >= next_keep:
            try:
                what = keep_on_active_repo(cfg)
                if what.startswith("switched"):
                    log.info("repo keeper: %s", what)
                backoff = 0.0
                next_keep = time.time() + cfg.keep_every
            except Exception as exc:  # ChangeGuard still starting, or the select failed: try again later, never crash the watcher
                backoff = min(max(backoff * 2, 30.0), 300.0)
                next_keep = time.time() + backoff
                log.info("repo keeper: not now (%s), retrying in %.0fs", exc, backoff)
        time.sleep(cfg.poll)


if __name__ == "__main__":
    main()
