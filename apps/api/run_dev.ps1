# Starts the LIPLAB API on http://127.0.0.1:8000 (dev keys, migrations, uvicorn --reload). Localhost only.
$ErrorActionPreference = "Stop"
Set-Location -Path $PSScriptRoot
& "$PSScriptRoot\.venv\Scripts\python.exe" "$PSScriptRoot\dev.py" @args
