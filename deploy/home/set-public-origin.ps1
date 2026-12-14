# After the owner's domain is on Cloudflare and the tunnel is registered: point the server at its public https address.
#   powershell -File set-public-origin.ps1 -HostName home.example.com
# Rewrites the origin lines of config\home.env, sets the Cloudflare client-IP header, restarts the API task.
param([Parameter(Mandatory = $true)][string]$HostName, [switch]$NoRestart)
. "$PSScriptRoot\lib.ps1"
if ($HostName -notmatch '^[a-z0-9]([a-z0-9.-]*[a-z0-9])?$' -or $HostName -notmatch '\.') { throw "not a host name: $HostName" }
$file = "$Root\config\home.env"
$origin = "https://$HostName"
$lines = Get-Content -LiteralPath $file -Encoding UTF8 | Where-Object { $_ -notmatch '^(LIPLAB_PUBLIC_BASE_URL|LIPLAB_CORS_ORIGINS|LIPLAB_SAME_ORIGINS|LIPLAB_TRUSTED_IP_HEADER)=' }
$lines += "LIPLAB_PUBLIC_BASE_URL=$origin"
$lines += "LIPLAB_CORS_ORIGINS=[`"$origin`"]"
$lines += "LIPLAB_SAME_ORIGINS=[`"$origin`"]"
$lines += 'LIPLAB_TRUSTED_IP_HEADER=cf-connecting-ip'
Set-Content -LiteralPath $file -Value $lines -Encoding UTF8
"home.env now uses $origin"
if (-not $NoRestart) {
  Stop-ScheduledTask -TaskName 'LIPLAB-api' -ErrorAction SilentlyContinue
  Get-CimInstance Win32_Process | Where-Object { $_.CommandLine -match 'uvicorn serve:app' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force }
  Start-ScheduledTask -TaskName 'LIPLAB-api'
  'API restarted'
}
