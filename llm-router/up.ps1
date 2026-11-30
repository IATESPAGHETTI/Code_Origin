# Starts (or restarts) the LLM router and the GitHub sync watcher, and points ChangeGuard + CodeOrigin
# at the router. Run once after the platform stack is up; safe to re-run. Other containers are not touched.
#   .\llm-router\up.ps1
# Secrets go in two git-ignored files, never in chat:
#   llm-router\.env  (DEEPSEEK_API_KEY)     github-sync\.env  (GITHUB_WRITE_TOKEN, GITHUB_SYNC_REPOS)
param(
  [string]$Platform = "C:\Users\ASUS\Desktop\IDT_FULL\.claude\worktrees\reactive-live-page-pipeline-568c59\platform"
)
$ErrorActionPreference = "Stop"
$root = Split-Path $PSScriptRoot -Parent
foreach ($f in "$PSScriptRoot\.env", "$root\github-sync\.env") { if (-not (Test-Path $f)) { New-Item -ItemType File $f | Out-Null } }
$env:LLM_ROUTER_DIR = $PSScriptRoot
$env:GITHUB_SYNC_DIR = "$root\github-sync"
$env:DISCORD_BOT_DIR = "$root\discord-bot"
$env:INSIGHTS_DIR = "$root\insights"
$gpu = @()  # index on the NVIDIA graphics card when there is one; set $env:RAG_GPU = "false" to stay on the processor
if ($env:RAG_GPU -ne "false" -and (Get-Command nvidia-smi -ErrorAction SilentlyContinue)) { $gpu = @("-f", "$PSScriptRoot\compose.gpu.yml") }
docker compose --project-directory $Platform --env-file "$Platform\.env" --env-file "$PSScriptRoot\.env" --env-file "$root\github-sync\.env" `
  -f "$Platform\docker-compose.yml" -f "$Platform\docker-compose.override.yml" -f "$PSScriptRoot\compose.yml" @gpu `
  --profile bot up -d --build --no-deps jaeger llm-router github-sync discord-bot prometheus grafana insights bridge changeguard-git changeguard-llm llm rag
