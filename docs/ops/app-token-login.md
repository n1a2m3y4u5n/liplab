# 앱 토큰 로그인 (iOS·안드로이드, Capacitor)

웹은 쿠키 세션 그대로예요. 앱(화면 주소 `capacitor://localhost`, `https://localhost`)은 서버와 주소가 달라 쿠키가 막히므로 토큰을 써요.
토큰은 앱의 안전한 저장소(iOS 키체인, 안드로이드 Keystore)에만 두세요. localStorage에 두지 마세요.

## 흐름 (모든 경로는 `/api/v1` 아래)

| 순서 | 호출 | 결과 |
|---|---|---|
| 가입 | `POST /auth/token/signup` `{email,password,acceptTerms:true,client:"ios"\|"android",deviceName?}` | 201 + 토큰 한 쌍 |
| 로그인 | `POST /auth/token/login` `{email,password,client,deviceName?}` | 200 + 토큰 한 쌍 |
| 전시 데모 로그인 | `POST /auth/token/demo` `{client,deviceName?}` (전시 모드 `LIPLAB_EXHIBIT_DEMO` 일 때만, 아니면 404) | 200 + 데모 계정 토큰 한 쌍 |
| 요청 | 모든 API에 `Authorization: Bearer <accessToken>` (쿠키·CSRF 헤더 필요 없음) | |
| 새로고침 | `POST /auth/token/refresh` `{refreshToken}` | 새 토큰 한 쌍(**옛 refresh는 즉시 폐기**) |
| 소셜 로그인 | 아래 | 토큰 한 쌍 |
| 로그아웃 | `POST /auth/logout` (Bearer) 또는 토큰만 있을 때 `POST /auth/token/revoke` `{refreshToken}` | 이 기기만 로그아웃 |
| 전체 로그아웃 | `POST /auth/logout-all` (Bearer) | 모든 기기 |
| 기기 목록·폐기 | `GET /auth/sessions`(기기 이름 포함), `DELETE /auth/sessions/{id}` | |
| 계정 삭제 | `DELETE /me` `{password}` | 모든 토큰 즉시 무효 |

응답: `{tokenType:"Bearer", accessToken, refreshToken, expiresIn(초, 기본 900), refreshExpiresIn(초), user, session}`.

## 앱이 지켜야 할 것
- **접근 토큰은 15분**. 401이 오면 새로고침을 **딱 한 번, 한 곳에서만** 호출하세요(동시에 여러 요청이 401을 받아도 새로고침은 하나). 성공하면 새 토큰 한 쌍을 저장하고 원래 요청을 다시 보내요. 새로고침도 401이면 로그인 화면으로 가요.
- **새로고침 토큰은 한 번만 써요**. 응답을 받으면 곧바로 안전 저장소에 덮어쓰세요. 이미 쓴 토큰이 다시 오면 서버는 복사된 것으로 보고 그 기기의 로그인을 모두 끊어요(다시 로그인). 새로고침 요청 도중 앱이 꺼져 응답을 못 받은 경우도 같은 일이 생길 수 있으니, 요청 전에 저장된 토큰을 지우지 말고 응답 뒤에 교체하세요.
- 새로고침 토큰은 쓰지 않아도 30일, 처음 로그인에서 90일까지 유효해요(그 뒤엔 다시 로그인). 둘 다 환경변수로 바꿀 수 있어요.
- 한 계정에 로그인된 기기는 최대 5대예요(넘으면 가장 오래된 기기가 로그아웃돼요).
- 오류는 `application/problem+json`의 `code`로 구분해요. 토큰 문제는 항상 `UNAUTHENTICATED`(이유를 알려 주지 않아요).

## 소셜 로그인(카카오·네이버·구글·애플) — 딥링크
1. 앱이 PKCE 값을 만들어요: `verifier`(43~128자 임의 문자열)와 `challenge = base64url(sha256(verifier))`.
2. `POST /auth/oauth/{provider}/start` `{mode:"login", appChallenge: challenge}` → `{authorizeUrl,…}`
3. `authorizeUrl`을 **시스템 브라우저**(iOS `ASWebAuthenticationSession`, 안드로이드 Custom Tabs)로 열어요. 앱 안의 웹뷰로 열지 마세요.
4. 로그인이 끝나면 서버가 `kr.liplab.app://auth/callback?code=…&provider=…&new=0|1`로 보내요. 실패·취소는 `?error=<code>&provider=…`.
5. 앱이 `POST /auth/token/exchange` `{code, codeVerifier: verifier, client, deviceName?}` → 토큰 한 쌍.
   코드는 **60초, 한 번만** 쓸 수 있고 `verifier`를 아는 앱만 바꿀 수 있어요(딥링크를 가로챈 다른 앱은 못 써요).
- 딥링크 주소는 서버 설정(`LIPLAB_APP_DEEPLINK`)으로만 정해져요(요청으로 바꿀 수 없음). 앱 설정(iOS URL Types, 안드로이드 intent-filter)에 같은 스킴 `kr.liplab.app`을 등록하세요.
- 소셜 계정 연결(`mode:"link"`)은 웹 설정 화면에서만 돼요.
- 카카오·네이버·구글·애플 개발자 콘솔에는 **서버 콜백 주소**(`https://<서버>/api/v1/auth/oauth/<provider>/callback`)만 등록하면 돼요. 앱 스킴은 등록하지 않아도 돼요(서버가 받아서 넘겨줘요).

## 환경변수(서버)
| 이름 | 기본 | 뜻 |
|---|---|---|
| `LIPLAB_APP_ORIGINS` | `["capacitor://localhost","https://localhost"]` | CORS에 허용할 앱 화면 주소(JSON 목록) |
| `LIPLAB_APP_DEEPLINK` | `kr.liplab.app://auth/callback` | 소셜 로그인이 돌아오는 주소 |
| `LIPLAB_ACCESS_TOKEN_TTL_S` | 900 | 접근 토큰 수명(초) |
| `LIPLAB_REFRESH_IDLE_DAYS` | 30 | 새로고침 토큰이 안 쓰여도 되는 날수 |
| `LIPLAB_APP_SESSION_DAYS` | 90 | 기기 로그인의 절대 수명 |
| `LIPLAB_APP_MIN_VERSION` / `LIPLAB_APP_LATEST_VERSION` | `0.0.0` | 앱 버전 확인(아래) |
| `LIPLAB_APP_STORE_URL_IOS` / `…_ANDROID` | 빈 값 | 업데이트 안내 주소 |
| `LIPLAB_ERROR_DSN` | 없음 | 오류 수집(Sentry 호환). 비어 있으면 아무것도 보내지 않아요 |

## 앱 버전 확인
`GET /app/version?platform=ios|android|web&version=1.2.0` →
`{platform, minVersion, latest, updateRequired, updateAvailable, updateUrl}`
`updateRequired`면 "업데이트해 주세요" 화면으로 막고, `updateAvailable`이면 부드러운 안내만 해요. 로그인 없이 부르고(IP당 분당 60회), 앱을 켤 때마다 한 번 부르면 돼요.

## 상태 확인
`GET /health` → `{status, version, engine, db:"ok"|"error", scorer:"ready"|"loading"|"down", content}`.
데이터베이스가 안 되면 HTTP 503(로드밸런서가 빼도록), 채점기가 로딩 중이어도 API는 200이에요(말하기는 "참고 점수 없음"으로 이어져요).

## 오류 수집
`LIPLAB_ERROR_DSN`(Sentry 호환)이 있고 `sentry-sdk`가 설치돼 있을 때만 켜져요. 보내는 것은 예외 종류, 파일·함수·줄 번호, 앱 버전·환경 이름뿐이에요.
요청 본문·머리글·쿠키·주소의 질의·사용자·IP·지역 변수·예외 메시지(문장·이름이 들어갈 수 있어서)·이동 기록은 모두 걸러요(`observability.scrub_event`, 시험 있음).
