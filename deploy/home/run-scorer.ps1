# Pronunciation reference-score service on 127.0.0.1:8100 (workers from home.env). Supervised; restarted if it passes 3.5 GB.
. "$PSScriptRoot\lib.ps1"
Import-EnvFile "$Root\config\home.env"
Import-EnvFile "$Root\secrets\scorer.env"
$env:LIPLAB_DGOP_DIR = "$App\models"
$env:PYTHONUNBUFFERED = '1'
# GPU (SCALE): LIPLAB_SCORER_DEVICE=cuda + venv-scorer-gpu (install-python-deps.ps1 -Which scorer-gpu). Without that
# venv the CPU venv runs; the scorer itself falls back to the CPU if torch sees no GPU.
$py = $ScorerPy
if ($env:LIPLAB_SCORER_DEVICE -eq 'cuda' -and (Test-Path "$Root\venv-scorer-gpu\Scripts\python.exe")) { $py = "$Root\venv-scorer-gpu\Scripts\python.exe" }
Start-Supervised -Name 'scorer' -Exe $py -ArgList @("$App\apps\scorer\run.py") -WorkDir "$App\apps\scorer" -MaxMB 3584
