# Registers the boot-time tasks (run as the current user with S4U: starts at boot without a login, no stored password,
# standard (non-elevated) token). Idempotent. Needs an elevated shell.
#   powershell -File install-tasks.ps1 [-WithTunnel] [-Start]
# Tasks: LIPLAB-scorer, LIPLAB-api (at startup, restarted if they fail), LIPLAB-backup (daily 03:30),
# LIPLAB-maintenance (hourly: due jobs + retention), LIPLAB-tunnel (only with -WithTunnel).
param([switch]$WithTunnel, [switch]$Start)
. "$PSScriptRoot\lib.ps1"
New-Item -ItemType Directory -Force "$Root\logs", "$Root\backup\daily" | Out-Null
$me = [Security.Principal.WindowsIdentity]::GetCurrent().Name
$principal = New-ScheduledTaskPrincipal -UserId $me -LogonType S4U -RunLevel Limited

function Register-Daemon([string]$Name, [string]$Script, [int]$DelaySeconds = 0) {
  $act = New-ScheduledTaskAction -Execute 'powershell.exe' -Argument "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$Root\scripts\$Script`""
  $trg = New-ScheduledTaskTrigger -AtStartup
  if ($DelaySeconds -gt 0) { $trg.Delay = "PT${DelaySeconds}S" }
  $set = New-ScheduledTaskSettingsSet -ExecutionTimeLimit ([TimeSpan]::Zero) -RestartCount 999 -RestartInterval (New-TimeSpan -Minutes 1) `
    -MultipleInstances IgnoreNew -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries
  Unregister-ScheduledTask -TaskName $Name -Confirm:$false -ErrorAction SilentlyContinue
  Register-ScheduledTask -TaskName $Name -Action $act -Trigger $trg -Principal $principal -Settings $set -Description 'LIPLAB home server (restarts itself)' | Out-Null
  "registered $Name"
}

Register-Daemon 'LIPLAB-scorer' 'run-scorer.ps1' 15
Register-Daemon 'LIPLAB-api' 'run-api.ps1' 30
if (Test-Path "$Root\tts\server\ming_server.py") { Register-Daemon 'LIPLAB-tts' 'run-tts.ps1' 20 }
if (Test-Path "$Root\secrets\recognizer.env") { Register-Daemon 'LIPLAB-recognizer' 'run-recognizer.ps1' 40 }   # docs/ops/recognizer-desk.md
if ($WithTunnel) { Register-Daemon 'LIPLAB-tunnel' 'run-tunnel.ps1' 45 }

# daily backup 03:30
$bact = New-ScheduledTaskAction -Execute 'powershell.exe' -Argument "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$Root\scripts\backup-db.ps1`""
$btrg = New-ScheduledTaskTrigger -Daily -At '03:30'
$bset = New-ScheduledTaskSettingsSet -ExecutionTimeLimit (New-TimeSpan -Hours 1) -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries
Unregister-ScheduledTask -TaskName 'LIPLAB-backup' -Confirm:$false -ErrorAction SilentlyContinue
Register-ScheduledTask -TaskName 'LIPLAB-backup' -Action $bact -Trigger $btrg -Principal $principal -Settings $bset -Description 'LIPLAB daily pg_dump (keep 7, copy to lab-black)' | Out-Null
'registered LIPLAB-backup'

# hourly maintenance: due jobs (account purge after the grace period) + retention (docs/ops/retention.md)
$mact = New-ScheduledTaskAction -Execute 'powershell.exe' -Argument "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$Root\scripts\run-maintenance.ps1`""
$mtrg = New-ScheduledTaskTrigger -Once -At ((Get-Date).Date.AddMinutes(17)) -RepetitionInterval (New-TimeSpan -Hours 1) -RepetitionDuration (New-TimeSpan -Days 3650)
$mset = New-ScheduledTaskSettingsSet -ExecutionTimeLimit (New-TimeSpan -Minutes 30) -MultipleInstances IgnoreNew -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries
Unregister-ScheduledTask -TaskName 'LIPLAB-maintenance' -Confirm:$false -ErrorAction SilentlyContinue
Register-ScheduledTask -TaskName 'LIPLAB-maintenance' -Action $mact -Trigger $mtrg -Principal $principal -Settings $mset -Description 'LIPLAB hourly: due jobs + retention' | Out-Null
'registered LIPLAB-maintenance'

# watchdog every minute as SYSTEM (can start the PostgreSQL service); a Disabled task (e.g. the tunnel switched off on purpose) is left alone
$wact = New-ScheduledTaskAction -Execute 'powershell.exe' -Argument "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$Root\scripts\ensure-services.ps1`""
$wtrg = New-ScheduledTaskTrigger -Once -At (Get-Date).Date -RepetitionInterval (New-TimeSpan -Minutes 1) -RepetitionDuration (New-TimeSpan -Days 3650)
$wset = New-ScheduledTaskSettingsSet -ExecutionTimeLimit (New-TimeSpan -Minutes 5) -MultipleInstances IgnoreNew -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries
$wpr = New-ScheduledTaskPrincipal -UserId 'SYSTEM' -LogonType ServiceAccount -RunLevel Highest
Unregister-ScheduledTask -TaskName 'LIPLAB-watchdog' -Confirm:$false -ErrorAction SilentlyContinue
Register-ScheduledTask -TaskName 'LIPLAB-watchdog' -Action $wact -Trigger $wtrg -Principal $wpr -Settings $wset -Description 'LIPLAB: start stopped services/tasks' | Out-Null
'registered LIPLAB-watchdog'

if ($Start) {
  Start-ScheduledTask -TaskName 'LIPLAB-scorer'
  Start-ScheduledTask -TaskName 'LIPLAB-api'
  if (Get-ScheduledTask -TaskName 'LIPLAB-tts' -ErrorAction SilentlyContinue) { Start-ScheduledTask -TaskName 'LIPLAB-tts' }
  if ($WithTunnel) { Start-ScheduledTask -TaskName 'LIPLAB-tunnel' }
  'started'
}
