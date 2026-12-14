# 실제 서비스 모드에서 시안 값을 쓰던 곳 (작업 REAL, 2026-12-14)

사장님 지적: "처음에 배치고사할 때 걍 더미데이터로 처리되는 것 같던데".
원인: 시험판 apk·liplab-dev 가 전시 모드(`window.LIPLAB_EXHIBIT`)로 시작해 `exhibit.js` 가 시안 기록을 채웠고, 전시가 아닌 화면들도 `data.js`·`dc3-extra.js` 의 시안 상수를 직접 읽고 있었다.

## 규칙
- 전시 모드(`isExhibit()`): 예전 그대로(시안 기록·데모 자동 로그인). **전시용 빌드(`--mode exhibit`)·전시용 웹(`EXHIBIT=1 deploy/stage.sh`)에서만** 켜진다.
- 실제 모드(그 밖의 전부, staging·emu·production·home): 부팅 때 `real-data.js` 가 시안 상수를 '처음이에요' 상태로 되돌리고, 그 뒤 값은 `learn-store.js`(내 실제 기록)만 채운다.
- 전시 모드가 넣어 둔 시안 기록이 기기에 남아 있으면(`liplab.exh.seeded` 표시) 실제 모드로 열릴 때 `real-purge.js` 가 지운다.

## 시안 상수를 화면이 직접 읽던 곳 → 지금
| 시안 값 (파일) | 읽던 화면 | 실제 모드에서 |
|---|---|---|
| `USER.name`(영숙) · greeting · week · weekDays · weekMinutes · familiar · earNoteDate (`data.js`) | 사이드바 이름(`app.js`), 오늘 `t1-today`, 시작 질문 `nd-first`(`o1`·`o5`), 카드 주인 이름 `nd-cards`·`c4-together`, 설정 `nd-settings`·`s6-account`, 병원 보고서 `r4-report`, 숙제 `s4-homework` | 이름은 내 계정 이름. 없으면 '님' 없이 쓰는 문장/‘내 정보’. 주간 칸·분·일 수는 0에서 시작해 내 기록으로 |
| `TODAY.title/pair/review` (`data.js`) | 오늘 `t1-today`, 복습 | 오늘 짝은 `learner.todayPair()`(고도 경로 → 시작점·기록 추천). 복습 짝은 내가 틀린 낱말(`learn-store.reviewItems`) |
| `OPEN_METRICS`(선명도 35%·실전 입문·월 7일) | 기록 `t4-records` | 0 / 빈 값 |
| `PHONEMES.state`(익숙 7·연습 4) | 기록 `t4-records`, 소리 지도 `r1-sound-map` | 전부 '아직'. 내 답으로만 바뀜 |
| `LISTEN_STEPS`(3단계 4/6) | 듣기 단계 `p2-listen-units` | 소리 체크 시작점(건너뛰면 기본 '낱말·문장')에서 지금 단계. 짝의 '다 했어요'는 내 첫 시도 8답 85% 이상일 때만 |
| `UNIT_CONTRASTS`의 `done`·`current`(`practice-extra.js`) | `p2-listen-units` | 전시 모드만 사용 |
| `QUICK_CARDS`의 '예약자 이름은 김영숙입니다' | 카드 `nd-cards`·`c1`·`c3` | 실제 모드에서 뺌. 저장 카드도 미리 넣지 않음(비어 있으면 '이런 말은 어때요?'에서 골라 저장) |
| `store.cards`(CARDS 25장)·`store.hardWords`(소/조 …)·`dc3-extra.js` | 카드, 어려웠던 말 `r3-hard-words` | 전시 모드만 시안으로 시작. 실제 모드는 빈 목록 |
| `TYPE_PROGRESS`·`PAST_SESSIONS`·`CAL_MONTH.practiced`·`SPEAK_DONE_SET`·`TOP_CONFUSED` (`dc3-extra.js`) | 기록, 소리 지도 | 0·빈 목록·실제 날짜의 달력 |
| `t4-records.js` `SAMPLE`(지난 4주 5·5·6·6·7개, 힘듦) | 기록·주간 추이·병원 보고서 | 전시 모드만. 실제 모드는 빈 값, 한 번도 연습 안 했으면 '처음' 화면(‘쉬었어요’ 아님) |
| `RANK_SEASON`(12월 둘째 주·은 리그·이웃 5명·history) | 랭킹전 `rank-entry`·`rank-board`·`nd-play-parts` | 이번 주 이름·남은 날은 날짜로 계산, 리그 새싹, 이웃·history 비움 |
| `play-rank-data.js` `SEED_BY_GAME`·`HOF_BY_GAME`, `nd-play-parts.js` `LAST_COPPER`(가짜 상대 30명·명예의 전당·지난주) | 순위표 `rank-board` | 전시 모드만. 서버 순위가 없으니 실제 모드는 '아직 같이 겨루는 사람이 없어요' |
| `exhibit.js` 안의 `liplab.*` 시안 기록(랭킹 닉네임·최고 점수·저장 카드·내 상황 3개) | 놀이·카드 | 전시 모드만 넣음. 남아 있으면 `real-purge.js` 가 지움 |
| `s1-profile.js` DEFAULTS(보청기·입모양을 같이 봐요 …) | 설정 > 내 듣기 정보 | 고르기 전에는 '고르기' |
| `s6-account.js` `sample()`(yeongsuk@example.com) | 계정 본보기 | 전시 모드의 `?state=sample` 에서만 |
| `p9-data.js` 치과 스케일링 예시 대화 | 내 상황 연습·마침 | 만든 대화가 없으면 만들기 화면으로 보냄(주소로 바로 열어도 예시가 안 나옴). 서버 생성 실패 때의 '예시 대화예요' 안내는 그대로 |
| `p8-complete.js` EXAMPLE(8개 맞혔어요) | 연습 완료 | 전시 모드만. 실제 모드에 마친 회차가 없으면 '아직 마친 연습이 없어요' |
| **`r1-sound-map.js` 의 시안 문구**('10번 중 6번 맞혔어요'·'ㅈ과 가장 자주 헷갈려요' 등) | 소리 지도 | **콘텐츠 탭이 다시 만드는 파일이라 건드리지 않음.** 상수 쪽을 비워서 지금은 '아직 기록이 없어요'가 나온다 |

## 배치 확인(소리 체크) 결과가 이어지는 길
`o4-sound-check` → `startPoint`(저장소 `liplab.dc1.v1`) → ① 시작 결과 `o5-result` ② 듣기 단계 `LISTEN_STEPS` ③ 오늘 카드(`todayPair`·`eyesFirst`·`severeStep`) ④ 처음 권하는 짝(`learner.recommend`, 기록 5답 미만일 때).
- 고친 버그: `learner.js` 가 `liplab.learn.v1` 을 읽었지만 실제 기록은 `liplab.r5.learn.v1` 에 쌓여서 **내 답이 추천·고도 경로·'눈으로 먼저'에 한 번도 닿지 않았다.** 지금은 같은 키를 읽는다.
- 시작점별 처음 짝: 0·1 고도 → L0-0(소리 있음·없음), 2 소리 구별 → L2-0(모음), 3 낱말·문장 → L4-0, 4 실생활 → L6-0. 건너뛰면 기본 3. 청력 검사표·정도 답이 고도면 소리 체크보다 한 칸 낮게(기존 규칙).
- '건너뛰기'면 결과 화면이 '기본 시작점이에요'라고 알리고 '소리 체크 하기' 버튼을 준다. 설정 > 내 듣기 정보에도 '기본 시작점 · 소리 체크 전'.

## 확인 방법
- `node web/_qa/real-scan.mjs` — 빈 저장소로 63경로 × 390·1440: 시안 문자열·가로 넘침·JS 오류 세기 + 사진(`web/_qa/real-out/`). 서버 없이 로그인한 새 사용자(이름 '나')를 흉내 낸다. 빌드본(`npx vite build` → `npx vite preview --port 4173`)으로 본다(개발 서버는 JSON 가져오기가 안 맞아 못 쓴다).
- `node web/_qa/real-flow.mjs` — 소리 체크 시나리오 4개(가벼움·중간·고도·건너뛰기) → 시작점·듣기 단계·오늘 카드·시작 버튼 주소.
- `npm run test:native`, `node web/learner.test.mjs`.
