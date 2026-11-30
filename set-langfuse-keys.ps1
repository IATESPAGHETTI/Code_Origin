# Stores your Langfuse keys in the git-ignored llm-router\.env, without showing the secret or keeping it in shell history.
#   .\set-langfuse-keys.ps1
$ErrorActionPreference = "Stop"
$public = (Read-Host "Paste the Langfuse PUBLIC key (pk-lf-...), then press Enter").Trim()
$secure = Read-Host "Paste the Langfuse SECRET key (sk-lf-..., it stays hidden), then press Enter" -AsSecureString
$secret = [Runtime.InteropServices.Marshal]::PtrToStringAuto([Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)).Trim()
if ($public -notmatch '^pk-lf-[A-Za-z0-9-]{20,}$' -or $secret -notmatch '^sk-lf-[A-Za-z0-9-]{20,}$') {
  throw "Those do not look like Langfuse keys. Got a public key of $($public.Length) characters and a secret key of $($secret.Length) (each should be about 42, starting pk-lf- and sk-lf-). If the secret is very short the paste did not work: try right-clicking to paste. Nothing was changed."
}

# check them, and find which Langfuse region they belong to, before writing anything
$auth = "Basic " + [Convert]::ToBase64String([Text.Encoding]::ASCII.GetBytes("${public}:${secret}"))
$hostUrl = $null; $tried = @()
foreach ($h in "https://cloud.langfuse.com", "https://us.cloud.langfuse.com", "https://jp.cloud.langfuse.com", "https://hipaa.cloud.langfuse.com") {
  try { $r = Invoke-RestMethod "$h/api/public/projects" -Headers @{ Authorization = $auth } -TimeoutSec 20; $hostUrl = $h; break }
  catch { $tried += "  $h : $($_.Exception.Message)" }
}
if (-not $hostUrl) { throw "No Langfuse Cloud region accepted these keys. Nothing was changed.`n$($tried -join "`n")" }

$file = "$PSScriptRoot\llm-router\.env"
$lines = @(if (Test-Path $file) { Get-Content $file })  # always a list, even for a one-line file
foreach ($pair in @(@("LANGFUSE_PUBLIC_KEY", $public), @("LANGFUSE_SECRET_KEY", $secret), @("LANGFUSE_HOST", $hostUrl))) {
  $line = "$($pair[0])=$($pair[1])"
  if ($lines -match "^$($pair[0])=") { $lines = $lines -replace "^$($pair[0])=.*$", $line } else { $lines += $line }
}
[IO.File]::WriteAllLines($file, [string[]]$lines)  # UTF-8 without a BOM, which docker compose needs
Write-Host "Keys accepted ($hostUrl, project '$($r.data[0].name)'). Now restart the services:  .\llm-router\up.ps1"
