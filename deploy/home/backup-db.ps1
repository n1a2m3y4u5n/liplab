# Daily database backup: pg_dump (custom format) + sha256 + verify, keep the newest 7 on this PC, then copy the newest
# file to lab-black (cnsai@100.87.95.61, tailnet) with the backup-only key secrets\id_backup (lab-black allows it from desk's tailnet IP only). Exit code is not 0 when the dump fails; the copy is best effort (a missing
# copy writes logs\backup-copy-FAILED.txt, the local backup still counts).
# The dump holds ENCRYPTED personal data; the keys (secrets\api.env) are NOT in it and must be backed up separately.
# Notice photos (LIPLAB_NOTICE_IMAGES_DIR, default $Root\notice-img) are not in the database: after the dump they are zipped to
# backup\daily\notice-img-<time>.zip (+ .sha256, newest $Keep kept) and copied with the dump. A photo zip failure is logged
# (logs\backup-photos-FAILED.txt) but never fails the database backup. Restore: Expand-Archive <zip> C:\liplab-server\notice-img.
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

# notice photos: one zip per run while the folder has files (an empty folder makes no zip)
Import-EnvFile "$Root\config\home.env"
$photoDir = if ($env:LIPLAB_NOTICE_IMAGES_DIR) { $env:LIPLAB_NOTICE_IMAGES_DIR } else { "$Root\notice-img" }
$photoZip = $null
try {
  $photos = @(Get-ChildItem $photoDir -File -ErrorAction SilentlyContinue)
  if ($photos.Count) {
    $zipPath = Join-Path $dest ("notice-img-{0:yyyyMMdd-HHmmss}.zip" -f (Get-Date))
    Compress-Archive -Path $photos.FullName -DestinationPath $zipPath -CompressionLevel Optimal -ErrorAction Stop
    $hash = (Get-FileHash $zipPath -Algorithm SHA256).Hash.ToLower()
    Set-Content "$zipPath.sha256" "$hash  $(Split-Path $zipPath -Leaf)" -Encoding ascii
    Add-Type -AssemblyName System.IO.Compression.FileSystem
    $zip = [IO.Compression.ZipFile]::OpenRead($zipPath)
    try { $check = $zip.Entries.Count } finally { $zip.Dispose() }
    if ($check -ne $photos.Count) { throw "zip has $check of $($photos.Count) photos" }
    $photoZip = Get-Item $zipPath
    Get-ChildItem $dest -Filter 'notice-img-*.zip' | Sort-Object Name -Descending | Select-Object -Skip $Keep | ForEach-Object { Remove-Item $_.FullName, "$($_.FullName).sha256" -ErrorAction SilentlyContinue }
    Remove-Item "$Root\logs\backup-photos-FAILED.txt" -ErrorAction SilentlyContinue
    Write-Log 'backup' "photos ok $($photoZip.Name) $($photos.Count) files"
  } else { Write-Log 'backup' "photos: none in $photoDir" }
} catch {
  Set-Content "$Root\logs\backup-photos-FAILED.txt" ("{0:yyyy-MM-dd HH:mm:ss} notice photo zip failed: {1}" -f (Get-Date), $_)
  Write-Log 'backup' "photos FAILED $_"
}

if (-not $NoCopy -and $latest) {
  $ok = $true
  $files = @($latest.FullName, "$($latest.FullName).sha256")
  if ($photoZip) { $files += @($photoZip.FullName, "$($photoZip.FullName).sha256") }
  foreach ($f in $files) {
    & scp.exe -q -i "$Root\secrets\id_backup" -o IdentitiesOnly=yes -o BatchMode=yes -o ConnectTimeout=15 -o StrictHostKeyChecking=accept-new -o UserKnownHostsFile="$Root\secrets\known_hosts" $f "${RemoteHost}:$RemoteDir/" 2>$null
    if ($LASTEXITCODE -ne 0) { $ok = $false }
  }
  if ($ok) { Remove-Item "$Root\logs\backup-copy-FAILED.txt" -ErrorAction SilentlyContinue; Write-Log 'backup' "copied to ${RemoteHost}:$RemoteDir" }
  else { Set-Content "$Root\logs\backup-copy-FAILED.txt" ("{0:yyyy-MM-dd HH:mm:ss} scp to {1} failed" -f (Get-Date), $RemoteHost); Write-Log 'backup' "copy to $RemoteHost FAILED" }
}
exit 0
