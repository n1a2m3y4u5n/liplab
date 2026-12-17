# 보안 점검표 2026-12-14 (작업 SEC)

대상: 공개 서버 https://liplab.app (desk: Cloudflare Tunnel → API·화면 127.0.0.1:8000, 채점기 8100, PostgreSQL 16 5432) + `apps/api` + `apps/app/web` + `deploy/`.
기준 코드: `product` c694d1fa. 우리 서버만 점검했고 남의 서비스에는 요청하지 않았어요. 앞선 점검은 `security-review-2026-12.md`(21개 항목)에 있고, 이 문서는 그 뒤에 새로 본 것과 고친 것이에요.
심각도: **높음**(지금 악용 가능) · **중간**(조건이 맞으면 악용 가능하거나 디도스에 약함) · **낮음**(심층 방어) · **없음**(문제 없음 확인).

## 1. 발견과 조치

| # | 항목 | 심각도 | 발견 | 조치·시험 | desk(21:20 기준) |
|---|---|---|---|---|---|
| 1 | SQL 인젝션 | 없음 | `apps/api/src`·`scripts`·`alembic` 전수: 쿼리는 모두 SQLAlchemy 식(바인딩). `text()`는 `SELECT 1`, `pg_advisory_xact_lock(:k)`(바인딩), 인덱스 조건(상수)뿐. f-string SQL은 시험 도구(`conftest.py`, 표 이름은 DB 목록에서 옴)만 | 인젝션 문자열 9종(`' OR '1'='1`, `DROP TABLE`, `pg_sleep`, NUL 등)을 로그인·이름·경로 id에 넣어 4xx만, 표·행 수 그대로 — `test_sec_hardening.py::test_attack_strings_are_data_not_code`. 공개 주소에서도 422/401 확인 | — |
| 2 | 남의 데이터 접근(IDOR) | 없음 | 학습자·연습·문의·기기 세션 경로는 소유 확인 후 404 | **새 시험** `test_idor_sweep.py`: OpenAPI에서 id가 들어가는 경로를 자동으로 모아(오늘 39개 방법·경로) 다른 계정으로 A의 id를 넣어 호출 → 2xx 0건, 500 0건, A의 데이터·세션 그대로. 새 경로가 생겨도 자동 포함 | — |
| 3 | XSS(화면) | 낮음 | 화면은 문자열 템플릿 + `innerHTML`. 남이 쓴 글이 들어오는 곳(숙제 보낸 사람 이름·문의 답장·공유 카드 링크·닉네임·이메일)을 따라가 보니 모두 `esc()`를 거침. 공유 카드(`#/cards/view?d=`)는 누구나 링크를 만들 수 있는 입력인데 이름·문장 모두 `esc`. CSP가 `script-src 'self'`+해시라 인라인 이벤트(`onerror=`)도 실행 안 됨 | 고친 것 없음. 서버는 받은 글을 그대로 저장·반환(이스케이프는 화면 책임)함을 시험으로 고정 | — |
| 4 | CSP 위반(Cloudflare 비컨) | 낮음 | Cloudflare Web Analytics가 HTML에 `static.cloudflareinsights.com` 스크립트를 끼워 넣어 CSP가 막고 콘솔 오류 | HTML 응답에 `Cache-Control: no-cache, no-transform` → Cloudflare가 끼워 넣지 않음(공개 주소에서 0건 확인). 제3자 스크립트를 허용하지 않는 쪽 선택 — `test_serve_assets.py::test_html_is_not_rewritten_by_the_cdn` | 코드 대기 |
| 5 | `exhibit-config.js` MIME | 낮음 | 전시 배포가 아니면 파일이 없어 404 text/plain + nosniff → 브라우저 MIME 오류 | 없으면 빈 JS(200 `text/javascript`)로 답함, 전시 배포 파일이 있으면 그것이 우선 — `test_missing_exhibit_config_is_an_empty_script` | 코드 대기 |
| 6 | 느린 요청(slowloris) | 중간 | 본문을 한 바이트씩 보내면 연결을 무한히 쥘 수 있었음(uvicorn에 본문 시간 한도 없음) | 본문 조각 사이 15초·전체 60초 넘으면 408 `REQUEST_TIMEOUT` — 시험 2개. desk에서 직접 확인: 1바이트 보내고 멈춤 → 15.0초에 408 | 코드 대기 |
| 7 | 동시 처리 상한 | 중간 | API 프로세스 하나가 받을 수 있는 동시 요청에 상한이 없어 몰리면 모두 느려짐 | API 동시 128 넘으면 즉시 `503 SERVER_BUSY`+`Retry-After`(건강 확인은 예외, 감시 작업이 서버를 오해해 재시작하지 않게). uvicorn `--limit-concurrency 400 --backlog 512` — `test_past_the_in_flight_cap_the_answer_is_503_at_once` | 코드 대기 |
| 8 | 비싼 경로 IP 한도 | 중간 | 말하기 채점·대화 생성은 계정당 한도만 있어 계정을 여러 개 만들면 우회 | IP 한도 추가: 채점 분당 약 20(버스트 30), 대화 생성 분당 6·하루 60 — 시험 2개(대화 생성은 모의, 실제 호출 없음) | 코드 대기 |
| 9 | 정적 파일 한도 | 중간 | 화면·3D 얼굴·음성은 API 한도 밖이라 무제한 | IP당 한도: 화면 버스트 600·초당 20, 3D·음성 버스트 300·초당 3, 넘으면 429(`no-store`라 Cloudflare가 캐시 안 함) — `test_static_files_have_a_per_ip_limit` | 코드 대기 |
| 10 | 공개 자료 CORS와 CDN 캐시 | 낮음 | 3D·음성 경로는 앱 출처만 되비추고 `Vary: Origin` → Cloudflare 캐시와 엇갈릴 여지. 확인해 보니 지금 Cloudflare는 출처별로 맞게 줌(당장 고장은 아님) | 쿠키 없이 받는 공개 파일이라 `Access-Control-Allow-Origin: *`(자격 증명 없음, Vary 없음)로 통일. 화면·API에는 CORS 없음 그대로 — `test_public_assets_answer_the_same_to_everyone` | 코드 대기 |
| 11 | DB 앱 계정 권한 | 중간 | 앱 계정 `liplab`이 DB와 모든 표의 소유자 → API가 뚫리면 표 삭제·변경 가능 | `db-least-privilege.ps1`: `liplab_owner`가 소유·마이그레이션, `liplab`은 행 읽기·쓰기만. 앱 계정 `statement_timeout 15s`·`lock_timeout 5s`·`idle_in_transaction_session_timeout 60s`(처음 넣었던 연결 한도 30은 풀보다 작아 뺌). desk에서 앱 계정으로 `CREATE TABLE`·`DROP TABLE` 거부 확인(롤백되는 거래 안에서 시험), 마이그레이션은 `secrets\migrate.env`의 소유자 주소로(`run-api.ps1`, `alembic/env.py`도 `LIPLAB_MIGRATE_DATABASE_URL` 우선). **desk에 적용했다가 장애를 내서 되돌림**(아래 3절) | 되돌림 |
| 12 | 터널·연결 설정 | 낮음 | cloudflared 기본값, uvicorn keep-alive 5초 < 터널 재사용 시간 → 간헐 502 가능 | cloudflared `originRequest`(연결 10초·keep-alive 60초), metrics 127.0.0.1만. uvicorn keep-alive 75초(터널보다 길게) — `harden-tunnel.ps1` | 터널만 적용 중 |
| 13 | 인증·세션 | 없음 | 쿠키 `__Host-`·Secure·HttpOnly·SameSite=Lax + `X-CSRF-Token` + 출처 확인. 앱 접근 토큰 15분, 새로고침 토큰 회전·재사용 감지, 로그아웃·비밀번호 변경 시 세션 취소. OAuth: 서명된 1회용 state + PKCE S256, `next`는 `/`로 시작하는 앱 안 경로만(앱은 해시 경로로만 씀 → 열린 리다이렉트 없음) | 기존 시험(`test_csrf`, `test_app_tokens`, `test_oauth`)으로 충분 | — |
| 14 | 실패 로그인 잠금 | 없음 | (계정+네트워크) 15분에 5회, 계정 전체 50회 잠금이 이미 있음. 공개 주소에서 실패 로그인 401·인젝션 문자열 422 확인 | — | — |
| 15 | 업로드·본문 크기 | 없음 | 전체 2MB(선언·스트리밍), 문의 그림 5MB(형식 확인·EXIF 제거), 녹음 1MB. desk에서 50MB 선언 → 즉시 413 | — | — |
| 16 | 경로 조작 | 없음 | 정적 경로는 파일 이름 정규식(16진 해시·소문자) + `..` 거부, Starlette StaticFiles | — | — |
| 17 | 오류 응답 정보 노출 | 없음 | 내부 오류는 일반 문구 + 요청 ID, 검증 오류는 위치·종류만, API 문서·관리 경로 prod 404 | — | — |
| 18 | 의존성 | 낮음 | **pip-audit**(desk에 실제 깔린 버전, API 42개·채점기 39개): 알려진 취약점 0. **npm audit**: 운영에 실리는 의존성 0. 개발 도구에만 13건(vitest 4 이하 critical, `@capacitor/assets`→sharp·tar high 등) — 서버에 안 올라가고 빌드 PC에서만 돎 | 메이저 버전 올림이 필요해 이번엔 안 고침(남은 것 참고) | — |
| 19 | 비밀값 커밋 | 없음 | git 전체 기록에서 Anthropic·AWS·GitHub·Google 키 모양, 개인 키, Fly 토큰, 터널 비밀, KEK·BIDX·IP HMAC 키 대입, 비밀번호가 든 DB 주소를 찾음: 나온 것은 `.env.example`·운영 문서의 자리표시(`user:password@`)와 옛 시험 파일의 가짜 Fly 토큰(`fm2_SECRET…`)뿐. `.env`·`.pem`·자격 파일은 추가된 적 없음(값은 출력하지 않음) | — | — |
| 20 | 오리진 IP 노출 | 없음 | `liplab.app`·`app.liplab.app` DNS는 Cloudflare 주소만, `www`·`mail`·`api` 기록 없음, MX 없음. desk는 들어오는 포트 없음 | — | — |
| 21 | 로그 개인정보 | 없음 | 접속 로그 끔, 예외는 형식 이름만, PostgreSQL 문장 로그 없음(`log_statement=none`), 시험으로 고정(`test_log_privacy.py`) | — | — |
| 22 | DB 연결 수 vs 연결 풀 | 중간 | (측정에서 발견) PostgreSQL `max_connections 40`(쓸 수 있는 것 37) < API 풀 최대 40(20+20). 몰리면 DB가 먼저 바닥나 500("remaining connection slots are reserved" 17건) | 권고만: `LIPLAB_DB_POOL_SIZE=15`·`LIPLAB_DB_MAX_OVERFLOW=15` 또는 `max_connections=100`. 운영 설정은 MERGE와 순서 맞춘 뒤 | 안 바꿈 |
| 23 | 채점기 과부하 | 중간 | 10명부터 말하기 요청의 약 1/4이 503(정상 동작: 거짓 점수 없이 "잠시 뒤"). 처리량 초당 약 0.5회 | `capacity-2026-12-14.md`의 늘리는 방법 | 안 바꿈 |
| 24 | 같은 와이파이 기관 | 중간 | 운영 IP 한도(전체 5/초, 채점 30·3초에 1회, 음성 3/초)가 한 IP의 여러 사람을 한 사람처럼 셈 → 30명 반이 같이 쓰면 429 | 로그인한 요청은 계정(자격) 기준 먼저, IP 한도는 '기본 × 기관 배수 + 최근 15분 확인된 계정 수(새 계정 0.2) × 몫'(상한 300), 기관 허용 목록 파일(재시작 없이 반영). Cloudflare `/api/` 10초 600 권고 — `test_institution_limits.py` | 배포 대기 |

**desk 열 설명**: "코드 대기" = 20:46에 desk에 넣었지만 20:52:58 다른 탭의 배포(product 새 코드)가 덮어써서 지금은 없음. product에 합쳐진 뒤 배포로 들어가요.

## 2. Cloudflare (사장님이 2026-12-14 적용)
Bot Fight Mode, `/api/` 속도 제한(IP당 10초 150회 → 10초 차단), 스캐너 경로(`/wp-`, `.php`, `/.env`, `/.git`, phpmyadmin)·이상한 방법 403, Always HTTPS, HSTS 6개월(하위 도메인 제외), 최소 TLS 1.2, `/dev-model/`·`/dev-tts/` 캐시. 확인: `/.env` 403, `/dev-tts/` 두 번째부터 `cf-cache-status: HIT`. 단계표·비상 절차는 `cloudflare-security.md`.
HSTS는 Cloudflare 값(6개월)이 오리진 값(2년+하위 도메인)을 덮어써서 지금은 6개월로 나가요(문제는 아님, 하나로 맞춰 두면 덜 헷갈림).

## 3. 운영 장애 (2026-12-14 20:53~20:58, 제 변경이 원인)

- 20:46 desk DB에 최소 권한(#11)을 적용하고 같은 때 새 `run-api.ps1`(소유자 계정으로 마이그레이션)을 넣었어요.
- 20:52:58 다른 탭이 desk에 새 코드(마이그레이션 0014 포함)와 `scripts\*.ps1`을 통째로 배포하면서 `run-api.ps1`이 옛것으로 바뀌었어요. 옛 스크립트는 앱 계정으로 마이그레이션 → 권한을 줄인 앱 계정은 표를 못 만들어 실패 → API가 30초마다 재시도하며 **약 5분 동안 liplab.app 전체 502**. 20:58:06에 소유자 계정으로 마이그레이션이 끝나며 복구.
- 같은 시각 제 부하 측정도 돌고 있었고, 앱 계정 연결 한도(30)를 풀(40)보다 작게 잡은 것도 제 실수였어요(측정 중 500의 원인).
- 조치: 21시대에 `db-least-privilege.ps1 -Undo`로 DB를 원래대로(앱 계정이 소유, 역할 설정·연결 한도 없음) 되돌림. 이후 공개 주소 건강 확인·로그인 실패 401 정상.
- 다음에 다시 할 때: product에 이 작업이 합쳐지고(새 `run-api.ps1`·`alembic/env.py`) **desk 스크립트가 그 판으로 바뀐 것을 확인한 뒤** 적용. 스크립트는 이제 새 `run-api.ps1`이 아니면 실행을 거부해요.
- 배운 점: desk는 여러 탭이 같이 배포해서, 스크립트와 DB처럼 서로 기대는 변경은 한쪽만 먼저 넣으면 안 됨.

## 4. 약한 점·확인 못 한 것 (솔직하게)

- **화면 XSS는 전수가 아니에요.** 화면 101개·2만 3천 줄 중 서버·남의 글이 들어오는 곳(숙제·문의·공유 카드·이름)만 따라갔어요. `innerHTML`에 `esc` 없이 들어가는 곳이 다른 데 남아 있을 수 있어요. 지금은 CSP가 스크립트 실행을 막아 주는 덕이 커요(HTML 끼워 넣기 자체는 막지 못함). 브라우저로 모든 화면에 공격 문자열을 넣어 보는 자동 시험은 아직 없어요.
- **요청 한도·잠금이 프로세스 메모리에 있어요.** API를 다시 켜면 한도가 초기화되고, IP를 많이 가진 공격(봇넷)은 IP당 한도를 피해요. 그때 믿을 것은 Cloudflare(봇·속도 제한)와 동시 처리 상한(503)뿐이에요.
- **Cloudflare `/api/` 속도 제한(10초 150회)이 한 IP를 같이 쓰는 기관(복지관·학교 와이파이)에는 좁을 수 있어요.** 여러 명이 같이 연습하면 10초 차단이 날 수 있으니, 단체 사용이 생기면 숫자를 다시 봐야 해요.
- **Bot Fight Mode가 폰 앱(안드로이드 WebView)의 API 호출을 막는지 실제 폰으로 확인하지 않았어요.** 무료 요금제는 경로별 예외가 안 돼요.
- **테일넷 입구(100.64.107.71:8080)는 Cloudflare를 거치지 않고, 접속 IP 머리글을 스스로 붙일 수 있어요.** 사장님 기기만 있는 망이라는 가정에 기대요.
- **화면 빌드는 이번에 다시 올리지 않았어요.** desk의 서버 코드(API·serve.py)만 바꿨고, 화면은 그대로예요(desk 코드가 product c694d1fa와 126개 파일 모두 같음을 확인하고 바꿈).
- **개발 도구 npm 취약점 13건은 그대로예요**(vitest 5, `@capacitor/assets` 4로 메이저 올림 필요). 빌드 PC가 악성 패키지·파일을 다룰 때만 문제지만, 언젠가 올려야 해요.
- 메일 발송이 아직 꺼져 있어(console) SPF·DKIM·DMARC는 볼 대상이 없었어요.
- PostgreSQL 최소 권한은 desk에서 로그인 실패(쓰기)·건강 확인·부하 시험으로 확인했지만, 모든 쓰기 경로를 운영 DB 위에서 한 번씩 밟아 본 것은 아니에요. 권한 부족이면 500이 나니 `logs\api.err.log`에 `permission denied`가 보이면 이 변경을 의심하세요(되돌리기: `alter database liplab owner to liplab; reassign owned by liplab_owner to liplab;`를 관리자 계정으로).

## 5. 이어서 한 것 (SEC2, 2026-12-15)

- **#22 DB 연결 수**: 코드 기본값을 풀 15 + 넘침 15(합 30)로 낮춤(`config.py`, `db.py`). desk `home.env`도 이미 15+15. `max_connections 40 − 예약 3 = 37`에서 이주·도구·백업 몫 7을 남김. 시험 `apps/api/tests/test_db_pool_budget.py`가 기본값·`home.env` 합계 ≤ 30, `setup-postgres.ps1`의 `max_connections − 3`보다 작음을 지킴.
- **#11 DB 최소 권한**: 12-15 11시대 desk를 읽기만 해서 확인 — 이미 다시 적용돼 있음(DB·표 50개 소유자 `liplab_owner`, `secrets\migrate.env` 12-14 21:59). desk `scripts\run-api.ps1`·`app\apps\api\alembic\env.py`가 product와 SHA-256 같음, `api.err.log`에 `permission denied` 0건. 그래서 새로 적용할 것은 없고, 아래 점검·되돌리기만 MERGE에 남김.
  - 점검(읽기만): `ssh desk "powershell -Command (Get-FileHash C:\liplab-server\scripts\run-api.ps1).Hash"` 값이 product의 `deploy/home/run-api.ps1`과 같은지, `Select-String C:\liplab-server\logs\api.err.log -Pattern 'permission denied'`가 0건인지.
  - 다시 돌릴 일이 생기면: ① 그 시간 다른 배포 없음을 MERGE가 확인 ② `backup-db.ps1` ③ `db-least-privilege.ps1`(새 `run-api.ps1`이 아니면 스스로 거부) ④ 건강 확인·로그인 실패 401·`api.err.log` 확인.
  - 되돌리기: `powershell -NoProfile -File C:\liplab-server\scripts\db-least-privilege.ps1 -Undo` 후 API 재시작(앱 계정이 다시 모두 소유, `migrate.env` 삭제).
- **화면 XSS 전수 자동 시험**: `apps/app/web/_qa/xss-sweep.mjs`(12-14 작성)에 순위 별명(서버, 남의 별명 포함)·랭킹전 기록·다시 보기 서버 상태·의견 보내기를 더함. 로컬 서버(SQLite, 버리는 키, CSP 없이)에서 57경로(+문의 상세) × 2바퀴(서버 글, 기기 저장소 23개 키 오염) — **걸린 곳 0**, 28경로에서 공격 문자열이 글자로만 보임(대조군). 서버 순위 별명은 `<>` 등을 422로 거부해 HTML이 들어갈 길이 없음. 고칠 곳이 없어 `esc` 변경 없음.
- **요청 한도를 DB로 옮길지(판단만)**: 지금은 옮기지 않는 것이 낫다.
  - 득: 재시작해도 로그인 실패 잠금·가입 한도가 남는다. 여러 프로세스로 늘릴 때 한도를 나눠 쓸 수 있다.
  - 실: 모든 요청에 DB 쓰기가 붙어 방금 30으로 줄인 연결 풀과 단일 PostgreSQL을 한도 계산이 먹는다(폭주 때 가장 먼저 무너지는 곳이 한도 자체가 됨). 봇넷(IP가 많은 공격)은 DB로 옮겨도 못 막는다. 재시작은 배포·감시 재시작 때만이고, 공격자가 일부러 일으킬 길은 메모리 1.5GB 초과 정도.
  - 나중에 한다면: 실패 로그인 잠금만 DB 표로(실패할 때만 쓰므로 가벼움). 나머지 속도 한도는 메모리 + Cloudflare 유지. 워커를 2개 이상으로 늘리는 날이 옮길 때.
- **개발 도구 npm 취약점**: vitest 3→5, `@capacitor/assets` 3→4로 올림 → 13건이 5건(critical 0, high 1, moderate 4). vitest 5에서 깨진 시험 두 곳만 고침(시험 파일에 노드 타입 참조, engine 시험의 상대 경로 import를 `import.meta.url` 기준으로). 결과는 올리기 전과 같음(apps/web 1건 실패는 원래부터 있던 권한 키 목록 불일치, engine 168·avatar 101 통과). 남은 5건: `tar`(high, `@capacitor/cli` 7·8이 7.x를 묶음 — capacitor가 올려야 함)와 `css-what`(moderate, `@capacitor/assets` 4 안쪽, 고친 판 없음). 둘 다 빌드 PC에서만 돎. `@capacitor/assets` 4의 아이콘 생성은 이 PC에서 `sharp`가 막혀 실제로 돌려 보지 못함(명령이 뜨는 것만 확인) — 맥북에서 `npm run cap:assets` 한 번 확인 필요.
- **Bot Fight Mode가 안드로이드 앱 API를 막는지(폰 필요, 방법만)**: 폰에 앱 설치 → 와이파이·LTE 각각에서 로그인·연습 한 판·순위표 열기 → 같은 시각 Cloudflare 대시보드 보안 › 이벤트에서 서비스 'Bot Fight Mode', 경로 `/api/` 차단이 있는지, 앱에 '연결이 불안정해요'가 뜨는지 본다. 막히면 Bot Fight Mode를 끄고 속도 제한 규칙만 남기는 것이 무료 요금제의 유일한 선택(경로별 예외 불가).
