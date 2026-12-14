# One-time host settings for an always-on home server. Needs an elevated shell. Idempotent.
#   - no sleep / hibernate (power plan "on AC"), hibernate (and fast startup) off
#   - Windows Update active hours 08:00-02:00 (the longest range Windows allows is 18 h) -> restarts land 02:00-08:00
#   - firewall: allow TCP 8080 from the Tailscale range only; show nothing else is open
#   - tailnet-only front door: 100.64.x.x:8080 -> 127.0.0.1:8000 (netsh portproxy; the API itself stays on 127.0.0.1)
# It never opens a router port and never uses `tailscale funnel`.
param([int]$TailnetPort = 8080, [int]$ApiPort = 8000)
. "$PSScriptRoot\lib.ps1"
$ErrorActionPreference = 'Continue'

# power
& powercfg /change standby-timeout-ac 0 | Out-Null
& powercfg /change standby-timeout-dc 0 | Out-Null
& powercfg /change hibernate-timeout-ac 0 | Out-Null
& powercfg /change hibernate-timeout-dc 0 | Out-Null
& powercfg /hibernate off | Out-Null
'power: sleep/hibernate off'

# Windows Update: manual active hours (Home edition has no policy, so use the user setting keys)
$ux = 'HKLM:\SOFTWARE\Microsoft\WindowsUpdate\UX\Settings'
New-Item -Path $ux -Force | Out-Null
Set-ItemProperty -Path $ux -Name SmartActiveHoursState -Value 0 -Type DWord
Set-ItemProperty -Path $ux -Name ActiveHoursStart -Value 8 -Type DWord
Set-ItemProperty -Path $ux -Name ActiveHoursEnd -Value 2 -Type DWord
'updates: active hours 08:00-02:00'

# tailnet front door
$ts = (& tailscale ip -4 2>$null | Select-Object -First 1)
if (-not $ts) { throw 'no Tailscale IPv4 address; is Tailscale running?' }
& netsh interface portproxy delete v4tov4 listenaddress=$ts listenport=$TailnetPort 2>$null | Out-Null
& netsh interface portproxy add v4tov4 listenaddress=$ts listenport=$TailnetPort connectaddress=127.0.0.1 connectport=$ApiPort | Out-Null
Get-NetFirewallRule -DisplayName 'LIPLAB tailnet web' -ErrorAction SilentlyContinue | Remove-NetFirewallRule
New-NetFirewallRule -DisplayName 'LIPLAB tailnet web' -Direction Inbound -Action Allow -Protocol TCP -LocalPort $TailnetPort -RemoteAddress '100.64.0.0/10' -Profile Any | Out-Null
"tailnet: ${ts}:$TailnetPort -> 127.0.0.1:$ApiPort (firewall: Tailscale range only)"
& netsh interface portproxy show v4tov4
