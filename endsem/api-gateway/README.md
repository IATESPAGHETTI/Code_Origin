# api-gateway

**Why it exists:** the single API entry point. The Frontend has exactly
one base URL to know about; this service decides which internal
service actually handles each request.

**Receives:** every `/api/*` request from the Frontend.

**Produces:** pass-through JSON, `/api/system/health` (aggregated
health across all services, backing the `/system` page).

**Called by:** Frontend only.

**Calls:** orchestrator for workflow actions (`/api/analyze`,
`/api/generate-tests`, `/api/run-ci`, `/api/ask`); git-service,
data-service, rag-service, llm-service for direct reads that aren't a
multi-step workflow.

**Failure mode:** a downstream outage surfaces as 502 naming the
service, never a generic 500 or a swallowed error.
