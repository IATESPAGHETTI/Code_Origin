#!/usr/bin/env bash
# Same as up.ps1, for Git Bash / WSL. PLATFORM can be overridden: PLATFORM=/path/to/platform ./up.sh
set -euo pipefail
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && { pwd -W 2>/dev/null || pwd; })"  # pwd -W: C:/... form on Git Bash
ROOT="$(dirname "$HERE")"
PLATFORM="${PLATFORM:-C:/Users/ASUS/Desktop/IDT_FULL/.claude/worktrees/reactive-live-page-pipeline-568c59/platform}"
touch "$HERE/.env" "$ROOT/github-sync/.env"
GPU=()  # index on the NVIDIA graphics card when there is one; RAG_GPU=false stays on the processor
if [ "${RAG_GPU:-true}" != "false" ] && command -v nvidia-smi >/dev/null 2>&1; then GPU=(-f "$HERE/compose.gpu.yml"); fi
export LLM_ROUTER_DIR="$HERE" GITHUB_SYNC_DIR="$ROOT/github-sync" DISCORD_BOT_DIR="$ROOT/discord-bot" INSIGHTS_DIR="$ROOT/insights" MSYS_NO_PATHCONV=1
docker compose --project-directory "$PLATFORM" --env-file "$PLATFORM/.env" --env-file "$HERE/.env" --env-file "$ROOT/github-sync/.env" \
  -f "$PLATFORM/docker-compose.yml" -f "$PLATFORM/docker-compose.override.yml" -f "$HERE/compose.yml" ${GPU[@]+"${GPU[@]}"} \
  --profile bot up -d --build --no-deps jaeger llm-router github-sync discord-bot prometheus grafana insights bridge changeguard-git changeguard-llm llm rag
