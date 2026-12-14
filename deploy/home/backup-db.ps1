# Daily database backup: pg_dump (custom format) + sha256 + verify, keep the newest 7 on this PC, then copy the newest
# file to lab-black (cnsai@100.87.95.61, tailnet) with the backup-only key secrets\id_backup (lab-black allows it from desk's tailnet IP only). Exit code is not 0 when the dump fails; the copy is best effort (a missing
# copy writes logs\backup-copy-FAILED.txt, the local backup still counts).
# The dump holds ENCRYPTED personal data; the keys (secrets\api.env) are NOT in it and must be backed up separately.
param([int]$Keep = 7, [string]$RemoteHost = 'cnsai@100.87.95.61', [string]$RemoteDir = 'liplab-home-backup', [switch]$NoCopy)
. "$PSScriptRoot\lib.ps1"
$ErrorActionPreference = 'Continue'
Import-EnvFile "$Root\secrets\api.env"
$dest = "$Root\backup\daily"
New-Item -ItemType Directory -Force $dest | Out-Null
Protect-Path "$Root\backup"   # dumps: only SYSTEM, Administrators and the server user (was: every signed-in Windows account could read/delete)
$env:PYTHONPATH = "$App\apps\api\src"
& $ApiPy "$App\apps\api\scripts\dbtool.py" backup --dest $dest --keep $Keep --pg-bin $PgBin
$code = $LASTEXITCODE
if ($code -ne 0) {
  Set-Content "$Root\logs\backup-FAILED.txt" ("{0:yyyy-MM-dd HH:mm:ss} dbtool backup exit {1}" -f (Get-Date), $code)
  Write-Log 'backup' "FAILED exit $code"
  exit $code
}
Remove-Item "$Root\logs\backup-FAILED.txt" -ErrorAction SilentlyContinue
$latest = Get-ChildItem $dest -Filter 'liplab-*.dump' | Sort-Object Name -Descending | Select-Object -First 1
Write-Log 'backup' "ok $($latest.Name) $($latest.Length) bytes"
if (-not $NoCopy -and $latest) {
  $ok = $true
  foreach ($f in @($latest.FullName, "$($latest.FullName).sha256")) {
    & scp.exe -q -i "$Root\secrets\id_backup" -o IdentitiesOnly=yes -o BatchMode=yes -o ConnectTimeout=15 -o StrictHostKeyChecking=accept-new -o UserKnownHostsFile="$Root\secrets\known_hosts" $f "${RemoteHost}:$RemoteDir/" 2>$null
    if ($LASTEXITCODE -ne 0) { $ok = $false }
  }
  if ($ok) { Remove-Item "$Root\logs\backup-copy-FAILED.txt" -ErrorAction SilentlyContinue; Write-Log 'backup' "copied to ${RemoteHost}:$RemoteDir" }
  else { Set-Content "$Root\logs\backup-copy-FAILED.txt" ("{0:yyyy-MM-dd HH:mm:ss} scp to {1} failed" -f (Get-Date), $RemoteHost); Write-Log 'backup' "copy to $RemoteHost FAILED" }
}
exit 0
