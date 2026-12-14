# 쓰지 않는 페이지 검수·정리 (PRUNE, 2026-12-15)

**결론:** `apps/app/web/routes.js`의 경로 56개를 실제 앱(폰 390·PC 1440 × 새 계정·전시 데이터 4벌)에서 눌러 따라가 보고 코드 진입점과 맞춰 봤더니 **어디서도 안 들어오는 경로는 1개(`/help/contact/done`, FB 몫)**뿐이고 같은 내용 두 벌은 2개(상황 대화 P6, 내 문의 CS3)였어요. P6는 바로 합쳤고(장소 없는 주소는 연습 탭 '상황 대화'로 넘김), 나머지는 FB 파일이라 표에 적고 알렸어요. 경로보다 큰 것은 **새 화면에서 이미 꺼져 있는데 매번 내려받던 사용법 안내(howto 3개 파일 약 128KB)·`?dev=1`로 열리는 '시안 바꾸기' 창(전체 화면 바로가기)** 같은 죽은 코드였고 그것을 지웠어요. 빌드 결과는 10.25MB → 8.01MB(−2.24MB, −21.8%).

## 방법
- 코드 진입점: 경로 문자열을 `apps/app/web` 전체에서 찾아 파일별로 모음(알림 `notify-plan.js`, 서버가 보내는 OAuth 복귀·웹 계정 삭제 페이지, 공유 링크 포함). 모듈 그래프로 `index.html`·`app.js`에서 안 닿는 파일도 따로 계산.
- 눌러서 닿음: 빌드본을 띄우고 Playwright로 시작 화면(/today·/auth)에서 출발해 보이는 앵커·단추·카드를 전부 누르며 따라감(주소가 안 바뀌는 탭·시트는 안에서 한 번 더). 폰·PC × 새 계정(가짜 세션, 서버 데이터 없음)·전시 데이터 = 4벌, 합쳐 264화면을 방문하고 이동 3.7만 건을 기록.
- 눌러서 안 닿은 16개는 완료·결과·로그인 뒤처럼 흐름 끝에서만 열리는 화면이라 코드 진입점으로 확인(표 '이유').

## 경로 표 (분류: A 고아 · B 같은 일 두 벌 · C 중간 페이지 · D 개발·시험용 노출 · E 필요)
눌러서 닿음 칸: 새폰·새PC = 새 계정, 전폰·전PC = 전시 데이터. — 는 눌러서는 안 닿음(흐름 끝·딥링크).

| ID | 경로 | 제목 | 파일(screens/) | 코드 진입점(파일) | 눌러서 닿음 | 분류 | 이유 · 조치 |
|---|---|---|---|---|---|---|---|
| O1 | `/onboarding/welcome` | 귀에 쓰는 기기 | o1-welcome.js | app.js, au-done.js, o2-level.js | — | **E** | 신규 가입 직후(au-done) 첫 화면, 설정>내 듣기 정보 경유 |
| O2 | `/onboarding/level` | 첫 연습 고르기 | o2-level.js | o1-welcome.js, o4-sound-check.js | — | **E** | 첫 연습 고르기 질문(첫 화면 다음) |
| O3 | `/onboarding/audiogram` | 청력 검사표 | o3-audiogram.js | o5-result.js, s1-profile.js | 새폰·전폰 | **E** | 설정>내 듣기 정보 "청력 검사표 숫자 넣기" |
| O4 | `/onboarding/sound-check` | 소리 체크 | o4-sound-check.js | o2-level.js, o5-result.js, s1-profile.js | 새폰·전폰 | **E** | 설정>내 듣기 정보 "소리 체크" |
| O5 | `/onboarding/result` | 내 시작점 | o5-result.js | o3-audiogram.js, o4-sound-check.js | — | **E** | 소리 체크 끝 결과 |
| T1 | `/today` | 오늘 | t1-today.js (TODAY) | app.js, auth-client.js, back-key.js, exhibit.js, feedback-client.js | 새폰·새PC·전폰·전PC | **E** | 탭 |
| T2 | `/practice` | 연습 | t2-practice.js | app.js, back-key.js, curriculum.js, data.js, exhibit.js | 새폰·새PC·전폰·전PC | **E** | 탭 |
| T3 | `/cards` | 카드 | t3-cards.js | app.js, back-key.js, nav-back.js, c1-card-show.js, c2-card-edit.js | 새폰·새PC·전폰·전PC | **E** | 탭 |
| T4 | `/records` | 기록 | t4-records.js | app.js, back-key.js, data.js, nav-back.js, notify-plan.js | 새폰·새PC·전폰·전PC | **E** | 탭 |
| H1 | `/settings` | 프로필과 설정 | h1-settings.js | app.js, components.js, nav-back.js, nd.js, au-email.js | 새폰·새PC·전폰·전PC | **E** | 나(설정) 탭 |
| P1 | `/practice/listen` | 듣기 문제 | p1-listen.js | curriculum.js, data.js, learner.js, notify-plan.js, review-store.js | 새폰·새PC·전폰·전PC | **E** | 연습·오늘·알림 |
| P2 | `/practice/listen/units` | 듣기 | p2-listen-units.js | curriculum.js, data.js, notify-plan.js, p1-listen.js, s4-homework.js | — | **E** | 알림 '새 단계'·숙제·퀴즈 나가기로만 닿음(탭 누름으로는 안 닿음) → 유지 |
| P3 | `/practice/lipread` | 입 모양 문제 | p3-lipread.js | curriculum.js, data.js, notify-plan.js, review-store.js, nd-first.js | 새폰·새PC·전폰·전PC | **E** | 연습 탭 |
| P4 | `/practice/lipread/compare` | 입 모양 비교 | p4-lipread-compare.js | curriculum.js, p8-complete.js | 새폰·새PC·전폰·전PC | **E** | 연습 탭 '입 모양 비교'·연습 완료 |
| P5 | `/practice/speak` | 말하기 | p5-speak.js | curriculum.js, data.js, exhibit.js, learn-store.js, nav-back.js | 새폰·새PC·전폰·전PC | **E** | 연습 탭 |
| P6 | `/practice/situation` | 상황 대화 | p6-situation.js | app.js, curriculum.js, data.js, review-store.js, nd-first.js | 새폰·새PC·전폰·전PC | **B** | 장소 없이 열면 연습 탭 '상황 대화'와 같은 판(두 벌). 장소를 붙이면 대화 화면 → 장소 없는 주소는 `#/practice?t=talk`로 넘김(고침) |
| P7 | `/practice/review` | 복습 | p7-review.js | app.js, exhibit.js, learn-store.js, notify-plan.js, notify.js | 새폰·새PC·전폰·전PC | **E** | 연습 탭·알림 |
| P8 | `/practice/complete` | 연습 완료 | p8-complete.js | app.js, p1-listen.js, p3-lipread.js, p5-speak.js, p7-review.js | — | **E** | 연습 끝에서만(듣기·입모양·말하기·복습) |
| P9-1 | `/practice/my-situation` | 내 상황 만들기 | p9-setup.js | app.js, curr-parts.js, p9-done.js, p9-loading.js, p9-play.js | 새폰·새PC·전폰·전PC | **E** | 연습 탭 상황 대화 '내 상황 만들기' |
| P9-2 | `/practice/my-situation/loading` | 대화 만드는 중 | p9-loading.js | p9-setup.js | 새폰·새PC·전폰·전PC | **E** | 대화 만드는 중(지나가는 로딩) |
| P9-4 | `/practice/my-situation/play` | 대화 연습 | p9-play.js | p9-done.js, p9-loading.js | — | **E** | 만든 뒤 자동 |
| P9-5 | `/practice/my-situation/done` | 대화 마침 | p9-done.js | p9-play.js | — | **E** | 대화 끝 |
| C1 | `/cards/show` | 큰 글씨 보여 주기 | c1-card-show.js | dc3-extra.js | 새폰·새PC·전폰·전PC | **E** | 카드 탭 |
| C2 | `/cards/edit` | 카드 편집 | c2-card-edit.js | c1-card-show.js, nd-cards.js, t3-cards.js | 새폰·새PC·전폰·전PC | **E** | 카드 탭 |
| C3 | `/cards/across` | 마주 보고 글로 | c3-across.js | nd-cards.js | 새폰·새PC·전폰·전PC | **E** | 카드 탭 |
| C4 | `/cards/together` | 함께 카드 | c4-together.js | nd-cards.js | 전폰·전PC | **E** | 카드 탭(전시 데이터에서 확인, 새 계정은 카드가 있어야 보임) |
| C5 | `/cards/view` | 함께 카드 보기 | c5-card-view.js | c4-together.js | — | **E** | '함께 카드' 링크를 받은 사람(로그인 없이) |
| R1 | `/records/sound-map` | 소리 지도 | r1-sound-map.js | t4-records.js | 새폰·새PC·전폰·전PC | **E** | 기록 탭 |
| R2 | `/records/trends` | 주간 추이 | r2-trends.js | t4-records.js | 새폰·새PC·전폰·전PC | **E** | 기록 탭 |
| R3 | `/records/hard-words` | 어려웠던 말 | r3-hard-words.js | data.js, play-gm2-common.js, t4-records.js | 새폰·새PC·전폰·전PC | **E** | 기록 탭 |
| S1 | `/settings/profile` | 내 듣기 정보 | s1-profile.js | h1-settings.js | 새폰·새PC·전폰·전PC | **E** | 설정 |
| S2 | `/settings/accessibility` | 보기·접근성 | s2-accessibility.js | h1-settings.js | 새폰·새PC·전폰·전PC | **E** | 설정 |
| S4 | `/settings/homework` | 숙제 | s4-homework.js | h1-settings.js | 새폰·새PC·전폰·전PC | **E** | 설정 |
| S5 | `/settings/plans` | 요금제 설정 | s5-plans.js | h1-settings.js | 새폰·새PC·전폰·전PC | **C→정리** | 중간 페이지를 없앰: 설정 목록 '요금제' 줄이 바로 요금제 소개로 열리고, '출시 소식 한 번 받기'는 설정 목록 안 스위치 줄. 옛 `?view=intro` 주소도 소개로 열림 (2차 정리) |
| S6 | `/settings/account` | 계정 | s6-account.js | app.js, au-email.js, h1-settings.js | 새폰·새PC·전폰·전PC | **E** | 설정·OAuth 연결 복귀 |
| AU1 | `/auth` | 로그인 | au-start.js (FB) | app.js, auth-client.js, index.html, native/api-client.js, native/boot.js | 새폰·새PC·전폰·전PC | **E** | 로그인 첫 화면 |
| AU2 | `/auth/email` | 이메일 로그인 | au-email.js (FB) | au-reset.js, au-start.js | — | **E** | 이 기기에서 이메일 로그인을 쓴 적 있을 때 작은 링크 + 웹 계정 삭제 페이지 |
| AU3 | `/auth/reset` | 비밀번호 찾기 | au-reset.js (FB) | au-email.js | — | **E** | 이메일 화면 '비밀번호를 잊었어요'·삭제 계정 되살리기(OAuth 복귀 mode=restore) |
| AU4 | `/auth/done` | 로그인 완료 | au-done.js (FB) | index.html, au-email.js | — | **E** | OAuth·이메일 로그인 끝난 뒤 서버가 보내는 자리(지나가는 환영 화면) |
| CS1 | `/help/contact` | 문의하기 | cs-contact.js (FB) | app.js, h1-settings.js | 새폰·새PC·전폰·전PC | **E** | 설정>문의하기·의견 |
| CS2 | `/help/contact/done` | 문의 접수 | (지움) | — | — | **A·B** | 고아였음 → 경로·cs-done.js 지움, 옛 주소는 `/help/contact?tab=mine`으로 넘김 (2차 정리) |
| CS3 | `/help/inquiries` | 내 문의 | (지움) | — | — | **B** | 문의하기 화면의 '내 문의' 칸과 같은 판이라 합침 → 경로·cs-list.js 지움, 옛 주소·오늘 탭 '새 답' 링크는 `/help/contact?tab=mine` (2차 정리) |
| CS4 | `/help/inquiries/:id` | 문의 내용 | cs-detail.js (FB) | — | — | **E** | 내 문의 목록 한 건·메일로 받은 확인 링크(lookup) |
| E1 | `/error` | 연결 안내 | e1-error.js | app.js, nav-back.js | — | **E** | 오프라인·불러오기 실패·없는 경로 안내 |
| G0 | `/play` | 놀이 | play-hub.js | app.js, back-key.js, curriculum.js, data.js, nav-back.js | 새폰·새PC·전폰·전PC | **E** | 탭 |
| G1 | `/play/quiz` | 입모양 퀴즈 | play-quiz.js | app.js, curriculum.js, data.js, play-hub.js | 새폰·새PC·전폰·전PC | **E** | 놀이 |
| G2 | `/play/ball` | 목소리 공 | play-ball.js | curriculum.js, data.js, play-hub.js | 새폰·새PC·전폰·전PC | **E** | 놀이 |
| G3S | `/play/situation` | 손님 응대 | play-situation.js | app.js, curriculum.js, play-hub.js | 새폰·새PC·전폰·전PC | **E** | 놀이 |
| G5 | `/play/route` | 길 찾기 | play-route.js | curriculum.js, data.js, play-hub.js, play-rank-data.js | 새폰·새PC·전폰·전PC | **E** | 놀이 |
| G6 | `/play/twenty` | 스무고개 | play-twenty.js | curriculum.js, data.js, play-hub.js, play-rank-data.js | 새폰·새PC·전폰·전PC | **E** | 놀이 |
| G7 | `/play/hidden` | 소리 숨은그림 | play-hidden.js | curriculum.js, data.js, play-hub.js | 새폰·새PC·전폰·전PC | **E** | 놀이 |
| G8 | `/play/riddle` | 수수께끼·속담 | play-riddle.js | curriculum.js, data.js, play-hub.js, play-rank-data.js | 새폰·새PC·전폰·전PC | **E** | 놀이 |
| RK1 | `/rank` | 랭킹전 | rank-entry.js (QA) | app.js, nd-play2-parts.js, play-hub.js, play-rank-data.js, rank-board.js | 새폰·새PC·전폰·전PC | **E** | 놀이 허브 |
| RK2 | `/rank/play` | 랭킹전 경기 | rank-play.js (QA) | play-rank-data.js, rank-result.js | 새폰·새PC·전폰·전PC | **E** | 랭킹전 입장 |
| RK3 | `/rank/result` | 랭킹전 결과 | rank-result.js (QA) | rank-play.js | — | **E** | 경기 끝에서만 |
| RK4 | `/rank/board` | 랭킹전 순위표 | rank-board.js (QA) | app.js, nd-play2-parts.js, play-rank-data.js, rank-result.js | 새폰·새PC·전폰·전PC | **E** | 랭킹전 순위표 |

옛 주소(북마크·알림이 가진 것): `/explore`·`/settings/help`·`/play/doka`·`/play/cafe`·`/practice/my-situation/preview`·`/records/report`·`/story` 는 `app.js` parseHash 와 `routes.js` matchRoute 가 새 화면으로 넘김(E, 유지). 이번에 `/practice/situation`(장소 없음)도 같은 방식으로 `#/practice?t=talk`로 넘김.

## 지운 것 (git 이력에 있어 되살릴 수 있음)
| 무엇 | 왜 | 크기 |
|---|---|---|
| `howto.js`·`howto-coach.js`·`howto.css` + `index.html`의 줄 2개 | 사용법 안내(소개 카드·화면 짚기). 새 디자인 화면(전부 `nd`)에서는 자동 표시·'?' 단추가 코드에서 꺼져 있어(1434·1695줄) 아무 화면에서도 안 뜨는데 첫 로딩 때마다 받고 화면 바뀔 때마다 관찰자를 돌림. 옛 사이드바 선택자를 가리켜 새 화면에 쓸 수도 없음 | 128KB(압축 전) |
| `theme.js`의 `mountThemeSwitcher` + `app.js` 호출 + `.theme-fab`·`.theme-opt`·`.route-index` CSS | `?dev=1`을 붙이면 운영에서도 '시안 바꾸기' 단추와 '전체 화면 바로가기' 목록(고아 경로 포함)이 열렸음. 색 시안 3개는 이미 쓰지 않음(getTheme 항상 bc1) | 약 8KB |
| `screens/dc2-extra.js`·`dc2-extra.css` + `vite.config.mjs` 복사 줄 | 어느 파일도 가져오지 않음(그래프로 확인). 빌드가 css만 계속 복사하고 있었음 | 43KB |
| `routes.js`의 `placeholder()` + `components.css` `.placeholder*` | '2단계에서 채움' 화면 자리표. 부르는 곳 0 | 2KB |
| `app.js` OFFLINE_SAFE_PATHS의 `/records/words` | 없는 경로 | - |
| `vite.config.mjs`: `brand/assets`(글꼴 2MB) 복사 안 함 | CSS가 글꼴을 묶어 해시 이름으로 내므로 `dist/brand/assets/PretendardVariable.woff2`는 아무도 안 부르는 복사본이었음(배포 폴더·OTA 묶음에서 2MB씩) | 2.06MB |
| `p6-situation.js`: 장소 없는 `/practice/situation` 화면 + `nd-curr.css` `.ncu-solo` | 연습 탭 '상황 대화'와 같은 판이라 거기로 넘김 | 1KB |

빌드 크기(origin/product e2926bbc 기준 앞·뒤, `vite build`, .gz·.br 포함): 10,245,829B(281파일) → 8,009,786B(277파일), **−2,236,043B(−21.8%)**. 압축 전 파일만: 8.31MB → 6.13MB. 압축본 합계는 br −24.5KB·gz −31.0KB(대부분 사용법 안내 JS·CSS). 글꼴 2MB는 안 부르던 복사본이라 사용자가 받는 양은 그대로예요.

## 확인한 것
- 고친 빌드를 띄워 폰·PC에서 56경로를 모두 열어 봄: 5xx(개발 서버 없음)·dev-model 외 콘솔·페이지 오류 0, `#/practice/situation`→`#/practice?t=talk`(폰·PC 사진 확인), 장소를 붙이면 대화 화면 그대로, `?dev=1`에 시안 단추 없음.
- `npm run test:learner·tts·curriculum·review·notify·feedback·native·release·situations` 통과.

## 2차 정리 (메인 판단 반영)
- S5 요금제 중간 페이지 없앰(위 표). `?plan=solo`(결제 중 모습 본보기)만 옛 '내 요금' 화면이 남음.
- CS2·CS3와 `cs-done.js`·`cs-list.js`·`.cs-done-page` CSS 삭제, 옛 주소는 `/help/contact?tab=mine`. 문의 내용(CS4) 뒤로 가기·오늘 탭 '새 답' 링크도 같은 주소로.
- `au-surf.js`(24KB) 삭제(가져오는 곳 0). `au-auth.css`의 `.au-surf*` 규칙은 여러 미디어 쿼리에 섞여 있어 로그인 첫 화면을 건드릴까 봐 남김.
- `?dev=1` 시안 바꾸기 창은 1차에 이미 코드에서 삭제(운영 빌드에 없음).

## 남긴 것 · 다른 탭 몫
| 무엇 | 몫 | 내용 |
|---|---|---|
| `/help/contact/done`(CS2)·`cs-done.js` | FB | 어디서도 안 들어옴. `cs-list.js`(CS3)와 같은 '내 문의' 판을 그리는 7줄 겉옷. 경로와 파일을 지우고 `/help/contact/done`→`/help/inquiries`로 넘기면 됨. `app.js` PUBLIC_PATHS에도 있음 |
| `/help/inquiries`(CS3)·`cs-list.js` | FB | 문의하기 화면의 '내 문의' 칸과 같은 판. 오늘 탭 '새 답' 링크(`t1-today.js`, TODAY)와 알림이 이 주소로 들어오니 경로는 넘기기로 남기고 화면은 합치는 안 |
| `screens/au-surf.js`(24KB) + `au-auth.css`의 `.au-surf*` | FB | 로그인 첫 화면에서 파도 장면을 뺀 뒤 가져오는 곳 0 |
| `/settings/plans`(S5) | 메인 | 안내 카드 한 장과 줄 둘뿐인 가지 화면(C 후보). 설정 목록 안에 접어 넣을지 디자인 판단 |
| `?dev=1` 개발 단추 둘 | 메인 | 설정에 '1분 뒤 알림 시험(개발용)'·'리뷰 요청 바로 띄우기(개발용)'가 `?dev=1`·`localStorage liplab.dev`로 운영에서도 열림(`h1-settings.js`). 막으면 알림 시험 절차(docs/app/notifications.md)와 QA `noti-shots.mjs`가 달라짐 |
| 전시 모드(`exhibit.js`, `?exhibit=1`) | 메인 | 운영 주소에도 `?exhibit=1`이 먹음(탭 안에서만). 전시 빌드에서만 켜지게 하려면 EXH 사용처 확인 필요 |
| `apps/web`(옛 React 앱) | 메인 | `apps/app`(지금 서비스)과 별개 앱. 이번 범위 밖, 아직 쓰는지 확인 안 함 |
