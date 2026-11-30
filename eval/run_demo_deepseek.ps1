# Re-runs the CodeOrigin demo-repository DEV split through DeepSeek, with the same dataset, modes and settings the
# three local models used (reports/dev_full_3models), so every local run has a DeepSeek counterpart.
#   .\eval\run_demo_deepseek.ps1
# Needs: the platform stack up, llm-router in DeepSeek mode (dashboard toggle). About 170 answers, a few US cents.
param(
  [string]$Platform = "C:\Users\ASUS\Desktop\IDT_FULL\.claude\worktrees\reactive-live-page-pipeline-568c59\platform",
  [string]$CodeOrigin = "C:\Users\ASUS\Desktop\IDT_FULL\CodeOrigin",
  [string]$Out = "$PSScriptRoot\results\demo_dev_deepseek"
)
$ErrorActionPreference = "Stop"
$root = Split-Path $PSScriptRoot -Parent
$env:DEMO_DATA_DIR = ($CodeOrigin -replace "\\", "/") + "/demo-data"
$env:LLM_ROUTER_DIR = "$root\llm-router"; $env:GITHUB_SYNC_DIR = "$root\github-sync"; $env:DISCORD_BOT_DIR = "$root\discord-bot"; $env:INSIGHTS_DIR = "$root\insights"

$p = Invoke-RestMethod http://localhost:8400/provider
if ($p.provider -ne "deepseek") { throw "Switch the model to DeepSeek on the dashboard first (provider is $($p.provider))." }

Push-Location $CodeOrigin
python scripts/make_demo_repo.py $env:DEMO_DATA_DIR
Pop-Location

docker compose --project-directory $Platform --env-file "$Platform\.env" --env-file "$root\llm-router\.env" --env-file "$root\github-sync\.env" `
  -f "$Platform\docker-compose.yml" -f "$Platform\docker-compose.override.yml" -f "$root\llm-router\compose.yml" -f "$PSScriptRoot\compose.demo-repo.yml" `
  --profile bot up -d --no-deps ingest gateway
Start-Sleep 15

$env:MSYS_NO_PATHCONV = "1"
Push-Location $CodeOrigin
python scripts/seed_demo.py --container-path /demo
python scripts/run_eval.py --live --repo local__repo --split dev --models deepseek-flash --jury= --out $Out
Pop-Location
