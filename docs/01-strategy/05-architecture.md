# 05. 기술 아키텍처 — LIPLAB (new)

작성 2026-12-08 · 근거: 01-product, old-app-inventory(기존), ml-data-inventory(ML), research-literature(문헌), research-design. '초깃값'은 시뮬레이션·파일럿으로 조정한다.

## 0. 결정 요약
> 2026-12-09 갱신: 라우터는 react-router 7을 유지하고, 상태·토큰 도구는 단계적으로 들인다. 자세한 것은 `docs/decisions/0003-frontend-stack-reconcile.md`.

| 영역 | 결정 | 이유 |
|---|---|---|
| 라우터 | TanStack Router | 경로·검색 매개변수 타입 검사, 라우트별 분할, SPA라 Capacitor에 그대로 |
| 서버 상태 | TanStack Query + openapi-fetch | 생성 타입 직결, IndexedDB 영속으로 오프라인 읽기 |
| 스타일 | CSS Modules + 토큰 CSS 변수 | 런타임 0, 기본 팔레트 유입('AI 티') 차단, 모드 전환이 변수 교체 |
| 그 밖 | Zustand, React Aria Components, Motion, three.js + react-three-fiber | 작은 상태, 검증된 접근성, reduced-motion 연동, 3D 지연 로드 |

주어진 결정은 바꾸지 않았다. 보완: ① 네이티브는 API와 교차 사이트라 같은 세션 토큰을 쿠키 대신 Bearer로 보낸다. ② 오프라인 데이터는 서비스 워커가 아닌 IndexedDB에 둔다. ③ 발음 채점은 GPU가 있어도 CPU int8 한 경로다.

## 1. 저장소와 개발 명령
```
apps/web             React 19 + TS + Vite, PWA (ios/ android/ 는 M9)
apps/api             FastAPI, alembic, src/liplab_api
apps/scorer          D-GOP 채점 프로세스
packages/tokens      DTCG JSON → CSS vars + TS
packages/ui          React Aria 기반 부품
packages/audio       Web Audio, AudioWorklet, mixer
packages/engine      적응 엔진: spec/(공통 시험 벡터) ts/ py/
packages/phonetics   발음 규칙·입모양·독화 채점 (Python, 기존 engine.py·scoring.py 이식)
packages/content     문항 YAML·스키마 → 콘텐츠 팩 + 오디오 매니페스트
packages/api-client  OpenAPI → TS 타입
ml/                  레지스트리·모델 카드 (가중치·데이터 없음)
```
의존은 apps → packages 한 방향이다. Python은 루트 `.venv`에 `pip install -e`로 패키지를 얹는다. 오디오 자산과 가중치는 git 밖에 두고 해시 매니페스트만 넣는다.
```powershell
$env:Path = "C:\Program Files\nodejs;" + $env:Path   # bash: export PATH="/c/Program Files/nodejs:$PATH"
npm install; py -3.12 -m venv .venv; .venv\Scripts\python -m pip install -r apps/api/requirements-dev.txt
npm run setup        # .env.local 개발 키 생성 (출력 안 함)
npm run db:migrate   # alembic, SQLite var/dev.db
npm run dev          # web 127.0.0.1:5173 + api :8000, /api 프록시 → 한 출처, CORS 없음
npm run worker | gen:api | content:build | assets:pull | check | e2e
```

## 2. 프런트엔드
### 2.1 라우팅과 셸
`AppShell`은 폰(< 600px)에서 하단 탭 4개(오늘·연습·기록·나, 글 라벨), 태블릿(600~1023)에서 내비 레일, PC에서 라벨 사이드바와 최대 960px 본문이다. 연습은 내비를 숨긴 `FocusShell`, 로그인 전과 공유 카드는 `PublicShell`이다.
```
/  /onboarding/*  /practice  /session/$id  /review  /records  /together
/me/*  /care/*  /share/$token  /invite/$code  /auth/*        (이름은 04-IA에서 확정)
```
보호자는 학습자가 여럿이라 현재 학습자를 라우트 컨텍스트에 두고 API 경로에 싣는다. 3D·말하기는 별도 청크다.

### 2.2 상태
서버 데이터는 TanStack Query, 세션 진행은 엔진 리듀서를 감싼 Zustand, 보낼 사건은 IndexedDB outbox, 비민감 설정은 localStorage에 둔다. 청력 프로필 원문은 기기에 두지 않는다.

### 2.3 디자인 토큰
```
ref.color (직접 사용 금지) → sys.* (surface text accent success danger focus) → comp.* + motion + size
modes: theme light|dark × contrast standard|high × text 100~200% × motion full|reduced
Style Dictionary v4 → tokens.css (:root, [data-theme=dark] …) + tokens.ts (Motion·three.js용 숫자)
```
CSS는 `var(--lp-*)`만 쓰고 stylelint `declaration-strict-value`가 생값을 막는다. 토큰 시험이 모드별 대비를 계산해 4.5:1 미만이면 실패한다.

### 2.4 모션
시간 토큰은 누름 120ms, 메뉴 200, 대화상자 320, 진입 600이고 transform·opacity만 움직인다. `MotionConfig reducedMotion="user"`에 앱의 '움직임 줄이기'를 묶고 앱 설정을 우선한다. 줄인 모드는 이동·확대를 짧은 페이드로 바꾸고 장식 연출을 끈다. **입모양 움직임은 학습 내용이라 끄지 않는다.**

### 2.5 오디오 엔진
- 미리 합성한 다화자 음원(훈련 m1·f1·m2·f2, 전이 확인 전용 m3)을 쓴다. 속도 변형은 오프라인에서 음높이를 보존해 만든다. 매니페스트에 클립별 `sha256, active_level_dbfs(P.56), peak`를 넣고 런타임은 이 값으로 이득만 정한다.
```
speech → gain ─┐
noise(loop, 무작위 시작) → gain ─┴→ [전화 대역] → limiter(-1 dBFS) → master(편안한 크기)
```
- 기존 `listenMix.js`대로 말+소음 합 전력을 편안한 크기에 고정하고 SNR은 비율만 바꾼다. 검사 소음 talker2와 화자 m3는 훈련에 쓰지 않는다.
- 보정(진단 아님): 출력 경로 질문 → 편안한 크기를 경로별로 저장 → 주변 소음 점검 → 입모양 소리-영상 지연(블루투스 +150ms 초깃값).
- 지연: 다음 3문항을 미리 디코딩하고 `currentTime + 50ms`에 예약한다. 3D 얼굴은 오디오 시계를 따른다. iOS는 첫 동작에서 `resume()`한다.

### 2.6 말하기 마이크
에코 제거·잡음 억제·자동 이득을 끈다. AudioWorklet이 10ms마다 RMS와 음높이(YIN, 60~600Hz)를 내고 16kHz 녹음을 WAV로 만든다. 저가 폰에서 10ms당 1ms 이하, 화면 지연 60ms 이하가 예산이다.

### 2.7 3D 얼굴 예산
| | 기본 | 저사양 |
|---|---|---|
| GLB / 삼각형 / 텍스처 | ≤ 1.5MB / 30k / 1024² | LOD / 15k / 512² |
| 모프 타깃 | 20개 안팎(기존 229) | 같음 |
| dpr / fps | 1.5 / 60, 쉬면 `frameloop="demand"` | 1 / 30 |

그림자·후처리는 없다. 등급은 워밍업 프레임 시간으로 정하고 3D → 2D 입모양 그림 → 자막 순으로 내려간다. 기존 CC 두상은 라이선스 미확인이라 쓰지 않는다.

### 2.8 오프라인·PWA
서비스 워커는 웹의 껍데기·청크·글꼴만 맡는다. 데이터는 IndexedDB(웹·WebView 공통)에 둔다: 오디오 `AssetStore`(LRU 200MB, 단원별 받기), 콘텐츠 팩, 다음 3세션 계획, outbox. 사건은 `client_attempt_id`로 멱등이고, 서버가 다시 계산한 값이 이긴다.

### 2.9 국제화·접근성
- 문자열은 타입 있는 키 카탈로그(`i18n/ko.ts`), 조사는 `es-hangul`, 서버 오류는 코드로 받는다.
- 라우트 이동 때 h1로 포커스를 옮기고 live region으로 알린다.
- 소리 사건마다 시각(색+모양+글)과 햅틱 짝이 있다. 안내 음성은 늘 글로 볼 수 있다. 듣기 자극의 글은 힌트 단계와 답한 뒤에만 준다(접근성 예외로 문서화).
- `haptic()` 어댑터: 네이티브는 Capacitor Haptics, 웹은 `navigator.vibrate`, 없으면 무동작.
- 시간 제한 없음, 터치 48px, 글자 200%, 고대비, PC 단축키.

## 3. 백엔드
### 3.1 모듈
`security/`, `modules/<이름>/`(router schemas models service), `jobs/`로 나눈다. SQLAlchemy 2 async를 쓰고 CPU 작업은 스레드로 넘긴다.
```
auth          가입·로그인·재설정, 세션 목록·폐기
learners      학습자(본인·자녀), require_learner(scope)
hearing       청력 프로필(암호화), 소리 체크, 밴드
content       콘텐츠 팩 메모리 적재, 문항 신고
training      세션·사건·완료, 정답 서버 재계산
adaptive      엔진 호출, 능력·계단·숙달 저장
review        FSRS
speaking      녹음 검증 → scorer
care          보호자·치료사 연결, 숙제, 공유 카드
entitlements  can(user, feature): 베타면 항상 참, '막혔을' 횟수만 기록
privacy       동의, 내보내기, 삭제
```

### 3.2 API 스타일과 오류
`/api/v1/learners/{id}/…` 자원 API, 커서 페이지네이션, UUIDv7, UTC. POST는 `Idempotency-Key`를 받고 시도는 `events:batch`로 묶는다. `operationId`는 `모듈_동작`으로 고정하고 CI가 openapi 재생성 차이를 검사한다. 오류는 RFC 9457이다.
```json
{"type":"/problems/rate-limited","status":429,"code":"RATE_LIMITED","detail":"잠시 뒤에 다시 해 주세요.","request_id":"…"}
```
화면 문구는 클라이언트가 `code`로 고르고, 남의 학습자 자원에는 404로 답한다.

### 3.3 백그라운드 작업
`jobs` 테이블과 워커(Postgres는 `SKIP LOCKED`)로 내보내기, 삭제, 보존 정리, 세션 닫기, 메일, 난이도 재추정을 돌린다.

## 4. 데이터 모델
공통 `id`(UUIDv7), `created_at/updated_at`. `*_enc`는 6.4의 암호문이다.
```
users             email_bidx UQ, email_enc, password_hash, kind(self|guardian|therapist|admin), status, tz
auth_sessions     token_hash UQ, user_id IX, client(web|ios|android), csrf_secret, idle_expires_at, expires_at, revoked_at
key_ring          UQ(owner_type, owner_id), dek_wrapped, kek_version, destroyed_at
learner_profiles  owner_user_id IX, kind(self|child), display_name_enc, comm_mode, settings
hearing_profiles  UQ(learner_id, version), payload_enc(devices, onset, sound_memory, audiogram), band_enc
sound_checks      learner_id, kind(ling6|ax|din), result_enc       IX(learner_id, created_at)
items             id('ax.vowel.eo-o.003'), kind, unit_id IX, pack_version, review_status
phonemes          jamo PK, viseme_group, freq_band, manner   (+ item_phonemes: item_id, jamo, position)
audio_assets      item_id, speaker_id, rate, sha256, active_level_dbfs, role(train|transfer)
item_ratings      PK(item_id, condition_key), b, n
training_sessions learner_id, kind, plan, status, effort, fatigue_flag, engine_version
                  IX(learner_id, started_at DESC), UQ(learner_id) WHERE status='active'
attempts          session_id, learner_id, item_id, client_attempt_id, ladder_step, condition(snr_db, speaker, rate),
                  response, correct, score, rt_ms, replays      UQ(learner_id, client_attempt_id), IX(learner_id, item_id, created_at)
skill_estimates   PK(learner_id, skill_key), theta, n, ewma_raw, ewma_n, mastered_at
staircases        PK(learner_id, track_key), level, reversals, last_dir, threshold_est
confusions        PK(learner_id, target_unit, chosen_unit), n
srs_cards         UQ(learner_id, card_key), stability, difficulty, due_at, lapses    IX(learner_id, due_at)
speaking_results  attempt_id, scorer_version, calib_version, sentence_score, prosody, audio_ref_enc NULL
link_codes        learner_id, created_by, code_hash UQ (HMAC), expires_at, used_at          (결정 0010)
care_links        UQ(learner_id, viewer_user_id), role, status, scopes, viewer_name_enc, learner_label_enc, approved_at, guardian_consent
homework          link_id, learner_id, target, focus_enc, per_week, start_on, due_on, note_enc, declined_at, hidden   (진척은 저장하지 않음)
share_cards       token_hash UQ, learner_id, content_enc, expires_at
entitlements      user_id, feature, source(beta|promo|apple|google|web), status, ends_at    IX(user_id, status)
consents          user_id, learner_id, kind, version, granted       append-only
audit_log         ts, actor_id, action, target, learner_id, ip_hmac, outcome, prev_hash, hash   IX(actor_id, ts)
jobs              kind, payload, run_after, status                  IX(status, run_after)
```
보존 초깃값(법령 확인 후 처리방침에 반영): 학습 기록은 계정이 있는 동안, 녹음은 기본 저장 안 함(치료사 공유 시 암호화 30일), 만료 세션 30일, 내보내기 7일, 감사 로그 2년, 백업 30일 순환(지운 사람의 암호문은 키가 없어 못 읽는다).

## 5. 적응 엔진 명세
TS·Python 구현이 `engine/spec/*.json` 시험 벡터(사건 열 → 기대 상태)를 함께 통과해야 한다. 클라이언트가 세션을 돌리고 서버가 사건을 다시 돌려 확정한다.

### 5.1 능력과 난이도 (Elo + 추측 보정)
```
P = c + (1-c) * sigmoid(theta[skill] - b[item, cond])      # c = 1/보기 수, AX는 0.5
theta += w * K(n; a=0.8, beta=0.06, floor=0.10) * (r - P)
b     -= w * K(m; a=0.4, beta=0.02, floor=0.02) * (r - P)     # K(n) = max(floor, a/(1+beta*n))
w      = 1.0 소리만 첫 시도 | 0.5 소리만 재시험 | 0 힌트 단계
skill  = 과제.단위군.조건  (identify.vowel.quiet, sentence.noise.babble …)
theta0 = 0.5*밴드값(5.6) + 0.5*같은 과제 다른 skill 평균;  b0 = 난이도 단계 1..5 → -1.5 -0.5 0.5 1.5 2.5
pick   = max(-|P-0.80| + 0.15*약한대조 + 0.10*복습예정 - 0.20*최근5문항노출), 상위 3개 중 무작위
```
새 대조는 처음 4문항을 묶어 소개한 뒤 섞는다(문헌 E4). 전이 확인 문항(m3, 새 문장)은 b를 갱신하지 않고 따로 기록한다.

### 5.2 계단법
| 과제 | 변수 | 규칙(수렴점) | 걸음·범위 |
|---|---|---|---|
| 구별 AX | 대조 수준 1~6(길이·세기 → 모음 → 방식 → 위치) | 3-down-1-up(79.4%) | 1수준 |
| 낱말 고르기 | 보기 유사도 1~4, 보기 수 2→3→4 | 3-down-1-up(79.4%) | 1수준 |
| 소음 속 훈련 | SNR | 가중 up-down: ΔSNR = up·(1−s) − down·s, s = 낱말 정답 비율(80%) | 두 반전까지 1/4 dB, 이후 0.5/2, −10~+25 |
| 소음 역치(전이 확인) | SNR | 기존 `TEST_STAIR`(1-up-1-down 50%, 시작 +10, 4→2 dB, 20문장) | −10~+25 |
| 속도 | 0.8/1.0/1.25배 | 최근 12번 중 10번 정답이면 위로 | 1칸 |

계단은 `track_key`별로 이어지고, 새 세션은 지난 추정보다 2dB 쉬운 곳에서 시작한다.

### 5.3 힌트 사다리 상태 기계
```ts
type Step = 'SOUND'|'SOUND_TEXT'|'SOUND_LIPS'|'SLOW_LIPS'|'REVEAL'|'RETEST'|'DONE';
type Ev = {t:'ANSWER'; correct:boolean} | {t:'ASK_HINT'} | {t:'REPLAY'};

function next(s: ItemState, e: Ev, pol: HintPolicy): ItemState {
  if (e.t === 'REPLAY') return {...s, replays: s.replays + 1};
  const miss = e.t === 'ASK_HINT' || !e.correct;
  switch (s.step) {
    case 'SOUND':      return miss ? escalate(s, pol) : done(s, 1.0);
    case 'SOUND_TEXT': case 'SOUND_LIPS': case 'SLOW_LIPS':
                       return miss ? escalate(s, pol) : toRetest(s);
    case 'REVEAL':     return toRetest(s);               // 비교 재생 뒤 '확인'
    case 'RETEST':     return done(s, miss ? 0 : 0.5);   // 실패면 복습 카드
    case 'DONE':       return s;
  }
}
// escalate: SOUND → SOUND_TEXT → SOUND_LIPS → SLOW_LIPS → REVEAL
//   pol.lips=false 이거나 목표·오답이 같은 입모양 군이면 LIPS 두 단계를 건너뜀
// toRetest: 같은 대조를 다른 화자·낱말로 2~4문항 뒤 소리만으로
```
SOUND_TEXT는 목표와 고른 답을 글자 이름표와 함께 들려준 뒤 다시 소리만으로 답하게 한다(문장은 기존 `sentence_feedback`). SOUND_LIPS는 3D 얼굴+소리, SLOW_LIPS는 0.7배다. REVEAL은 A/B 비교 재생을 보이고 복습 카드를 만든다. 힌트는 서서히 거둔다: skill EWMA 60 미만이면 오답 때 자동 진행, 60~85면 '도움 보기' 버튼, 숙달 뒤에는 REVEAL만. 밴드 C·D는 SOUND_TEXT를 자동으로 연다.

### 5.4 숙달
기존 편향 보정 EWMA를 옮긴다: `E ← E + a(100·r − E)`, 추정 `E/(1−(1−a)^n)`, a 0.08, 문턱 85, 최소 8회. 추가로 소리만 첫 시도 정답이 화자 2명 이상에서 나와야 하고, 힌트를 쓴 적이 있으면 최근 재시험 5번 중 4번을 맞혀야 한다. 다음 단계(감지 → 구별 → 확인 → 이해)는 현재 단계 skill의 70%가 숙달되면 '추천'으로 열린다. 잠그지 않는다.

### 5.5 피로 신호
```
first/last = 세션 처음/최근 6개의 소리만 시도
drop = mean(r-P | last) < -0.20        slow = median(rt|last) > 1.5*median(rt|first)
replay = mean(replays|last) >= 2*max(0.5, mean(replays|first))      long = 경과 > 계획
F = 2*drop + slow + replay + long;   F >= 3 → "오늘은 여기까지 해도 좋아요" (강제 아님)
effort(세션 끝 1~5): 두 세션 연속 >= 4 → 다음 세션 목표 P 0.85, 길이 -30%, 계단 +2dB
                     <= 2 이고 정답률 >= 85% → 목표 P 0.75 허용
```

### 5.6 청력 밴드와 시작점
자기 입력과 소리 체크가 다르면 낮은 쪽을 쓰고, 처음 두 세션 결과로 다시 맞춘다. 표 기반 순수 함수이며 경계마다 시험한다.
| 밴드 | 대략의 기준 | 시작 | AX | 보기 | 소음 | θ | 세션 |
|---|---|---|---|---|---|---|---|
| A | 경도~중등도, 또는 CI 12개월+ 이고 Ling-6 확인 6/6 | 확인 | 4 | 4 | +10dB | +0.5 | 10분 |
| B | 중등고도~고도+보청기, CI 3~12개월 | 구별 | 3 | 3 | 낱말 숙달 뒤 +15dB | 0 | 8분 |
| C | CI 3개월 미만, 최고도+보청기, Ling-6 확인 < 4/6 | 감지·구별 | 1 | 2 | 잠금 | −1 | 5분 |
| D | Ling-6 감지 < 4/6 | 감지(선택) | - | - | 잠금 | −2 | 3~5분 |

밴드 D와 수어 중심 사용자는 듣기·말하기를 '선택'으로 접고 대화 준비를 앞에 둔다(제품 3.3).

### 5.7 복습(FSRS)
REVEAL로 끝났거나 입모양 힌트까지 쓴 문항, 저장 문항, 숙제가 카드가 된다. 등급은 결과로 정한다: 첫 시도 오답 Again, 다시 듣기 2회 이상이거나 개인 중앙값 2배 넘게 걸린 정답 Hard, 나머지 정답 Good. 서버가 `py-fsrs` 기본값으로 스케줄한다(기억률 0.9, 최대 간격 60일, 하루 20장).

### 5.8 검증
벡터는 상태 기계 전 경로, 계단 반전·범위 끝, EWMA·밴드 경계를 덮는다. 시뮬레이션(기존 `mastery_sim`·가상 청취자 이식, 탐색 시드 0 / 확인 시드 1) 기준: 가중 up-down이 30문항 안에 80% ± 3% 수렴, 거짓 숙달 7% 이하, Elo b와 참값의 순위 상관 0.8 이상.

## 6. 보안
### 6.1 인증과 세션
- 비밀번호는 argon2id(m=19MiB·t=2·p=1에서 시작, 동시 해시 4개), 8~128자, 흔한 비밀번호 목록과 대조한다.
- 세션은 256비트 불투명 토큰이고 DB에는 SHA-256만 둔다. 웹은 `__Host-lp_sid` 쿠키(HttpOnly, Secure, SameSite=Lax), 유휴 7일·절대 30일이다.
- JWT를 고르지 않은 이유: 로그아웃·연결 해제·삭제를 즉시 반영하고 세션 수를 제한하려면 어차피 서버 상태가 필요하다.
- 네이티브는 같은 토큰을 Keychain/Keystore에 두고 Bearer로 보낸다(`client=ios|android` 세션만 허용).
- 로그인 잠금은 DB 원자 갱신으로 두 칸을 센다(보안 검토 L5). (계정, 네트워크)는 15분에 5회, 계정 전체는 15분에 50회다. 네트워크는 IPv4 주소 또는 IPv6 /64이고, DB에는 IP 키로 만든 HMAC만 둔다. 계정 삭제 전 비밀번호 재확인도 같은 잠금에 센다(M1). 패스키는 M9 뒤다.

### 6.2 CSRF
쿠키 세션의 상태 변경 요청은 `Origin`(또는 `Sec-Fetch-Site`) 확인, 세션 비밀에서 만든 `X-CSRF-Token`, JSON 본문을 모두 요구한다. Bearer 요청은 토큰을 면제한다.

### 6.3 요청 한도와 동시성
토큰 버킷, 키는 `범위:주체`(IP·사용자·계정)다. IP 주체는 IPv4 주소 또는 IPv6 /64다(주소를 바꿔 가며 피하지 못하게, 보안 검토 L6). 버킷 맵은 50,000개짜리 LRU라서 요청마다 O(1)이다.
지금은 프로세스 메모리 구현이다. 그래서 운영(`LIPLAB_ENV=prod`)은 프로세스가 하나일 때만 시작한다. `LIPLAB_WORKERS`나 `WEB_CONCURRENCY`가 1보다 크거나 uvicorn 다중 워커가 감지되면 거부한다(M3). 인스턴스를 늘리려면 Redis 구현이 먼저다.
```yaml
# burst / refill (초깃값). 넘으면 429 + Retry-After
auth.login:     ip 10 / 1 per 6s;  (account, network) 5 fails / 15m → lock;  account 50 fails / 15m → lock
auth.signup:    ip 5 / 1 per 12m
api.read:       user 120 / 2 per s
api.write:      user 60 / 1 per s    # events:batch = 1
speaking.score: user 10 / 1 per 6s;  user 300 / day
privacy.export: user 2 / day
anon.default:   ip 300 / 5 per s
```
동시성:
- 사용자당 인증 세션은 5개다(넘으면 가장 오래된 것을 폐기).
- 학습자당 진행 중 세션은 1개다(부분 유일 인덱스). 계정당 `self` 학습자도 1개다(부분 유일 인덱스).
- 채점 전역 세마포어 = scorer 워커 수(2) + 대기열 8이다(넘으면 503). uvicorn은 `--limit-concurrency 200`.
- 정밀 채점의 하루 횟수는 채점 전에 원자적 UPDATE(`n < 한도`)로 예약하고, 점수가 나오지 않으면 돌려준다(보안 검토 L3).
- 학습자 프로필 수와 치료사 좌석은 계정별 잠금 안에서 세고 넣는다.

본문 상한(보안 검토 H2): 2MB는 앱 전체에 걸린다. `EdgeMiddleware`가 밝힌 길이(`Content-Length`)와 실제로 받은 바이트(chunked 포함)를 모두 세고, 라우팅·인증·JSON 해석보다 먼저 413을 돌려준다. 녹음(1MB)과 결제 웹훅(64KB)은 라우트에서 같은 방식으로 센다(`read_capped`).

### 6.4 필드 암호화
```
KEK   env LIPLAB_KEK_V1.. (32B), LIPLAB_KEK_ACTIVE=v1  → 나중에 KMS (KeyProvider 교체)
DEK   학습자별·사용자별 32B, key_ring.dek_wrapped = AES-256-GCM(KEK, DEK)
field "v1." + b64(nonce12 | ct | tag16) = AES-256-GCM(DEK, pt, AAD = table|column|row_id)
index email_bidx = HMAC-SHA256(LIPLAB_BIDX_KEY, normalize(email))
```
청력 프로필 전부(밴드 포함), 소리 체크, 이메일, 이름, 의사소통 방식(`comm_mode_enc`, 보안 검토 L4), 공유 카드, 녹음, 내보내기를 암호화한다. KEK 회전은 DEK만 다시 감싼다. 삭제는 DEK 파기로 끝난다.

연습 기록에서 파생한 값(보안 검토 H3):
- 진도, 공유 보기(소리·회차·힘듦), 숙제 진척은 기록 전체를 복호화하지 않는다. 학습자별 다이제스트 하나(`practice_log_digests.payload_enc`, 학습자 DEK)만 연다.
- 업로드는 같은 트랜잭션에서 새 세션을 요청 본문으로 다이제스트에 접어 넣는다(복호화 없음).
- 숙달은 `(startedAt, id)` 순서로 접는다. 그래서 늦게 도착한 옛 듣기 세션이 있으면 그 업로드에서 기록 전체를 작업 스레드로 한 번 다시 접는다.
- 행 수와 최신 행 id가 다이제스트와 다르면 첫 읽기에서 한 번 다시 만든다.
- 요약(`summary`)은 평문 시각 두 열만 읽는다.

### 6.5 비밀값·감사 로그
비밀값은 환경변수로만 받는다. 시작 검사(보안 검토 M2):
- `LIPLAB_ENV`(dev·test·prod)에는 기본값이 없어서, 빠지면 시작하지 않는다.
- 앱은 키를 스스로 만들거나 파일에 쓰지 않는다. 개발 키는 `dev.py`가 로컬 SQLite일 때만 `.env`에 만든다.
- `LIPLAB_DEV_KEYS`는 `LIPLAB_ENV=dev`에서만 허용한다. CORS `*`는 어느 환경에서도 거부한다.
- 운영에서는 키가 없거나 개발·자리표시자 값일 때, http origin, dev 결제 비밀, 다중 프로세스를 거부한다.

CI와 pre-commit에서 gitleaks를 돌린다. 로그는 토큰·이메일·청력 값을 가린다.

감사 로그는 로그인·잠금, 본인 외 청력 조회, 연결, 내보내기, 삭제, 동의 변경, 키 회전을 `prev_hash` 사슬로 남긴다. `prev_hash`는 UNIQUE라서 여러 프로세스가 써도 사슬이 갈라지지 않는다. 겹치면 머리를 다시 읽고 재시도한다. Postgres는 advisory lock으로 줄을 세운다.

### 6.6 헤더·업로드
```
CSP: default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self'; img-src 'self' data: blob:;
     media-src 'self' blob:; connect-src 'self'; object-src 'none'; frame-ancestors 'none'
HSTS · nosniff · Referrer-Policy: no-referrer(서버가 그리는 폼 화면 /contact·/account/*만 same-origin: no-referrer 이면 크롬이 폼 POST 에 Origin: null 을 보내 CSRF 검사에 막힘) · Permissions-Policy: microphone=(self), camera=() · no-store
```
녹음은 16kHz 모노 WAV만, 1MB·15초 상한으로 받고 RIFF 서명을 확인한 뒤 메모리에서 처리하고 버린다.

SPA 문서의 CSP(보안 검토 L8): 빌드할 때만 `<meta>`로 넣는다(`vite.config.ts`의 `csp()`, dev 서버는 React refresh의 인라인 스크립트 때문에 제외). 정책은 다음과 같다.
```
default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline';
connect-src 'self' (+ 절대 주소 VITE_API_BASE의 origin); img-src 'self' data: blob:; media-src 'self' data: blob:;
font-src 'self' data:; worker-src 'self'; manifest-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'
```
`style-src`의 `'unsafe-inline'`은 motion이 실행 중에 넣는 `<style>` 때문이다. `frame-ancestors`와 보고 주소는 meta로 걸리지 않으므로 정적 호스트가 응답 헤더로 보낸다.

### 6.7 ASVS L2 점검(발췌)
재설정 토큰 1회용·30분, 계정 열거 방지, 민감 변경 때 재인증, 모든 학습자 경로의 `require_learner`와 IDOR 행렬 시험, Pydantic strict, 정답·점수 서버 재계산, 키 분리, 운영에서 API 문서 닫기, 의존성 감사.

### 6.8 개인정보·아동·보호자
- **건강정보(민감정보) 별도 동의**, 녹음 보관·연구 활용은 선택 동의다. 실명·전화번호는 받지 않는다.
- 내보내기는 JSON+CSV ZIP(24시간 링크), 삭제는 즉시 잠금 → 7일 유예 → 행 삭제와 DEK 파기다.
- 만 14세 미만은 보호자 계정의 `kind=child` 학습자로만 만들고 보호자 동의를 남긴다. 아이 화면에는 설정·공유·결제가 없다.
- **선생님·보호자 연결과 숙제**(결정 0010, 만든 그대로)
  - 연결 코드
    - 학습자가 8자 연결 코드(24시간, 1회용)를 만든다.
    - 서버는 코드의 HMAC만 `link_codes`에 둔다.
    - 보는 사람이 `POST /shared/redeem`으로 코드를 쓰면 `pending` 요청이 생긴다. 이 요청은 사용자·IP별 한도를 받는다.
  - 허락과 범위
    - 학습자가 범위를 골라 허락해야 `care_links.status=active`가 된다.
    - 범위는 `summary`, `sounds`, `sessions`, `effort` 네 가지다.
    - 보는 사람은 서버가 허락된 범위만 복호화해 계산한 요약을 받는다.
    - 끊으면 바로 404가 된다.
  - 학습자 경로
    - `GET /learners/{id}/sharing`
    - `POST`·`DELETE /learners/{id}/link-codes`
    - `POST /learners/{id}/links/{link}/approve`
    - `PATCH`·`DELETE /learners/{id}/links/{link}`
  - 보는 사람 경로
    - `GET /shared`
    - `GET /shared/{learner_id}`
    - `DELETE /shared/links/{link}`
  - 숙제 경로
    - 보는 사람: `GET`·`POST /shared/{learner_id}/homework`, `PATCH`·`DELETE /shared/{learner_id}/homework/{id}`
    - 학습자: `GET`·`PATCH /learners/{id}/homework[/{id}]`
  - 숙제
    - `active` 연결의 선생님과 보호자가 낸다. 대상은 커리큘럼 id이고, 집중할 소리와 한마디는 학습자 키로 암호화한다.
    - 진척은 따로 저장하지 않는다. 동기화된 연습 기록의 다이제스트(§6.4)에서 요청마다 센다.
    - 보는 사람은 `sessions`가 허락됐을 때만 횟수를 본다. `summary`만으로는 숙제 대상을 바꿔 가며 무엇을 연습했는지 알아낼 수 있어서 뺐다(보안 검토 L2).
    - 학습자는 하지 않기로 하거나(보는 사람에게 보임) 숨길 수 있다(보이지 않음).
    - 연결이 끊기면 숙제도 CASCADE로 지워진다.
  - 보는 사람의 내보내기에는 `GET /shared`가 보여 주는 만큼만 담는다(보안 검토 L1). 대기 중인 연결에는 학습자 id가 없고, 준 숙제에는 학습자의 숨김 표시가 없다.

### 6.9 기기의 연습 기록과 계정 (보안 검토 H1·M4·L7)
- **주인 표시**
  - 기기의 연습 기록(`SessionLog`)은 주인 학습자를 기기에만 적어 둔다(`learnerId`). 서버로는 보내지 않는다.
  - 표시가 없으면 계정 없이 한 기록이다. `local: true`는 사람이 "이 기기에만 두기"를 고른 기록이다.
  - 새 기록은 `practiceActions.record`에서 한 번에 표시한다. 로그인해 학습자가 정해져 있으면 그 학습자이고, 아니면 표시하지 않는다.
- **보기**
  - 학습자 L로 로그인했으면 표시 없는 기록과 L의 기록을 보인다.
  - 로그아웃 상태면 표시 없는 기록과, 숨김 목록에 없는 학습자의 기록을 보인다.
  - 보호자가 학습자를 바꾸면 보기, 업로드, 새 기록 표시가 함께 바뀐다.
- **업로드와 복원**
  - L의 보낼 목록에는 L의 기록만 들어간다. 표시 없는 기록은 받아들여지기 전에는 보내지 않는다.
  - 복원한 새 기록은 L로 표시한다.
  - 같은 id의 표시 없는 기기 사본은 L의 것이 되고 `local`이 풀린다. 다른 학습자 M의 사본은 M의 것으로 두고, 그 id를 L의 충돌로 기록한다.
- **옛 기록**
  - 주인이 없는 옛 기록(`local`이 아닌 것)이 있으면 '계정과 백업'에서 묻는다("이 기기에 있는 연습 기록을 이 계정에 올릴까요?").
  - 올리기를 고르면 현재 학습자로 표시하고 올린다. 이 기기에만 두기를 고르면 `local`로 표시하고, 다시 묻지 않는다.
  - 처음 한 번 하는 이전: 동기화 장부(synced·conflicts·rejected)에 id가 있는 기록은 그 학습자 것으로 정한다. 나머지는 로그인 중이면 현재 학습자 것으로 정하고, 아니면 표시 없이 둔다.
- **로그아웃**
  - 계정 화면에서 로그아웃할 때 고른다.
  - **이 기기에서 지우기**(기본): 그 계정 학습자의 백업된 기록과 충돌 기록, 동기화 장부를 지운다. 아직 백업되지 않은 기록은 숨겨 두었다가, 그 학습자가 있는 계정으로 다시 로그인하면 보이고 올라간다. 계정 없이 한 기록은 건드리지 않는다.
  - **이 기기에 남겨 두기**: 아무것도 지우지 않는다.
  - 401이나 만료처럼 묻지 않고 로그아웃되면 기록을 그대로 둔다.
  - 어떤 로그아웃이든 숙제 캐시와 공유 개수 캐시는 지운다.
- **그 밖의 기기 데이터**
  - 연결 코드는 메모리에만 둔다(L7a).
  - '내 데이터 지우기'는 `liplab.*` localStorage와 IndexedDB `liplab-lab-listen`을 지운다(L7b).
  - `/lab/*` 연구 키트는 DEV 빌드에만 있다(L7c).

## 7. ML 서빙
- **D-GOP:** `apps/scorer`가 int8 정렬기·채점기(각 339MB)를 올리고 127.0.0.1에서 내부 토큰으로만 받는다. API와 프로세스를 나눠 메모리와 장애를 격리한다. 운영 기준은 CPU int8이고 GPU는 학습·평가에만 쓴다. 보정이 런타임에 묶여 있어 경로가 다르면 점수가 달라진다.
- 지연 예산(발화 6초, p95 3초): 끝 감지 300ms + 업로드 200ms + 대기 1s + 추론 1.5s. 예열이 끝나야 `/ready`가 참이다.
- 문장 점수는 '참고 점수'다. 대치(소리를 바꿔 말함)는 99.4% 합격이라 잡는다고 하지 않는다.
- **독화 추론은 v1에서 하지 않는다.** R2는 학습 명부가 없고 538 상업 이용도 미확인이다. 넣게 되면 ONNX Runtime Web으로 기기 안에서만 돌린다.
- `ml/registry.yaml`에 sha256·license·gates·calibration을 적고, 채점마다 `scorer_version`을 저장한다.
- **학습 데이터는 싣지 않는다.** `check-forbidden`이 `.pt .safetensors .tar .mp4`와 5MB 넘는 파일을 막는다.

## 8. 시험과 품질 관문
| 층 | 도구 → 관문 |
|---|---|
| 단위·적합성 | vitest, pytest, engine 벡터(두 언어), 독화 채점 회귀 243사례 → 완전 일치 |
| 계약·보안 | openapi diff, Schemathesis, IDOR 행렬, gitleaks, pip-audit, npm audit → 위반 0 |
| E2E | Playwright: 가입 → 첫 세션 → 복습, 자녀 추가, 숙제, 삭제, 오프라인 동기화 |
| 시각 회귀 | 390×844 · 820×1180 · 1440×900 × 라이트/다크 × 글자 200% |
| 접근성 | @axe-core/playwright → serious·critical 0 |
| 성능 | Lighthouse CI 성능 ≥ 90·접근성 100·LCP ≤ 2.5s, 첫 JS ≤ 170KB gz |

GitHub Actions는 push·PR에서 위 관문을 돌린다(api는 SQLite와 Postgres 둘 다). 권한은 `contents: read`, 비밀값 없음, **배포 작업 없음**.

## 9. Capacitor 계획
- 햅틱은 `@capacitor/haptics`를 어댑터 뒤에 둔다.
- 마이크는 iOS `NSMicrophoneUsageDescription`, Android `RECORD_AUDIO`. iOS 오디오 세션은 말하기 때만 `playAndRecord`로 바꿔 블루투스 보청기가 통화 음질로 떨어지지 않게 한다.
- 안전 영역(`env(safe-area-inset-*)`)은 처음부터 CSS에 넣는다.
- 결제는 인앱 결제 플러그인으로 하고, 서버가 스토어 알림을 받아 `entitlements`를 쓴다.
- 딥 링크는 Universal Links·App Links로 `/share/*` `/invite/*`를 연다.
- 지금 피할 것: 서비스 워커에 기능 걸기, 교차 사이트 쿠키, `localStorage` 토큰, 플랫폼 API 직접 호출, SharedArrayBuffer, hover 전용 동작, 코드 속 절대 API 주소.

## 10. 단계별 구현 순서
| 단계 | 내용 | 완료 정의 |
|---|---|---|
| M0 기반 | 모노레포, 셸, 토큰, CI | `npm run check` 통과, 빈 셸이 세 크기에서 스크린샷·axe 통과 |
| M1 플랫폼 | 인증, 한도, 암호화, 감사, 학습자, 권한 | IDOR·CSRF·한도·키 파기 시험 통과 |
| M2 콘텐츠·소리 | phonetics 이식, 콘텐츠 팩, 믹서 | 팩 v0 재현 빌드, SNR ±0.5dB, 실기 재생 |
| M3 청력 프로필 | 온보딩, 소리 체크, 밴드 | 밴드 경계 시험, DB에 청력 평문 없음 |
| M4 듣기 사다리 | 엔진, 세션, 오프라인 동기화 | 벡터 일치, 5.8 기준 통과, 첫 세션 10분 내 |
| M5 입모양 | 새 리그 3D, 입모양 수업 | 저가 안드로이드 30fps 이상 |
| M6 복습·기록 | FSRS, 내 소리 지도 | FSRS 벡터, 오프라인 복습 |
| M7 말하기 | 워클릿, scorer | 화면 지연 ≤ 60ms, 채점 p95 ≤ 3s |
| M8 숙제·공유 | 연결, 숙제, 공유 카드 | scope 시험, 해제 즉시 차단 |
| M9 마감 | WCAG 2.2 AA, ASVS L2, Capacitor | 모든 관문 통과, 실기에서 세션 완주. 배포는 승인 대기 |
