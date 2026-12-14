# Cloudflare Tunnel (outbound only; no inbound port). Started at boot by the task "LIPLAB-tunnel" (install-tasks.ps1 -WithTunnel).
# See cloudflared\README.md and docs/ops/home-server.md.
. "$PSScriptRoot\lib.ps1"
$cfg = "$Root\cloudflared.yml"
if (-not (Test-Path $cfg)) { throw "no $cfg - create it from config.yml.example (tunnel id + credentials file path; see cloudflared\config.yml.example)" }
Start-Supervised -Name 'tunnel' -Exe "$Root\bin\cloudflared.exe" -ArgList @('tunnel', '--no-autoupdate', '--config', $cfg, 'run') -WorkDir $Root
