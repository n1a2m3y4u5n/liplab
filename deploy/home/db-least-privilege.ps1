# Least privilege for the app's database account (task SEC, 2026-12-14). Idempotent; run as the server user.
#   powershell -NoProfile -File db-least-privilege.ps1
# Before: role "liplab" owned database "liplab" and every table -> the API could CREATE/DROP/ALTER.
# After:
#   - "liplab_owner" (new, LOGIN, password in secrets\pg-owner.pw) owns the database and every table. Only the
#     migration step (alembic, run-api.ps1) uses it, through secrets\migrate.env (LIPLAB_MIGRATE_DATABASE_URL).
#   - "liplab" (the API) may only SELECT/INSERT/UPDATE/DELETE rows and use sequences. No DDL, no TRUNCATE, no new
#     schemas or temp tables, and server-side time limits on every statement. No per-role connection limit: the API
#     pool (LIPLAB_DB_POOL_SIZE + LIPLAB_DB_MAX_OVERFLOW = 30) and postgresql.conf max_connections already bound it,
#     and a role limit below the pool turned load into 500s (capacity test 2026-12-14).
# PRECONDITION: desk\scripts\run-api.ps1 must be the version that migrates with secrets\migrate.env. An older
# run-api.ps1 migrates as the app role and a deploy with a new migration then fails to start (outage 2026-12-14
# 20:53-20:58, when another deploy overwrote the scripts). The script refuses to run without that run-api.ps1.
#   -Undo : give everything back to "liplab" (the state before), keep liplab_owner without objects.
# Back up first (backup-db.ps1). Prints no secrets.
param([int]$Port = 5432, [switch]$Undo)
. "$PSScriptRoot\lib.ps1"
if ($Undo) {
  $env:PGPASSWORD = (Get-Content -LiteralPath "$Root\secrets\pg-admin.pw" -Raw).Trim()
  $u1 = "alter database liplab owner to liplab; alter role liplab reset all; alter role liplab connection limit -1; grant connect, temporary on database liplab to public;"
  $u2 = "reassign owned by liplab_owner to liplab; alter schema public owner to pg_database_owner;"
  $u1 | & "$PgBin\psql.exe" -h 127.0.0.1 -p $Port -U postgres -d postgres -v ON_ERROR_STOP=1 -q -f - | Out-Null; $a = $LASTEXITCODE
  $u2 | & "$PgBin\psql.exe" -h 127.0.0.1 -p $Port -U postgres -d liplab -v ON_ERROR_STOP=1 -q -f - | Out-Null; $b = $LASTEXITCODE
  Remove-Item Env:PGPASSWORD
  Remove-Item "$Root\secrets\migrate.env" -ErrorAction SilentlyContinue
  "undo: postgres exit $a, liplab exit $b (0 = ok); liplab owns everything again, role limits cleared"
  exit ($a + $b)
}
if (-not (Select-String -Path "$Root\scripts\run-api.ps1" -Pattern 'migrate.env' -Quiet)) {
  throw 'scripts\run-api.ps1 does not migrate with secrets\migrate.env yet - deploy the task-SEC run-api.ps1 first'
}
$secrets = Join-Path $Root 'secrets'
$adminPw = "$secrets\pg-admin.pw"; $ownerPw = "$secrets\pg-owner.pw"; $appPw = "$secrets\pg-app.pw"
if (-not (Test-Path $ownerPw)) { Set-Content -LiteralPath $ownerPw -Value (New-Password) -NoNewline -Encoding ASCII }
$owner = (Get-Content -LiteralPath $ownerPw -Raw).Trim()
$env:PGPASSWORD = (Get-Content -LiteralPath $adminPw -Raw).Trim()
$psql = "$PgBin\psql.exe"

function Invoke-Sql([string]$Db, [string]$Sql) {
  $Sql | & $psql -h 127.0.0.1 -p $Port -U postgres -d $Db -v ON_ERROR_STOP=1 -q -f - | Out-Null
  if ($LASTEXITCODE) { throw "psql failed on $Db" }
}

$exists = & $psql -h 127.0.0.1 -p $Port -U postgres -d postgres -tAc "select 1 from pg_roles where rolname='liplab_owner'"
$roleSql = if ("$exists" -match '1') { "alter role liplab_owner login password '$owner';" } else { "create role liplab_owner login password '$owner';" }
Invoke-Sql 'postgres' $roleSql
Invoke-Sql 'postgres' @"
alter database liplab owner to liplab_owner;
alter role liplab nosuperuser nocreatedb nocreaterole noreplication nobypassrls connection limit -1;
alter role liplab set statement_timeout = '15s';
alter role liplab set lock_timeout = '5s';
alter role liplab set idle_in_transaction_session_timeout = '60s';
alter role liplab_owner set lock_timeout = '30s';
revoke all on database liplab from public;
grant connect on database liplab to liplab;
"@
Invoke-Sql 'liplab' @"
reassign owned by liplab to liplab_owner;
alter schema public owner to liplab_owner;
revoke create on schema public from public;
revoke all on schema public from liplab;
grant usage on schema public to liplab;
revoke all on all tables in schema public from liplab;
grant select, insert, update, delete on all tables in schema public to liplab;
grant usage, select, update on all sequences in schema public to liplab;
alter default privileges for role liplab_owner in schema public grant select, insert, update, delete on tables to liplab;
alter default privileges for role liplab_owner in schema public grant usage, select, update on sequences to liplab;
"@
Remove-Item Env:PGPASSWORD

# migration URL for run-api.ps1 (owner); the API itself keeps LIPLAB_DATABASE_URL (app role) from secrets\api.env
Set-Content -LiteralPath "$secrets\migrate.env" -Value @("LIPLAB_MIGRATE_DATABASE_URL=postgresql+asyncpg://liplab_owner:$owner@127.0.0.1:$Port/liplab") -Encoding ASCII
Protect-Path $secrets

# check (names and yes/no only)
$env:PGPASSWORD = (Get-Content -LiteralPath $appPw -Raw).Trim()
$q = "select current_user, has_database_privilege('liplab','CREATE') as db_create, has_schema_privilege('public','CREATE') as schema_create, (select count(*) from pg_tables where schemaname='public' and tableowner='liplab') as tables_owned, current_setting('statement_timeout') as stmt_timeout"
& $psql -h 127.0.0.1 -p $Port -U liplab -d liplab -tAc $q
# probes run inside a transaction that is always rolled back, so even a wrong result changes nothing
$ErrorActionPreference = 'Continue'   # psql writes the expected "permission denied" to stderr
$ddl = & $psql -h 127.0.0.1 -p $Port -U liplab -d liplab -tAc 'begin; create table sec_probe(x int); rollback;' 2>&1
"app role CREATE TABLE -> $(if ("$ddl" -match 'permission denied') { 'refused (ok)' } else { 'NOT refused: ' + $ddl })"
$drop = & $psql -h 127.0.0.1 -p $Port -U liplab -d liplab -tAc 'begin; drop table alembic_version; rollback;' 2>&1
"app role DROP TABLE -> $(if ("$drop" -match 'must be owner|permission denied') { 'refused (ok)' } else { 'NOT refused: ' + $drop })"
Remove-Item Env:PGPASSWORD
'least privilege applied: liplab (rows only), liplab_owner (schema, migrations)'
