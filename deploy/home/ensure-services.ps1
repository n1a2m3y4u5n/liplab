# Watchdog (task "LIPLAB-watchdog", every minute, SYSTEM): start what should be running but is not.
# PostgreSQL's service wrapper stops "cleanly" when the postmaster is killed, so Windows does not restart it by itself.
. "$PSScriptRoot\lib.ps1"
$ErrorActionPreference = 'Continue'
$svc = Get-Service liplab-pg -ErrorAction SilentlyContinue
if ($svc -and $svc.Status -ne 'Running') {
  Write-Log 'watchdog' "liplab-pg was $($svc.Status); starting"
  Start-Service liplab-pg
}
foreach ($t in 'LIPLAB-scorer', 'LIPLAB-api', 'LIPLAB-tts', 'LIPLAB-recognizer', 'LIPLAB-tunnel') {
  $x = Get-ScheduledTask -TaskName $t -ErrorAction SilentlyContinue
  if ($x -and $x.State -ne 'Running' -and $x.State -ne 'Disabled') {
    Write-Log 'watchdog' "$t was $($x.State); starting"
    Start-ScheduledTask -TaskName $t
  }
}
