"""A small bare copy of each watched repository, refreshed with `git fetch`.

Why not the REST API for the graph: git has no hourly call limit, so the graph can refresh every few seconds, and public
repositories need no token at all. Commits and folder listings are fetched up front; a file's contents only when opened.
"""
import base64
import os
import subprocess
import threading
import time
from pathlib import Path

ROOT = Path(os.environ.get("MIRROR_DIR", "/tmp/mirrors"))
REMOTE = os.environ.get("GIT_REMOTE", "https://github.com/{repo}.git")
REFRESH = float(os.environ.get("GIT_REFRESH_SECONDS", "15"))
_locks: dict[str, threading.Lock] = {}
_fetched: dict[str, float] = {}
_guard = threading.Lock()


class GitError(RuntimeError):
    pass


def _run(args: list[str], cwd: Path | None = None, token: str = "", timeout: int = 120) -> str:
    env = {**os.environ, "GIT_TERMINAL_PROMPT": "0"}
    if token:  # passed through the environment so it never shows in a process list or an error message
        basic = base64.b64encode(f"x-access-token:{token}".encode()).decode()
        env.update(GIT_CONFIG_COUNT="1", GIT_CONFIG_KEY_0="http.extraHeader", GIT_CONFIG_VALUE_0=f"Authorization: Basic {basic}")
    try:
        p = subprocess.run(["git", *args], cwd=cwd, env=env, capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=timeout)
    except subprocess.TimeoutExpired:
        raise GitError("git timed out")
    if p.returncode:
        raise GitError((p.stderr or p.stdout).strip().splitlines()[-1][:200] if (p.stderr or p.stdout).strip() else f"git failed ({p.returncode})")
    return p.stdout


def _with_token_then_without(args, cwd=None, token=""):
    """A public repository still works when the token has expired."""
    if token:
        try:
            return _run(args, cwd, token)
        except GitError:
            pass
    return _run(args, cwd)


def sync(repo: str, token: str = "", now: float | None = None) -> tuple[Path, float, str | None]:
    """(path of the up-to-date mirror, time of the last successful fetch, error of the latest attempt if it failed)."""
    key = repo.lower()
    path = ROOT / (key.replace("/", "__") + ".git")
    with _guard:
        lock = _locks.setdefault(key, threading.Lock())
    with lock:
        now = now or time.time()
        if path.exists() and now - _fetched.get(key, 0) < REFRESH:
            return path, _fetched[key], None
        try:
            if not path.exists():
                ROOT.mkdir(parents=True, exist_ok=True)
                _with_token_then_without(["clone", "--bare", "--filter=blob:none", REMOTE.format(repo=repo), str(path)], token=token)
            _with_token_then_without(["fetch", "--prune", "--filter=blob:none", "origin", "+refs/heads/*:refs/heads/*"], cwd=path, token=token)
        except GitError as exc:
            if path.exists() and key in _fetched:
                return path, _fetched[key], str(exc)  # keep showing the last good copy
            raise
        _fetched[key] = time.time()
        return path, _fetched[key], None


def history(path: Path, limit: int) -> dict:
    """Commits reachable from any branch, newest first, plus branch heads and the default branch."""
    log = _run(["log", "--branches", "--date-order", f"-n{limit}", "--pretty=format:%H%x1f%P%x1f%an%x1f%cI%x1f%s%x1e"], cwd=path)
    commits = []
    for record in log.split("\x1e"):
        parts = record.strip("\n").split("\x1f")
        if len(parts) == 5:
            sha, parents, author, date, message = parts
            commits.append({"sha": sha, "short": sha[:7], "parents": parents.split(), "author": author, "date": date, "message": message[:200]})
    heads = {}
    for line in _run(["for-each-ref", "refs/heads", "--format=%(objectname)%09%(refname:short)"], cwd=path).splitlines():
        sha, _, name = line.partition("\t")
        heads.setdefault(sha, []).append(name)
    try:
        default = _run(["symbolic-ref", "--short", "HEAD"], cwd=path).strip()
    except GitError:
        default = "main"
    return {"commits": commits, "heads": heads, "default_branch": default}
