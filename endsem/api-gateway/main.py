"""API Gateway

Why it exists: the single entry point for the Frontend. The Frontend
never talks to git-service, rag-service, llm-service, data-service, etc.
directly — everything goes Frontend -> API Gateway -> internal service
(workflow calls are further routed through the Orchestrator).

Receives: HTTP requests from the Frontend.
Produces: pass-through JSON from the appropriate internal service, with
basic request validation and a uniform error shape.
Called by: Frontend only.
Calls: orchestrator (workflow actions), git-service, data-service,
rag-service, llm-service, code-analysis-service (read-only / direct
queries that are not full workflows).
Failure mode: a downstream service being down surfaces as a 502 naming
that service, not a generic 500 or a silently empty response.
"""
import os

import httpx
from fastapi import FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

ORCHESTRATOR_URL = os.environ.get("ORCHESTRATOR_URL", "http://orchestrator:8001")
GIT_SERVICE_URL = os.environ.get("GIT_SERVICE_URL", "http://git-service:8008")
DATA_SERVICE_URL = os.environ.get("DATA_SERVICE_URL", "http://data-service:8006")
RAG_SERVICE_URL = os.environ.get("RAG_SERVICE_URL", "http://rag-service:8003")
LLM_SERVICE_URL = os.environ.get("LLM_SERVICE_URL", "http://llm-service:8005")
CODE_ANALYSIS_URL = os.environ.get("CODE_ANALYSIS_URL", "http://code-analysis-service:8002")
EMBEDDING_SERVICE_URL = os.environ.get("EMBEDDING_SERVICE_URL", "http://embedding-service:8004")
TEST_GEN_URL = os.environ.get("TEST_GEN_URL", "http://test-generation-service:8007")

SERVICES = {
    "orchestrator": ORCHESTRATOR_URL,
    "git-service": GIT_SERVICE_URL,
    "data-service": DATA_SERVICE_URL,
    "rag-service": RAG_SERVICE_URL,
    "llm-service": LLM_SERVICE_URL,
    "code-analysis-service": CODE_ANALYSIS_URL,
    "embedding-service": EMBEDDING_SERVICE_URL,
    "test-generation-service": TEST_GEN_URL,
}

app = FastAPI(title="api-gateway")
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"])


def proxy(method: str, service: str, path: str, **kwargs):
    url = f"{SERVICES[service]}{path}"
    try:
        r = httpx.request(method, url, timeout=250, **kwargs)  # matches orchestrator's LLM-call headroom
        if r.status_code >= 400:
            raise HTTPException(status_code=r.status_code, detail=r.json().get("detail", r.text))
        return r.json()
    except httpx.HTTPError as exc:
        raise HTTPException(status_code=502, detail=f"{service} unreachable: {exc}")


@app.get("/health")
def health():
    return {"status": "ok"}


@app.get("/api/system/health")
def system_health():
    results = {}
    for name, base in SERVICES.items():
        try:
            r = httpx.get(f"{base}/health", timeout=5)
            results[name] = {"reachable": r.status_code == 200, "detail": r.json()}
        except Exception as exc:
            results[name] = {"reachable": False, "detail": str(exc)}
    return {"services": results}


# --- PR / repository reads (proxied to git-service) -----------------------

@app.get("/api/prs")
def list_prs():
    return proxy("GET", "git-service", "/prs")


@app.get("/api/prs/{pr_id}")
def get_pr(pr_id: str):
    return proxy("GET", "git-service", f"/prs/{pr_id}")


@app.get("/api/prs/{pr_id}/diff")
def get_pr_diff(pr_id: str):
    return proxy("GET", "git-service", f"/prs/{pr_id}/diff")


class RepoConfigureRequest(BaseModel):
    repo_url: str
    github_token: str | None = None


@app.post("/api/repo/configure")
def configure_repo(req: RepoConfigureRequest):
    return proxy("POST", "git-service", "/repo/configure", json=req.model_dump())


@app.get("/api/repo/current")
def repo_current():
    return proxy("GET", "git-service", "/repo/current")


@app.get("/api/repo/tree")
def repo_tree():
    return proxy("GET", "git-service", "/tree")


@app.get("/api/repo/file")
def repo_file(path: str = Query(...), ref: str | None = None):
    params = {"path": path}
    if ref:
        params["ref"] = ref
    return proxy("GET", "git-service", "/file", params=params)


# --- Workflow actions (routed through the Orchestrator) -------------------

@app.post("/api/analyze/{pr_id}")
def analyze(pr_id: str):
    return proxy("POST", "orchestrator", f"/workflow/analyze/{pr_id}")


@app.post("/api/generate-tests/{pr_id}")
def generate_tests(pr_id: str):
    return proxy("POST", "orchestrator", f"/workflow/generate-tests/{pr_id}")


@app.post("/api/run-ci/{pr_id}")
def run_ci(pr_id: str):
    return proxy("POST", "orchestrator", f"/workflow/run-ci/{pr_id}")


class PRModelCompareRequest(BaseModel):
    models: list[str]


@app.post("/api/analyze/{pr_id}/compare-models")
def compare_models_for_pr(pr_id: str, req: PRModelCompareRequest):
    return proxy("POST", "orchestrator", f"/workflow/compare-models/{pr_id}", json=req.model_dump())


class AskRequest(BaseModel):
    question: str
    top_k: int = 5


@app.post("/api/ask")
def ask(req: AskRequest):
    return proxy("POST", "orchestrator", "/workflow/ask", json=req.model_dump())


@app.get("/api/trace/{trace_id}")
def get_trace(trace_id: str):
    return proxy("GET", "orchestrator", f"/workflow/trace/{trace_id}")


# --- Data reads (proxied to data-service) ----------------------------------

@app.get("/api/analyses")
def list_analyses():
    return proxy("GET", "data-service", "/analyses")


@app.get("/api/traces")
def recent_traces(limit: int = 20):
    return proxy("GET", "data-service", "/trace-events", params={"limit": limit})


@app.get("/api/tests/{pr_id}")
def get_tests(pr_id: str):
    return proxy("GET", "data-service", f"/generated-tests/{pr_id}")


@app.get("/api/rag-queries")
def list_rag_queries(limit: int = 20):
    return proxy("GET", "data-service", "/rag-queries", params={"limit": limit})


@app.get("/api/stats")
def stats():
    return proxy("GET", "data-service", "/stats")


# --- Direct RAG search (Code RAG in the workspace / repository search) ----

class RagSearchRequest(BaseModel):
    query: str
    top_k: int = 5
    content_type: str | None = None


@app.post("/api/rag/search")
def rag_search(req: RagSearchRequest):
    return proxy("POST", "rag-service", "/retrieve", json=req.model_dump())


@app.post("/api/rag/index")
def rag_index(strategy: str = "structure"):
    return proxy("POST", "rag-service", "/index", json={"strategy": strategy})


# --- Evaluation page ---------------------------------------------------

@app.post("/api/evaluation/chunking")
def eval_chunking(top_k: int = 5):
    return proxy("POST", "rag-service", "/evaluate/chunking", params={"top_k": top_k})


@app.post("/api/evaluation/retrieval")
def eval_retrieval(top_k: int = 5):
    return proxy("POST", "rag-service", "/evaluate/retrieval", params={"top_k": top_k})


class ModelCompareRequest(BaseModel):
    task: str
    input: str
    models: list[str]


@app.post("/api/evaluation/models")
def eval_models(req: ModelCompareRequest):
    return proxy("POST", "llm-service", "/compare", json=req.model_dump())


@app.get("/api/llm/config")
def llm_config():
    return proxy("GET", "llm-service", "/config")


class JudgeRequest(BaseModel):
    question: str
    gold_answer: str
    candidate_output: str
    candidate_model: str
    jury_model: str = "gemma:2b"


@app.post("/api/evaluation/judge")
def eval_judge(req: JudgeRequest):
    return proxy("POST", "llm-service", "/judge", json=req.model_dump())
