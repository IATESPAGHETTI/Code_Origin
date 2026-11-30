"""Bridge: merges ChangeGuard (PR risk analysis) with CodeOrigin (repo-history RAG).

Receives: HTTP from the Discord bot / dashboard / GitHub webhook.
Produces: one report per PR = ChangeGuard risk analysis + CodeOrigin history for each flagged file.
Calls: changeguard-gateway (:8000 in-network) and codeorigin-gateway (:8200).
Failure mode: a CodeOrigin failure degrades the report (history marked unavailable); a
ChangeGuard failure is a 502 naming the service.
"""
import asyncio
import json
import os
import sqlite3
import threading
import time
from concurrent.futures import ThreadPoolExecutor

import httpx
from fastapi import FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, StreamingResponse

CHANGEGUARD_URL = os.environ.get("CHANGEGUARD_URL", "http://changeguard-gateway:8000")
CODEORIGIN_URL = os.environ.get("CODEORIGIN_URL", "http://codeorigin-gateway:8200")
CODEORIGIN_REPO = os.environ.get("CODEORIGIN_REPO", "")
CODEORIGIN_API_KEY = os.environ.get("CODEORIGIN_API_KEY", "")
MAX_HISTORY_FILES = int(os.environ.get("MAX_HISTORY_FILES", "3"))
TIMEOUT = float(os.environ.get("BRIDGE_TIMEOUT", "300"))

DB_PATH = os.environ.get("BRIDGE_DB", "/data/bridge.db")
_db_lock = threading.Lock()


def db():
    os.makedirs(os.path.dirname(DB_PATH), exist_ok=True)
    c = sqlite3.connect(DB_PATH, check_same_thread=False)
    c.execute("CREATE TABLE IF NOT EXISTS events (id INTEGER PRIMARY KEY AUTOINCREMENT, ts REAL, kind TEXT, pr_id TEXT, actor TEXT, data TEXT)")
    c.execute("CREATE TABLE IF NOT EXISTS decisions (pr_id TEXT PRIMARY KEY, decision TEXT, actor TEXT, ts REAL)")
    return c


def log_event(kind: str, pr_id: str = "", actor: str = "system", data: dict | None = None):
    """Audit trail: every action (report, tests, ci, decision) is recorded with who/when."""
    with _db_lock:
        c = db()
        c.execute("INSERT INTO events (ts, kind, pr_id, actor, data) VALUES (?,?,?,?,?)",
                  (time.time(), kind, pr_id, actor, json.dumps(data or {})))
        c.commit()
        c.close()


app = FastAPI(title="bridge")
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"])


def call(service: str, method: str, url: str, **kw):
    try:
        r = httpx.request(method, url, timeout=TIMEOUT, **kw)
    except httpx.HTTPError as exc:
        raise HTTPException(502, f"{service} unreachable: {exc}")
    if r.status_code >= 400:
        raise HTTPException(r.status_code if r.status_code < 500 else 502, f"{service}: {r.text[:300]}")
    return r.json()


def co_headers():
    return {"x-api-key": CODEORIGIN_API_KEY} if CODEORIGIN_API_KEY else {}


def file_names(pr: dict) -> list[str]:
    out = []
    for f in pr.get("changed_files", []) or []:
        out.append(f if isinstance(f, str) else f.get("path") or f.get("file") or f.get("filename") or "")
    return [f for f in out if f]


def history_for(path: str, repo: str) -> dict:
    q = f"Why is {path} built the way it is? Which past commits, issues or PRs shaped it?"
    try:
        r = httpx.post(f"{CODEORIGIN_URL}/api/ask", headers=co_headers(), timeout=TIMEOUT,
                       json={"repo": repo, "question": q, "mode": "code_history"})
        r.raise_for_status()
        d = r.json()
        return {"file": path, "available": True, "answer": d.get("answer"), "citations": d.get("citations") or d.get("evidence") or []}
    except Exception as exc:  # degrade, never fail the whole report
        return {"file": path, "available": False, "error": str(exc)[:200]}


@app.get("/health")
def health():
    return {"status": "ok"}


@app.get("/health/all")
def health_all():
    out = {}
    for name, url in (("changeguard", f"{CHANGEGUARD_URL}/health"), ("codeorigin", f"{CODEORIGIN_URL}/health")):
        try:
            out[name] = httpx.get(url, timeout=5).status_code == 200
        except httpx.HTTPError:
            out[name] = False
    return {"status": "ok" if all(out.values()) else "degraded", "services": out}


@app.get("/prs")
def prs():
    return call("changeguard", "GET", f"{CHANGEGUARD_URL}/api/prs")


@app.post("/pr/{pr_id}/report")
def report(pr_id: str, repo: str = Query(default=""), history: bool = True):
    """Risk analysis (ChangeGuard) + per-file history (CodeOrigin) in one payload."""
    log_event("report_started", pr_id)
    analysis = call("changeguard", "POST", f"{CHANGEGUARD_URL}/api/analyze/{pr_id}")
    files = file_names(analysis.get("pr", {}))[:MAX_HISTORY_FILES]
    repo = repo or default_repo()
    if not history or not repo:
        hist, note = [], "history skipped" if not history else "no CodeOrigin repo configured (set CODEORIGIN_REPO or pass ?repo=)"
    else:
        with ThreadPoolExecutor(max_workers=max(1, len(files))) as ex:
            hist = list(ex.map(lambda f: history_for(f, repo), files))
        note = None
    log_event("report", pr_id, data={"risk": analysis.get("analysis", {}).get("risk")})
    out = {
        "pr_id": pr_id,
        "title": analysis.get("pr", {}).get("title"),
        "risk": analysis.get("analysis", {}).get("risk"),
        "analysis": analysis.get("analysis"),
        "explanation": analysis.get("ai_explanation"),
        "evidence": analysis.get("evidence", []),
        "history": hist,
        "history_note": note,
        "trace_id": analysis.get("trace_id"),
        "generated_at": time.time(),
    }
    with _db_lock:
        c = db()
        c.execute("CREATE TABLE IF NOT EXISTS reports (pr_id TEXT PRIMARY KEY, payload TEXT, ts REAL)")
        c.execute("INSERT OR REPLACE INTO reports VALUES (?,?,?)", (pr_id, json.dumps(out), time.time()))
        c.commit()
        c.close()
    return out


@app.get("/pr/{pr_id}/report/latest")
def report_latest(pr_id: str):
    """Last generated report, so the dashboard doesn't re-run a 3-minute analysis just to display one."""
    c = db()
    c.execute("CREATE TABLE IF NOT EXISTS reports (pr_id TEXT PRIMARY KEY, payload TEXT, ts REAL)")
    row = c.execute("SELECT payload FROM reports WHERE pr_id=?", (pr_id,)).fetchone()
    c.close()
    if not row:
        raise HTTPException(404, "no report yet")
    return json.loads(row[0])


@app.get("/repos")
def repos():
    """Repos CodeOrigin has indexed + the repo ChangeGuard currently points at + the one picked in Discord/web."""
    try:
        co = [{"id": x["id"], "status": x.get("status")} for x in call("codeorigin", "GET", f"{CODEORIGIN_URL}/api/repos", headers=co_headers()).get("repos", [])]
    except HTTPException:
        co = []
    try:
        cg = call("changeguard", "GET", f"{CHANGEGUARD_URL}/api/repo/current")
    except HTTPException:
        cg = None
    return {"codeorigin": co, "changeguard": cg, "active": _get_state("active_repo")}


@app.post("/pr/{pr_id}/tests")
def tests(pr_id: str):
    log_event("tests", pr_id)
    return call("changeguard", "POST", f"{CHANGEGUARD_URL}/api/generate-tests/{pr_id}")


@app.post("/pr/{pr_id}/ci")
def ci(pr_id: str):
    log_event("ci", pr_id)
    return call("changeguard", "POST", f"{CHANGEGUARD_URL}/api/run-ci/{pr_id}")


@app.post("/why")
def why(body: dict):
    repo = body.get("repo") or default_repo()
    if not body.get("question"):
        raise HTTPException(422, "need a question")
    if not repo:
        raise HTTPException(422, "no repo indexed in CodeOrigin yet: paste a GitHub repo in #prs first")
    log_event("question", "", body.get("actor", "unknown"), {"q": body["question"][:200], "repo": repo})
    out = call("codeorigin", "POST", f"{CODEORIGIN_URL}/api/ask", headers=co_headers(),
               json={"repo": repo, "question": body["question"], "mode": body.get("mode", "code_history")})
    out["repo_used"] = repo
    return out


def default_repo() -> str:
    """Which CodeOrigin repo to ask about: the one picked in Discord, else the env default,
    else the first repo CodeOrigin has finished indexing."""
    active = (_get_state("active_repo") or {}).get("repo")
    if active:
        return active.replace("/", "__", 1).lower()
    if CODEORIGIN_REPO:
        return CODEORIGIN_REPO
    try:
        r = httpx.get(f"{CODEORIGIN_URL}/api/repos", headers=co_headers(), timeout=10)
        ready = [x["id"] for x in r.json().get("repos", []) if x.get("status") == "ready"]
        return ready[0] if ready else ""
    except Exception:
        return ""


@app.post("/pr/{pr_id}/decision")
def decide(pr_id: str, body: dict):
    """Record a lead's Approve / Request-changes. Role checks happen in the bot, not here."""
    decision, actor = body.get("decision"), body.get("actor", "unknown")
    if decision not in ("approved", "changes_requested"):
        raise HTTPException(422, "decision must be approved or changes_requested")
    with _db_lock:
        c = db()
        c.execute("INSERT OR REPLACE INTO decisions VALUES (?,?,?,?)", (pr_id, decision, actor, time.time()))
        c.commit()
        c.close()
    log_event("decision", pr_id, actor, {"decision": decision})
    return {"pr_id": pr_id, "decision": decision, "actor": actor}


@app.get("/decisions")
def decisions():
    c = db()
    rows = c.execute("SELECT pr_id, decision, actor, ts FROM decisions ORDER BY ts DESC").fetchall()
    c.close()
    return [{"pr_id": r[0], "decision": r[1], "actor": r[2], "ts": r[3]} for r in rows]


@app.get("/events")
def events(limit: int = 50, after: int = 0):
    c = db()
    rows = c.execute("SELECT id, ts, kind, pr_id, actor, data FROM events WHERE id > ? ORDER BY id DESC LIMIT ?", (after, limit)).fetchall()
    c.close()
    return [{"id": r[0], "ts": r[1], "kind": r[2], "pr_id": r[3], "actor": r[4], "data": json.loads(r[5])} for r in rows]


def _rows_to_events(rows):
    return [{"id": r[0], "ts": r[1], "kind": r[2], "pr_id": r[3], "actor": r[4], "data": json.loads(r[5])} for r in rows]


@app.get("/events/stream")
async def events_stream(after: int = 0):
    """Server-Sent Events: every new row in the audit log is pushed to the dashboard as it happens."""
    async def gen():
        last = after
        idle = 0
        while True:
            c = db()
            rows = c.execute("SELECT id, ts, kind, pr_id, actor, data FROM events WHERE id > ? ORDER BY id", (last,)).fetchall()
            c.close()
            for ev in _rows_to_events(rows):
                last = ev["id"]
                yield f"id: {last}\ndata: {json.dumps(ev)}\n\n"
            idle = 0 if rows else idle + 1
            if idle and idle % 15 == 0:
                yield ": keepalive\n\n"
            await asyncio.sleep(1)
    return StreamingResponse(gen(), media_type="text/event-stream",
                             headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"})


@app.get("/dashboard/state")
def dashboard_state():
    """Snapshot for first paint: PRs merged with latest risk + decision, service health, last event id."""
    try:
        prs_ = call("changeguard", "GET", f"{CHANGEGUARD_URL}/api/prs").get("prs", [])
    except HTTPException:
        prs_ = []
    c = db()
    risk = {r[0]: r[1] for r in c.execute("SELECT pr_id, data FROM events WHERE kind='report' ORDER BY id")}
    dec = {r[0]: {"decision": r[1], "actor": r[2]} for r in c.execute("SELECT pr_id, decision, actor FROM decisions")}
    last = c.execute("SELECT COALESCE(MAX(id),0) FROM events").fetchone()[0]
    c.close()
    return {
        "services": health_all()["services"],
        "last_event_id": last,
        "prs": [{**p, "risk": json.loads(risk[str(p["id"])]).get("risk") if str(p["id"]) in risk else None,
                 **dec.get(str(p["id"]), {})} for p in prs_],
    }


@app.get("/")
def dashboard():
    return FileResponse(os.path.join(os.path.dirname(__file__), "static", "index.html"))


GITHUB_TOKEN = os.environ.get("GITHUB_TOKEN", "")
_activity_cache: dict[str, tuple[float, dict]] = {}


def _gh(path: str):
    headers = {"Accept": "application/vnd.github+json", "User-Agent": "pr-control-room"}
    if GITHUB_TOKEN:
        headers["Authorization"] = f"Bearer {GITHUB_TOKEN}"
    r = httpx.get(f"https://api.github.com{path}", headers=headers, timeout=15)
    if r.status_code == 403 and "rate limit" in r.text.lower():
        raise HTTPException(429, "GitHub rate limit hit (set GITHUB_TOKEN for a higher limit)")
    if r.status_code >= 400:
        raise HTTPException(502, f"github {r.status_code}: {r.text[:150]}")
    return r.json()


@app.get("/repo/activity")
def repo_activity(repo: str = Query(..., description="owner/name or owner__name")):
    """Latest commits + open PRs for a GitHub repo, cached 30s so many open pages don't burn the API limit."""
    full = repo.replace("__", "/", 1) if "/" not in repo else repo
    if full.count("/") != 1:
        raise HTTPException(422, "repo must look like owner/name")
    hit = _activity_cache.get(full)
    if hit and time.time() - hit[0] < 30:
        return hit[1]
    commits = [{
        "sha": c["sha"][:7], "message": c["commit"]["message"].split("\n")[0][:120],
        "author": (c.get("author") or {}).get("login") or c["commit"]["author"]["name"],
        "date": c["commit"]["author"]["date"], "url": c["html_url"],
    } for c in _gh(f"/repos/{full}/commits?per_page=6")]
    pulls = [{
        "number": p["number"], "title": p["title"], "author": p["user"]["login"],
        "updated": p["updated_at"], "url": p["html_url"], "draft": p.get("draft", False),
    } for p in _gh(f"/repos/{full}/pulls?state=open&per_page=6&sort=updated&direction=desc")]
    out = {"repo": full, "commits": commits, "pulls": pulls, "fetched": time.time()}
    _activity_cache[full] = (time.time(), out)
    return out


# ------------------------------------------------------------------ active repo
import re as _re

_REPO_RE = _re.compile(r"^(?:https?://github\.com/)?([\w.-]+)/([\w.-]+?)(?:\.git)?/?$")


def _set_state(key: str, value: dict):
    with _db_lock:
        c = db()
        c.execute("CREATE TABLE IF NOT EXISTS state (k TEXT PRIMARY KEY, v TEXT)")
        c.execute("INSERT OR REPLACE INTO state VALUES (?,?)", (key, json.dumps(value)))
        c.commit()
        c.close()


def _get_state(key: str):
    c = db()
    c.execute("CREATE TABLE IF NOT EXISTS state (k TEXT PRIMARY KEY, v TEXT)")
    row = c.execute("SELECT v FROM state WHERE k=?", (key,)).fetchone()
    c.close()
    return json.loads(row[0]) if row else None


def codeorigin_select(full: str, repo_id: str) -> dict:
    """Index the repository only if it needs it. Adding an existing one again rebuilds its whole index from nothing, which
    takes minutes and leaves history questions empty meanwhile; new commits are picked up with Sync on the Repositories page."""
    try:
        listed = call("codeorigin", "GET", f"{CODEORIGIN_URL}/api/repos", headers=co_headers())
        found = next((r for r in listed.get("repos", []) if r.get("id") == repo_id), None)
    except HTTPException:
        found = None
    status = (found or {}).get("status")
    if status in ("ready", "queued", "ingesting"):
        return {"repo_id": repo_id, "status": status, "reused": True}
    return call("codeorigin", "POST", f"{CODEORIGIN_URL}/api/repos", headers=co_headers(), json={"source": full})


@app.post("/repo/select")
def repo_select(body: dict):
    """Make one GitHub repo the active repo everywhere: ChangeGuard clones it for PR analysis,
    CodeOrigin starts ingesting its history. Accepts a github.com URL or owner/name."""
    m = _REPO_RE.match((body.get("repo") or "").strip())
    if not m:
        raise HTTPException(422, "send a GitHub URL or owner/name")
    owner, name = m.group(1), m.group(2)
    full, actor = f"{owner}/{name}", body.get("actor", "unknown")
    log_event("repo_selecting", "", actor, {"repo": full})
    result = {"repo": full, "codeorigin_id": f"{owner}__{name}".lower(), "changeguard": None, "codeorigin": None, "errors": []}
    try:
        result["changeguard"] = call("changeguard", "POST", f"{CHANGEGUARD_URL}/api/repo/configure",
                                     json={"repo_url": f"https://github.com/{full}", "github_token": GITHUB_TOKEN or None})
    except HTTPException as exc:
        result["errors"].append(f"changeguard: {exc.detail}")
    try:
        result["codeorigin"] = codeorigin_select(full, result["codeorigin_id"])
    except HTTPException as exc:
        result["errors"].append(f"codeorigin: {exc.detail}")
    if len(result["errors"]) < 2:
        _set_state("active_repo", {"repo": full, "actor": actor, "ts": time.time()})
    log_event("repo_selected", "", actor, {"repo": full, "errors": result["errors"]})
    return result


@app.get("/repo/active")
def repo_active():
    return _get_state("active_repo") or {"repo": None}
