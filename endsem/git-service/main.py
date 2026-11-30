"""Git / CI Service

Why it exists: keeps all git-repository and GitHub-specific logic (diffs,
commit metadata, PR metadata, CI trigger/results) behind one service so
no other service needs to know how to talk to git or GitHub.

Receives: repo path + PR/branch identifiers from the Orchestrator. Also
receives `/repo/configure` requests (from the Frontend, via API Gateway)
that point the whole running stack at a real GitHub repository.
Produces: PR metadata, unified diffs, changed-file lists, and CI run
results (this demo runs pytest locally in place of live GitHub Actions).

Two modes, tracked in-process via `ACTIVE_REPO`:
- "demo" (the default, until `/repo/configure` is called): PRs come from
  the static `PR_REGISTRY` below, against the bundled demo-repo. Nothing
  here talks to the network in this mode.
- "custom" (after a successful `/repo/configure`): the configured GitHub
  repo has been cloned into the shared repo volume, PR metadata is fetched
  live from the GitHub REST API (authenticated if a token was supplied,
  otherwise unauthenticated and subject to GitHub's public rate limit),
  and diffs/file contents/CI runs operate on real locally-fetched PR refs
  (`refs/pull/{number}/head`) rather than assumed local branches.

Called by: Orchestrator, API Gateway (proxied).
Calls: the local git repository via GitPython; the GitHub REST API in
custom mode (via `requests`); best-effort, rag-service's `/index` to
re-index the newly cloned repo right after a successful configure.
Failure mode: repo path missing/not a git repo -> 404/422 with detail;
CI subprocess failure -> result includes exit_code and captured output,
never silently swallowed; GitHub API errors (404/403/network) surface as
a named HTTPException instead of crashing the service.
"""
import os
import re
import shutil
import subprocess
import time
import uuid
from datetime import datetime, timezone

import requests
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from git import Repo, GitCommandError

REPO_PATH = os.environ.get("DEMO_REPO_PATH", "/repo")
BASE_BRANCH = os.environ.get("DEMO_BASE_BRANCH", "master")
RAG_SERVICE_URL = os.environ.get("RAG_SERVICE_URL", "http://rag-service:8003")

app = FastAPI(title="git-service")
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"])

# Static PR registry for the built-in demo. Only used while ACTIVE_REPO is
# in "demo" mode — see module docstring.
PR_REGISTRY = {
    "142": {
        "id": "142",
        "title": "Refactor authentication middleware",
        "author": "Alex Chen",
        "branch": "refactor-auth-middleware",
        "base": BASE_BRANCH,
        "created_at": "2026-08-20T10:15:00Z",
    }
}

# Which repo this running container is currently pointed at. In-memory only
# (a demo-scale, single-process service) — resets to "demo" on restart,
# which is fine: it just means /repo/configure needs to be called again.
ACTIVE_REPO = {
    "mode": "demo",
    "owner": "changeguard-ai",
    "repo": "demo-repo",
    "token": None,
    "default_branch": BASE_BRANCH,
    "configured_at": None,
}

# PRs fetched from the GitHub API for the currently-configured custom repo,
# keyed by PR id (str(number)). Cleared on every successful /repo/configure.
CUSTOM_PR_CACHE: dict[str, dict] = {}

# Timestamp (time.time()) of the last successful _fetch_custom_prs() list
# call, so repeated GET /prs from the Dashboard/Pull Requests page/sidebar
# don't each burn a GitHub API request. Unauthenticated requests are capped
# at 60/hour per IP, which a handful of page loads exhausts in minutes.
_PR_LIST_FETCHED_AT: float = 0.0
PR_LIST_TTL_SECONDS = 30

GITHUB_REPO_URL_RE = re.compile(
    r"^https://github\.com/([A-Za-z0-9._-]+)/([A-Za-z0-9._-]+?)(\.git)?/?$"
)


def _repo():
    try:
        return Repo(REPO_PATH)
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"cannot open repo at {REPO_PATH}: {exc}")


def _github_headers():
    headers = {"Accept": "application/vnd.github+json"}
    token = ACTIVE_REPO.get("token")
    if token:
        headers["Authorization"] = f"Bearer {token}"
    return headers


def _raise_for_github_status(resp, owner: str, repo_name: str):
    if resp.status_code == 404:
        raise HTTPException(
            status_code=404,
            detail=f"GitHub repo {owner}/{repo_name} not found (or private without a valid token)",
        )
    if resp.status_code == 403:
        raise HTTPException(
            status_code=502,
            detail=f"GitHub API rate-limited or forbidden for {owner}/{repo_name}: {resp.text[:300]}",
        )
    if resp.status_code >= 400:
        raise HTTPException(
            status_code=502,
            detail=f"GitHub API error {resp.status_code} for {owner}/{repo_name}: {resp.text[:300]}",
        )


def _fetch_custom_prs(force: bool = False) -> list[dict]:
    """Fetches real PRs for the currently-configured repo from the GitHub
    REST API and refreshes CUSTOM_PR_CACHE. Never fabricated.

    Skips the network call (returns the cached list as-is) if it already
    fetched within PR_LIST_TTL_SECONDS, unless `force` is set — this is what
    keeps repeated page loads from exhausting GitHub's unauthenticated
    60-req/hour rate limit."""
    global _PR_LIST_FETCHED_AT
    if not force and CUSTOM_PR_CACHE and (time.time() - _PR_LIST_FETCHED_AT) < PR_LIST_TTL_SECONDS:
        return list(CUSTOM_PR_CACHE.values())

    owner, repo_name = ACTIVE_REPO["owner"], ACTIVE_REPO["repo"]
    url = f"https://api.github.com/repos/{owner}/{repo_name}/pulls"
    try:
        resp = requests.get(
            url, headers=_github_headers(), params={"state": "all", "per_page": 20}, timeout=15
        )
    except requests.RequestException as exc:
        raise HTTPException(status_code=502, detail=f"GitHub API unreachable: {exc}")
    _raise_for_github_status(resp, owner, repo_name)
    _PR_LIST_FETCHED_AT = time.time()

    prs = []
    for item in resp.json():
        pr = {
            "id": str(item["number"]),
            "number": item["number"],
            "title": item["title"],
            "author": (item.get("user") or {}).get("login", "unknown"),
            "branch": item["head"]["ref"],
            "base": item["base"]["ref"],
            "created_at": item["created_at"],
            "html_url": item.get("html_url"),
            "state": item.get("state"),
        }
        prs.append(pr)
        CUSTOM_PR_CACHE[pr["id"]] = pr
    return prs


def _get_pr(pr_id: str) -> dict:
    """Looks up a PR by id in whichever mode is currently active."""
    if ACTIVE_REPO["mode"] == "custom":
        if pr_id not in CUSTOM_PR_CACHE:
            _fetch_custom_prs()
        pr = CUSTOM_PR_CACHE.get(pr_id)
        if not pr:
            raise HTTPException(status_code=404, detail="PR not found")
        return pr
    pr = PR_REGISTRY.get(pr_id)
    if not pr:
        raise HTTPException(status_code=404, detail="PR not found")
    return pr


def _resolve_refs(repo: Repo, pr: dict) -> tuple[str, str]:
    """Returns (base_ref, head_ref) usable in git diff/show/checkout.

    Demo mode: unchanged — pr['base']/pr['branch'] are already normal local
    branches in the bundled demo-repo.

    Custom mode: the PR's branch is not necessarily fetched locally (and
    may not even exist locally for cross-fork PRs), so lazily fetch
    `refs/pull/{number}/head` into a local `pr-{number}` ref the first time
    it's touched, and make sure the base branch is available too.
    """
    if ACTIVE_REPO["mode"] != "custom":
        return pr["base"], pr["branch"]

    number = pr["number"]
    base_branch = pr["base"]
    head_ref = f"pr-{number}"

    try:
        repo.git.rev_parse("--verify", f"origin/{base_branch}")
    except GitCommandError:
        try:
            repo.remotes.origin.fetch(base_branch)
        except GitCommandError as exc:
            raise HTTPException(status_code=422, detail=f"could not fetch base branch '{base_branch}': {exc}")

    try:
        repo.git.rev_parse("--verify", head_ref)
    except GitCommandError:
        try:
            repo.git.fetch("origin", f"+pull/{number}/head:{head_ref}")
        except GitCommandError as exc:
            raise HTTPException(status_code=422, detail=f"could not fetch PR #{number} head: {exc}")

    return f"origin/{base_branch}", head_ref


@app.get("/health")
def health():
    ok = os.path.isdir(os.path.join(REPO_PATH, ".git"))
    return {"status": "ok" if ok else "degraded", "repo_path": REPO_PATH, "repo_found": ok}


# --- Runtime repo configuration --------------------------------------------

class RepoConfigureRequest(BaseModel):
    repo_url: str
    github_token: str | None = None


@app.post("/repo/configure")
def configure_repo(req: RepoConfigureRequest):
    """Points this running stack at a real GitHub repository: validates the
    URL, clones it (replacing whatever is currently in the shared repo
    volume), switches this service into "custom" mode, and best-effort
    triggers a rag-service re-index of the new content so the Assistant
    is grounded in the new repo on the very next query."""
    match = GITHUB_REPO_URL_RE.match(req.repo_url.strip())
    if not match:
        raise HTTPException(
            status_code=422,
            detail="repo_url must look like https://github.com/<owner>/<repo>",
        )
    owner, repo_name = match.group(1), match.group(2)

    headers = {"Accept": "application/vnd.github+json"}
    if req.github_token:
        headers["Authorization"] = f"Bearer {req.github_token}"
    try:
        meta_resp = requests.get(
            f"https://api.github.com/repos/{owner}/{repo_name}", headers=headers, timeout=15
        )
    except requests.RequestException as exc:
        raise HTTPException(status_code=502, detail=f"could not reach GitHub API: {exc}")
    _raise_for_github_status(meta_resp, owner, repo_name)
    default_branch = meta_resp.json().get("default_branch", "main")

    # Wipe the shared repo volume's current contents (demo seed or a
    # previously-configured repo) and clone fresh into it.
    if os.path.isdir(REPO_PATH):
        for entry in os.listdir(REPO_PATH):
            full = os.path.join(REPO_PATH, entry)
            try:
                if os.path.isdir(full) and not os.path.islink(full):
                    shutil.rmtree(full, ignore_errors=True)
                else:
                    os.remove(full)
            except OSError:
                pass
    else:
        os.makedirs(REPO_PATH, exist_ok=True)

    clone_url = f"https://github.com/{owner}/{repo_name}.git"
    try:
        # GitPython passes the URL as a real argument to the git subprocess
        # (no shell string interpolation), so this is safe against
        # shell-injection even though repo_url is user-supplied input.
        Repo.clone_from(clone_url, REPO_PATH)
    except GitCommandError as exc:
        raise HTTPException(status_code=422, detail=f"clone failed: {exc}")

    CUSTOM_PR_CACHE.clear()
    ACTIVE_REPO.update({
        "mode": "custom",
        "owner": owner,
        "repo": repo_name,
        "token": req.github_token,
        "default_branch": default_branch,
        "configured_at": datetime.now(timezone.utc).isoformat().replace("+00:00", "Z"),
    })

    # rag-service indexes whatever is currently checked out on disk (see
    # chunking.py:walk_repo) — it does not know about PRs or refs. Left on
    # the freshly-cloned default branch, that means every citation/evidence
    # chunk describes the *base* branch, not the code the open PR actually
    # changes, so RAG answers about "does X check Y" silently describe the
    # wrong version of the file. If there's an open PR, check out its head
    # ref before indexing so retrieval is grounded in the code under review.
    indexed_ref = default_branch
    try:
        prs = _fetch_custom_prs(force=True)
        open_pr = next((p for p in prs if p.get("state") == "open"), None)
        if open_pr:
            repo = _repo()
            _, head_ref = _resolve_refs(repo, open_pr)
            repo.git.checkout(head_ref)
            indexed_ref = f"PR #{open_pr['number']} ({open_pr['branch']})"
    except HTTPException:
        pass  # best-effort — fall back to indexing the default branch as-is

    reindex_result = None
    reindex_error = None
    try:
        rag_resp = requests.post(
            f"{RAG_SERVICE_URL}/index",
            json={"strategy": "structure", "repo_name": f"{owner}_{repo_name}"},
            timeout=180,
        )
        if rag_resp.status_code < 400:
            reindex_result = rag_resp.json()
            reindex_result["indexed_ref"] = indexed_ref
        else:
            reindex_error = f"rag-service returned {rag_resp.status_code}: {rag_resp.text[:300]}"
    except requests.RequestException as exc:
        reindex_error = f"rag-service unreachable: {exc}"

    return {
        "mode": "custom",
        "owner": owner,
        "repo": repo_name,
        "default_branch": default_branch,
        "configured_at": ACTIVE_REPO["configured_at"],
        "reindex": reindex_result,
        "reindex_error": reindex_error,
    }


@app.get("/repo/current")
def repo_current():
    if ACTIVE_REPO["mode"] == "demo":
        return {
            "mode": "demo",
            "owner": ACTIVE_REPO["owner"],
            "repo": ACTIVE_REPO["repo"],
            "default_branch": BASE_BRANCH,
            "configured_at": None,
        }
    return {
        "mode": ACTIVE_REPO["mode"],
        "owner": ACTIVE_REPO["owner"],
        "repo": ACTIVE_REPO["repo"],
        "default_branch": ACTIVE_REPO["default_branch"],
        "configured_at": ACTIVE_REPO["configured_at"],
    }


# --- PR reads ----------------------------------------------------------

@app.get("/prs")
def list_prs():
    if ACTIVE_REPO["mode"] == "custom":
        return {"prs": _fetch_custom_prs()}
    return {"prs": list(PR_REGISTRY.values())}


@app.get("/prs/{pr_id}")
def get_pr(pr_id: str):
    pr = _get_pr(pr_id)
    repo = _repo()
    base_ref, head_ref = _resolve_refs(repo, pr)
    try:
        diff_index = repo.git.diff(f"{base_ref}...{head_ref}", "--numstat")
    except GitCommandError as exc:
        raise HTTPException(status_code=422, detail=f"diff failed: {exc}")

    changed_files = []
    additions = 0
    deletions = 0
    for line in diff_index.splitlines():
        parts = line.split("\t")
        if len(parts) != 3:
            continue
        add, rem, path = parts
        add_n = int(add) if add.isdigit() else 0
        rem_n = int(rem) if rem.isdigit() else 0
        additions += add_n
        deletions += rem_n
        changed_files.append({"path": path, "additions": add_n, "deletions": rem_n})

    return {
        **pr,
        "changed_files": changed_files,
        "files_changed": len(changed_files),
        "additions": additions,
        "deletions": deletions,
    }


@app.get("/prs/{pr_id}/diff")
def get_pr_diff(pr_id: str):
    pr = _get_pr(pr_id)
    repo = _repo()
    base_ref, head_ref = _resolve_refs(repo, pr)
    try:
        diff_text = repo.git.diff(f"{base_ref}...{head_ref}")
    except GitCommandError as exc:
        raise HTTPException(status_code=422, detail=f"diff failed: {exc}")
    return {"pr_id": pr_id, "diff": diff_text}


@app.get("/prs/{pr_id}/file")
def get_pr_file(pr_id: str, path: str):
    """Return the full contents of a file as it exists on the PR branch."""
    pr = _get_pr(pr_id)
    repo = _repo()
    _, head_ref = _resolve_refs(repo, pr)
    try:
        content = repo.git.show(f"{head_ref}:{path}")
    except GitCommandError as exc:
        raise HTTPException(status_code=404, detail=f"file not found on branch: {exc}")
    return {"pr_id": pr_id, "path": path, "content": content}


@app.get("/tree")
def repo_tree():
    """Lists all tracked files at HEAD for the Code Workspace file browser."""
    repo = _repo()
    files = [item.path for item in repo.head.commit.tree.traverse() if item.type == "blob"]
    return {"branch": repo.active_branch.name, "files": sorted(files)}


@app.get("/file")
def repo_file(path: str, ref: str | None = None):
    repo = _repo()
    effective_ref = ref or ACTIVE_REPO.get("default_branch") or BASE_BRANCH
    try:
        content = repo.git.show(f"{effective_ref}:{path}")
    except GitCommandError as exc:
        raise HTTPException(status_code=404, detail=f"file not found: {exc}")
    return {"path": path, "ref": effective_ref, "content": content}


class CIRunRequest(BaseModel):
    pr_id: str
    test_paths: list[str] | None = None


@app.post("/ci/run")
def run_ci(req: CIRunRequest):
    """Runs pytest against the PR's worktree (its locally-fetched head ref
    in custom mode, its local branch in demo mode).

    This stands in for a live GitHub Actions run. It is a real subprocess
    execution against real code, not a fabricated result.
    """
    pr = _get_pr(req.pr_id)
    repo = _repo()
    _, head_ref = _resolve_refs(repo, pr)

    run_id = str(uuid.uuid4())[:8]
    started = time.time()

    current = repo.active_branch.name if not repo.head.is_detached else None
    try:
        repo.git.checkout(head_ref)
        cmd = ["python", "-m", "pytest", "-v", "--tb=short"]
        if req.test_paths:
            cmd += req.test_paths
        proc = subprocess.run(cmd, cwd=REPO_PATH, capture_output=True, text=True, timeout=120)
    finally:
        if current:
            repo.git.checkout(current)

    duration = round(time.time() - started, 2)
    return {
        "run_id": run_id,
        "pr_id": req.pr_id,
        "exit_code": proc.returncode,
        "passed": proc.returncode == 0,
        "duration_seconds": duration,
        "stdout": proc.stdout[-8000:],
        "stderr": proc.stderr[-4000:],
    }
