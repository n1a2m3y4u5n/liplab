# Speech recognizer (faster-whisper large-v3-turbo on the desk GPU) on 127.0.0.1:8300 (1 worker). Supervised; restarted if it passes 3 GB RAM.
# Task LIPLAB-recognizer (install-tasks registers it once secrets\recognizer.env exists). Off switch: drop LIPLAB_RECOGNIZER_URL from secrets\api.env and restart the API.
. "$PSScriptRoot\lib.ps1"
Import-EnvFile "$Root\config\home.env"
Import-EnvFile "$Root\secrets\recognizer.env"   # LIPLAB_RECOGNIZER_TOKEN (same value the API reads)
$env:LIPLAB_RECOGNIZER_MODELS_DIR = "$Root\asr\models"
$env:PYTHONUNBUFFERED = '1'
$env:PYTHONUTF8 = '1'
$AsrPy = Join-Path $Root 'venv-asr\Scripts\python.exe'
Start-Supervised -Name 'recognizer' -Exe $AsrPy -ArgList @("$App\apps\recognizer\run.py") -WorkDir "$App\apps\recognizer" -MaxMB 3072
