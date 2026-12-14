# Hourly maintenance (task LIPLAB-maintenance): run due background jobs (account purge after the 7-day grace, mail
# outbox) and the retention pass the privacy policy promises (support 3y, feedback 1y, audit log 1y, web deletion
# requests 1y, usage events 13 months -> day totals). Idempotent; a missed hour only means the next run does more.
#   powershell -File run-maintenance.ps1 [-NoPrune]
# Uses the API's own account (rows only); prints counts, never ids or personal data. Log: logs\maintenance.log
param([switch]$NoPrune)
. "$PSScriptRoot\lib.ps1"
$ErrorActionPreference = 'Continue'
Import-EnvFile "$Root\config\home.env"
Import-EnvFile "$Root\secrets\api.env"
$env:PYTHONPATH = "$App\apps\api\src"
$env:PYTHONUNBUFFERED = '1'
$args2 = @('-m', 'liplab_api.jobs')
if ($NoPrune) { $args2 += '--no-prune' }
$out = & $ApiPy @args2 2>&1 | ForEach-Object { "$_" }
$code = $LASTEXITCODE
$line = ($out | Where-Object { $_ -match '^(ran |retention: )' }) -join ' | '
if ($code -ne 0) {
  $err = ($out | Where-Object { $_ -match 'Error|error' } | Select-Object -Last 1)
  Write-Log 'maintenance' "FAILED exit $code $err"
  Set-Content "$Root\logs\maintenance-FAILED.txt" ("{0:yyyy-MM-dd HH:mm:ss} exit {1}" -f (Get-Date), $code)
  exit $code
}
Remove-Item "$Root\logs\maintenance-FAILED.txt" -ErrorAction SilentlyContinue
Write-Log 'maintenance' "ok $line"
$line
exit 0
