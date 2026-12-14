# On desk: go back to the previous screen bundle (apps switch on their next check), or to a named one with -To.
#   ssh desk "powershell -NoProfile -ExecutionPolicy Bypass -File C:\liplab-server\scripts\rollback-ota.ps1"
param([string]$To = '')
. "$PSScriptRoot\lib.ps1"
Import-EnvFile "$Root\config\home.env"
$base = ($env:LIPLAB_PUBLIC_BASE_URL).TrimEnd('/') + '/app-update'
$a = @('-I', (Join-Path $PSScriptRoot 'ota_tools.py'), 'rollback', '--dir', (Join-Path $Root 'app-update'), '--secrets', (Join-Path $Root 'secrets'), '--base', $base)
if ($To) { $a += @('--to', $To) }
& $ApiPy @a
if ($LASTEXITCODE) { throw 'rollback failed' }
& $ApiPy -I (Join-Path $PSScriptRoot 'ota_tools.py') status --dir (Join-Path $Root 'app-update')
Write-Log 'ota' "rollback $To"
