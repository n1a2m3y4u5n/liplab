# 보안 카운터 — 막힌 요청·이상 요청 하루 요약 (2026-12-17, SECLOG)

"디도스나 해킹 시도 있었어?"에 답하려고 만들었어요. 요청마다 기록하지 않고, **막힌 것·이상한 것만** 세요. 정상 요청은 아무것도 하지 않아요.

## 무엇을 세나
| 종류(kind) | 언제 | 어디서 세나 |
|---|---|---|
| `rate_limited` | 429 `RATE_LIMITED` (IP·로그인 정보 한도, 라우트별 한도) | 엣지(`security/edge.py`), 오류 처리(`errors.py`) |
| `csrf` | 403 `CSRF_FAILED` 중 토큰·내용 형식이 틀린 것 | 오류 처리 |
| `origin` | 403 `CSRF_FAILED` 중 Origin 이 낯선 것, 교차 사이트 로그인 시도, CORS 가 막은 사전 요청(OPTIONS 400) | 오류 처리, 엣지 바깥쪽 |
| `big` | 413 큰 요청 거절 | 엣지·오류 처리 |
| `probe` | 없는 경로(404) 중 `/.env`·`/.git`·`/wp-*`·`/phpmyadmin`·`/admin`·`/cgi-bin`·`*.php`·`/actuator`·설정·백업 파일·`../` 같은 탐색 패턴 | 오류 처리(`/api` 아래), `deploy/serve.py`(사이트 루트·정적 폴더) |
| `notfound` | 그 밖의 없는 경로(404) | 위와 같음 |

사이트 루트의 탐색(`/actuator`·`/cgi-bin/…` 처럼 `/api` 밖)은 `deploy/serve.py`가 직접 404로 답해요. serve.py 는 API 와 **같은 프로세스·같은 카운터**(`api.state.seclog`)로 그 404 를 같은 분류(`seclog.miss_kind`)로 세요. 정적 파일이 정상으로 나가는 요청(200·304)과 앱 첫 화면은 세지 않아요. 없는 정적 파일(예: 배포 직후 옛 번들 주소)은 `notfound`로 들어가요.

로그인 잠금(`ACCOUNT_LOCKED`)과 순위 하루 한도는 앱 규칙이라 세지 않아요(로그인 잠금은 `audit_log`에 따로 남아요).

## 어떻게 저장하나
- 메모리에서 **분 단위 버킷**으로 세요(락·await 없음, 요청당 수 µs). **5분마다**(5분 경계 + 5초, `seclog_flush_s`) 서버가 스스로 DB 표 `security_counters`에 지금 시간 몫까지 더해 써요. 같은 줄에 더하되, 이 프로세스가 이미 더한 몫을 기억해서 다음에는 그 뒤에 늘어난 만큼만 더해요(중복 없음. 줄은 시간·종류·묶음마다 하나). 새로 센 게 없으면 DB 에 가지도 않아요. 서버가 부드럽게 꺼질 때는 마지막으로 한 번 더 써요.
- 표 한 줄 = 한 시간(UTC 정각) × 종류 × 경로 묶음: 건수, 서로 다른 IP 수, `ip_top`(많이 막힌 IP 5개: `ip_hmac` + 건수). 종류 `all` 줄은 그 시간 전체 합계예요(서로 다른 IP 수 포함).
- IP 는 감사 기록(`audit_log.ip_hmac`)과 같은 방식(`HMAC(LIPLAB_IP_HMAC_KEY, ip)`)으로 곧바로 바꿔요. 원래 IP 는 표에도 메모리에도 남지 않아요. 같은 값이라 `audit_log`와 맞춰 볼 수 있어요.
- 경로 묶음: id 로 보이는 칸은 `{id}`, 앞 5칸만. 탐색은 패턴 이름(`/.env`, `/wp-*` …), 일반 404는 `other` 하나로만.
- 메모리 위: 분당 경로 묶음 60개, 분당 추적하는 (묶음, IP) 2000개. 넘으면 건수는 계속 세고 IP 만 더 적지 않아요. DB 쓰기가 계속 실패해도 48시간까지만 쌓아요.
- 서버를 다시 시작하면 새 프로세스가 같은 시간 줄에 자기 몫을 더해요(덮어쓰지 않음). 다만 같은 IP 가 앞뒤 프로세스에 다 나오면 그 시간의 서로 다른 IP 수는 두 번 세어져요.
- 보관: 90일(`seclog_retention_days`), 매시간 정리 작업(`jobs/retention.py`)이 지워요.

## 새 표와 권한
- 이전 `0023_security_counters`는 **migrate 역할(liplab_owner)** 로 돌아가요(`run-api.ps1`이 `secrets\migrate.env`로 이전하는 것이 전제 — `db-least-privilege.ps1` 머리말 참고). 앱 계정(`liplab`)은 CREATE 권한이 없어서 앱이 먼저 떠서는 표를 못 만들어요. 배포 순서는 늘 하던 대로 "이전 → 서버 시작".
- 새 표의 행 권한은 `ALTER DEFAULT PRIVILEGES FOR ROLE liplab_owner`로 앱 계정이 자동으로 받아요(SELECT/INSERT/UPDATE/DELETE). 따로 GRANT 할 것은 없어요.

## 하루 요약 (desk)
- `run-feedback-digest.ps1`(매일 00:10)이 피드백 요약 뒤에 `python -m liplab_api.tools.seclog digest`를 돌려 어제(서울 시간) 줄을 `logs\security-digest.log`에 붙여요. 이 단계가 실패해도 피드백 요약의 종료 코드는 그대로예요(`FAILED` 줄만 남음).
- 줄 모양(ASCII — PowerShell 5.1 의 `Add-Content` 가 한글을 깨뜨려서):
  ```
  2026-12-16 rate_limited=12 csrf=0 origin=1 big=0 probe=34 notfound=5 ips_max_hour=17 top=a1b2c3(9)
  ALERT 2026-12-16 14h-KST rate_limited=612>=500 ips=240>=200 top=a1b2c3(300)
  ```
  `ips_max_hour` = 시간별 서로 다른 IP 수 중 최대, `top` = 가장 많이 막힌 `ip_hmac` 앞 6자(건수).
- 기준선(넘으면 그 시간마다 `ALERT` 줄, 설정으로 바꿈): 429 가 1시간 500건(`LIPLAB_SECLOG_ALERT_RATE_LIMITED_PER_HOUR`), 서로 다른 IP 200개(`..._IPS_PER_HOUR`), 탐색 200건(`..._PROBE_PER_HOUR`). **알림 전송(슬랙 등)은 하지 않아요.** 줄만 남겨요.
- 새 예약 작업은 없어요(기존 `LIPLAB-feedback-digest` 흐름에 붙임). 어제 줄은 서버가 정각에 모은 표를 읽으니, 서버가 그날 내내 꺼져 있었으면 0 으로 나와요.
- 지난 날을 다시 보려면: `python -m liplab_api.tools.seclog digest --day 2026-12-16`.

## 운영 배포 뒤 확인
1. 서버가 올라온 뒤 5~6분 지나서: `psql`에서 `select hour_start, kind, path_group, count, ip_count from security_counters order by hour_start desc limit 10;` 에 줄이 보이면 모으기가 도는 거예요(막힌 것이 하나도 없으면 줄도 없어요 — 그럴 땐 `https://<서버>/api/v1/actuator` 를 한 번 열어 보면 `probe` 가 한 건 생겨요. 사이트 루트 쪽을 보려면 `https://<서버>/actuator`). `/.env`·`/wp-login.php` 는 **Cloudflare 가 먼저 403 으로 막아** 서버에 오지 않으니 여기서 세어지지 않아요(그 몫은 Cloudflare 대시보드에서만 보여요).
2. 다음 날 00:10 뒤 `logs\security-digest.log` 에 어제 줄이 한 줄 붙으면 끝이에요.

## 약한 점
- **하루 전체의 서로 다른 IP 수는 없어요.** 시간별 수와 상위 5개만 저장해서 `ips_max_hour`(시간 최대)만 나와요. 서버를 다시 시작하면 같은 시간에 줄이 두 번 생겨 그 시간의 IP 수가 부풀 수 있어요(ALERT 가 한 번 더 잘 뜨는 쪽).
- 서버가 1대(프로세스 1개)라는 전제예요. 프로세스가 여럿이면 각자 모으니 줄이 나뉘어 IP 수가 부풀어요.
- 서버 프로세스가 갑자기 죽으면(정전·강제 종료) 마지막 5분 쓰기 뒤의 메모리 카운트는 사라져요(최대 5분 몫). 배포 때 `restart-services.ps1` 은 API 에 Ctrl+C 를 먼저 보내 마지막 쓰기를 하게 하고(최대 10초 기다림), 안 꺼질 때만 `-Force`로 끝내요.
- 막힌 것만 세요. 서버까지 오지 못한 요청(Cloudflare 가 먼저 막은 `/.env`·`/wp-*`·`*.php`·`/.git` 탐색, 디도스)은 여기 안 나와요 — 그 몫은 Cloudflare 대시보드(`cloudflare-security.md`)에서만 보여요.
- serve.py 는 404 와 정적 파일 한도 초과(429 → `rate_limited`)를 세요. 405(허용하지 않는 방식)는 세지 않아요.
- 사용 기록 수집(`/usage/events`)은 로그인 정보의 CSRF 실패를 403 대신 체험 사용자로 조용히 넘겨요(텔레메트리 규칙). 그 경우는 세지 않아요(낯선 Origin 은 거절하므로 센다).
- 문의 폼(`/contact`)의 429 는 화면을 직접 그려서 세지 않아요.
