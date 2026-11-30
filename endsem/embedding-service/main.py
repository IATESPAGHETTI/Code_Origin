"""Embedding Service

Why it exists: kept as its own component (per spec) even though it runs
in-process with the app, so embedding generation and vector-DB I/O have
one clear owner. rag-service never talks to ChromaDB directly — it asks
this service to embed+store or embed+query.

Receives: text chunks to index (from rag-service, at indexing time) or a
single query string to embed and search (from rag-service, at query
time).
Produces: embedding vectors, and (for /query) ranked ChromaDB matches
with metadata (file, chunk_id, line_range, distance).
Called by: rag-service.
Calls: SentenceTransformer (local model, CPU) for embeddings; ChromaDB
over HTTP for storage/search.
Failure mode: ChromaDB unreachable -> health reports chromadb_reachable
false and /query returns 503 rather than a silent empty result.
"""
import os
import time

import chromadb
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from sentence_transformers import SentenceTransformer

CHROMA_HOST = os.environ.get("CHROMA_HOST", "chromadb")
CHROMA_PORT = int(os.environ.get("CHROMA_PORT", "8000"))
EMBEDDING_MODEL = os.environ.get("EMBEDDING_MODEL", "all-MiniLM-L6-v2")

app = FastAPI(title="embedding-service")
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"])

_model = None
_chroma_client = None


def get_model():
    global _model
    if _model is None:
        _model = SentenceTransformer(EMBEDDING_MODEL)
    return _model


def get_chroma():
    global _chroma_client
    if _chroma_client is None:
        _chroma_client = chromadb.HttpClient(host=CHROMA_HOST, port=CHROMA_PORT)
    return _chroma_client


def get_collection(name: str):
    return get_chroma().get_or_create_collection(name=name)


@app.get("/health")
def health():
    try:
        get_chroma().heartbeat()
        chroma_ok = True
    except Exception:
        chroma_ok = False
    return {"status": "ok" if chroma_ok else "degraded", "chromadb_reachable": chroma_ok, "embedding_model": EMBEDDING_MODEL}


class EmbedRequest(BaseModel):
    texts: list[str]


@app.post("/embed")
def embed(req: EmbedRequest):
    model = get_model()
    start = time.time()
    vectors = model.encode(req.texts, normalize_embeddings=True).tolist()
    return {
        "embeddings": vectors,
        "dims": len(vectors[0]) if vectors else 0,
        "elapsed_seconds": round(time.time() - start, 4),
    }


class UpsertRequest(BaseModel):
    collection: str
    ids: list[str]
    texts: list[str]
    metadatas: list[dict]


@app.post("/upsert")
def upsert(req: UpsertRequest):
    model = get_model()
    vectors = model.encode(req.texts, normalize_embeddings=True).tolist()
    collection = get_collection(req.collection)
    collection.upsert(ids=req.ids, embeddings=vectors, documents=req.texts, metadatas=req.metadatas)
    return {"indexed": len(req.ids), "dims": len(vectors[0]) if vectors else 0, "collection": req.collection}


@app.delete("/collections/{name}")
def delete_collection(name: str):
    """Drops a collection entirely so a re-index is a real replace, not an
    accumulate. `upsert` only overwrites ids that reappear — a chunk whose
    boundaries or id changed (e.g. a file changed enough that AST-derived
    line ranges/chunk ids shifted, or the repo's ref changed) otherwise
    stays behind forever, silently mixing stale content into every future
    /query result alongside the fresh chunks. Called by rag-service's
    /index right before every full re-index."""
    try:
        get_chroma().delete_collection(name=name)
    except Exception:
        pass  # collection may not exist yet — that's fine, nothing to drop
    return {"deleted": name}


class QueryRequest(BaseModel):
    collection: str
    query: str
    top_k: int = 5
    where: dict | None = None


@app.post("/query")
def query(req: QueryRequest):
    try:
        get_chroma().heartbeat()
    except Exception as exc:
        raise HTTPException(status_code=503, detail=f"chromadb unreachable: {exc}")

    model = get_model()
    start = time.time()
    query_vector = model.encode([req.query], normalize_embeddings=True).tolist()[0]
    embed_elapsed = time.time() - start

    collection = get_collection(req.collection)
    count = collection.count()
    if count == 0:
        return {
            "matches": [],
            "query_embed_seconds": round(embed_elapsed, 4),
            "query_embedding_dims": len(query_vector),
            "collection_size": 0,
        }

    raw = collection.query(
        query_embeddings=[query_vector],
        n_results=min(req.top_k, count),
        where=req.where,
    )
    matches = []
    ids = raw.get("ids", [[]])[0]
    docs = raw.get("documents", [[]])[0]
    metas = raw.get("metadatas", [[]])[0]
    dists = raw.get("distances", [[]])[0]
    for i in range(len(ids)):
        # ChromaDB default space is squared L2 over normalized vectors;
        # convert to an approximate cosine-similarity-style relevance score in [0,1].
        relevance = max(0.0, 1 - (dists[i] / 2))
        matches.append({
            "chunk_id": ids[i],
            "text": docs[i],
            "metadata": metas[i],
            "distance": dists[i],
            "relevance_score": round(relevance, 4),
        })

    return {
        "matches": matches,
        "query_embed_seconds": round(embed_elapsed, 4),
        "query_embedding_dims": len(query_vector),
        "collection_size": count,
        "embedding_model": EMBEDDING_MODEL,
    }


@app.get("/collections/{name}/stats")
def collection_stats(name: str):
    collection = get_collection(name)
    return {"collection": name, "count": collection.count()}
