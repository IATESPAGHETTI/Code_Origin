"""RAG / Retrieval Service

Why it exists: owns query processing, chunking-strategy selection,
retrieval ranking, and context assembly. It does NOT talk to ChromaDB or
run the embedding model itself — that is embedding-service's job. This
keeps "how do we search" (here) separate from "how do we embed/store"
(embedding-service).

Receives: index requests (repo path + chunking strategy) and retrieval
queries (question + top_k + content-type filter) from the Orchestrator
or API Gateway.
Produces: ranked chunks with source metadata (file path, line range,
chunk id, relevance score) — never bare vectors.
Called by: Orchestrator (PR analysis + developer assistant queries),
API Gateway (Code RAG UI queries).
Calls: embedding-service (/upsert at index time, /query at retrieval
time).
Failure mode: embedding-service unreachable -> 502 with detail, and the
caller sees an explicit failure rather than an empty "no results".
"""
import os
import re
import time
import uuid

import httpx
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

import chunking
from ground_truth import GROUND_TRUTH

EMBEDDING_SERVICE_URL = os.environ.get("EMBEDDING_SERVICE_URL", "http://embedding-service:8004")
DEMO_REPO_PATH = os.environ.get("DEMO_REPO_PATH", "/repo")
REPO_NAME = os.environ.get("REPO_NAME", "changeguard-demo")
DEFAULT_STRATEGY = os.environ.get("CHUNKING_STRATEGY", "structure")

# Which repo the ChromaDB collection namespace currently reflects. Starts
# as REPO_NAME (the built-in demo repo) and is updated whenever /index is
# called with an explicit repo_name — which git-service does automatically
# right after cloning a newly-configured repo (see /repo/configure there).
# This keeps a repo switch from silently mixing old and new repo chunks
# into the same collection: each distinct repo gets its own collection
# name, and /retrieve always searches whichever collection is "active".
_active_repo = {"name": REPO_NAME}

# Real, current chunking parameters — surfaced in /retrieve so the UI never
# has to hardcode "800 chars / 150 overlap" separately from the code that
# actually does the splitting (see chunking.py).
CHUNKING_CONFIG = {
    "fixed": {
        "method": "fixed-size character windows",
        "chunk_size_chars": chunking.FIXED_CHUNK_SIZE,
        "overlap_chars": chunking.FIXED_CHUNK_OVERLAP,
    },
    "structure": {
        "method": "AST-aware (Python function/class boundaries), heading-aware (Markdown sections)",
        "chunk_size_chars": None,
        "overlap_chars": None,
    },
}

app = FastAPI(title="rag-service")
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"])


def collection_name(strategy: str) -> str:
    return f"{_active_repo['name']}_{strategy}"


@app.get("/repo/active")
def active_repo():
    """Which repo's collection namespace /retrieve currently searches —
    mostly useful for verifying a repo switch actually took effect."""
    return {"repo_name": _active_repo["name"]}


@app.get("/health")
def health():
    try:
        r = httpx.get(f"{EMBEDDING_SERVICE_URL}/health", timeout=5)
        embed_ok = r.status_code == 200
    except Exception:
        embed_ok = False
    return {"status": "ok" if embed_ok else "degraded", "embedding_service_reachable": embed_ok}


class IndexRequest(BaseModel):
    strategy: str = DEFAULT_STRATEGY
    language: str = "python"
    # Optional: e.g. "owner_repo" for a custom-configured repo (see
    # git-service's /repo/configure, which passes this automatically after
    # cloning). Falls back to REPO_NAME (the built-in demo repo) when
    # omitted, so existing callers are unaffected.
    repo_name: str | None = None


@app.post("/index")
def index_repo(req: IndexRequest):
    if req.strategy not in ("fixed", "structure"):
        raise HTTPException(status_code=422, detail="strategy must be 'fixed' or 'structure'")

    if req.repo_name:
        _active_repo["name"] = re.sub(r"[^a-zA-Z0-9_-]", "_", req.repo_name)
    repo_name = _active_repo["name"]

    all_ids, all_texts, all_metas = [], [], []
    files_seen = 0
    for rel_path, text in chunking.walk_repo(DEMO_REPO_PATH):
        files_seen += 1
        content_type = chunking.content_type_for(rel_path)
        for c in chunking.chunk_file(rel_path, text, req.strategy):
            all_ids.append(c["chunk_id"])
            all_texts.append(c["text"])
            all_metas.append({
                "repository": repo_name,
                "type": content_type,
                "language": req.language if rel_path.endswith(".py") else "markdown",
                "file": rel_path,
                "line_range": c["line_range"] or "",
            })

    if not all_ids:
        raise HTTPException(status_code=422, detail=f"no indexable files found under {DEMO_REPO_PATH}")

    # Drop whatever this collection currently holds before writing the
    # fresh chunk set. upsert() only overwrites ids that reappear — a repo
    # re-index after the underlying ref/branch changed (e.g. git-service
    # switching which PR's head is checked out, see its /repo/configure)
    # produces different AST-derived chunk ids for the same file, so the
    # old chunks would otherwise never get removed and would keep showing
    # up in /retrieve alongside the new, correct ones indefinitely.
    try:
        httpx.delete(f"{EMBEDDING_SERVICE_URL}/collections/{collection_name(req.strategy)}", timeout=30)
    except httpx.HTTPError as exc:
        raise HTTPException(status_code=502, detail=f"embedding-service collection reset failed: {exc}")

    try:
        r = httpx.post(
            f"{EMBEDDING_SERVICE_URL}/upsert",
            json={"collection": collection_name(req.strategy), "ids": all_ids, "texts": all_texts, "metadatas": all_metas},
            timeout=120,
        )
        r.raise_for_status()
    except httpx.HTTPError as exc:
        raise HTTPException(status_code=502, detail=f"embedding-service upsert failed: {exc}")

    return {
        "indexed_files": files_seen,
        "indexed_chunks": len(all_ids),
        "strategy": req.strategy,
        "collection": collection_name(req.strategy),
    }


class RetrieveRequest(BaseModel):
    query: str
    top_k: int = 5
    content_type: str | None = None
    strategy: str = DEFAULT_STRATEGY


@app.post("/retrieve")
def retrieve(req: RetrieveRequest):
    where = {"type": req.content_type} if req.content_type else None
    start = time.time()
    try:
        r = httpx.post(
            f"{EMBEDDING_SERVICE_URL}/query",
            json={"collection": collection_name(req.strategy), "query": req.query, "top_k": req.top_k, "where": where},
            timeout=30,
        )
        r.raise_for_status()
    except httpx.HTTPError as exc:
        raise HTTPException(status_code=502, detail=f"embedding-service query failed: {exc}")
    total_elapsed = time.time() - start

    data = r.json()
    matches = data.get("matches", [])
    results = [{
        "rank": i + 1,
        "chunk_id": m["chunk_id"],
        "file": m["metadata"].get("file"),
        "line_range": m["metadata"].get("line_range") or None,
        "type": m["metadata"].get("type"),
        "relevance_score": m["relevance_score"],
        "distance": m.get("distance"),
        "text": m["text"],
    } for i, m in enumerate(matches)]

    return {
        "query": req.query,
        "strategy": req.strategy,
        "collection": collection_name(req.strategy),
        "top_k": req.top_k,
        "metadata_filter": where,
        "chunking_config": CHUNKING_CONFIG.get(req.strategy),
        "results": results,
        "result_count": len(results),
        "collection_size": data.get("collection_size", 0),
        "embedding_model": data.get("embedding_model"),
        "query_embedding_dims": data.get("query_embedding_dims"),
        "query_embed_seconds": data.get("query_embed_seconds"),
        "vector_search_seconds": round(total_elapsed - (data.get("query_embed_seconds") or 0), 4),
        "total_retrieval_seconds": round(total_elapsed, 4),
    }


# ---------------------------------------------------------------------------
# Evaluation endpoints (spec sections 13-14): run the actual ground-truth
# question set against both chunking strategies (and, within each, plain
# vector similarity vs. metadata-filtered retrieval) and report real numbers.
# ---------------------------------------------------------------------------

def _precision_at_k(results, expected_files, k):
    top = results[:k]
    hit_files = {r["file"] for r in top}
    hits = len(hit_files & set(expected_files))
    return hits / max(len(expected_files), 1)


@app.post("/evaluate/chunking")
def evaluate_chunking(top_k: int = 5):
    report = []
    for strategy in ("fixed", "structure"):
        index_repo(IndexRequest(strategy=strategy))
        per_question = []
        latencies = []
        context_sizes = []
        precisions = []
        for gt in GROUND_TRUTH:
            start = time.time()
            resp = retrieve(RetrieveRequest(query=gt["question"], top_k=top_k, strategy=strategy))
            latency = time.time() - start
            latencies.append(latency)
            avg_ctx = sum(len(r["text"]) for r in resp["results"]) / max(len(resp["results"]), 1)
            context_sizes.append(avg_ctx)
            p = _precision_at_k(resp["results"], gt["expected_files"], top_k)
            precisions.append(p)
            per_question.append({"question": gt["question"], "precision_at_k": round(p, 2), "latency_seconds": round(latency, 3)})

        report.append({
            "strategy": strategy,
            "precision_at_k": round(sum(precisions) / len(precisions), 3),
            "avg_context_size_chars": round(sum(context_sizes) / len(context_sizes)),
            "avg_latency_seconds": round(sum(latencies) / len(latencies), 3),
            "per_question": per_question,
        })
    return {"top_k": top_k, "results": report}


@app.post("/evaluate/retrieval")
def evaluate_retrieval(top_k: int = 5):
    """Compares plain vector similarity vs. metadata-filtered retrieval
    (restricting to source_code) using the structure-aware chunking
    index, since that is the default index used at query time."""
    index_repo(IndexRequest(strategy=DEFAULT_STRATEGY))
    methods = {
        "vector_similarity": None,
        "metadata_filtered_source_code": "source_code",
    }
    report = []
    for name, content_type in methods.items():
        precisions, latencies = [], []
        for gt in GROUND_TRUTH:
            start = time.time()
            resp = retrieve(RetrieveRequest(query=gt["question"], top_k=top_k, content_type=content_type, strategy=DEFAULT_STRATEGY))
            latencies.append(time.time() - start)
            precisions.append(_precision_at_k(resp["results"], gt["expected_files"], top_k))
        report.append({
            "method": name,
            "precision_at_k": round(sum(precisions) / len(precisions), 3),
            "avg_latency_seconds": round(sum(latencies) / len(latencies), 3),
        })
    return {"top_k": top_k, "results": report}


@app.get("/ground-truth")
def get_ground_truth():
    return {"questions": GROUND_TRUTH}
