# Pronunciation reference-score service on 127.0.0.1:8100 (1 worker). Supervised; restarted if it passes 3.5 GB.
. "$PSScriptRoot\lib.ps1"
Import-EnvFile "$Root\config\home.env"
Import-EnvFile "$Root\secrets\scorer.env"
$env:LIPLAB_DGOP_DIR = "$App\models"
$env:PYTHONUNBUFFERED = '1'
Start-Supervised -Name 'scorer' -Exe $ScorerPy -ArgList @("$App\apps\scorer\run.py") -WorkDir "$App\apps\scorer" -MaxMB 3584
