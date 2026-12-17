# desk deploy lock: only one tab deploys / restarts at a time. Used by scripts/ship.sh.
#   desk-lock.ps1 -Who merge        -> "locked", or "BUSY: <who> <time> (<n> min)" with exit 3
#   desk-lock.ps1 -Release          -> "released"
# A lock older than 30 minutes is treated as stale and taken over.
# (ASCII only: Windows PowerShell 5.1 reads BOM-less files as the ANSI code page.)
param([string]$Who = 'merge', [switch]$Release)
$f = 'C:\liplab-server\deploy.lock'
if ($Release) { Remove-Item $f -ErrorAction SilentlyContinue; "released"; exit 0 }
if (Test-Path $f) {
  $age = ((Get-Date) - (Get-Item $f).LastWriteTime).TotalMinutes
  if ($age -lt 30) { "BUSY: " + (Get-Content $f -Raw).Trim() + " (" + [int]$age + " min)"; exit 3 }
}
Set-Content $f ("{0} {1:yyyy-MM-dd HH:mm:ss} backup+deploy+restart in progress" -f $Who, (Get-Date))
"locked"
