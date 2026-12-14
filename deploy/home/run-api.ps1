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
$migrate = {
  $ErrorActionPreference = 'Continue'   # alembic logs to stderr; judge by exit code
  Push-Location "$App\apps\api"
  try {
    & $ApiPy -m alembic upgrade head *>> "$Root\logs\migrate.log"
    if ($LASTEXITCODE) { throw "alembic exit $LASTEXITCODE" }
  } finally { Pop-Location }
}
$uv = @('-m', 'uvicorn', 'serve:app', '--host', '127.0.0.1', '--port', '8000', '--workers', '1', '--proxy-headers', '--forwarded-allow-ips', '127.0.0.1',
  '--no-server-header', '--no-access-log', '--log-level', 'warning', '--app-dir', $App)
Start-Supervised -Name 'api' -Exe $ApiPy -ArgList $uv -WorkDir $App -MaxMB 1500 -Before $migrate
