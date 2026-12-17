# Cloudflare 앞단 보안 설정 (무료 요금제) — liplab.app

만든 날 2026-12-14 (작업 SEC). **대시보드는 사장님(또는 사장님 허락을 받은 크롬 작업)이 바꿔요.** 이 문서는 무엇을·어디서·왜 바꾸는지와 바꾼 뒤 확인할 것을 적은 단계표예요.
구성: 인터넷 → Cloudflare → 터널(`liplab-desk`, desk가 먼저 연결) → desk `127.0.0.1:8000`. desk에는 밖에서 들어오는 포트가 없어요.

**실제 적용(2026-12-14 밤, 사장님)**: Bot Fight Mode 켬, `/api/` 속도 제한 IP당 10초 150회(넘으면 10초 차단), 스캐너 경로(`/wp-`·`.php`·`/.env`·`/.git`·phpmyadmin)·이상한 HTTP 방식 403, Always HTTPS, HSTS 6개월(하위 도메인 제외, 오리진 값을 덮어씀), nosniff, 최소 TLS 1.2, `/dev-model/`·`/dev-tts/` 캐시. 아래 표는 처음 제안이라 숫자가 다를 수 있어요(적용값이 기준).

**바꿀 값(2026-12-14 밤, 기관 와이파이)**: `/api/` 속도 제한 **10초 150 → 10초 600**. 무료 규칙은 IP 기준밖에 안 되어 한 와이파이를 쓰는 기관(30명이면 평균 10초 80요청)을 막을 수 있어요. Cloudflare는 큰 공격만 막는 바닥값으로 두고, 계정 기준·사람 수만큼 늘어나는 한도는 오리진이 해요(`docs/ops/institution-ips.md`).

## 0. 지금 확인된 것 (2026-12-14, 바깥에서 조회)

| 항목 | 결과 |
|---|---|
| DNS | `liplab.app`, `app.liplab.app` 모두 Cloudflare 주소(104.21.x / 172.67.x / 2606:4700::)만 나옴. `www`·`mail`·`api` 기록 없음, MX 없음 → 집 IP가 DNS로 새지 않음 |
| 오리진 | 터널뿐. 공유기 포트포워딩 없음(`home-server.md`) |
| 보안 머리글 | 오리진이 직접 붙임: CSP, HSTS 2년, nosniff, X-Frame-Options DENY, Referrer-Policy no-referrer(폼 화면 /contact·/account/* 만 same-origin), Permissions-Policy(마이크 자기 자신만, 카메라 금지) |
| Web Analytics 비컨 | Cloudflare가 HTML에 `static.cloudflareinsights.com/beacon.min.js`를 끼워 넣고 있었고 CSP가 막아 콘솔 오류가 났음 → 오리진이 HTML에 `Cache-Control: no-transform`을 붙여 끼워 넣기를 멈춤(코드 쪽, 아래 2-9) |

## 1. 바로 할 것 (순서대로)

| # | 무엇 | 어디서 (대시보드) | 값 | 왜 | 바꾼 뒤 확인 |
|---|---|---|---|---|---|
| 1 | DDoS 관리 규칙 켜짐 확인 | 도메인 → Security → DDoS (또는 Security → Settings → DDoS protection) | "HTTP DDoS attack protection" 배포됨, 민감도 기본(High), 동작 기본 | 무료도 L3/4·L7 DDoS 자동 방어가 기본으로 켜져 있음. 꺼져 있거나 재정의돼 있지 않은지만 확인 | 화면에 "Deployed"/"Enabled" |
| 2 | 무료 관리형 WAF 규칙 확인 | Security → WAF → Managed rules | "Cloudflare Free Managed Ruleset" 켜짐 | 널리 알려진 취약점 공격(Log4Shell 등) 자동 차단 | 상태 Enabled |
| 3 | SSL/TLS | SSL/TLS → Overview / Edge Certificates | 모드 Full(터널이라 영향 적음), **Always Use HTTPS 켬**, **Minimum TLS 1.2**, TLS 1.3 켬, Automatic HTTPS Rewrites 켬 | http 접속을 https로, 낡은 TLS 거부 | `curl -I http://liplab.app` → 301 https |
| 4 | HSTS는 대시보드에서 **켜지 않음** | SSL/TLS → Edge Certificates → HSTS | 그대로 둠 | 오리진이 이미 `max-age=63072000; includeSubDomains`를 보냄. 둘이 다르면 헷갈림. preload는 아직 안 함(되돌리기 어려움) | — |
| 5 | 페이지를 고치는 기능 끄기 | Scrape Shield → **Email Address Obfuscation 끔** / Speed → Optimization → **Rocket Loader 끔** / Web Analytics(또는 Analytics & Logs → Web Analytics) → liplab.app **자동 설치(automatic setup) 끔** | 끔 | 셋 다 HTML에 스크립트를 끼워 넣어 CSP(`script-src 'self'`)에 막히고 콘솔 오류를 냄. 청력 관련 앱이라 제3자 스크립트를 안 싣는 편이 개인정보에도 맞음. 오리진의 `no-transform`이 이미 막지만 대시보드에서도 끄면 확실 | 브라우저 콘솔에 CSP 위반 없음, 페이지 소스에 `cloudflareinsights` 없음 |
| 6 | Bot Fight Mode | Security → Bots | 켬 | 확실한 자동 요청(긁기·무차별 대입)을 걸러 냄 | **켠 뒤 반드시**: 폰 앱(안드로이드)에서 로그인·말하기 채점·자료 내려받기 한 번씩. 앱이 막히면 다시 끔(무료에서는 경로별 예외를 못 둠) |
| 7 | Browser Integrity Check | Security → Settings | 켬(기본) | 머리글이 이상한 요청 거름 | 앱 동작 확인(6과 같이) |
| 8 | 속도 제한 규칙 1개(무료 한도 1개) | Security → WAF → Rate limiting rules → Create | 이름 `auth-burst`. 조건: `(starts_with(http.request.uri.path, "/api/v1/auth/") and http.request.method eq "POST")`. 기준 IP, **10초에 30회** 넘으면 **Block 10초** | 로그인·가입·토큰 요청을 오리진에 닿기 전에 한 번 더 거름. 오리진에도 IP·계정별 한도와 로그인 잠금이 있어서 이건 두 번째 그물 | 같은 IP에서 빠르게 31회 → 429/차단 화면 |
| 9 | 사용자 지정 WAF 규칙(무료 5개 중 2개) | Security → WAF → Custom rules | ① 이름 `junk-paths`: `(http.request.uri.path contains "/.env") or (http.request.uri.path contains "/.git") or (http.request.uri.path contains "wp-") or (ends_with(http.request.uri.path, ".php"))` → **Block** ② 이름 `odd-methods`: `not (http.request.method in {"GET" "HEAD" "POST" "PUT" "PATCH" "DELETE" "OPTIONS"})` → **Block** | 우리 서비스에 없는 경로·방법을 찾는 자동 스캐너를 앞단에서 끊음(desk 부하 감소) | `curl -s -o /dev/null -w "%{http_code}" https://liplab.app/.env` → 403 |
| 10 | 캐시 규칙 | Caching → Cache Rules → Create | 아래 2절 표 | 큰 파일(3D 얼굴·음성)을 Cloudflare가 대신 내줘서 desk의 업로드 대역·CPU를 아낌. 디도스 때 가장 효과가 큼 | 두 번째 요청 머리글 `cf-cache-status: HIT` |
| 11 | 알림 | Notifications → Add | "HTTP DDoS Attack Alerter"(무료에 있으면), "Tunnel health"(터널 끊김) | 공격·끊김을 메일로 바로 앎 | 시험 알림 |

## 2. 캐시 규칙 (Cache Rules, 무료 10개 중 2개)

| 규칙 | 조건 | 설정 | 메모 |
|---|---|---|---|
| `static-assets` | `starts_with(http.request.uri.path, "/assets/") or starts_with(http.request.uri.path, "/brand/")` | Eligible for cache, Edge TTL: **Use cache-control header**, Browser TTL: respect origin | 화면 빌드 파일(이름에 해시)·로고. 오리진이 하루(`max-age=86400`) |
| `heavy-media` | `starts_with(http.request.uri.path, "/dev-model/") or starts_with(http.request.uri.path, "/dev-tts/")` | Eligible for cache, Edge TTL: **Use cache-control header** | `.glb`·`.m4a`는 Cloudflare 기본 캐시 확장자가 아니라 규칙이 있어야 캐시됨. 오리진이 3D 7일, 음성 1년(immutable). 이번 작업에서 이 두 경로의 CORS를 `*`로 바꿔(쿠키 없이 받는 공개 파일) 캐시된 응답을 웹·앱이 같이 써도 안전해짐 |

캐시하지 **않을** 것: `/`·`index.html`(오리진 `no-cache`, 새 빌드가 바로 보여야 함), `/api/*`(오리진 `no-store`, Cloudflare 기본도 캐시 안 함), `/app-assets/manifest.json`(`no-cache`).
새 화면을 올렸는데 옛 것이 보이면: Caching → Configuration → **Purge Everything**(무료 가능).

## 3. 공격받을 때 (비상 절차)

1. 증상 확인: `liplab.app`이 느리거나 안 열림 + desk `status.ps1`에서 API CPU 높음 / Cloudflare Analytics → Traffic에서 요청 급증.
2. **먼저 경로를 좁혀 막기**(앱을 살리는 방법): Security → WAF → Custom rules에 임시 규칙 `emergency-challenge`: `not starts_with(http.request.uri.path, "/api/")` → **Managed Challenge**. 화면(사람)은 확인 한 번 거치고, 앱의 API 호출은 그대로 둠.
3. 그래도 안 되면 **Under Attack Mode**: Overview(도메인 첫 화면) → Quick Actions → Under Attack Mode 켬. **주의: 모든 요청에 브라우저 확인을 걸어서 폰 앱의 API 호출(로그인·기록 저장·채점)이 실패해요.** 15~30분 단위로만 켜고, 잦아들면 바로 끔.
4. 공격이 특정 나라·ASN에서 오면: Custom rule `(ip.src.country eq "XX")` 또는 `(ip.src.asnum eq NNNN)` → Block(임시).
5. 오리진 자체를 쉬게 하기(최후): desk에서 `Stop-ScheduledTask LIPLAB-tunnel` → 공개 주소만 내려감(테일넷은 그대로). 다시 켤 때 `Start-ScheduledTask LIPLAB-tunnel`.
6. 끝나면: 임시 규칙 끄기, Under Attack 끄기, `docs/ops/`에 날짜·원인·한 일 한 줄 남기기.

## 4. 오리진 쪽에서 이미 하는 것 (대시보드와 겹치지 않게)

- 경로별 요청 한도(IP·계정): 로그인·가입·토큰·OAuth·메일·말하기 채점·대화 생성·문의·공유 코드, 그리고 API 전체 IP당 한도. 정적 파일도 IP당 한도(이번 작업). 프로세스 메모리 기준이라 서버 1대 전제.
- 로그인 잠금: (계정+네트워크) 5회, 계정 전체 50회 / 창.
- 동시 처리 상한: API 동시 요청 상한 → 넘으면 `503 SERVER_BUSY` + `Retry-After`. 채점 일꾼 1 + 대기 4 → 넘으면 `503 SCORER_BUSY`.
- 느린 요청: 본문을 일정 시간 안에 다 보내지 않으면 408. uvicorn 연결 수 상한(400)·대기열(512), 터널과 keep-alive 시간 맞춤(cloudflared 60초 < uvicorn 75초).
- 본문 크기: 전체 2MB(문의 그림 5MB, 녹음 1MB).

## 5. 알고 가는 한계

- 무료 요금제의 속도 제한 규칙은 1개·10초 창뿐이라 세밀한 한도는 오리진이 맡아요.
- Bot Fight Mode는 경로별 예외가 안 돼서 앱이 막히면 끄는 수밖에 없어요(6번 확인 필수).
- 캐시된 파일을 지우려면 Purge가 필요해요. 음성 파일은 이름이 내용 해시라 상관없지만, 3D 얼굴(`mh_head_web.glb` 등)은 이름이 고정이라 바꾸면 Purge해야 7일 안에 반영돼요.
- 테일넷 입구(100.64.107.71:8080)는 Cloudflare를 거치지 않아요. 사장님 기기만 있는 망이라는 가정이에요.
