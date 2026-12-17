# Installs Python dependencies into the two venvs (API, scorer). Long (torch ~ 200 MB): run detached, read logs\pip-*.log.
#   powershell -File install-python-deps.ps1 [-Which api|scorer|both|scorer-gpu]
#   scorer-gpu: venv-scorer-gpu with the CUDA build of the same torch (about 3 GB). run-scorer.ps1 uses it when
#   LIPLAB_SCORER_DEVICE=cuda (SCALE: same scores as the CPU, about 5x the throughput on the RTX 3060).
param([ValidateSet('api','scorer','both','scorer-gpu')][string]$Which = 'both')
. "$PSScriptRoot\lib.ps1"
$ErrorActionPreference = 'Continue'   # pip writes warnings to stderr; judge by exit code instead

function Ensure-Venv([string]$dir) {
  if (-not (Test-Path "$dir\Scripts\python.exe")) { & py -3.12 -m venv $dir; if ($LASTEXITCODE) { throw "venv failed: $dir" } }
}
function Install-Reqs([string]$venv, [string]$reqFile, [string]$log, [string[]]$drop) {
  $py = "$venv\Scripts\python.exe"
  $pattern = '^(' + ($drop -join '|') + ')'
  $tmp = Join-Path $Root ('incoming\req-run-' + (Split-Path $venv -Leaf) + '.txt')
  # drop comments (they contain non-ASCII text) and the packages we do not want on the server
  (Get-Content -LiteralPath $reqFile -Encoding UTF8) | ForEach-Object { ($_ -replace '\s+#.*$', '').Trim() } |
    Where-Object { $_ -ne '' -and -not $_.StartsWith('#') -and $_ -notmatch $pattern } | Set-Content -LiteralPath $tmp -Encoding ASCII
  & $py -m pip install --disable-pip-version-check -q --upgrade pip *>> $log
  & $py -m pip install --disable-pip-version-check -r $tmp *>> $log
  if ($LASTEXITCODE) { "FAILED $venv" | Add-Content $log; exit 1 }
  "DONE $venv" | Add-Content $log
}
if ($Which -in 'api','both') {
  Ensure-Venv "$Root\venv-api"
  Install-Reqs "$Root\venv-api" "$App\apps\api\requirements.txt" "$Root\logs\pip-api.log" @('pytest','python-dotenv')
  & "$Root\venv-api\Scripts\python.exe" -m pip install --disable-pip-version-check -q 'python-dotenv>=1.0' *>> "$Root\logs\pip-api.log"
}
if ($Which -in 'scorer','both') {
  Ensure-Venv "$Root\venv-scorer"
  Install-Reqs "$Root\venv-scorer" "$App\apps\scorer\requirements.txt" "$Root\logs\pip-scorer.log" @('pytest')
}
if ($Which -eq 'scorer-gpu') {
  $gpu = "$Root\venv-scorer-gpu"; $log = "$Root\logs\pip-scorer-gpu.log"
  Ensure-Venv $gpu
  # the CUDA wheel of the pinned torch first (PyPI's Windows wheel is CPU-only), then the rest of the same pins
  & "$gpu\Scripts\python.exe" -m pip install --disable-pip-version-check -q torch==2.14.0 --index-url https://download.pytorch.org/whl/cu130 *>> $log
  if ($LASTEXITCODE) { "FAILED torch cu130" | Add-Content $log; exit 1 }
  Install-Reqs $gpu "$App\apps\scorer\requirements.txt" $log @('pytest','torch')
  & "$gpu\Scripts\python.exe" -c "import torch,sys; ok=torch.cuda.is_available(); print('cuda', ok); sys.exit(0 if ok else 1)" *>> $log
  if ($LASTEXITCODE) { "FAILED no CUDA GPU visible" | Add-Content $log; exit 1 }
}
