# liplab-next 설정·비밀값 목록 (이름과 뜻만, 값은 없음)

## 일반 설정 — `fly.next.toml [env]` (비밀 아님, 저장소에 있어도 됨)
| 이름 | 값 | 뜻 |
|---|---|---|
| `LIPLAB_ENV` | `prod` | 운영 검사 켜짐: 자리표시자 키·http 출처·개발용 로그인 거부, API 문서 닫힘 |
| `LIPLAB_COOKIE_SECURE` | `true` | 쿠키 `__Host-lp_sid` (Secure) |
| `LIPLAB_CORS_ORIGINS` / `LIPLAB_SAME_ORIGINS` | `["https://liplab-next.fly.dev"]` | 같은 출처만. prod 는 https 만 허용 |
| `LIPLAB_TRUSTED_IP_HEADER` | `fly-client-ip` | fly 프록시가 붙여 주는 실제 접속 IP(속도 제한·감사 기록) |
| `LIPLAB_WORKERS` | `1` | prod 는 프로세스 1개만 허용 |
| `LIPLAB_BETA_ALL_FREE` | `true` | 베타: 유료 기능 모두 열림 |
| `LIPLAB_OAUTH_APP_BASE` | `/` | 소셜 로그인 뒤 돌아올 앱 위치(앱이 `/` 에 있다) |
| `LIPLAB_LANDING` | `1` | `0` 이면 소개 페이지(web/landing.html)를 끄고 `/` 를 늘 앱으로. `/app` 은 늘 앱, `/about`·`/landing` 은 늘 소개 페이지 |
| `LIPLAB_DATABASE_URL` | `sqlite+aiosqlite:////data/liplab.db` | 볼륨 `/data` 의 SQLite |
| `LIPLAB_SCORER_THREADS` | `2` | 채점기 torch 스레드 |

## 비밀값 — `flyctl secrets` (`gen-secrets.py` 가 만든다)
| 이름 | 형식 | 뜻 |
|---|---|---|
| `LIPLAB_KEK_ACTIVE` | `v1` | 쓸 암호화 키 버전 |
| `LIPLAB_KEK_V1` | 32바이트 base64url | 개인정보 필드 암호화 키. **잃으면 저장된 암호화 칸을 못 읽는다** |
| `LIPLAB_BIDX_KEY` | 32바이트 base64url | 이메일 검색용 HMAC 키(가입·로그인 조회). 잃으면 기존 계정 로그인 불가 |
| `LIPLAB_IP_HMAC_KEY` | 32바이트 base64url | 감사 기록 IP 해시 키 |
| `ANTHROPIC_API_KEY` | 문자열 | 문장 만들기(작업 GEN)가 읽는다. 없으면 그 기능만 꺼짐 |

선택(없으면 해당 소셜 단추가 흐려지고 이메일 가입·로그인만 열림):
`LIPLAB_OAUTH_{KAKAO,NAVER,GOOGLE,APPLE}_CLIENT_ID` / `..._CLIENT_SECRET`.

## 컨테이너 안에서 자동으로 만드는 값 (넣을 필요 없음)
- 채점기 토큰 `LIPLAB_SCORER_TOKEN`: `start.sh` 가 켤 때마다 무작위로 만들어 API·채점기만 나눠 가진다.

## 넣으면 안 되는 것
`LIPLAB_DEV_KEYS`, `LIPLAB_OAUTH_DEV_PROVIDER`, `LIPLAB_BILLING_DEV_SECRET` (prod 가 시작을 거부한다).

비밀값은 이 저장소 어디에도 쓰지 않는다. 볼륨 `/data` 에는 DB 만 있다.
