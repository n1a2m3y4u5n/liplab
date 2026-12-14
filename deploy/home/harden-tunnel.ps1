# Adds the task-SEC origin settings to C:\liplab-server\cloudflared.yml if they are missing (keeps tunnel id and
# ingress as they are), then restarts the tunnel task. Idempotent. Prints no secrets.
. "$PSScriptRoot\lib.ps1"
$cfg = "$Root\cloudflared.yml"
$text = Get-Content -LiteralPath $cfg -Raw
if ($text -notmatch '(?m)^originRequest:') {
  $block = "metrics: 127.0.0.1:20241`r`noriginRequest:`r`n  connectTimeout: 10s`r`n  tcpKeepAlive: 30s`r`n  keepAliveConnections: 64`r`n  keepAliveTimeout: 60s`r`n  noHappyEyeballs: true`r`n"
  Copy-Item -LiteralPath $cfg "$cfg.bak" -Force
  $text = $text -replace '(?m)^(ingress:)', ($block + '$1')
  Set-Content -LiteralPath $cfg -Value $text -NoNewline -Encoding ASCII
  'cloudflared.yml: origin settings added (backup cloudflared.yml.bak)'
} else { 'cloudflared.yml: origin settings already present' }
& "$Root\bin\cloudflared.exe" tunnel --config $cfg ingress validate
if ($LASTEXITCODE) { throw 'ingress validate failed - restore cloudflared.yml.bak' }
Stop-ScheduledTask LIPLAB-tunnel; Get-Process cloudflared -ErrorAction SilentlyContinue | Stop-Process -Force; Start-ScheduledTask LIPLAB-tunnel
'tunnel restarted'
