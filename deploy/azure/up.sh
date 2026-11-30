#!/usr/bin/env bash
# Builds and starts the whole platform on a Linux VM. Run from anywhere:  bash ~/app/deploy/azure/up.sh
# Needs platform/.env and llm-router/.env on the machine (copied separately; they are never in git).
set -euo pipefail
export APP_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
P="$APP_DIR/platform"
export LLM_ROUTER_DIR="$APP_DIR/llm-router" GITHUB_SYNC_DIR="$APP_DIR/github-sync" DISCORD_BOT_DIR="$APP_DIR/discord-bot" INSIGHTS_DIR="$APP_DIR/insights"
for f in "$P/.env" "$LLM_ROUTER_DIR/.env"; do [ -f "$f" ] || { echo "missing $f"; exit 1; }; done
touch "$GITHUB_SYNC_DIR/.env"
# the laptop file points at Windows folders; on the VM the two projects sit next to platform/
sed -E 's#[A-Z]:/[^ ]*/(endsem|CodeOrigin)/#../\1/#g' "$P/docker-compose.yml" > "$P/docker-compose.linux.yml"
chmod -R a+rX "$APP_DIR/llm-router/monitoring"
compose() {
  docker compose --project-directory "$P" --env-file "$P/.env" --env-file "$LLM_ROUTER_DIR/.env" --env-file "$GITHUB_SYNC_DIR/.env"     -f "$P/docker-compose.linux.yml" -f "$P/docker-compose.override.yml" -f "$LLM_ROUTER_DIR/compose.yml" -f "$APP_DIR/deploy/azure/compose.azure.yml" "$@"
}
if [ $# -gt 0 ]; then compose "$@"; exit; fi
# One image at a time: building all of them together on a small machine made the package downloads time out.
for svc in $(compose config --services); do
  for attempt in 1 2 3 4; do
    echo "== build $svc (attempt $attempt)"
    if compose build "$svc"; then break; fi
    [ "$attempt" = 4 ] && { echo "could not build $svc"; exit 1; }
    sleep 20
  done
done
compose up -d
