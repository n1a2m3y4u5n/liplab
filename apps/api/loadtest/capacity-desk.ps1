# Capacity test on the home server (desk), next to the live service but never touching its database.
#   capacity-desk.ps1 up     -> new empty database liplab_capacity + test API on 127.0.0.1:8010 (foreground; Ctrl+C / kill ends it)
#   capacity-desk.ps1 down   -> drop liplab_capacity
#   capacity-desk.ps1 monitor -Seconds 600 -Out C:\liplab-server\logs\capacity-mon.csv
# The test API uses the same code, settings and scorer (127.0.0.1:8100) as the live one, trusts X-Load-Ip as the client
# address, and answers conversation generation from a mock (serve_capacity.py) - no Claude API calls. ASCII only.
param([ValidateSet('up', 'down', 'monitor')][string]$Mode = 'up', [int]$Seconds = 600, [string]$Out = '')
$lib = 'C:\liplab-server\scripts\lib.ps1'; . $lib
$ErrorActionPreference = 'Continue'
$db = 'liplab_capacity'
function Admin([string]$sql) {
  $env:PGPASSWORD = (Get-Content "$Root\secrets\pg-admin.pw" -Raw).Trim()
  & "$PgBin\psql.exe" -h 127.0.0.1 -U postgres -d postgres -tAc $sql | Out-Null
  Remove-Item Env:PGPASSWORD
}
if ($Mode -eq 'down') { Admin "drop database if exists $db with (force)"; "dropped $db"; exit 0 }
if ($Mode -eq 'monitor') {
  if (-not $Out) { $Out = "$Root\logs\capacity-mon.csv" }
  'time,cpu_total,api8000_mb,api8010_mb,scorer_mb,pg_mb,api8010_cpu_s,scorer_cpu_s,pg_cpu_s' | Set-Content $Out
  $end = (Get-Date).AddSeconds($Seconds)
  while ((Get-Date) -lt $end) {
    $cpu = [math]::Round((Get-Counter '\Processor(_Total)\% Processor Time' -SampleInterval 1 -MaxSamples 2).CounterSamples[-1].CookedValue, 1)
    $py = Get-CimInstance Win32_Process -Filter "Name='python.exe'" | Select-Object ProcessId, CommandLine
    $pid8000 = ($py | Where-Object { $_.CommandLine -match "'?8000'?" -and $_.CommandLine -match 'serve:app' }).ProcessId | Select-Object -First 1
    $pid8010 = ($py | Where-Object { $_.CommandLine -match 'serve_capacity' }).ProcessId | Select-Object -First 1
    $pidSc = ($py | Where-Object { $_.CommandLine -match 'scorer|run\.py' }).ProcessId
    $mb = { param($ids) if ($ids) { [math]::Round(((Get-Process -Id $ids -ErrorAction SilentlyContinue | Measure-Object WorkingSet64 -Sum).Sum) / 1MB) } else { 0 } }
    $cs = { param($ids) if ($ids) { [math]::Round(((Get-Process -Id $ids -ErrorAction SilentlyContinue | Measure-Object CPU -Sum).Sum), 1) } else { 0 } }
    $pg = (Get-Process postgres -ErrorAction SilentlyContinue).Id
    "{0:HH:mm:ss},{1},{2},{3},{4},{5},{6},{7},{8}" -f (Get-Date), $cpu, (& $mb $pid8000), (& $mb $pid8010), (& $mb $pidSc), (& $mb $pg), (& $cs $pid8010), (& $cs $pidSc), (& $cs $pg) | Add-Content $Out
    Start-Sleep -Seconds 3
  }
  "monitor done -> $Out"; exit 0
}
# up
Admin "drop database if exists $db with (force)"
Admin "create database $db owner liplab encoding 'UTF8' template template0 lc_collate 'C' lc_ctype 'C'"
Import-EnvFile "$Root\config\home.env"; Import-EnvFile "$Root\secrets\api.env"; Import-EnvFile "$Root\secrets\scorer.env"
$env:LIPLAB_DATABASE_URL = $env:LIPLAB_DATABASE_URL -replace '/liplab$', "/$db"
$env:LIPLAB_TRUSTED_IP_HEADER = 'x-load-ip'
$env:LIPLAB_REDIRECT_HOSTS = '[]'
$env:PYTHONPATH = "$App\apps\api\src"; $env:PYTHONUNBUFFERED = '1'
$env:LIPLAB_WEB_DIR = "$App\web"; $env:LIPLAB_BRAND_DIR = "$App\brand"; $env:LIPLAB_DEV_DIR = "$App\dev"; $env:LIPLAB_APP_ASSETS_DIR = "$App\app-assets"
Push-Location "$App\apps\api"; & $ApiPy -m alembic upgrade head 2>&1 | Out-Null; "migrate exit $LASTEXITCODE"; Pop-Location
Copy-Item "$PSScriptRoot\serve_capacity.py" "$App\serve_capacity.py" -Force
try {
  & $ApiPy -m uvicorn serve_capacity:app --host 127.0.0.1 --port 8010 --workers 1 --no-server-header --no-access-log --log-level warning `
    --app-dir $App --limit-concurrency 400 --backlog 512 --timeout-keep-alive 75
} finally { Remove-Item "$App\serve_capacity.py" -ErrorAction SilentlyContinue }
