#!/usr/bin/env bash
# Starts the router inside CodeOrigin's own compose project and points CodeOrigin's llm service at it.
# Used for the DeepSeek comparison run. CODEORIGIN can be overridden: CODEORIGIN=/path/to/CodeOrigin ./up-codeorigin.sh
set -euo pipefail
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && { pwd -W 2>/dev/null || pwd; })"
CO="${CODEORIGIN:-C:/Users/ASUS/Desktop/IDT_FULL/CodeOrigin}"
touch "$HERE/.env"
export LLM_ROUTER_DIR="$HERE" MSYS_NO_PATHCONV=1
docker compose --project-directory "$CO" --env-file "$CO/.env" --env-file "$HERE/.env" \
  -f "$CO/docker-compose.yml" -f "$CO/docker-compose.monitoring.yml" -f "$HERE/compose.codeorigin.yml" \
  up -d --build --no-deps llm-router llm
