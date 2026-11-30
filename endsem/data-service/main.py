"""Data / Knowledge Service

Why it exists: keeps persistence separate from retrieval logic (that's
rag-service's job) and separate from orchestration. Every other service
that needs to read or write durable state (analysis runs, generated
tests, trace events, RAG query logs) goes through here instead of
touching a database directly.

Receives: writes from the Orchestrator (analysis results, trace steps)
and Test Generation Service (generated tests); reads from the Frontend
(via API Gateway) for dashboard/history views.
Produces: stored rows + query results over SQLite.
Called by: Orchestrator, API Gateway.
Calls: nothing else (leaf service).
Failure mode: DB file locked/corrupt -> 500 with detail; unknown ids ->
404. All writes are idempotent-safe via explicit ids from the caller.
"""
import os
import sqlite3
import time
import json
from contextlib import contextmanager

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

DB_PATH = os.environ.get("DATA_DB_PATH", "/data/changeguard.db")
os.makedirs(os.path.dirname(DB_PATH), exist_ok=True)

# Spec section 28: retrieved-chunk text, full LLM context, and model output
# are fine to store (no secrets), but must not grow unbounded — this is a
# student demo environment, not a production log store. Applied to every
# payload written here, regardless of which service wrote it.
MAX_STRING_LEN = 50_000


def _cap_strings(value):
    if isinstance(value, str):
        if len(value) > MAX_STRING_LEN:
            return value[:MAX_STRING_LEN] + f"\n...[truncated, {len(value) - MAX_STRING_LEN} more chars]"
        return value
    if isinstance(value, dict):
        return {k: _cap_strings(v) for k, v in value.items()}
    if isinstance(value, list):
        return [_cap_strings(v) for v in value]
    return value

app = FastAPI(title="data-service")
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"])


@contextmanager
def db():
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    try:
        yield conn
        conn.commit()
    finally:
        conn.close()


def init_db():
    with db() as conn:
        conn.execute("""CREATE TABLE IF NOT EXISTS analyses (
            id TEXT PRIMARY KEY, pr_id TEXT, risk TEXT, created_at REAL, payload TEXT
        )""")
        conn.execute("""CREATE TABLE IF NOT EXISTS trace_events (
            id TEXT PRIMARY KEY, trace_id TEXT, service TEXT, status TEXT,
            started_at REAL, duration_ms REAL, metadata TEXT
        )""")
        conn.execute("""CREATE TABLE IF NOT EXISTS generated_tests (
            id TEXT PRIMARY KEY, pr_id TEXT, file_path TEXT, code TEXT,
            covers TEXT, compiles INTEGER, model_used TEXT, created_at REAL
        )""")
        conn.execute("""CREATE TABLE IF NOT EXISTS rag_queries (
            id TEXT PRIMARY KEY, query TEXT, top_k INTEGER, results TEXT, created_at REAL
        )""")
        conn.execute("""CREATE TABLE IF NOT EXISTS incidents (
            id TEXT PRIMARY KEY, title TEXT, related_files TEXT, created_at REAL
        )""")


init_db()


class AnalysisRecord(BaseModel):
    id: str
    pr_id: str
    risk: str
    payload: dict


@app.get("/health")
def health():
    return {"status": "ok", "db_path": DB_PATH}


@app.post("/analyses")
def save_analysis(rec: AnalysisRecord):
    with db() as conn:
        conn.execute(
            "INSERT OR REPLACE INTO analyses (id, pr_id, risk, created_at, payload) VALUES (?,?,?,?,?)",
            (rec.id, rec.pr_id, rec.risk, time.time(), json.dumps(_cap_strings(rec.payload))),
        )
    return {"saved": True, "id": rec.id}


@app.get("/analyses")
def list_analyses():
    with db() as conn:
        rows = conn.execute("SELECT * FROM analyses ORDER BY created_at DESC").fetchall()
    return {"analyses": [dict(r, payload=json.loads(r["payload"])) for r in rows]}


@app.get("/analyses/{pr_id}/latest")
def latest_analysis(pr_id: str):
    with db() as conn:
        row = conn.execute(
            "SELECT * FROM analyses WHERE pr_id=? ORDER BY created_at DESC LIMIT 1", (pr_id,)
        ).fetchone()
    if not row:
        raise HTTPException(status_code=404, detail="no analysis for this PR yet")
    return dict(row, payload=json.loads(row["payload"]))


class TraceEvent(BaseModel):
    id: str
    trace_id: str
    service: str
    status: str
    duration_ms: float = 0
    metadata: dict = {}


@app.post("/trace-events")
def save_trace_event(ev: TraceEvent):
    with db() as conn:
        conn.execute(
            "INSERT OR REPLACE INTO trace_events (id, trace_id, service, status, started_at, duration_ms, metadata) VALUES (?,?,?,?,?,?,?)",
            (ev.id, ev.trace_id, ev.service, ev.status, time.time(), ev.duration_ms, json.dumps(_cap_strings(ev.metadata))),
        )
    return {"saved": True}


@app.get("/trace-events/{trace_id}")
def get_trace(trace_id: str):
    with db() as conn:
        rows = conn.execute(
            "SELECT * FROM trace_events WHERE trace_id=? ORDER BY started_at ASC", (trace_id,)
        ).fetchall()
    return {"trace_id": trace_id, "events": [dict(r, metadata=json.loads(r["metadata"])) for r in rows]}


@app.get("/trace-events")
def recent_traces(limit: int = 20):
    with db() as conn:
        rows = conn.execute(
            "SELECT trace_id, MAX(started_at) as last_seen, COUNT(*) as steps FROM trace_events GROUP BY trace_id ORDER BY last_seen DESC LIMIT ?",
            (limit,),
        ).fetchall()
    return {"traces": [dict(r) for r in rows]}


class GeneratedTest(BaseModel):
    model_config = {"protected_namespaces": ()}

    id: str
    pr_id: str
    file_path: str
    code: str
    covers: list[str] = []
    compiles: bool = False
    model_used: str | None = None


@app.post("/generated-tests")
def save_generated_test(t: GeneratedTest):
    with db() as conn:
        conn.execute(
            "INSERT OR REPLACE INTO generated_tests (id, pr_id, file_path, code, covers, compiles, model_used, created_at) VALUES (?,?,?,?,?,?,?,?)",
            (t.id, t.pr_id, t.file_path, t.code, json.dumps(t.covers), int(t.compiles), t.model_used, time.time()),
        )
    return {"saved": True, "id": t.id}


@app.get("/generated-tests/{pr_id}")
def get_generated_tests(pr_id: str):
    with db() as conn:
        rows = conn.execute(
            "SELECT * FROM generated_tests WHERE pr_id=? ORDER BY created_at DESC", (pr_id,)
        ).fetchall()
    return {"tests": [dict(r, covers=json.loads(r["covers"]), compiles=bool(r["compiles"])) for r in rows]}


class RagQueryLog(BaseModel):
    id: str
    query: str
    top_k: int
    results: list


@app.post("/rag-queries")
def log_rag_query(q: RagQueryLog):
    with db() as conn:
        conn.execute(
            "INSERT OR REPLACE INTO rag_queries (id, query, top_k, results, created_at) VALUES (?,?,?,?,?)",
            (q.id, q.query, q.top_k, json.dumps(_cap_strings(q.results)), time.time()),
        )
    return {"saved": True}


@app.get("/rag-queries")
def list_rag_queries(limit: int = 20):
    with db() as conn:
        rows = conn.execute(
            "SELECT * FROM rag_queries ORDER BY created_at DESC LIMIT ?", (limit,)
        ).fetchall()
    return {"queries": [dict(r, results=json.loads(r["results"])) for r in rows]}


@app.get("/stats")
def stats():
    with db() as conn:
        n_analyses = conn.execute("SELECT COUNT(*) c FROM analyses").fetchone()["c"]
        n_high_risk = conn.execute("SELECT COUNT(*) c FROM analyses WHERE risk IN ('HIGH','CRITICAL')").fetchone()["c"]
        n_tests = conn.execute("SELECT COUNT(*) c FROM generated_tests").fetchone()["c"]
        n_queries = conn.execute("SELECT COUNT(*) c FROM rag_queries").fetchone()["c"]
    return {
        "analyses": n_analyses,
        "high_risk": n_high_risk,
        "generated_tests": n_tests,
        "rag_queries": n_queries,
    }
