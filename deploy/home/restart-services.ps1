# Clean restart of the LIPLAB daemons: stops the task, kills the supervisor scripts AND their child processes
# (Stop-ScheduledTask alone can leave them running, and then two supervisors fight over one port), then starts the task once.
# The API is asked to quit like Ctrl+C first and given up to 10 s (Stop-Graceful in lib.ps1): its shutdown writes the in-memory
# security counters to the database. Only when it does not exit does the Stop-Process -Force below end it, as before.
#   powershell -File restart-services.ps1 [-Only api|scorer|tts|recognizer|tunnel|all]
param([ValidateSet('all', 'api', 'scorer', 'tts', 'recognizer', 'tunnel')][string]$Only = 'all')
. "$PSScriptRoot\lib.ps1"
$ErrorActionPreference = 'Continue'
$map = @{
  api    = @{ Task = 'LIPLAB-api';    Wrapper = 'run-api.ps1';    Child = '*uvicorn serve:app*'; Graceful = $true }
  scorer = @{ Task = 'LIPLAB-scorer'; Wrapper = 'run-scorer.ps1'; Child = '*scorer\run.py*' }
  tts    = @{ Task = 'LIPLAB-tts';    Wrapper = 'run-tts.ps1';    Child = '*ming_server.py*' }
  recognizer = @{ Task = 'LIPLAB-recognizer'; Wrapper = 'run-recognizer.ps1'; Child = '*recognizer\run.py*' }
  tunnel = @{ Task = 'LIPLAB-tunnel'; Wrapper = 'run-tunnel.ps1'; Child = '*cloudflared*' }
}
$names = if ($Only -eq 'all') { 'scorer', 'recognizer', 'api', 'tts', 'tunnel' } else { @($Only) }
foreach ($n in $names) {
  $m = $map[$n]
  $task = Get-ScheduledTask -TaskName $m.Task -ErrorAction SilentlyContinue
  if (-not $task) { continue }
  if ($m.Graceful) {
    Get-CimInstance Win32_Process | Where-Object { $_.CommandLine -and ($_.CommandLine -like $m.Child) -and $_.ProcessId -ne $PID } | ForEach-Object {
      if (Stop-Graceful $_.ProcessId 10) { "$n pid=$($_.ProcessId) stopped gracefully" } else { "$n pid=$($_.ProcessId) still running after 10 s; forcing" }
    }
  }
  Stop-ScheduledTask -TaskName $m.Task -ErrorAction SilentlyContinue
  Get-CimInstance Win32_Process | Where-Object { $_.CommandLine -and ($_.CommandLine -like "*$($m.Wrapper)*") } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
  Start-Sleep -Seconds 1
  Get-CimInstance Win32_Process | Where-Object { $_.CommandLine -and ($_.CommandLine -like $m.Child) -and $_.ProcessId -ne $PID } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
}
Start-Sleep -Seconds 3
foreach ($n in $names) { if ($task = Get-ScheduledTask -TaskName $map[$n].Task -ErrorAction SilentlyContinue) { if ($task.State -ne 'Disabled') { Start-ScheduledTask -TaskName $map[$n].Task; "started $($map[$n].Task)" } } }
