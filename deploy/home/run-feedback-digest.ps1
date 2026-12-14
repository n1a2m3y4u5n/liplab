# Daily feedback digest (task LIPLAB-feedback-digest, 00:10): writes yesterday's feedback-YYYY-MM-DD.md for the owner.
# The file holds feedback text, so it goes to C:\liplab-server\feedback-digest (outside the app folder and the repo).
# Same environment as the API. Deleting old feedback is the hourly LIPLAB-maintenance job; this only summarises.
#   powershell -File run-feedback-digest.ps1        Log: logs\feedback-digest.log
. "$PSScriptRoot\lib.ps1"
$ErrorActionPreference = 'Continue'
Import-EnvFile "$Root\config\home.env"
Import-EnvFile "$Root\secrets\api.env"
$env:PYTHONPATH = "$App\apps\api\src"
$env:PYTHONUNBUFFERED = '1'
if (-not $env:LIPLAB_FEEDBACK_DIGEST_DIR) { $env:LIPLAB_FEEDBACK_DIGEST_DIR = "$Root\feedback-digest" }
New-Item -ItemType Directory -Force $env:LIPLAB_FEEDBACK_DIGEST_DIR | Out-Null
Protect-Path $env:LIPLAB_FEEDBACK_DIGEST_DIR   # feedback text: system, admins and the server account only
Push-Location "$App\apps\api"
try { $out = & $ApiPy -m liplab_api.tools.feedback digest 2>&1 | ForEach-Object { "$_" }; $code = $LASTEXITCODE } finally { Pop-Location }
if ($code -ne 0) {
  Write-Log 'feedback-digest' ("FAILED exit {0} {1}" -f $code, ($out | Where-Object { $_ -match 'Error|error' } | Select-Object -Last 1))
  exit $code
}
Write-Log 'feedback-digest' ("ok " + (($out | Select-Object -Last 1) -replace '[\r\n]', ''))
exit 0
