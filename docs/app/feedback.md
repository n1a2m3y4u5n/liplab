# 피드백 (답이 필요 없는 의견)

문의(`/support`)와 달리 이메일도 답장도 없어요. 연습이 끝난 뒤 "어려웠어요 · 적당해요 · 쉬웠어요" 그림 한 번, 메뉴의 자유 의견, 문항의 "문제 알리기"를 모아요. 서버: `apps/api/src/liplab_api/modules/feedback/`, 표 `feedback`(마이그레이션 `0016`).

## API (로그인 필요, JSON 키는 camelCase, 쓰기는 CSRF 규칙이 문의와 같음)

`POST /api/v1/feedback` → 201 `{id, createdAt}`

| 필드 | 뜻 |
|---|---|
| `kind` | `practice` 연습 끝 그림 · `general` 자유 의견 · `problem` 문제 알리기 · `ai_report` AI가 만든 대화 신고(플레이 정책: 생성형 AI 콘텐츠는 앱 안 신고 경로 필수) |
| `mood` | 1 어려웠어요 · 2 적당해요 · 3 쉬웠어요. `practice` 는 필수 |
| `body` | 글 1~1000자(앞뒤 공백 뺌, 공백만이면 422). `general` 은 필수 |
| `reason` | `problem`: `sound` `wrong_answer` `picture` `other` · `ai_report`: `inappropriate` `wrong_content` `other`. 각각 필수, 다른 종류에서 보내거나 이유가 안 맞으면 422 |
| `screen` | 화면 경로(예 `/practice/listen`). `?`·`#` 뒤는 서버가 버려요 |
| `itemId` | 문항 id(예 `listen:L3-4:소`). `problem` 은 `itemId` 또는 `screen` 중 하나 필수 |
| `practiceKind` | `listen` `lips` `speak` `talk` `review` |
| `entry` | 어디서 열었는지: `done` `today` `menu` `sidebar` `problem` `ai` |
| `context` | `ai_report` 만: 신고된 생성 문장(대화 전체, 신고한 자리 ▶, 4000자). 암호화 저장(`context_enc`, 마이그레이션 `0017`) |
| `appBuild` | 앱 빌드(32자) |
| `includeDevice`, `device` | `includeDevice:true` 일 때만 `device`(`kind` `platform` `osVersion` `appVersion` `locale`)를 저장해요. false 면 받아도 버려요 |

모르는 값(kind, mood 범위, practiceKind 등)이나 모르는 필드는 422.

`PATCH /api/v1/feedback/{id}` `{body}` → 200 `{id}`: 그림만 보낸 뒤 "더 말하기" 글을 붙일 때. 내 것만(남의 것·없는 것은 404), 이미 글이 있으면 덮어써요.

한도: 계정당 하루 `feedback.create` 30건, `feedback.edit` 30번(`config.py` `DEFAULT_RATE_RULES`). 넘으면 429.

## 개인정보

- 글(`body_enc`)과 기기 정보(`device_enc`)는 문의처럼 키 보관함(KeyRing)으로 암호화해요. 피드백 한 건마다 키(`owner_type='feedback'`)를 따로 두되, 글도 기기 정보도 없는 그림 한 번은 키를 만들지 않아요.
- 이메일·이름·IP는 저장하지 않아요. 로그와 감사 기록에는 id 와 종류만 남고 글은 안 남아요.
- 보관 기간은 `feedback_retention_days`(기본 365일, `LIPLAB_FEEDBACK_RETENTION_DAYS`)로 `retention_until` 에 적어 둬요. 기간이 지난 행과 키는 운영 명령 `purge-expired` 가 지워요(아래). 하루 요약 명령(`digest`)이 매번 먼저 부르므로 하루 한 번 스케줄러를 돌리면 처리방침의 '최대 1년 보관'이 지켜져요.
- 내보내기(`POST /me/export`)의 `feedback` 에 글·기기 정보를 풀어서 넣어요. 계정을 삭제하면(7일 유예 뒤) 행을 지우고 키를 없애요(`user_id` FK 는 `ON DELETE CASCADE`).

## 운영 명령 (서버 컴퓨터, 관리 화면 없음)

`apps/api` 에서, 서버와 같은 환경변수(`LIPLAB_DATABASE_URL`, `LIPLAB_KEK_*`)로:

```
python -m liplab_api.tools.feedback recent [--n 20] [--kind practice|general|problem]
python -m liplab_api.tools.feedback mood [--days 30]
python -m liplab_api.tools.feedback screens [--days 30]
python -m liplab_api.tools.feedback digest [--out DIR] [--day YYYY-MM-DD]
python -m liplab_api.tools.feedback ai [--days 30] [--n 20]   # AI 대화 신고만: 이유별·대화별 건수, 최근 신고(대화 id·생성 문장·한 줄)
python -m liplab_api.tools.feedback purge-expired   # 보관 기간이 지난 피드백·키 삭제(건수만 출력)
```

- `recent`: 최근 목록(시각, 종류, 그림, 화면, 문항, 글 앞 80자).
- `mood`: 연습 끝 그림 3단계 개수와 비율, 연습 종류별.
- `screens`: 화면별 건수·종류·평균 그림(1 어려움 ~ 3 쉬움), 문제 알리기는 문항 id별 상위 10.
- `digest`: 그날(서울 시간 하루, 기본 어제) 요약을 `DIR/feedback-YYYY-MM-DD.md` 로 써요. 기본 `DIR` 은 환경변수 `LIPLAB_FEEDBACK_DIGEST_DIR`, 없으면 `apps/api/var/feedback-digest`(`var/` 는 git 에 안 들어가요). 같은 날을 다시 돌리면 덮어써요. 화면에는 파일 경로와 건수만 나와요.

하루 1회 실행 예(OS 작업 스케줄러가 맡아요, 배포와 무관):

```
# Windows 작업 스케줄러: 매일 00:10 (서울)
schtasks /Create /SC DAILY /ST 00:10 /TN "liplab-feedback-digest" /TR "cmd /c cd /d D:\work\liplab-fb\apps\api && .venv\Scripts\python.exe -m liplab_api.tools.feedback digest"

# 크론(서버 시간이 서울일 때)
10 0 * * *  cd /path/to/apps/api && .venv/bin/python -m liplab_api.tools.feedback digest
```

## AI 대화 신고 (`kind=ai_report`)

'내 상황 만들기'·상황 대화 화면 위 줄의 **이 대화 알리기** → 부적절해요 / 틀린 내용이에요 / 기타 + 선택 한 줄. `itemId` 는 대화 번호(장소 대화 `talk:place:<장소>:<길이>:<변형>`, 내 상황 `talk:gen:<대화 글 지문 8자>`), `context` 에 대화 문장이 자동으로 붙어요(창에 "이 대화의 문장이 함께 가요" 안내). 운영자는 `tools.feedback ai` 와 하루 요약의 'AI 대화 신고' 칸에서 따로 봐요(문제 알리기·연습 끝 집계에는 섞이지 않아요).
