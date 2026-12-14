# On desk: put an app screen bundle (zip) in app-update\ and re-sign latest.json. Keeps the 3 newest bundles.
#   publish-ota.ps1 -Zip C:\liplab-server\incoming\ota.zip -Version 2026.12.14.1530-abc1234 -MinNative 1
# Called by deploy/home/push-home.sh (--code) after the code is pushed. Safe to run again.
param([Parameter(Mandatory = $true)][string]$Zip, [Parameter(Mandatory = $true)][string]$Version, [int]$MinNative = 1)
. "$PSScriptRoot\lib.ps1"
Import-EnvFile "$Root\config\home.env"
$base = ($env:LIPLAB_PUBLIC_BASE_URL).TrimEnd('/') + '/app-update'
& $ApiPy -I (Join-Path $PSScriptRoot 'ota_tools.py') publish --dir (Join-Path $Root 'app-update') --secrets (Join-Path $Root 'secrets') --zip $Zip --version $Version --min-native $MinNative --base $base
if ($LASTEXITCODE) { throw 'publish failed' }
Write-Log 'ota' "published $Version"
