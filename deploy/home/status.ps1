# One-screen health check for the home server. No secrets, no personal data.
. "$PSScriptRoot\lib.ps1"
$ErrorActionPreference = 'Continue'
'--- services / tasks'
Get-Service liplab-pg -ErrorAction SilentlyContinue | ForEach-Object { "service {0}: {1}" -f $_.Name, $_.Status }
foreach ($t in 'LIPLAB-scorer', 'LIPLAB-api', 'LIPLAB-tunnel', 'LIPLAB-backup') {
  $x = Get-ScheduledTask -TaskName $t -ErrorAction SilentlyContinue
  if ($x) { $i = Get-ScheduledTaskInfo -TaskName $t; "task {0}: {1} (last result {2})" -f $t, $x.State, $i.LastTaskResult }
}
'--- listening sockets (only what we expect)'
Get-NetTCPConnection -State Listen | Where-Object { $_.LocalPort -in 22, 5432, 8000, 8080, 8100 } |
  Sort-Object LocalPort | ForEach-Object { "{0}:{1}" -f $_.LocalAddress, $_.LocalPort }
'--- health'
try { (Invoke-WebRequest -UseBasicParsing http://127.0.0.1:8000/api/v1/health -TimeoutSec 5).Content } catch { "api: $($_.Exception.Message)" }
try { (Invoke-WebRequest -UseBasicParsing http://127.0.0.1:8100/health -TimeoutSec 5).Content } catch { "scorer: $($_.Exception.Message)" }
'--- memory (MB, working set)'
Get-CimInstance Win32_Process | Where-Object { $_.Name -in 'python.exe', 'postgres.exe', 'cloudflared.exe' } |
  Group-Object { "{0} {1}" -f $_.Name, ($(if ($_.CommandLine -match 'run\.py') { 'scorer' } elseif ($_.CommandLine -match 'uvicorn') { 'api' } else { '' })) } |
  ForEach-Object { "{0}: {1} MB ({2} proc)" -f $_.Name.Trim(), [int](($_.Group | Measure-Object WorkingSetSize -Sum).Sum / 1MB), $_.Count }
$os = Get-CimInstance Win32_OperatingSystem
"free RAM: {0} MB of {1} MB" -f [int]($os.FreePhysicalMemory / 1KB), [int]($os.TotalVisibleMemorySize / 1KB)
'--- disk / backup'
Get-PSDrive C | ForEach-Object { "C: free {0} GB" -f [int]($_.Free / 1GB) }
Get-ChildItem "$Root\backup\daily" -Filter '*.dump' -ErrorAction SilentlyContinue | Sort-Object Name -Descending | Select-Object -First 3 | ForEach-Object { "{0} {1} KB" -f $_.Name, [int]($_.Length / 1KB) }
foreach ($f in 'backup-FAILED.txt', 'backup-copy-FAILED.txt', 'backup-photos-FAILED.txt') { if (Test-Path "$Root\logs\$f") { "WARNING: $f exists" } }
