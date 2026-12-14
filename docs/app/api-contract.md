# 앱 ↔ 서버 약속 (product-api 브랜치 `modules/auth/app_login.py`·`modules/privacy/web_delete.py`, `docs/ops/app-token-login.md` 기준, 읽어서 확인함)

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
| 애플 로그인 | - | - | - | **이번 범위 밖(안드로이드 먼저).** 앱 코드·화면에서 뺐음. iOS 때 다시 |
| 계정 삭제(앱 안·웹 설정) | `DELETE /me` | Bearer + `{password}`(비밀번호 계정) 또는 `{confirmEmail}`(소셜 계정) | 202 `{status:'deleting',purgeAfter}`. 즉시 잠금, 7일 유예 후 완전 삭제, `POST /auth/restore` 로 되돌리기 | **있음** (privacy 모듈). 삭제 성공하면 앱은 `secureToken.clear()` 후 로그인 화면 |
| 데이터 내려받기 | `POST /me/export` | Bearer | JSON 파일 | 있음 |
| 웹 삭제 요청 주소(플레이 필수) | 페이지 `GET /account/delete`, 양식 전송 `POST /api/v1/account/delete-request` | `{email}` | 202, 항상 같은 응답(계정 유무를 알려 주지 않음). 요청은 기록만 하고 본인 확인 뒤(메일 서비스 생기기 전엔 지원 창구) 삭제 | **있음.** 플레이 콘솔 '계정 삭제 URL'에 `https://<운영 도메인>/account/delete` 넣음. 로그인한 사람은 `DELETE /me`(앱·웹 설정)로 바로 삭제 |
| 앱 버전 확인 | `GET /app/version?platform=ios\|android\|web&version=1.2.0` | 로그인 없이, 앱을 켤 때 한 번 | `{platform,minVersion,latest,updateRequired,updateAvailable,updateUrl}` | **있음.** `updateRequired` 면 '업데이트해 주세요' 화면으로 막고, `updateAvailable` 이면 부드러운 안내만 — **앱 쪽 연결은 아직(남은 일)** |
| 구글 로그인 앱 클라이언트 | 서버 설정 `oauth google`에 안드로이드용 리디렉션 등록 | - | - | **확인 필요(사장님 구글 클라우드 계정)** |
| 푸시 없음 | - | - | - | 로컬 알림만 사용 |

참고: access 15분. 서버 `LIPLAB_APP_DEEPLINK` 기본값은 `kr.liplab.app://auth/callback`(앱 설정과 동일). 안드로이드/iOS 스킴 등록 완료.

## 3D 얼굴·합성 음성 "처음 쓸 때 받기" (앱이 서버에 기대하는 것)
| 항목 | 경로 | 설명 | 상태 |
|---|---|---|---|
| 목록 | `GET /app-assets/manifest.json` | `{version, files:[{path,size,sha256,kind:model\|tts,tier:low\|mid\|high\|all,group}]}`. 만드는 법: `npm run assets:manifest -- --models <GLB 폴더> --tts <음성 폴더> --out <파일>` (원본은 복사 안 함) | **없음 — 서버가 정적으로 내줘야 함** |
| 파일 | `GET <manifest 의 path>` (`/dev-model/….glb`, `/dev-tts/<키>.m4a`) | 웹이 쓰는 경로 그대로. **Range(이어받기) 응답(206)·`Content-Length` 필요**, 앱 화면 출처(`https://localhost`)에 CORS 허용(`Access-Control-Allow-Origin`, `Range` 헤더, `Content-Range` 노출) | 파일은 있음(개발 서버). 앱 CORS·Range 확인 필요 |
| 앱 CORS 일반 | `LIPLAB_APP_ORIGINS` | liplab-dev 에는 아직 없음 → 스테이징 앱은 로그인·API 가 막혀 전시 모드 화면만 확인 가능 | 서버 설정 필요 |
