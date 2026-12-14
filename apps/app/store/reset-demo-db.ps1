# 시연용 로컬 API 를 멈추고 개발 DB 를 비운다(시연 기록을 바꿨을 때: 같은 문항 번호가 다른 내용으로 오면 서버가 충돌로 거절하므로 DB 를 비우고 다시 심는다).
#   powershell -File apps/app/store/reset-demo-db.ps1     그다음 demo-api.py 를 다시 띄우고 seed-demo.mjs 를 돌린다(README).
# 개발용 SQLite(apps/api/var/dev.db, gitignore)만 지운다. 운영 값·다른 서버는 건드리지 않는다.
$root = Resolve-Path (Join-Path $PSScriptRoot '..\..\..')
Get-CimInstance Win32_Process | Where-Object { $_.CommandLine -match 'python.*store[\/]demo-api\.py"?\s*$' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force; "멈춤: $($_.ProcessId)" }
Start-Sleep -Seconds 2
Remove-Item (Join-Path $root 'apps\api\var\dev.db*') -Force -ErrorAction SilentlyContinue
'DB 비움'
