# Keep every deployed code bundle so the live site can go back one step with one command. Every MERGE deploy runs -Keep after push-home.sh.
#   release.ps1 -Keep -Sha <commit>   copy incoming\stage.tar (just unpacked by push-home.sh) to releases\, mark it current
#   release.ps1 -Current               print the commit that is live now (empty if unknown)
#   release.ps1 -Rollback              unpack the bundle before the current one over app\ and mark it current; prints its commit
# Unpacking is additive (old hashed web assets stay), so restoring an older index.html + code gives the older bundle exactly.
# Keeps the last 10 bundles (about 10 MB each). The DB is never touched here (migrations do not run backwards).
# Tried on desk 2026-12-15: -Keep, -Current, -Rollback with no previous bundle (refuses). A real -Rollback is not tried yet.
# (ASCII only: Windows PowerShell 5.1 reads BOM-less files as the ANSI code page.)
param([switch]$Keep, [string]$Sha = '', [switch]$Current, [switch]$Rollback)
$ErrorActionPreference = 'Stop'
$Root = 'C:\liplab-server'
$Dir = Join-Path $Root 'releases'
$Cur = Join-Path $Dir 'current.txt'
New-Item -ItemType Directory -Force $Dir | Out-Null
function List { Get-ChildItem $Dir -Filter '*.tar' | Sort-Object Name }
function ShaOf([string]$name) { ($name -replace '\.tar$', '') -replace '^\d{8}-\d{6}-', '' }

if ($Keep) {
  if (-not $Sha) { throw 'need -Sha' }
  $name = '{0:yyyyMMdd-HHmmss}-{1}.tar' -f (Get-Date), $Sha
  Copy-Item (Join-Path $Root 'incoming\stage.tar') (Join-Path $Dir $name)
  Set-Content $Cur $name
  $all = @(List)
  if ($all.Count -gt 10) { $all | Select-Object -First ($all.Count - 10) | Remove-Item }
  "kept $name"
  exit 0
}
if ($Current) {
  if (Test-Path $Cur) { ShaOf ((Get-Content $Cur -Raw).Trim()) }
  exit 0
}
if ($Rollback) {
  $all = @(List)
  $now = if (Test-Path $Cur) { (Get-Content $Cur -Raw).Trim() } else { '' }
  $i = [array]::IndexOf(@($all | ForEach-Object Name), $now)
  if ($i -lt 1) { "NO-PREVIOUS (current=$now)"; exit 4 }
  $prev = $all[$i - 1]
  & tar -xf $prev.FullName -C (Join-Path $Root 'app')
  if ($LASTEXITCODE -ne 0) { throw "tar failed: $($prev.Name)" }
  Set-Content $Cur $prev.Name
  "rolledback " + (ShaOf $prev.Name)
  exit 0
}
'usage: release.ps1 -Keep -Sha <commit> | -Current | -Rollback'
