# One-time TTS install on desk (run on desk, elevated not required). Needs: C:\liplab-server\incoming\tts-pack.tar (Ming source + model cache + refs, made on main-desk).
#   powershell -File setup-tts.ps1
. "$PSScriptRoot\lib.ps1"
$ErrorActionPreference = 'Stop'
$T = "$Root\tts"
New-Item -ItemType Directory -Force $T, "$T\server", "$T\cache" | Out-Null
if ((Test-Path "$Root\incoming\tts-pack.tar") -and -not (Test-Path "$T\refs\ref_M_trim.wav")) { tar -xf "$Root\incoming\tts-pack.tar" -C $T }
Copy-Item "$PSScriptRoot\..\tts\*.py" "$T\server\" -Force -ErrorAction SilentlyContinue
Copy-Item "$PSScriptRoot\tts\*.py" "$T\server\" -Force -ErrorAction SilentlyContinue
$cfg = Get-Content "$Root\venv-scorer\pyvenv.cfg" | Select-String '^home'
$py = (($cfg -split '=')[1]).Trim() + '\python.exe'
if (-not (Test-Path "$Root\venv-tts\Scripts\python.exe")) { & $py -m venv "$Root\venv-tts" }
$vp = "$Root\venv-tts\Scripts\python.exe"
& $vp -m pip install --upgrade pip
& $vp -m pip install torch==2.7.1 torchaudio==2.7.1 --index-url https://download.pytorch.org/whl/cu128
& $vp -m pip install transformers==4.46.3 tokenizers accelerate==1.3.0 huggingface_hub numpy soundfile tqdm loguru x_transformers==2.9.2 diffusers==0.33.0 onnxruntime inflect einops packaging fastapi uvicorn pydantic pyloudnorm lameenc av
'tts install done'
