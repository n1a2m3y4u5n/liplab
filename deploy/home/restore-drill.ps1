# Restore drill: newest dump -> NEW database liplab_restore_test -> API on 127.0.0.1:8010 -> health -> drop the test database.
# Never touches the live database. Prints timings and results only (no secrets, no personal data).
#   powershell -File restore-drill.ps1 [-Dump C:\liplab-server\backup\daily\liplab-....dump]
param([string]$Dump = '', [string]$CheckEmail = '', [string]$CheckPassword = '')
. "$PSScriptRoot\lib.ps1"
$ErrorActionPreference = 'Continue'
$sw = [Diagnostics.Stopwatch]::StartNew()
Import-EnvFile "$Root\config\home.env"; Import-EnvFile "$Root\secrets\api.env"
$env:PYTHONPATH = "$App\apps\api\src"
if (-not $Dump) { $Dump = (Get-ChildItem "$Root\backup\daily" -Filter 'liplab-*.dump' | Sort-Object Name -Descending | Select-Object -First 1).FullName }
"dump: $(Split-Path $Dump -Leaf)"
$live = $env:LIPLAB_DATABASE_URL
$test = $live.Replace('postgresql+asyncpg://', 'postgresql://') -replace '/liplab$', '/liplab_restore_test'
$tool = "$App\apps\api\scripts\dbtool.py"

# the app role may not create databases: make the empty test database with the admin role first
$admin = (Get-Content "$Root\secrets\pg-admin.pw" -Raw).Trim()
$env:PGPASSWORD = $admin
& "$PgBin\psql.exe" -h 127.0.0.1 -U postgres -d postgres -tAc 'drop database if exists liplab_restore_test' | Out-Null
& "$PgBin\psql.exe" -h 127.0.0.1 -U postgres -d postgres -tAc "create database liplab_restore_test owner liplab encoding 'UTF8' template template0 lc_collate 'C' lc_ctype 'C'" | Out-Null
Remove-Item Env:PGPASSWORD
& $ApiPy $tool verify $Dump --pg-bin $PgBin; "verify exit $LASTEXITCODE"
& $ApiPy $tool restore $Dump --url $test --pg-bin $PgBin; "restore exit $LASTEXITCODE ($([int]$sw.Elapsed.TotalSeconds)s)"

$env:LIPLAB_DATABASE_URL = $live -replace '/liplab$', '/liplab_restore_test'
$p = Start-Process $ApiPy -ArgumentList @('-m', 'uvicorn', 'serve:app', '--host', '127.0.0.1', '--port', '8010', '--app-dir', $App, '--log-level', 'warning', '--no-access-log') `
  -WorkingDirectory $App -PassThru -NoNewWindow -RedirectStandardOutput "$Root\logs\drill.out.log" -RedirectStandardError "$Root\logs\drill.err.log"
$ok = $false
for ($i = 0; $i -lt 40; $i++) {
  Start-Sleep 1
  try { $h = (Invoke-WebRequest -UseBasicParsing http://127.0.0.1:8010/api/v1/health -TimeoutSec 3).Content; $ok = $true; break } catch { }
}
if ($ok) { "restored-API health: $h" } else { 'restored-API did not answer' }
if ($ok -and $CheckEmail) {
  try {
    $body = @{ email = $CheckEmail; password = $CheckPassword; client = 'android' } | ConvertTo-Json
    $r = Invoke-RestMethod -Method Post -Uri http://127.0.0.1:8010/api/v1/auth/token/login -ContentType 'application/json' -Body $body -TimeoutSec 15
    "login on restored copy: OK (token received: $([bool]$r.accessToken))"
  } catch { "login on restored copy: FAILED $($_.Exception.Message)" }
}
Stop-Process -Id $p.Id -Force -ErrorAction SilentlyContinue
Start-Sleep 2

$env:PGPASSWORD = $admin
& "$PgBin\psql.exe" -h 127.0.0.1 -U postgres -d postgres -tAc 'drop database if exists liplab_restore_test' | Out-Null
Remove-Item Env:PGPASSWORD
"drill done in $([int]$sw.Elapsed.TotalSeconds)s; test database dropped"
