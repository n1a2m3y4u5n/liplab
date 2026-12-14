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
| 계정 삭제(앱 안, 애플 필수) | `DELETE /auth/account` 류 | Bearer + 재확인 | `{ok:true}` | **확인 못 함 — 탭 API에 요청** |
| 앱 버전 확인 | `GET /app/version?platform=&version=` | - | `{minVersion,latest,updateUrl}` | **없음 — 기대** (오래된 앱에 "업데이트해 주세요") |
| 푸시 없음 | - | - | - | 로컬 알림만 사용 |

참고: access 15분. 서버 `LIPLAB_APP_DEEPLINK` 기본값은 `kr.liplab.app://auth/callback`(앱 설정과 동일). 안드로이드/iOS 스킴 등록 완료.
