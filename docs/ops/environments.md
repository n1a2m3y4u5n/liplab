# 환경과 환경변수 (스테이징·운영) — 이름과 뜻만, 값은 없음

| 환경 | 용도 | 앱 이름(가정) | 데이터베이스 | 채점기 |
|---|---|---|---|---|
| 개발 | 내 컴퓨터(127.0.0.1) | — | SQLite(`apps/api/var/dev.db`) 또는 로컬 PostgreSQL | 같은 컴퓨터 8100 |
| 시험(스테이징) | 운영과 같은 모양의 사전 점검, 사람 시험 | `liplab-dev`(지금) → 필요하면 `liplab-staging` | 관리형 PostgreSQL(운영과 **다른** 데이터베이스) | 별도 채점기 앱 |
| 운영 | 실제 사용자 | `liplab-prod` | 관리형 PostgreSQL | 별도 채점기 `liplab-prod-scorer` |

전시 앱 `liplab`·`liplab-speaker-demo`는 이 표와 무관하게 건드리지 않아요. 배포 설정 초안은 `deploy/fly.prod.toml`, `deploy/fly.prod-scorer.toml`, `deploy/Dockerfile.scorer`(모두 초안, 배포 전).

표기: **[설정]** 비밀이 아닌 값(설정 파일에 써도 됨) · **[비밀]** `flyctl secrets set`(저장소·로그·채팅에 쓰지 않음) · 괄호는 기본값.

## 꼭 있어야 하는 것(운영)
| 이름 | 종류 | 뜻 |
|---|---|---|
| `LIPLAB_ENV` | 설정 | `prod`. 없으면 시작을 거부(개발로 착각 방지). prod는 자리표시 키·http 출처·개발용 로그인·프로세스 2개 이상을 거부하고 API 문서를 닫음 |
| `LIPLAB_DATABASE_URL` | **비밀** | `postgresql+asyncpg://사용자:비밀번호@호스트:5432/이름`(관리형 PostgreSQL 연결 문자열) |
| `LIPLAB_KEK_ACTIVE` / `LIPLAB_KEK_V1`…`V4` | **비밀** | 개인정보 필드 암호화 키(32바이트 base64url). 한 번에 최대 4개 버전, 돌려 쓰기(`scripts/rotate_kek.py`). **잃으면 저장된 암호화 칸을 못 읽음** |
| `LIPLAB_BIDX_KEY` | **비밀** | 이메일 검색용 HMAC 키, 앱 접근 토큰 서명 키의 뿌리. 잃으면 기존 계정 로그인 불가, 바꾸면 모든 앱 접근 토큰이 끊김 |
| `LIPLAB_IP_HMAC_KEY` | **비밀** | 감사 기록의 IP를 해시하는 키 |
| `LIPLAB_COOKIE_SECURE` | 설정 | `true`(prod 필수) |
| `LIPLAB_CORS_ORIGINS`, `LIPLAB_SAME_ORIGINS` | 설정 | 웹 화면 출처 JSON 목록. prod는 `https://`만, `*` 금지 |
| `LIPLAB_TRUSTED_IP_HEADER` | 설정 | 프록시가 붙이는 실제 IP 머리글(Fly: `fly-client-ip`). `X-Forwarded-For`는 쓰지 않음 |
| `LIPLAB_WORKERS` | 설정 | `1`(속도 제한·채점 대기열이 프로세스 메모리에 있어서 prod는 1만 허용) |

## 앱(안드로이드·iOS)
| 이름 | 종류 | 뜻 |
|---|---|---|
| `LIPLAB_APP_ORIGINS` | 설정 | 앱 화면 주소 JSON(`["capacitor://localhost","https://localhost"]`), CORS에 합쳐짐 |
| `LIPLAB_APP_DEEPLINK` | 설정 | 소셜 로그인 복귀 주소(`kr.liplab.app://auth/callback`) |
| `LIPLAB_ACCESS_TOKEN_TTL_S` / `LIPLAB_REFRESH_IDLE_DAYS` / `LIPLAB_APP_SESSION_DAYS` | 설정 | 접근 토큰 수명(900) / 새로고침 토큰 미사용 한도(30) / 기기 로그인 절대 수명(90) |
| `LIPLAB_APP_MIN_VERSION`, `LIPLAB_APP_LATEST_VERSION` | 설정 | `GET /app/version`이 알려 줄 최소·최신 버전 |
| `LIPLAB_APP_STORE_URL_IOS`, `LIPLAB_APP_STORE_URL_ANDROID` | 설정 | 업데이트 안내 주소 |
| `LIPLAB_APP_ASSETS_DIR` | 설정 | (정적 서버 `serve.py`) 앱 자료 목록 `manifest.json`이 있는 폴더 |
| `LIPLAB_OAUTH_{KAKAO,NAVER,GOOGLE,APPLE}_CLIENT_ID` | 설정 | 소셜 로그인 앱 ID(없으면 그 단추가 꺼짐) |
| `LIPLAB_OAUTH_{KAKAO,NAVER,GOOGLE,APPLE}_CLIENT_SECRET` | **비밀** | 소셜 로그인 비밀 |
| `LIPLAB_OAUTH_KAKAO_SCOPE` | 설정 | 카카오 동의 항목(기본 `profile_nickname`). 비즈 앱이 아니면 이메일 동의가 없어서 닉네임만 받고, 이메일 없는 가입은 내부 자리표시 주소로 만들어져 화면에는 안 보이고 계정 삭제는 `삭제`를 입력해 확인함. 권한을 받은 뒤 `profile_nickname account_email`로 |
| `LIPLAB_OAUTH_APP_BASE` | 설정 | 소셜 로그인 뒤 웹 화면으로 돌아올 위치(`/`) |

## 메일
| 이름 | 종류 | 뜻 |
|---|---|---|
| `LIPLAB_MAIL_BACKEND` | 설정 | `console`(기본, 밖으로 안 나감) / `smtp` / `ses` / `resend`. 시작할 때 필요한 값이 빠지면 거부 |
| `LIPLAB_MAIL_FROM`, `LIPLAB_MAIL_REPLY_TO` | 설정 | 보내는 사람(`립랩 <noreply@도메인>`)·회신 주소. 도메인에 SPF·DKIM·DMARC를 걸 것 |
| `LIPLAB_PUBLIC_BASE_URL` | 설정 | 메일 속 링크의 서버 주소(prod는 `https://`) |
| `LIPLAB_SMTP_HOST`, `LIPLAB_SMTP_PORT`(587), `LIPLAB_SMTP_USER`, `LIPLAB_SMTP_STARTTLS`(true) | 설정 | SMTP |
| `LIPLAB_SMTP_PASSWORD` | **비밀** | SMTP 비밀번호(SES는 SES SMTP 자격) |
| `LIPLAB_SES_REGION` | 설정 | SES 지역(`ap-northeast-2`) |
| `LIPLAB_RESEND_API_KEY` | **비밀** | Resend API 키 |
| `LIPLAB_EMAIL_TOKEN_TTL_H` | 설정 | 메일 확인 링크 수명(24시간) |

## 채점기와 말하기
| 이름 | 종류 | 뜻 |
|---|---|---|
| `LIPLAB_SCORER_URL` | 설정 | API가 부를 채점기 주소(`http://liplab-prod-scorer.internal:8100`) |
| `LIPLAB_SCORER_TOKEN` | **비밀** | API와 채점기가 나눠 갖는 값(양쪽 같게). 사설망 바인드에서는 필수 |
| `LIPLAB_SCORER_TIMEOUT_S` | 설정 | API가 채점 한 번을 기다리는 최대 시간(5, 공유 CPU면 20~25) |
| `LIPLAB_SCORER_WORKERS`, `LIPLAB_SCORER_QUEUE` | 설정 | **API 쪽** 동시 채점 자리(2)와 대기 수(8). 넘으면 503 + Retry-After |
| `LIPLAB_SCORER_READY_WAIT_S`, `LIPLAB_SCORING_WAIT_S` | 설정 | 채점기가 읽는 중일 때 기다릴 시간(4초) / 자리가 날 때까지 기다릴 시간(6초) |
| 채점기 쪽 `LIPLAB_SCORER_PORT`, `LIPLAB_SCORER_BIND`, `LIPLAB_SCORER_WORKERS`(1), `LIPLAB_SCORER_QUEUE`(4), `LIPLAB_SCORER_THREADS`, `LIPLAB_SCORER_REQUEST_TIMEOUT_S`, `LIPLAB_SCORER_CALIBRATION`, `LIPLAB_DGOP_DIR` | 설정 | `apps/scorer/README.md` 표와 같음. `BIND`를 127.0.0.1 밖으로 하면 토큰이 필수 |
| `ANTHROPIC_API_KEY` | **비밀** | 문장·대화 만들기. 없으면 그 기능만 꺼짐 |
| `LIPLAB_GEN_MODEL`, `LIPLAB_GEN_FALLBACK_MODEL`, `LIPLAB_GEN_TIMEOUT_S` | 설정 | 문장 생성 모델·대체 모델·전체 제한 시간 |

## 관측·한도·기타
| 이름 | 종류 | 뜻 |
|---|---|---|
| `LIPLAB_ERROR_DSN` | **비밀** | 오류 수집(Sentry 호환). 비어 있으면 아무것도 안 보냄. `sentry-sdk`도 설치해야 켜짐 |
| `LIPLAB_ERROR_SAMPLE_RATE` | 설정 | 오류 보고 비율(1.0) |
| `LIPLAB_RATE_LIMITS` | 설정 | 속도 제한 규칙 덮어쓰기(JSON). 기본값은 `config.py`의 표 |
| `LIPLAB_ARGON2_*`, `LIPLAB_HASH_CONCURRENCY` | 설정 | 비밀번호 해시 비용(19MiB·2회)과 동시 해시 수(4) |
| `LIPLAB_SESSION_IDLE_DAYS`, `LIPLAB_SESSION_ABSOLUTE_DAYS`, `LIPLAB_MAX_SESSIONS_PER_USER` | 설정 | 웹 세션 수명 7/30일, 계정당 기기 5 |
| `LIPLAB_DELETION_GRACE_DAYS` | 설정 | 계정 삭제 유예(7일) |
| `LIPLAB_BETA_ALL_FREE` | 설정 | `true`: 베타 동안 유료 기능 모두 열림 |
| `LIPLAB_EXHIBIT_DEMO` | 설정 | 전시 모드 전용. **운영에서는 켜지 않음** |

## 넣으면 안 되는 것(운영이 시작을 거부함)
`LIPLAB_DEV_KEYS`, `LIPLAB_OAUTH_DEV_PROVIDER`, `LIPLAB_BILLING_DEV_SECRET`, 자리표시 키(`change-me`·`placeholder`), `LIPLAB_CORS_ORIGINS`의 `*`, `http://` 출처, 프로세스 2개 이상.

---

# 비밀값 새로 발급 체크리스트

운영을 켜기 전에 **새로** 만든다. 채팅·메일·티켓에 붙여 넣은 적 있는 값, 시험 서버·전시 서버에서 쓰던 값은 모두 폐기 대상이다.

- [ ] **Anthropic API 키 교체**: 이전에 채팅에 붙여 넣었던 키는 콘솔에서 폐기(Revoke)하고, 운영 전용 새 키를 만든다(작업 공간·사용 한도를 걸어 둔다). 새 키는 `flyctl secrets set ANTHROPIC_API_KEY=… --app liplab-prod` 로만 넣는다.
- [ ] 암호화 키 `LIPLAB_KEK_V1`, `LIPLAB_BIDX_KEY`, `LIPLAB_IP_HMAC_KEY`: 운영 전용으로 `deploy/gen-secrets.py`(또는 `python -c "import os,base64;print(base64.urlsafe_b64encode(os.urandom(32)).decode().rstrip('='))"`)로 새로 만든다. 시험·전시 서버와 같은 값을 쓰지 않는다. **만든 즉시 별도의 안전한 곳(비밀번호 관리자)에 백업**: 잃으면 데이터를 읽을 수 없다.
- [ ] `LIPLAB_SCORER_TOKEN`: 새로 만든 긴 무작위 값을 API 앱과 채점기 앱에 같게 넣는다.
- [ ] `LIPLAB_DATABASE_URL`: 관리형 PostgreSQL에서 운영 전용 사용자·비밀번호(앱 전용 권한, 슈퍼유저 아님)를 만들고 연결 문자열을 넣는다. 시험용과 다른 데이터베이스.
- [ ] 소셜 로그인 비밀(`LIPLAB_OAUTH_*_CLIENT_SECRET`): 각 개발자 콘솔에서 **운영 전용 앱**으로 발급, 리디렉션 주소는 운영 서버 콜백만(`https://<운영 도메인>/api/v1/auth/oauth/<provider>/callback`).
- [ ] 메일 키(`LIPLAB_RESEND_API_KEY` 또는 SMTP/SES 자격): 발신 도메인 인증(SPF·DKIM) 뒤 전송 권한만 가진 키로.
- [ ] `FLY_API_TOKEN`: 배포용 토큰은 앱별(`liplab-prod`만) 범위로 새로 만들고, CI 비밀 저장소에만 둔다. 개인 전체 권한 토큰을 CI에 두지 않는다.
- [ ] 오류 수집 DSN, 가동 감시 키: 프로젝트별로 새로 발급.
- [ ] 값을 넣은 뒤 `flyctl secrets list`(이름만 보임)로 위 이름이 모두 있는지 확인하고, 앱을 켠 뒤 `GET /api/v1/health`가 `db: ok`·`scorer: ready`인지 본다.
- [ ] 옛 값 폐기 확인: 이전 Anthropic 키로 호출이 거부되는지, 시험 서버의 키가 운영과 다른지.
- [ ] 키 회전 절차 확인: `scripts/rotate_kek.py`로 새 KEK 버전을 추가→재암호화→옛 버전 제거(6개월마다 또는 유출이 의심될 때).
- [ ] 저장소·로그·스크린샷에 값이 없는지 마지막으로 `git grep -nE "sk-ant|LIPLAB_(KEK|BIDX|IP_HMAC)[A-Z_0-9]*=[A-Za-z0-9_-]{30,}"`로 확인.
