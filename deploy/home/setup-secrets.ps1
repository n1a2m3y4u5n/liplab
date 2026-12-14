# Creates secrets\api.env and secrets\scorer.env once (keys + database URL + scorer token). Never prints values.
# Refuses to overwrite: losing or replacing the KEK makes encrypted columns unreadable. Back these files up separately
# (NOT together with the database backups).
param([switch]$Force)
. "$PSScriptRoot\lib.ps1"
$secrets = Join-Path $Root 'secrets'
$apiEnv = "$secrets\api.env"; $scEnv = "$secrets\scorer.env"
if ((Test-Path $apiEnv) -and -not $Force) { 'api.env already exists - keeping it (use -Force only on a fresh database)'; exit 0 }
$pw = (Get-Content -LiteralPath "$secrets\pg-app.pw" -Raw).Trim()
$lines = @(
  'LIPLAB_KEK_ACTIVE=v1',
  "LIPLAB_KEK_V1=$(New-Key32)",
  "LIPLAB_BIDX_KEY=$(New-Key32)",
  "LIPLAB_IP_HMAC_KEY=$(New-Key32)",
  "LIPLAB_DATABASE_URL=postgresql+asyncpg://liplab:$pw@127.0.0.1:5432/liplab"
)
Set-Content -LiteralPath $apiEnv -Value $lines -Encoding ASCII
if (-not (Test-Path $scEnv) -or $Force) { Set-Content -LiteralPath $scEnv -Value @("LIPLAB_SCORER_TOKEN=$(New-Key32)") -Encoding ASCII }
Protect-Path $secrets
'secrets written (names only): LIPLAB_KEK_ACTIVE, LIPLAB_KEK_V1, LIPLAB_BIDX_KEY, LIPLAB_IP_HMAC_KEY, LIPLAB_DATABASE_URL, LIPLAB_SCORER_TOKEN'
