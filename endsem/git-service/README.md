# git-service

**Why it exists:** All git/GitHub-specific logic lives in exactly one
place, so no other service needs a git binary, GitPython, or a GitHub
token.

**Receives:** PR ids from the Orchestrator (or API Gateway proxy).

**Produces:** PR metadata, unified diffs, changed-file stats, raw file
contents at a branch, and CI (pytest) run results.

**Called by:** Orchestrator.

**Calls:** the mounted git repository (`DEMO_REPO_PATH`, default
`/repo`) via GitPython; runs `pytest` as a subprocess for `/ci/run`.

**Failure mode:** missing repo -> 500 on startup health check; unknown
PR id -> 404; git diff failure -> 422 with the git error message; CI
subprocess result always includes `exit_code` and captured
stdout/stderr, even on failure, so failures are never silently hidden.
