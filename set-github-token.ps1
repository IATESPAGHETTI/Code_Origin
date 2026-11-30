# Stores a new GitHub token in the two git-ignored .env files, without showing it or putting it in a chat or in shell history.
#   .\set-github-token.ps1
param(
  [string]$Platform = "C:\Users\ASUS\Desktop\IDT_FULL\.claude\worktrees\reactive-live-page-pipeline-568c59\platform"
)
$ErrorActionPreference = "Stop"
$secure = Read-Host "Paste the new GitHub token (it stays hidden), then press Enter" -AsSecureString
$token = [Runtime.InteropServices.Marshal]::PtrToStringAuto([Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)).Trim()
if ($token -notmatch '^(ghp_|github_pat_)[A-Za-z0-9_]{20,}$') { throw "That does not look like a GitHub token. Nothing was changed." }

# check it works before writing it anywhere
try { $me = Invoke-RestMethod https://api.github.com/user -Headers @{ Authorization = "Bearer $token"; "User-Agent" = "changeguard-setup" } }
catch { throw "GitHub rejected this token. Nothing was changed." }

foreach ($t in @(@{ File = "$PSScriptRoot\github-sync\.env"; Key = "GITHUB_WRITE_TOKEN" }, @{ File = "$Platform\.env"; Key = "GITHUB_TOKEN" })) {
  $lines = @(if (Test-Path $t.File) { Get-Content $t.File })  # always a list, even for a one-line file
  $line = "$($t.Key)=$token"
  if ($lines -match "^$($t.Key)=") { $lines = $lines -replace "^$($t.Key)=.*$", $line } else { $lines += $line }
  [IO.File]::WriteAllLines($t.File, [string[]]$lines)  # UTF-8 without a BOM, which docker compose needs
  Write-Host "updated $($t.Key) in $($t.File)"
}
Write-Host "Token accepted for GitHub user '$($me.login)'. Now restart the services:  .\llm-router\up.ps1"
