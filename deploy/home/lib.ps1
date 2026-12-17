# Shared helpers for the LIPLAB home-server scripts. ASCII only on purpose:
# Windows PowerShell 5.1 reads BOM-less .ps1 files as ANSI, so non-ASCII text would be garbled.
$ErrorActionPreference = 'Stop'
$Root = if ($env:LIPLAB_SERVER_ROOT) { $env:LIPLAB_SERVER_ROOT } else { 'C:\liplab-server' }
$App = Join-Path $Root 'app'
$PgBin = Join-Path $Root 'pg\pgsql\bin'
$ApiPy = Join-Path $Root 'venv-api\Scripts\python.exe'
$ScorerPy = Join-Path $Root 'venv-scorer\Scripts\python.exe'

# KEY=VALUE lines (no inline comments, no export). Values are set for this process only.
function Import-EnvFile([string]$Path) {
  if (-not (Test-Path -LiteralPath $Path)) { throw "missing env file: $Path" }
  foreach ($line in Get-Content -LiteralPath $Path -Encoding UTF8) {
    $t = $line.Trim()
    if ($t -eq '' -or $t.StartsWith('#')) { continue }
    $i = $t.IndexOf('=')
    if ($i -lt 1) { continue }
    $name = $t.Substring(0, $i).Trim()
    $val = $t.Substring($i + 1).Trim()
    if ($val.Length -ge 2 -and (($val[0] -eq '"' -and $val[-1] -eq '"') -or ($val[0] -eq "'" -and $val[-1] -eq "'"))) { $val = $val.Substring(1, $val.Length - 2) }
    [Environment]::SetEnvironmentVariable($name, $val, 'Process')
  }
}

# Only this user, SYSTEM and Administrators may read the file/folder.
function Protect-Path([string]$Path) {
  $sid = [Security.Principal.WindowsIdentity]::GetCurrent().User.Value
  & icacls $Path /inheritance:r /grant:r "*S-1-5-18:(OI)(CI)F" "*S-1-5-32-544:(OI)(CI)F" "*${sid}:(OI)(CI)F" | Out-Null
  if ($LASTEXITCODE) { throw "icacls failed for $Path" }
}

function New-Key32 { $b = New-Object byte[] 32; [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($b); [Convert]::ToBase64String($b).TrimEnd('=').Replace('+', '-').Replace('/', '_') }
function New-Password([int]$n = 32) { $c = 'abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789'; $b = New-Object byte[] $n; [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($b); -join ($b | ForEach-Object { $c[$_ % $c.Length] }) }

function Write-Log([string]$Name, [string]$Msg) {
  Add-Content -LiteralPath (Join-Path $Root "logs\$Name.log") -Value ("{0:yyyy-MM-dd HH:mm:ss} {1}" -f (Get-Date), $Msg)
}

# Keep log files small: when a file passes MaxMB, keep one old copy.
function Rotate-Log([string]$Path, [int]$MaxMB = 5) {
  if ((Test-Path -LiteralPath $Path) -and ((Get-Item -LiteralPath $Path).Length -gt $MaxMB * 1MB)) {
    Move-Item -LiteralPath $Path "$Path.1" -Force
  }
}

# Ask a console process to quit like Ctrl+C and wait up to $Seconds for it to be gone. Returns $true when it is gone.
# uvicorn then runs the app shutdown (the API writes its in-memory security counters). When it returns $false the caller
# falls back to Stop-Process -Force, which is what restarts always did before.
function Stop-Graceful([int]$ProcessId, [int]$Seconds = 10) {
  if (-not (Get-Process -Id $ProcessId -ErrorAction SilentlyContinue)) { return $true }
  try {
    Start-Process -FilePath 'powershell.exe' -WindowStyle Hidden -Wait -ArgumentList @('-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', (Join-Path $PSScriptRoot 'stop-graceful.ps1'), '-ProcessId', $ProcessId) | Out-Null
  } catch { }
  $until = (Get-Date).AddSeconds($Seconds)
  while ((Get-Date) -lt $until) {
    if (-not (Get-Process -Id $ProcessId -ErrorAction SilentlyContinue)) { return $true }
    Start-Sleep -Milliseconds 250
  }
  return (-not (Get-Process -Id $ProcessId -ErrorAction SilentlyContinue))
}

# Run a program forever: restart it when it exits (or when it uses more than MaxMB of memory).
# Standard output/error go to logs\<Name>.out.log / .err.log (rotated at start).
function Start-Supervised([string]$Name, [string]$Exe, [string[]]$ArgList, [string]$WorkDir, [int]$MaxMB = 0, [scriptblock]$Before = $null) {
  $out = Join-Path $Root "logs\$Name.out.log"
  $err = Join-Path $Root "logs\$Name.err.log"
  while ($true) {
    Rotate-Log $out; Rotate-Log $err
    if ($Before) {
      try { & $Before } catch { Write-Log 'supervisor' "$Name pre-start step failed: $($_.Exception.Message)"; Start-Sleep -Seconds 30; continue }
    }
    $t0 = Get-Date
    $p = Start-Process -FilePath $Exe -ArgumentList $ArgList -WorkingDirectory $WorkDir -NoNewWindow -PassThru -RedirectStandardOutput $out -RedirectStandardError $err
    Write-Log 'supervisor' "$Name started pid=$($p.Id)"
    while (-not $p.HasExited) {
      Start-Sleep -Seconds 15
      $p.Refresh()
      if ($MaxMB -gt 0 -and -not $p.HasExited -and ($p.WorkingSet64 / 1MB) -gt $MaxMB) {
        Write-Log 'supervisor' "$Name used more than $MaxMB MB; restarting"
        Stop-Process -Id $p.Id -Force
      }
    }
    $secs = [int]((Get-Date) - $t0).TotalSeconds
    Write-Log 'supervisor' "$Name exited code=$($p.ExitCode) after ${secs}s"
    Start-Sleep -Seconds $(if ($secs -lt 20) { 30 } else { 5 })
  }
}
