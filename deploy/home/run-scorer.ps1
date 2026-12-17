# Pronunciation reference-score service on 127.0.0.1:8100 (workers from home.env). Supervised; restarted if it passes 4.5 GB
# (SCORER3 12-18: w2v-BERT 세 번째 모델을 GPU 에 올리면 프로세스 메모리 +0.2~0.5GB, 감시 상한 3.5→4.5GB).
. "$PSScriptRoot\lib.ps1"
Import-EnvFile "$Root\config\home.env"
Import-EnvFile "$Root\secrets\scorer.env"
$env:LIPLAB_DGOP_DIR = "$App\models"
$env:PYTHONUNBUFFERED = '1'
# GPU (SCALE): LIPLAB_SCORER_DEVICE=cuda + venv-scorer-gpu (install-python-deps.ps1 -Which scorer-gpu). Without that
# venv the CPU venv runs; the scorer itself falls back to the CPU if torch sees no GPU.
$py = $ScorerPy
if ($env:LIPLAB_SCORER_DEVICE -eq 'cuda' -and (Test-Path "$Root\venv-scorer-gpu\Scripts\python.exe")) { $py = "$Root\venv-scorer-gpu\Scripts\python.exe" }
Start-Supervised -Name 'scorer' -Exe $py -ArgList @("$App\apps\scorer\run.py") -WorkDir "$App\apps\scorer" -MaxMB 4608
