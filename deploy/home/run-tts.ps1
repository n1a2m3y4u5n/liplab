# Ming-3.0 TTS service on 127.0.0.1:8200 (1 worker, RTX 3060). Sentences without pre-generated audio are made here (API: POST /api/v1/tts).
. "$PSScriptRoot\lib.ps1"
Import-EnvFile "$Root\config\home.env"
$TtsRoot = "$Root\tts"
$TtsPy = Join-Path $Root 'venv-tts\Scripts\python.exe'
$env:LIPLAB_TTS_ROOT = $TtsRoot
$env:PYTHONUNBUFFERED = '1'
Start-Supervised -Name 'tts' -Exe $TtsPy -ArgList @("$TtsRoot\server\ming_server.py", '--port', '8200') -WorkDir "$TtsRoot\server" -MaxMB 6144
