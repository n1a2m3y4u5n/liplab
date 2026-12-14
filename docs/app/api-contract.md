# 앱 ↔ 서버 약속 (product-api 브랜치 `modules/auth/app_login.py` 기준, 읽어서 확인함)

JSON 키는 camelCase. 기본 주소 `/api/v1`. 앱 호출에는 `Authorization: Bearer <accessToken>`(쿠키·CSRF 불필요).

| 앱 동작 | 경로 | 요청 | 응답 | 상태 |
|---|---|---|---|---|
| 이메일 로그인 | `POST /auth/token/login` | `{email,password,client:'ios'|'android',deviceName?}` | `{tokenType,accessToken,refreshToken,expiresIn,refreshExpiresIn,user,session}` | 있음 (`native.tokenLogin`) |
| 이메일 가입 | `POST /auth/token/signup` | `{email,password,kind,client,acceptTerms:true,displayName?}` | 위와 같음(201) | 있음 (화면에서 직접 호출) |
| 새로고침 | `POST /auth/token/refresh` | `{refreshToken}` | 새 토큰 쌍(옛 새로고침 토큰은 즉시 무효, 재사용하면 기기 로그아웃) | 있음 (`api-client`, 동시 401은 1번만) |
| 로그아웃 | `POST /auth/token/revoke` | `{refreshToken}` | `{ok:true}` 항상 200 | 있음 (`logout()`) |
| 소셜 시작 | `POST /auth/oauth/{provider}/start` | `{mode:'login',appChallenge}` (PKCE S256) | `{authorizeUrl,state,codeChallenge,expiresIn}` | 있음 (`openLogin`) |
| 딥링크 돌아오기 | 서버가 `kr.liplab.app://auth/callback?code=…&provider=…&new=0|1` (실패 `?error=…`) | - | - | 있음 |
| 코드 교환 | `POST /auth/token/exchange` | `{code,codeVerifier,client,deviceName?}` | 토큰 쌍 | 있음 (`openLogin`) |
| 현재 세션 | `GET /auth/session` | Bearer | `{user,session}` | 있음 |
| 애플 기기 로그인 | `POST /auth/token/apple` | `{identityToken,client}` | 토큰 쌍 | **없음 — 앱이 기대하는 것.** 당분간 `openLogin('apple')` 브라우저 방식 사용 |
| 계정 삭제(앱 안) | `DELETE /me` | Bearer + `{password}`(비밀번호 계정) 또는 `{confirmEmail}`(소셜 계정) | 202 `{status:'deleting',purgeAfter}`. 즉시 잠금, 7일 유예 후 완전 삭제, `POST /auth/restore` 로 되돌리기 | **있음** (privacy 모듈). 삭제 성공하면 앱은 `secureToken.clear()` 후 로그인 화면 |
| 데이터 내려받기 | `POST /me/export` | Bearer | JSON 파일 | 있음 |
| 웹 삭제 요청 주소(플레이 필수) | `GET /account/delete` (웹 화면) | 로그인된 웹 세션이면 `DELETE /me` 호출, 로그인 안 했으면 로그인 후 진행. 앱을 지웠거나 접속 못 하는 사람용으로 이메일만 적는 요청 양식(`POST /privacy/deletion-request {email}` → 본인 확인 메일 → 삭제) | **없음 — 기대.** 이 주소를 플레이 콘솔 '계정 삭제 URL'에 넣음. 메일 인증(L9) 전에는 양식 대신 `support@` 메일 안내 문구로 임시 대체 |
| 앱 버전 확인 | `GET /app/version?platform=&version=` | - | `{minVersion,latest,updateUrl}` | **없음 — 기대** (오래된 앱에 "업데이트해 주세요") |
| 구글 로그인 앱 클라이언트 | 서버 설정 `oauth google`에 안드로이드용 리디렉션 등록 | - | - | **확인 필요(사장님 구글 클라우드 계정)** |
| 푸시 없음 | - | - | - | 로컬 알림만 사용 |

참고: access 15분. 서버 `LIPLAB_APP_DEEPLINK` 기본값은 `kr.liplab.app://auth/callback`(앱 설정과 동일). 안드로이드/iOS 스킴 등록 완료.
