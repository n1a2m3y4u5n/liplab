# 사용 기록 집계 보기 (운영)

관리 웹 화면은 아직 없어요. 서버 컴퓨터(desk)에서 명령 한 줄로 봐요. 무엇을 모으는지·동의·보관은 `usage-log.md`.

```powershell
cd C:\liplab-server\app\apps\api
# secrets\api.env 를 불러온 상태(서비스와 같은 LIPLAB_DATABASE_URL)에서:
..\..\..\venv-api\Scripts\python -m liplab_api.tools.usage report                       # 최근 14일, 표(마크다운)
..\..\..\venv-api\Scripts\python -m liplab_api.tools.usage report --days 30 --top 30
..\..\..\venv-api\Scripts\python -m liplab_api.tools.usage report --from 2026-12-01 --to 2026-12-14 --format json
..\..\..\venv-api\Scripts\python -m liplab_api.tools.usage report --min-n 10            # 문항별 정답률에 넣을 최소 답한 횟수(기본 5)
..\..\..\venv-api\Scripts\python -m liplab_api.tools.usage prune                        # 13개월(395일) 지난 원본을 하루 집계로 바꾸고 지움
```

날짜는 한국 시간(UTC+9)의 하루예요. 출력에는 화면 경로·문항 id·횟수·평균만 있고 기기 id·학습자 id·세션 id 는 나오지 않아요.
이 명령은 앱 계정(행 읽기·쓰기만)으로 돌아요. `prune` 은 `usage_events` 행 삭제와 `usage_daily` 행 추가만 해서 스키마 소유자 권한이 필요 없어요.

## 나오는 표

| 표 | 뜻 | 읽는 법 |
|---|---|---|
| 일별 사용자 수 | 그날 이벤트를 보낸 **기기 수**와 그중 **로그인한 학습자 수** | 체험 사용자는 기기 하나 = 1. 같은 사람이 폰·PC 두 기기로 쓰면 기기는 2, 학습자는 1 |
| 세션 | 앞에 보인 한 번의 쓰임(앱이 뒤로 가면 끝) 수와 평균 분 | 끝 기록이 온 것만(앱이 그대로 죽으면 빠짐) |
| 화면별 머문 시간 | 화면별 열린 횟수, 평균 초, 합계 초(긴 순) | 뒤에 가 있던 시간은 안 셈. 앱이 뒤로 갈 때 적은 시간은 합계에는 들고 열린 횟수에는 안 듦 |
| 연습 시작·마침 | 유형별 시작·마침 횟수와 마친 회차의 평균 분 | 마침은 '연습 완료' 화면에 도착한 것 |
| 연습 중단 지점 상위 | 연습 화면에서 완료 화면이 아닌 곳으로 나간 경우, **몇 문항 푼 뒤**였는지 | 예: 듣기 `at=4` 가 많으면 4번째 문항 뒤에 그만두는 사람이 많다. 아무것도 안 풀고 5초 안에 나간 것은 안 셈 |
| 문항별 정답률 | 유형:문항 id 별 답한 횟수, 정답률, 평균 풀이 초(낮은 정답률 순) | 듣기·독화·복습만(말하기·대화는 문항 id 를 안 보냄). 답한 횟수가 `--min-n` 미만이면 안 보임 |
| 오류 상위 | `err_js`(오류 문장 앞 80자) · `err_api`(방법 경로 상태 코드) 횟수 | 같은 오류는 쓰임 하나에 한 번만 셈 |
| 기기 환경 | 앱(web/android/ios)·OS 별 세션 수 | |

## 매일 정리(prune) 예약 — MERGE 가 등록
원본이 계속 남지 않게 desk 예약 작업으로 하루 한 번 돌려요(예: 새벽 4시). 돌리지 않으면 13개월이 지나도 원본이 남아요.

```powershell
schtasks /Create /TN "liplab-usage-prune" /SC DAILY /ST 04:10 /TR "powershell -NoProfile -File C:\liplab-server\scripts\usage-prune.ps1"
```
`usage-prune.ps1` 은 `secrets\api.env` 를 불러온 뒤 위 `prune` 한 줄을 부르면 돼요(스크립트는 이 작업에서 만들지 않았어요 — desk 배포 구조는 MERGE 가 알아서).

## 개발 컴퓨터에서 보기
```powershell
cd apps\api
.venv\Scripts\python -m liplab_api.tools.usage report --days 7     # LIPLAB_DATABASE_URL 이 개발 DB(var\dev.db)를 가리킬 때
```

## 읽을 때 조심할 것
- 사용자가 '보내지 않기'를 고른 사람은 아예 없어요(표본이 동의한 사람으로 치우침). 처음 켠 사람 수가 일 방문 수와 같지 않아요.
- 같은 기기를 여러 사람이 쓰면 한 명으로 세요. 체험 사용자가 로그인하면 그 뒤는 학습자 id 가 붙어 기기 수와 학습자 수가 다르게 보여요.
- 정답률은 `q` 이벤트(이번 기록부터)에서 와요. 이 기능이 켜지기 전의 연습은 서버 `attempt_records`(암호화)에만 있어요.
- 이 표로 개인을 따라가지 마세요. 필요한 것은 화면·문항 단위의 경향이에요.
