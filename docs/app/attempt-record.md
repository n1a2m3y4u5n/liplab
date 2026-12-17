# 문항 기록 형식 (attempt record v1)

연습 화면이 문항(또는 말하기 한 문장·대화 한 대사)을 마칠 때마다 남기는 기록 한 줄이에요.
기록 달력의 "그날 한 일", 서버 복습 항목(REVIEW), 연습 기록 동기화가 모두 같은 모양을 써요.
기기 저장소는 `liplab.r5.learn.v1` 의 `attempts` 배열이고, 코드는 `apps/app/web/learn-store.js` 의 `logAttempt()` 하나예요(화면은 한 줄 호출).

## 필드

| 필드 | 형 | 뜻 |
| --- | --- | --- |
| `v` | 1 | 형식 버전 |
| `id` | string | `a-<t 36진수>-<무작위4>` 기기에서 만든 고유 값. 서버 동기화의 중복 방지 키 |
| `t` | number (ms) | 문항을 마친 시각 (epoch ms). 날짜는 기기 시간대의 하루로 묶음 |
| `kind` | `listen` \| `lips` \| `speak` \| `talk` \| `review` | 유형. 듣기 · 입 모양(독화) · 말하기 · 상황 대화 · 복습 |
| `where` | string | 어디서. 예 `소리 구별`, `입 모양 보기`, `말하기`, `상황 대화`, `복습`. 화면이 넘기지 않으면 kind 의 기본 이름 |
| `step` | string? | 단계·묶음. 예 `3단계`, `ㅅ·ㅈ` (있을 때만) |
| `session` | string? | 같은 연습 묶음(회차)의 `id`. 없으면 같은 kind 에서 30분 안의 연속 기록을 한 묶음으로 봄 |
| `itemId` | string | 문항 식별자. 낱말·문장 문항은 정답 글자(`item`), 그 밖은 화면이 정한 id |
| `shown` | string | 화면에 보인 문제 글 (듣기는 정답 낱말, 말하기는 따라 읽을 문장, 대화는 상대 대사) |
| `answer` | string | 정답 글자 (대화·말하기는 `shown` 과 같을 수 있음) |
| `picked` | string | 내가 고른/입력한 답. 말하기는 빈 문자열 |
| `ok` | boolean | 맞음/해냄. 색이 아니라 글자·모양으로도 보여줘야 함(UI 규칙) |
| `options` | string[]? | 보기들 (고르는 문제만) |
| `heard` | string? | 말하기 "이렇게 들렸어요": 인식된 글자만. **녹음 파일·점수 숫자는 저장하지 않음** |
| `turns` | `{who:'them'\|'me', text}[]`? | 상황 대화에서 주고받은 대사 (대화 kind 만) |
| `ms` | number? | 걸린 시간(ms) |
| `hinted` | boolean? | 도움(힌트)을 봤는지 |
| `pair` | [string,string]? | 헷갈린 소리 짝 (틀렸을 때) |
| `speed` | number? | 소리 빠르기 (듣기) |
| `plays` | number? | 이 문항에서 소리(듣기)·입 모양 영상(독화)을 재생한 횟수. 처음 자동 재생도 1번으로 센다. 다시 들은 횟수 = `plays - 1` (2026-12-14 추가) |
| `slow` | boolean? | 느리게(소리 빠르기 1 미만) 들었는지 (추가) |
| `cams` | number? | 입 모양 보기 방식(정면·입 클로즈업)을 바꾼 횟수 (추가) |
| `edits` | number? | 답을 고른 뒤 바꾼 횟수 (추가). 지금 듣기·독화 화면은 첫 선택으로 바로 확정되어 항상 0 이라 보내지 않음. 답을 바꿀 수 있는 화면이 생기면 `usage.note('edit')` 만 부르면 됨 |

예:

```json
{ "v": 1, "id": "a-m3x9k2q-7f2a", "t": 1765706400000, "kind": "listen", "where": "소리 구별", "step": "3단계",
  "itemId": "소", "shown": "소", "answer": "소", "picked": "조", "ok": false, "options": ["소", "조"], "ms": 2300, "pair": ["ㅅ", "ㅈ"] }
```

### v1 추가 필드와 사용 기록(usage log)
`plays`·`slow`·`cams`·`edits` 는 형식 버전을 올리지 않고 **선택 필드를 더한 것**이에요(`v: 1` 그대로, 없어도 되고 서버·옛 앱은 모르는 필드를 버려요). 숫자는 `usage-log.js` 가 문항 하나 동안 센 값을 `logAttempt()` 가 받아 `makeAttempt()` 에 같이 넣어요(사용 기록을 '보내지 않기'로 해도 이 숫자는 내 문항 기록에 남아요 — 내 기기와 내 계정 백업의 일부).
같은 문항을 마쳤다는 이벤트(`q`)가 사용 기록으로도 가지만 **다른 표**(`usage_events`)에, 문장 없이 문항 id·맞음·시간·숫자만 담겨요. 자세한 것은 `docs/ops/usage-log.md`.

## 규칙

- 개인정보 최소: 녹음·얼굴 영상은 저장하지 않아요. 말하기는 인식된 글자(`heard`)만.
- 문자열은 `shown`·`answer`·`picked`·`heard` 각각 최대 120자, `turns` 는 최대 12줄·줄당 120자로 잘라요.
- 기기 저장 한도: 최근 90일, 최대 5,000건. 넘으면 오래된 것부터 지워요.
- 같은 `id` 는 한 번만 저장·동기화해요(멱등).
- 서버 동기화: 로그인한 사람은 기존 연습 기록 동기화에 붙여 올리고, 다른 기기에서도 같은 달력이 보여요. 서버 쪽 필드 이름은 위와 같은 camelCase 를 그대로 써요.
- 기존 `events`(첫소리 통계용, 최대 400건)·`sessions` 는 그대로 두고, `attempts` 는 별도로 쌓아요(하위 호환).
- REVIEW(복습 항목)는 `ok:false` 인 기록의 `kind`·`itemId`·`answer`·`picked`·`options` 로 만들 수 있어요. 복습에서 다시 푼 결과는 `kind:"review"` 로 같은 형식을 써요.

## 서버 동기화 (REVIEW, product-review)

- `POST /api/v1/learners/{id}/attempts` `{attempts:[…≤100]}` → `{results:[{id,status}], created, duplicate, conflict}`. 기록 `id` 로 멱등(같은 내용은 `duplicate`, 다른 내용은 `conflict`이고 먼저 저장된 것을 둠). 시각이 미래(5분 넘게)이거나 400일보다 오래되면 422.
- `GET /api/v1/learners/{id}/attempts?since=&until=&after=&limit=` — `since`(포함)·`until`(미포함)은 epoch ms, `after` 는 이전 응답의 `nextCursor`(받은 순서). 한 번에 최대 200건.
- 저장: 시각·기록 id 만 평문이고 나머지(`shown`·`answer`·`picked`·`heard`·`turns` 등)는 학습자 키로 봉인(`attempt_records.payload_enc`), 내보내기에 `attempt_records` 로 들어가고 계정 삭제 때 함께 지워져요. 알 수 없는 새 필드는 버려요.
- 앱(`learn-store.js` `syncAttempts`): 로그인했을 때만. 마지막으로 올린 시각 뒤의 기록을 100개씩 올리고, 서버 커서 뒤(다른 기기에서 한 것)를 받아 `id` 로 중복 없이 합쳐요. 회차 마칠 때·앱이 다시 연결될 때 불러요.
- 복습 상태(남음·맞힘·숨김·삭제)는 별도: `GET/PUT /learners/{id}/review-state` (`review-store.js`). 문항 기록의 `ok:false` 로 항목을 만들고, 상태 합치기는 횟수는 큰 쪽·상태는 나중에 바꾼 쪽이 이겨요.

