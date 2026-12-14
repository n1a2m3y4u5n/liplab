# One-time on desk: folder for app screen-bundle updates (OTA) + signing key pair. Prints ONLY the public key.
# The private key stays in secrets\ota-private.pem (owner/SYSTEM/Administrators only). Never print or copy it.
#   ssh desk "powershell -NoProfile -ExecutionPolicy Bypass -File C:\liplab-server\scripts\setup-ota.ps1"
. "$PSScriptRoot\lib.ps1"
$upd = Join-Path $Root 'app-update'
New-Item -ItemType Directory -Force -Path (Join-Path $upd 'bundles') | Out-Null
New-Item -ItemType Directory -Force -Path (Join-Path $Root 'secrets') | Out-Null
$pub = & $ApiPy -I (Join-Path $PSScriptRoot 'ota_tools.py') keygen --secrets (Join-Path $Root 'secrets')
if ($LASTEXITCODE) { throw 'keygen failed' }
Protect-Path (Join-Path $Root 'secrets\ota-private.pem')
Write-Output "OTA_PUBLIC_KEY=$pub"
