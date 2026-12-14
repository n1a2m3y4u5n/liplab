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
| 피드백 보내기(답이 필요 없는 의견) | `POST /feedback` | Bearer + `{kind:'practice'\|'general'\|'problem', mood?:1\|2\|3, body?(1~1000자), reason?:'sound'\|'wrong_answer'\|'picture'\|'other', screen?, itemId?, practiceKind?:'listen'\|'lips'\|'speak'\|'talk'\|'review', entry?:'done'\|'today'\|'menu'\|'sidebar'\|'problem', appBuild?, includeDevice?:bool, device?}` | 201 `{id,createdAt}`. practice는 mood 필수, problem은 reason과 (itemId 또는 screen) 필수, general은 body 필수. 계정당 하루 30건. 자세히 `docs/app/feedback.md` | 서버 있음 |
| 피드백에 글 붙이기 | `PATCH /feedback/{id}` | Bearer + `{body}`(1~1000자) | 200 `{id}`. 내 것만(남의 것·없는 것은 404), 이미 글이 있으면 덮어씀. 계정당 하루 30번 | 서버 있음 |
| 문의 보내기 | `POST /support/tickets` | 로그인(Bearer/쿠키) 또는 로그인 전. `{category:'usage'\|'bug'\|'billing'\|'account'\|'suggestion'\|'other', title(1~120), body(1~2000), email?:string\|null, wantsEmail?:bool\|null, attachments?:[{id,claimToken}](최대 3), includeAppInfo?:bool, appInfo?}` | 201 `{id,ticketNo,category,status,email:string\|null,wantsEmail,createdAt,lookupToken,lookupExpiresAt}`. **답은 기본이 앱 '내 문의'.** 로그인한 사람: `wantsEmail:true` 일 때만 `email` 을 받아 암호화 저장(true 인데 email 없거나 형식이 틀리면 422), `false`/없음이고 email 도 없으면 주소 없이 저장, `wantsEmail:false` 로 보낸 email 은 버림. 옛 클라이언트(wantsEmail 없이 email 만)는 `wantsEmail=true`. **로그인 전**은 앱에서 답을 볼 수 없어 `email` 필수(없으면 422), `wantsEmail` 는 항상 true. 서버는 메일을 보내지 않고 운영자가 지원 메일로 직접 회신해요. 자세히 `docs/app/support.md` | 서버 있음 |
| 내 문의 목록·상세 | `GET /support/tickets`, `GET /support/tickets/{id}` | Bearer | 목록 `[{id,ticketNo,category,title,status,wantsEmail,createdAt,updatedAt,messageCount}]`, 상세는 거기에 `email:string\|null`, `appInfo`, `messages:[{id,authorRole:'user'\|'staff',body,createdAt}]`, `attachments`. `status` = `open`(접수) `in_progress`(확인 중) `answered`(답변 완료) `closed`(닫힘). 운영자 답은 `authorRole:'staff'` 메시지로 보여요. 내 것만(남의 것은 404) | 서버 있음 |
| 문의에 글 더하기 | `POST /support/tickets/{id}/messages` | Bearer + `{body}`(1~2000) | 201 메시지. 상태가 `answered`/`closed` 이면 `open` 으로 돌아가요 | 서버 있음 |

참고: access 15분. 서버 `LIPLAB_APP_DEEPLINK` 기본값은 `kr.liplab.app://auth/callback`(앱 설정과 동일). 안드로이드/iOS 스킴 등록 완료.

## 3D 얼굴·합성 음성 "처음 쓸 때 받기" (앱이 서버에 기대하는 것)
| 항목 | 경로 | 설명 | 상태 |
|---|---|---|---|
| 목록 | `GET /app-assets/manifest.json` | `{version, files:[{path,size,sha256,kind:model\|tts,tier:low\|mid\|high\|all,group}]}`. 만드는 법: `npm run assets:manifest -- --models <GLB 폴더> --tts <음성 폴더> --out <파일>` (원본은 복사 안 함) | **없음 — 서버가 정적으로 내줘야 함** |
| 파일 | `GET <manifest 의 path>` (`/dev-model/….glb`, `/dev-tts/<키>.m4a`) | 웹이 쓰는 경로 그대로. **Range(이어받기) 응답(206)·`Content-Length` 필요**, 앱 화면 출처(`https://localhost`)에 CORS 허용(`Access-Control-Allow-Origin`, `Range` 헤더, `Content-Range` 노출) | 파일은 있음(개발 서버). 앱 CORS·Range 확인 필요 |
| 앱 CORS 일반 | `LIPLAB_APP_ORIGINS` | liplab-dev 에는 아직 없음 → 스테이징 앱은 로그인·API 가 막혀 전시 모드 화면만 확인 가능 | 서버 설정 필요 |

## 학습자 맞춤 (서버 탭 몫)

지금 학습자 모델은 **기기 안에서만** 돈다(`apps/app/web/learner.js`, 이 기기의 `liplab.r5.learn.v1` 기록만 읽음). 서버 코드는 고치지 않았다.
기기를 바꾸거나 다시 설치해도 추천이 이어지게 하려면 서버가 아래를 해 주어야 한다.

| # | 필요한 것 | 지금 | 서버 탭이 할 일 |
|---|---|---|---|
| 1 | 듣기 연습 기록에 짝 정보 | 앱이 이벤트마다 `pid`(짝 id, 예 `L3-4`), `n`(보기 수), `play`(들려준 소리 글)를 붙여 기기에 저장 | practice-log 업로드(`flushOutbox`)가 이 세 필드를 버리지 않고 저장·돌려주기. 스키마에 선택 필드 3개 추가 |
| 2 | 내 기록 내려받기 | 없음 | `GET` 내 연습 기록(최근 6,000답, `pid`·`n`·`play`·`ok`·시각·종류) → 새 기기가 `learner.js` `fitFromLog`에 넣어 같은 모델을 복원 |
| 3 | 추천을 서버에서 계산(선택) | 없음 | 같은 입력이면 같은 결과(결정적). 서버에서 부르려면 `learner.js`와 같은 식으로 짝별 예상 정답률을 내는 엔드포인트. 앱은 기기 계산이 기본이고 서버는 보조 |
| 4 | 짝 목록·문항 | 앱에 `data/listen-stages.json` 포함 | 서버가 같은 파일을 버전과 함께 내려주면 앱 업데이트 없이 짝을 열 수 있음(`version` 필드 확인) |
| 5 | 기능 플래그 | 기기 `liplab.flag.learner`(0이면 끔) | 서버가 계정·유형별로 끌 수 있게 설정 API(`learnerModel: on/off`). 앱은 서버 값이 있으면 우선 |
| 6 | 개인정보 | 기록은 이 기기 안 | 청력·연습 기록은 민감 정보라 업로드는 동의 후에만. 삭제 요청 시 3번 기록도 함께 삭제 |
