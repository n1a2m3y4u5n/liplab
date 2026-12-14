# One-time on desk: folder for app screen-bundle updates (OTA) + signing key pair. Prints ONLY the public key.
# The private key stays in secrets\ota-private.pem (owner/SYSTEM/Administrators only). Never print or copy it.
#   ssh desk "powershell -NoProfile -ExecutionPolicy Bypass -File C:\liplab-server\scripts\setup-ota.ps1"
. "$PSScriptRoot\lib.ps1"
$upd = Join-Path $Root 'app-update'
New-Item -ItemType Directory -Force -Path (Join-Path $upd 'bundles') | Out-Null
New-Item -ItemType Directory -Force -Path (Join-Path $Root 'secrets') | Out-Null
$pub = & $ApiPy -I (Join-Path $PSScriptRoot 'ota_tools.py') keygen --secrets (Join-Path $Root 'secrets')
if ($LASTEXITCODE) { throw 'keygen failed' }
# Protect-Path uses (OI)(CI) (folders only): on a single file it left an EMPTY ACL (nobody could read the key). Use file-style grants.
$key = Join-Path $Root 'secrets\ota-private.pem'
$sid = [Security.Principal.WindowsIdentity]::GetCurrent().User.Value
& icacls $key /inheritance:r /grant:r "*S-1-5-18:F" "*S-1-5-32-544:F" "*${sid}:F" | Out-Null
if ($LASTEXITCODE) { throw 'icacls failed for the signing key' }
Write-Output "OTA_PUBLIC_KEY=$pub"
