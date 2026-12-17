# PostgreSQL 16 (portable zip) -> C:\liplab-server\pg, data in pgdata, Windows service "liplab-pg" (auto start, auto restart).
# Listens on 127.0.0.1 only. Passwords are generated here and written only to secrets\pg-admin.pw / pg-app.pw.
#   powershell -File setup-postgres.ps1 [-Zip C:\liplab-server\incoming\pg.zip]
param([string]$Zip = '', [int]$Port = 5432)
. "$PSScriptRoot\lib.ps1"
if (-not $Zip) { $Zip = Join-Path $Root 'incoming\pg.zip' }
$data = Join-Path $Root 'pgdata'
$pgLogs = Join-Path $Root 'logs\pg'
$secrets = Join-Path $Root 'secrets'
New-Item -ItemType Directory -Force $secrets, $pgLogs | Out-Null
Protect-Path $secrets

if (-not (Test-Path "$PgBin\postgres.exe")) {
  if (-not (Test-Path $Zip)) { throw "PostgreSQL zip not found: $Zip" }
  New-Item -ItemType Directory -Force "$Root\pg" | Out-Null
  # bsdtar reads zip and is much faster than Expand-Archive; skip pgAdmin / StackBuilder / docs (not needed on a server)
  & tar -xf $Zip -C "$Root\pg" --exclude 'pgsql/pgAdmin 4' --exclude 'pgsql/StackBuilder' --exclude 'pgsql/doc' --exclude 'pgsql/symbols'
  if ($LASTEXITCODE) { throw 'zip extraction failed' }
}
& "$PgBin\postgres.exe" --version

$adminPw = "$secrets\pg-admin.pw"; $appPw = "$secrets\pg-app.pw"
if (-not (Test-Path "$data\PG_VERSION")) {
  Set-Content -LiteralPath $adminPw -Value (New-Password) -NoNewline -Encoding ASCII
  & "$PgBin\initdb.exe" -D $data -U postgres -A scram-sha-256 --pwfile=$adminPw -E UTF8 --locale=C
  if ($LASTEXITCODE) { throw 'initdb failed' }
  $logDirSlash = $pgLogs.Replace('\', '/')
  $conf = @"

# --- LIPLAB home server ---
listen_addresses = '127.0.0.1'
port = $Port
max_connections = 40
shared_buffers = 256MB
effective_cache_size = 1GB
work_mem = 8MB
maintenance_work_mem = 64MB
logging_collector = on
log_directory = '$logDirSlash'
log_filename = 'postgresql-%a.log'
log_truncate_on_rotation = on
log_rotation_age = 1d
log_min_messages = warning
log_min_error_statement = panic
log_connections = off
log_statement = 'none'
timezone = 'Asia/Seoul'
"@
  Add-Content -LiteralPath "$data\postgresql.conf" -Value $conf
}
# the service runs as NetworkService: it needs the data and log folders
& icacls $data /grant "*S-1-5-20:(OI)(CI)F" | Out-Null
& icacls $pgLogs /grant "*S-1-5-20:(OI)(CI)F" | Out-Null

if (-not (Get-Service liplab-pg -ErrorAction SilentlyContinue)) {
  & "$PgBin\pg_ctl.exe" register -N liplab-pg -D $data -S auto
  if ($LASTEXITCODE) { throw 'pg_ctl register failed' }
  & sc.exe failure liplab-pg reset= 86400 actions= restart/5000/restart/5000/restart/60000 | Out-Null
}
# also restart when the service stops with an error exit code (postmaster killed), not only on a crash of the wrapper
& sc.exe failureflag liplab-pg 1 | Out-Null
if ((Get-Service liplab-pg).Status -ne 'Running') { Start-Service liplab-pg }
for ($i = 0; $i -lt 30; $i++) { & "$PgBin\pg_isready.exe" -h 127.0.0.1 -p $Port | Out-Null; if ($LASTEXITCODE -eq 0) { break }; Start-Sleep 1 }
& "$PgBin\pg_isready.exe" -h 127.0.0.1 -p $Port

# app role + database (idempotent)
if (-not (Test-Path $appPw)) { Set-Content -LiteralPath $appPw -Value (New-Password) -NoNewline -Encoding ASCII }
$env:PGPASSWORD = (Get-Content -LiteralPath $adminPw -Raw).Trim()
$app = (Get-Content -LiteralPath $appPw -Raw).Trim()
$psql = "$PgBin\psql.exe"
$exists = & $psql -h 127.0.0.1 -p $Port -U postgres -d postgres -tAc "select 1 from pg_roles where rolname='liplab'"
$sql = if ("$exists" -match '1') { "alter role liplab login password '$app';" } else { "create role liplab login password '$app';" }
$sql | & $psql -h 127.0.0.1 -p $Port -U postgres -d postgres -v ON_ERROR_STOP=1 -f - | Out-Null
$db = & $psql -h 127.0.0.1 -p $Port -U postgres -d postgres -tAc "select 1 from pg_database where datname='liplab'"
if ("$db" -notmatch '1') {
  & $psql -h 127.0.0.1 -p $Port -U postgres -d postgres -v ON_ERROR_STOP=1 -c "create database liplab owner liplab encoding 'UTF8' template template0 lc_collate 'C' lc_ctype 'C'" | Out-Null
}
Remove-Item Env:PGPASSWORD
'postgres ready: role liplab, database liplab'
