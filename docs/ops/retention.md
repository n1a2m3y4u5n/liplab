# 보관 기간 지키기 — 매시간 정리 작업 (2026-12-14, SEC)

처리방침(/privacy 제3조·제4조)에 적은 보관 기간을 코드가 실제로 지키게 했어요. 작업 하나가 매시간 돌면서 **기한이 지난 예약 작업**(탈퇴 7일 뒤 계정 삭제 등)과 **보관 기간 정리**를 함께 해요.

| 무엇 | 보관 | 지우는 방법 |
|---|---|---|
| 문의(메시지·첨부 포함) | 3년(`support_retention_days`, 문의마다 기한 기록) | 행 삭제 + 문의별 키 파기(백업 속 사본도 못 읽음) |
| 의견 보내기(FB) | 1년(행마다 기한 기록) | FB의 `purge_expired_feedback` (FB가 product에 합쳐지면 자동으로 켜짐) |
| 사용 기록(LOG) | 13개월 원본 → 날짜별 합계(기기·학습자 id 없음) | LOG의 `tools.usage.prune` (LOG가 합쳐지면 자동으로 켜짐) |
| 보안 감사 기록 | 1년(`audit_retention_days`) | 오래된 행 삭제, 사슬은 `audit.prune` 행이 이어 줌 |
| 웹 계정 삭제 요청 기록 | 1년(`deletion_request_retention_days`) | 행 삭제 |
| 끝난 예약 작업 | 90일(`job_retention_days`) | 행 삭제 |
| 보안 카운터(SECLOG) | 90일(`seclog_retention_days`) | 행 삭제, [security-counters.md](security-counters.md) |
| 탈퇴 계정 | 신청 7일 뒤 | 기존 `account.purge` 작업(이제 매시간 실제로 돎) |

- 코드: `apps/api/src/liplab_api/jobs/retention.py`, 실행 `python -m liplab_api.jobs` (`--no-prune`면 예약 작업만)
- desk: `scripts\run-maintenance.ps1`을 예약 작업 `LIPLAB-maintenance`가 매시간 17분에 실행. 결과는 `logs\maintenance.log`(개수만, id·개인정보 없음), 실패하면 `logs\maintenance-FAILED.txt`.
- 앱 계정(행 읽기·쓰기만)으로 돌아요. DB 최소 권한과 맞아요.

## 감사 기록 사슬
감사 기록은 행마다 앞 행의 해시를 담는 사슬이에요. 오래된 행을 지우면 첫 행이 지워진 행을 가리키게 돼요. 그래서 지울 때 마지막으로 지운 행의 해시를 `audit.prune` 행(이것도 사슬의 일부)에 남기고, `verify_chain`은 첫 행의 앞 해시가 그 값과 같을 때만 끊긴 시작을 인정해요. 기록 없이 앞부분을 잘라 내면 지금처럼 '깨짐'으로 나와요(시험 있음).

## desk 등록 (MERGE)
`install-tasks.ps1` 전체를 다시 돌리면 다른 작업도 다시 등록돼요. 이 작업 하나만 등록하려면 관리자 PowerShell에서:

```powershell
$Root='C:\liplab-server'; $me=[Security.Principal.WindowsIdentity]::GetCurrent().Name
$p=New-ScheduledTaskPrincipal -UserId $me -LogonType S4U -RunLevel Limited
$a=New-ScheduledTaskAction -Execute 'powershell.exe' -Argument "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$Root\scripts\run-maintenance.ps1`""
$t=New-ScheduledTaskTrigger -Once -At ((Get-Date).Date.AddMinutes(17)) -RepetitionInterval (New-TimeSpan -Hours 1) -RepetitionDuration (New-TimeSpan -Days 3650)
$s=New-ScheduledTaskSettingsSet -ExecutionTimeLimit (New-TimeSpan -Minutes 30) -MultipleInstances IgnoreNew -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries
Register-ScheduledTask -TaskName 'LIPLAB-maintenance' -Action $a -Trigger $t -Principal $p -Settings $s -Description 'LIPLAB hourly: due jobs + retention'
powershell -NoProfile -File "$Root\scripts\run-maintenance.ps1"   # 한 번 돌려 보기: "ok ran N job(s) | retention: ..."
```

순서: 이 코드가 desk에 배포된 **뒤**에 등록해요(옛 코드에는 `--no-prune`·정리 단계가 없어요). 2026-12-14 밤 desk 확인 기준 탈퇴 계정 삭제 8건이 **12-21 21:04(KST)부터** 기한이에요. 그 전에 등록해야 해요.

## 약한 점
- 지금까지 desk에는 이 실행기가 예약돼 있지 않았어요. 그래서 탈퇴 7일 뒤 삭제가 한 번도 자동으로 돈 적이 없어요(지금까지 기한이 된 건은 0건이라 실제 피해는 없음).
- 피드백·사용 기록 정리는 FB·LOG 브랜치가 합쳐져야 켜져요. 합치기 전까지는 그 표가 없으니 지울 것도 없어요.
- 백업(7일 회전·lab-black 사본)에는 지운 행이 최대 7일 남아요. 문의는 키를 파기해서 백업에서도 못 읽지만, 감사 기록·삭제 요청 기록은 7일 동안 백업에 평문으로 남아요(id·HMAC뿐, 이메일은 없음).
