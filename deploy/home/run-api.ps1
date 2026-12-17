# API + web + static files on 127.0.0.1:8000. Supervised (restarts on exit). Started at boot by the task "LIPLAB-api".
. "$PSScriptRoot\lib.ps1"
Import-EnvFile "$Root\config\home.env"
Import-EnvFile "$Root\secrets\api.env"
Import-EnvFile "$Root\secrets\scorer.env"
# social login keys: one file per provider (oauth-kakao.env, oauth-google.env, oauth-naver.env ...), present only when set
Get-ChildItem "$Root\secrets" -Filter 'oauth-*.env' -ErrorAction SilentlyContinue | ForEach-Object { Import-EnvFile $_.FullName }
$env:PYTHONPATH = "$App\apps\api\src"
$env:PYTHONUNBUFFERED = '1'
$env:LIPLAB_WEB_DIR = "$App\web"; $env:LIPLAB_BRAND_DIR = "$App\brand"; $env:LIPLAB_DEV_DIR = "$App\dev"; $env:LIPLAB_APP_ASSETS_DIR = "$App\app-assets"; $env:LIPLAB_APP_UPDATE_DIR = "$Root\app-update"
# notice photos: tools/notice.py --image copies them here, serve.py serves /notice-img/ (home.env may set it; else this)
if (-not $env:LIPLAB_NOTICE_IMAGES_DIR) { $env:LIPLAB_NOTICE_IMAGES_DIR = "$Root\notice-img" }
# Migrations run as the schema owner (secrets\migrate.env, made by db-least-privilege.ps1); the API itself connects as
# the app role, which may only read and write rows. Without migrate.env (before that script ran) the app role migrates.
$migrateEnv = "$Root\secrets\migrate.env"
$migrate = {
  $ErrorActionPreference = 'Continue'   # alembic logs to stderr; judge by exit code
  $appUrl = $env:LIPLAB_DATABASE_URL
  if (Test-Path $migrateEnv) { Import-EnvFile $migrateEnv; $env:LIPLAB_DATABASE_URL = $env:LIPLAB_MIGRATE_DATABASE_URL }
  Push-Location "$App\apps\api"
  try {
    & $ApiPy -m alembic upgrade head *>> "$Root\logs\migrate.log"
    if ($LASTEXITCODE) { throw "alembic exit $LASTEXITCODE" }
  } finally {
    Pop-Location
    $env:LIPLAB_DATABASE_URL = $appUrl
    Remove-Item Env:LIPLAB_MIGRATE_DATABASE_URL -ErrorAction SilentlyContinue
  }
}
$uv = @('-m', 'uvicorn', 'serve:app', '--host', '127.0.0.1', '--port', '8000', '--workers', '1', '--proxy-headers', '--forwarded-allow-ips', '127.0.0.1',
  '--no-server-header', '--no-access-log', '--log-level', 'warning', '--app-dir', $App,
  # connection ceiling (past it uvicorn answers 503 at once) and bounded accept queue (task SEC). Keep-alive is LONGER than
  # cloudflared's keepAliveTimeout (60s, cloudflared.yml) so the tunnel never reuses a connection uvicorn already closed (502).
  '--limit-concurrency', '400', '--backlog', '512', '--timeout-keep-alive', '75')
Start-Supervised -Name 'api' -Exe $ApiPy -ArgList $uv -WorkDir $App -MaxMB 1500 -Before $migrate
