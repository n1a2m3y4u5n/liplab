# Clean restart of the LIPLAB daemons: stops the task, kills the supervisor scripts AND their child processes
# (Stop-ScheduledTask alone can leave them running, and then two supervisors fight over one port), then starts the task once.
#   powershell -File restart-services.ps1 [-Only api|scorer|tts|recognizer|tunnel|all]
param([ValidateSet('all', 'api', 'scorer', 'tts', 'recognizer', 'tunnel')][string]$Only = 'all')
. "$PSScriptRoot\lib.ps1"
$ErrorActionPreference = 'Continue'
$map = @{
  api    = @{ Task = 'LIPLAB-api';    Wrapper = 'run-api.ps1';    Child = '*uvicorn serve:app*' }
  scorer = @{ Task = 'LIPLAB-scorer'; Wrapper = 'run-scorer.ps1'; Child = '*scorer\run.py*' }
  tts    = @{ Task = 'LIPLAB-tts';    Wrapper = 'run-tts.ps1';    Child = '*ming_server.py*' }
  recognizer = @{ Task = 'LIPLAB-recognizer'; Wrapper = 'run-recognizer.ps1'; Child = '*recognizer
un.py*' }
  tunnel = @{ Task = 'LIPLAB-tunnel'; Wrapper = 'run-tunnel.ps1'; Child = '*cloudflared*' }
}
$names = if ($Only -eq 'all') { 'scorer', 'recognizer', 'api', 'tts', 'tunnel' } else { @($Only) }
foreach ($n in $names) {
  $m = $map[$n]
  $task = Get-ScheduledTask -TaskName $m.Task -ErrorAction SilentlyContinue
  if (-not $task) { continue }
  Stop-ScheduledTask -TaskName $m.Task -ErrorAction SilentlyContinue
  Get-CimInstance Win32_Process | Where-Object { $_.CommandLine -and ($_.CommandLine -like "*$($m.Wrapper)*") } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
  Start-Sleep -Seconds 1
  Get-CimInstance Win32_Process | Where-Object { $_.CommandLine -and ($_.CommandLine -like $m.Child) -and $_.ProcessId -ne $PID } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
}
Start-Sleep -Seconds 3
foreach ($n in $names) { if ($task = Get-ScheduledTask -TaskName $map[$n].Task -ErrorAction SilentlyContinue) { if ($task.State -ne 'Disabled') { Start-ScheduledTask -TaskName $map[$n].Task; "started $($map[$n].Task)" } } }
