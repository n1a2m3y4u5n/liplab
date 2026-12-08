# 기존 LIPLAB 앱 인벤토리 (재구축 설계용)

작성 2026-12-08. 대상: `D:\work\liplab-old` (읽기 전용 복제본). 출처는 해당 저장소의 파일 경로로 적는다. 직접 확인한 것은 '확인', 문서에만 있고 코드·데이터로 다시 보지 않은 것은 '문서 기준', 확인 못 한 것은 '미확인'으로 구분한다. 비밀값은 적지 않았고 환경변수 이름만 쓴다.

---

## 0. 한눈에 보기

| 항목 | 내용 |
|---|---|
| 정체 | 청각장애인용 한국어 의사소통 훈련 웹앱. 독화(입모양 읽기) · 발화(말하기) · 소리 듣기(청능훈련) 3트랙 |
| 스택 | 백엔드 FastAPI(async) + SQLAlchemy(SQLite/PostgreSQL) + Claude API. 프론트 React 19 + Vite + Tailwind + Zustand + Three.js. Docker + Fly.io |
| 규모(확인) | `backend/*.py` 약 200개(테스트 약 130개 포함), `main.py` 엔드포인트 데코레이터 125개(보고서는 API 130개), `frontend/src/pages` 41개, `lib` 약 70개(테스트 짝 포함), 백엔드 테스트 963·프론트 442(문서 기준, `out/`·STATUS 10/27 기준 907/379) |
| 팀 | 충남삼성고 IT·공학 디플로마 팀(README). 3~4개월 작업, 브랜치 3~4갈래 동시 수정으로 병합 사고 다수(STATUS 함정 8) |
| 문서 상태 | `CLAUDE.md`는 구조 설명, `STATUS.md`(200KB)는 시간순 로그가 쌓인 현황판이라 맨 위는 10/27 기준이고 아래 '한 줄 요약' 부분은 9/21 기준 그대로 남아 있다. 신뢰할 최신 요약은 `docs/ia-redesign-2026-11-02.md`, `docs/TODO.md`(10/9~10/17 갱신), 통합 보고서 `D:\work\liplab-session\report_src_C\content_n.py` |
| 핵심 특징 | 기능 수가 매우 많고, 거의 모든 알고리즘 상수에 '사전 등록 → 시뮬레이션·실측 → 채택' 근거 문서가 있다. 반대로 실제 당사자(청각장애인) 사용 검증은 없고 파일럿 도구만 갖췄다(보고서 5.2) |

보고서의 자기 평가: "구현한 기능과 검증된 기능은 다르다". 수치 대부분이 가상 학습자 시뮬레이션 또는 AI Hub 538(청인 시청각)·608(청각장애 발화) 데이터 기반이다.

---

## 1. 화면(페이지)별 기능과 사용자 흐름

### 1.1 전체 구조
- 탭은 11/2 개편 후 4개: 오늘(`/today`) · 학습(`/learn/path?track=&section=`) · 기록(`/records`) · 내 정보(`/profile`). 개편 전은 학습·연습·과제·복습·분석(+프로필) 5~6개로 '오늘 할 일'이 5곳에 흩어져 있었다(`docs/ia-redesign-2026-11-02.md` 1절). 옛 주소는 리다이렉트로 보존. 라우팅 `frontend/src/App.jsx`(AuthGate, StageGate), 셸 `components/AppShell.jsx`, `lib/legacyRoutes.js`, `lib/pathNodes.js`.
- 비로그인 `/`는 랜딩, 로그인 화면의 '둘러보기'는 데모 계정(`POST /api/auth/demo`)으로 가입 없이 진입. 데모는 듣기 전 단계가 열려 있다.
- 화면 용어는 '독화·발화'. 개편 지시에서는 '입모양 읽기·말하기'로 바꾸려 했으나 45개 파일 문자열에 걸려 일부만 반영(ia-redesign 1.2).

### 1.2 온보딩·배치
| 화면 | 기능 | 파일 |
|---|---|---|
| 랜딩/로그인/가입 | 이메일 가입, 약관 동의 기록(`ConsentRecord`), 가입 연령 확인, 로그인, 데모 | `pages/Landing.jsx`, `Login.jsx`, `Legal.jsx` |
| 온보딩 | 트랙 선택(배치). 선택하면 `Profile.placed=True`로 0단계 완료, 1단계 해금. '트랙 다시 선택' 가능 | `pages/Onboarding.jsx`, `POST /api/curriculum/track` |
| 독화 배치검사 | 24문항 적응형(고정 8 → 확신이 서면 멈춤, 최대 12문항), 폼 A/B 동형. 수준·음소별 오류 프로파일 | `pages/Placement.jsx`, `backend/assessment.py`, `data/assessment/forms_v1·v2.json`, `docs/assessment-design.md` |
| 듣기 배치검사(후보 D) | 3~5단계 어디까지 열지 결정. 서버 플래그 `LISTEN_PLACEMENT=D`일 때만(기본 끔) | `backend/listen_placement.py` |
| 학습자 프로필 | 청력 상황 등 자기 입력(청력 수준·기기·발병 시기 같은 분류는 '문서 기준 약함', 새 설계의 핵심 누락 항목) | `lib/learnerProfile.js`, `ProfilePage.jsx` |

### 1.3 트랙 1 독화 (5단계, 순차 잠금)
| 단계 | 화면 | 내용 |
|---|---|---|
| 0 입문·배치 | Onboarding | 트랙 선택 |
| 1 입모양 인지 | `VisemeLiteracy.jsx` | 10개 입모양 그룹, 4지선다 인지 퀴즈. `POST /api/curriculum/recognition` |
| 2 음절·단어 | `WordStage.jsx`, `components/MouthCompare.jsx` | 최소대립쌍 단어 고르기. 오답이면 정답·선택 입모양을 A/B 두 아바타로 나란히 재생. 보기는 서버가 고름(`visual_difficulty.stage2_plan`: 숙달 전 '보이는 최소대립 1 + 다른 단어 2', 숙달 뒤 '보이는 최소대립 3', 동구형이음 제외) |
| 3 문장(상황별) | `Practice.jsx`, `ScenarioHub.jsx`, `Closure.jsx` | 상황별 문장 독화(LLM 생성, 난이도 구간 필터), 문맥 추론(빈칸 3지선다). 오답 피드백은 정답 문장을 바로 보이지 않고 맞힌 낱말은 보이고 틀린 낱말은 음절 첫소리만 보여 한 번 더 답하게 함(`sentence_feedback.py`) |
| 4 대화 실전 | `Conversation.jsx`, `MultiConversation.jsx` | AI 대화 턴 생성, 다자 대화, 이해도 점수. '다시 · 천천히 · 되묻기' 지원 |
- 잠금은 4곳에서 강제: 경로 노드, `StageGate`(라우트), 시나리오 시작 버튼(LLM 비용 방지), 서버 기록(`main._compute_stages`·`_stage_open`; 잠긴 단계 답은 숙달에 미반영).
- 3D 입모양 재생: `components/LipSyncPlayer3D.jsx`, `AvatarVRM.jsx`(GLB `public/models/realistic_face.glb`), `MouthAvatar`, 측면 보기, 눈 깜빡임, 약점 입모양 감속(`lib/visemeTiming.js`, `hooks/useSlowWeak.js`).
- 웹캠 미러: `components/WebcamMouthCheck.jsx`(MediaPipe 얼굴점 + 자체 입술 ROI ONNX `public/models/kr_d_lipread.onnx` 11.3MB로 목표 낱말을 말했는지 확인).
- 소리 함께 다시 보기(C17): 답한 뒤에만 '소리와 함께 다시 보기'. 기본 끔, 보청기·인공와우 사용자에게 권함(`lib/soundSync.js`, `backend/sound_clips.py`, `docs/sound-condition.md`).

### 1.4 트랙 2 발화 (6단계)
`pages/SpeakingPractice.jsx`, `FreeSpeak.jsx`('내 문장 입모양 보기' — 말하기 채점 없음, 입모양·성도 옆모습 표시 도구), `backend/speak_service.py`, `speak_curriculum.py`, `speak_cues.py`, `dgop*.py`.
| 단계 | 목표 | 판정 |
|---|---|---|
| 0 발성 | 유성음을 목표 길이 이상 안정적으로 | 가장 길게 이어 낸 길이·크기 |
| 1 운율 조절 | 크게·작게·길게·올리기·내리기 | 크기·길이·음높이(반음 단위, 올리기·내리기 1.65 st, 문장 방향 1.33 st) |
| 2 모음 | 기본 모음 8개 | 음소(D-GOP) 점수 |
| 3 자음 | 입술소리 → 한 소리만 다른 쌍 → ㅅ·ㅎ(고주파 마찰음 추가) | 음소 점수 + 목표 자모 확인 |
| 4 음절·단어 | 단어 명료도 | 음소 점수 |
| 5 문장·억양 | 문장 끝 억양(평서 내림·의문 올림) | 음소 점수 + 끝 음높이 방향(pYIN) |
- 녹음 → 서버 스트리밍 채점(창 4개), 코칭 비동기 작업(TTL), 시각 기호(기식·긴장·울림 같은 입 밖 자질을 기호로 표시, `cue_overlay.py`, `lib/faceCues.js`·`speakCue.js`), 포먼트·혀 교정(`formants.py`, 단독 모음 재측정 전까지 비활성 성격), 조음 교정(`articulation.py`).

### 1.5 트랙 3 소리 듣기 (6단계, 10/7 추가)
`pages/ListenPath.jsx`, `ListeningPractice.jsx`, `ListenToday.jsx`, `ListenClassroom.jsx`, `ListenReview.jsx`, `ListenPractice.jsx`, `backend/listen_curriculum.py`, `listen_placement.py`, `listen_convo_gen.py`, `sound_service.py`, `sound_tts.py`, `frontend/src/lib/listenAudio.js`·`listenMix.js`·`listenFlow.js`·`listenReport.js`·`listenQuota.js`.
| 단계 | 내용 | 구현 상수·규칙 |
|---|---|---|
| 0 소리 확인 | 편안한 크기 맞추기(`CALIBRATION_TEXT`), Ling 6소리(음 우 아 이 쉬 스) 들렸는지 | 화면이 대역 맞춰 합성. 점검 끝에 XP 1회 |
| 1 소리 구별 | AX(같다/다르다): 길이·억양·모음·자음 방식·소리 세기. 쌍 `AX_PAIRS` 60개, 수준 4 | 승급 9/10, 강등 6번 중 3, 숙달 맨 위 수준 9/10 |
| 2 낱말 고르기 | 소리만 듣고 낱말 고르기, 보기 소리 거리로 수준 3 | 승급·숙달 8/10(4지 우연 0.04%) |
| 3 문장 알아듣기 | 받아쓰기 + 자음 단서 피드백. `TRAIN_SENTENCES` 120 | EWMA 문턱 80, 최소 10번 |
| 4 소음 속 듣기 | 1-up-1-down 계단 시작 +10 dB, 큰 걸음 4 / 작은 걸음 2 dB, 범위 −10~+25 dB, 소리만이 기본, 네 번에 한 번 소리+입모양(`AV_EVERY=4`), 연습 5 + 20문장 역치 검사 | 숙달: 소리만 역치 ≤ 0 dB 또는 처음 20번 대비 3 dB 하락. 훈련 잡음 `talker1_f/m`·`ssn`·`babble`, 검사 잡음 babble + 보류 `talker2` |
| 5 대화 듣기 | 되묻기(다시·천천히·다른 말로), 조건 quiet/noise/phone/room(전화 대역·잔향 RT60), 대화 항목 58 | EWMA 문턱 70, 최소 12번 |
- 하루 몫: 모든 단계 하루 2묶음, `BATCH_N={0:8,1:12,2:10,3:8,4:10,5:8}`. 묶음 완성 시 15 XP, 연속 일수 배수. 복습 간격 `REVIEW_GAPS=(1,3)`일.
- 소리·믹서: 말소리 활성 레벨(ITU-T P.56)로 SNR 계산, 전체 출력 크기 고정, 전화·잔향·인공와우 잡음 보코더(Shannon 1995, Greenwood 1990)를 오프라인 렌더, 블루투스 지연 보정(`lib/soundSync.js`).
- 연구용 숨김 플래그: `?sim=ci`(청인 파일럿용 인공와우 모의), `?testnoise=talker2`, `?stage=2&wordtest=1`(낱말 일반화 검사).
- 문구 규칙: '치료·청력 개선' 금지, '진단·치료하지 않아요' 안내, 합성 음성 표기(라이선스).

### 1.6 복습·과제·기록·분석
| 화면 | 기능 | 파일 |
|---|---|---|
| 오늘(`/today`) | 오늘의 과제(`TasksPage` 흡수; 탭 진입 시 보상 자동 수령 `tasksAPI.claim()`), 오늘 복습, 추천 다음 학습, 소리 듣기 하루 몫 | `pages/TodayPage.jsx`, `lib/todayNext.js`, `daily_tasks.py` |
| 복습(SRS) | `/review/scheduled`(하루 문장 5개까지), 틀린 문장, 저장(북마크), 엔드리스 연습, 빠른 말 1.25배 | `Review.jsx`, `ReviewLanding.jsx`, `EndlessPractice.jsx`, `Bookmarks.jsx`, `srs.py`, `retention.py` |
| 기록(`/records`) | 요약, 활동 달력, 입모양별 점수, 혼동 행렬, 학습 효과 리포트(학습곡선·향상도·숙달 도달 시행수), 듣기 결과 | `RecordsPage.jsx`, `AnalysisDetail.jsx`, `EvalReport.jsx`, `lib/activityDays.js`, `eval_metrics.py`, `analytics.py` |
| 내 정보 | 접근성(글자 크게·소리 등), 계정 내보내기·삭제·정정, 학습 초기화, 비밀번호 | `ProfilePage.jsx`, `/api/account/*` |
| 게임화 | XP, 레벨, 연속 일수, 배지(`lib/badges.js`) | `database.py` 등 |

### 1.7 연구·표준검사·파일럿
- 표준검사(축 I): `assessment.py`(배치검사 + 유지검사 `retention.py` + 규준 `/api/assessment/benchmark`). 파일럿 묶음 5층(무의미 낱말 자음, 실제 얼굴 4지선다, 개방형 문장, 소음 속 문장 등) `pilot_battery.py`, `pages/PilotBattery.jsx`, `NonsensePairing.jsx`, `AvComparison.jsx`, `nonsense_words.py`, `data/nonsense_words.json`(세트 8+보류 2), `data/pilot/*.json`. 참여 코드·가명 내보내기·동의 철회 파기 도구, SUS 설문, 화면별 피드백(`feedback.py`, `AdminFeedback.jsx`).
- 관리자 도구(`/api/admin/*`, 관리자 한정): 콘텐츠 후보 검수(`ContentReview.jsx`, `content_review.py`), KMSAV 검수(`KmsavReview.jsx`), 사용 통계(`/api/admin/usage`), 피드백 목록.
- 개발자·실험 화면(재구축 시 불필요): `DevViseme.jsx`, `CueVideoDemo.jsx`, 아바타 v3·ROI·V8 사전등록 문서 다수.
- 수어(재구축에서 제외 예정): `Sign.jsx`, `sign_service.py`, `lib/signPlayback.js`, `fingerspell.js`, `data/ksl_dictionary.csv`.

### 1.8 AI(LLM) 사용처
Claude API: 상황별 문장 생성(8곳 안팎 상황 키워드: 카페·병원·식당 등 `llm_service.SITUATION_CONTEXTS`), 대화 턴, 다자 대화, 듣기 대화 생성(`listen_convo_gen.py`), 수어 번역, 말하기 코칭 문구. 일일 호출 한도·저장 문장 폴백(`llm_budget.py`).

---

## 2. 핵심 알고리즘과 규칙

### 2.1 한국어 → 입모양(viseme) 변환 — `backend/engine.py`
- 흐름: 글자 → 소리 나는 대로 음절(`to_pronounced_syllables`; g2pk 없이 내장 표준발음법 규칙) → 자모 분해(`decompose_hangul`) → `VISEME_MAP` → 프레임 열(`viseme`, `duration_ms`, `transition_ms`) + 동시조음 전환 프레임 11~13.
- 발음 규칙(표준 발음법 문교부 1988): 겹받침 단순화·연음, 받침 중화(`CODA_NEUTRALIZE`), 비음화(`CODA_NASALIZE` ㄱ→ㅇ ㄷ→ㄴ ㅂ→ㅁ, `L_NASALIZE_AFTER`), 경음화(`TENSIFY` ㄱㄷㅂㅅㅈ → 된소리, 'ㄹ 뒤 -ㄹ 게/걸/수록' 등 정규식), 격음화(`ASPIRATE`), ㅎ 탈락(`H_CODA`, `H_DELETE_PHONETIC=False`), ㄴ 첨가(`N_INSERT_WORDS`·`N_INSERT_PHRASES`), 구개음화.
- 입모양 15종: 1 양순음(ㅂㅃㅍㅁ) · 2 개방모음(ㅏㅐㅑㅒ) · 3 전설모음(ㅣㅔㅖ) · 4 원순모음(ㅗㅛㅜㅠ) · 5 중설모음(ㅓㅕㅡ) · 6 치경음(ㄷㄸㅌㄴㄹㅅㅆ) · 7 연구개음(ㄱㄲㅋㅇ) · 8 성문음(ㅎ) · 9 이중모음(ㅘㅙㅚㅝㅞㅟㅢ) · 10 경구개음(ㅈㅉㅊ) · 11~13 전환(양순·치경·연구개 등) · 14 휴지 · 15 중립. 학습 대상은 1~10(`knowledge_tracing.TEACHABLE_VISEMES`). 입 밖 보임 정도: 높음(1~4) / 보통(5,9) / 낮음(6,7,8,10). 입 안쪽 무리 `{6,7,8,10}`은 서로 거의 구별 불가.
- 이중모음은 활음→모음 2단(`DIPHTHONG_GLIDE`: ㅘㅙ는 (4,2), ㅚㅞㅟ (4,3), ㅝ (4,5), ㅢ (5,3)).
- 지속시간(ms, `DURATION_MAP`): 초성 평음 110 / 경음 130 / 격음 150 / 비음 120 / 유음 115, 중성 짧은 150 / 긴 180 / 이중 200, 종성 130, 전환 55, 침묵 120.
- 프론트 표현: `lib/visemeShapes.js`(V1 기본 / V15 빌드 플래그), `visemeTiming.js`(시간추적 ease-in-out, 전환은 프레임의 60% 안 완료), `coarticulation.js`(선행 동시조음 E, 사전 기준 미달로 기본 끔), `rigMap.js`(MediaPipe 계수 → CC 두상 보정).
- 한계: 아바타 기계 판독 곡선 실험에서 V1 기준 4지선다 16.0% [10.7, 22.0], 관문 25% 미달(`docs/avatar-readability-2026-10.md`). 실제 얼굴은 같은 판독 경로로 46.4%.

### 2.2 독화 채점 — `backend/scoring.py`, `sentence_feedback.py`, `visual_difficulty.py`
- 자모(초·중·종) 단위 정렬(DP) + 음운 유사도 부분점수. 시각 채점 `calculate_visual_score`: 같은 입모양 그룹의 다른 자모 `VISUAL_SAME_GROUP=0.8`, 가중 초·중·종 `(0.35, 0.45, 0.2)`, 우연 보정 `VISUAL_BASELINE=0.4`(F1에서 빼고 0~1 재펴기), `VISUAL_CHANCE=0.0`. 자음 폴백 상한 0.6. 소리 나는 대로 비교, 띄어쓰기 무시.
- 효과: 목표와 무관한 문장의 점수 46.9 → 3.3(보고서 4.3). 회귀 `scoring_regress_golden.json` 243사례 차이 0.
- 4지선다 문장 답은 우연 보정(정답 +1, 오답 −1/3).
- 오답 분석: `viseme_confusions`(비심 혼동), `TrialAttempt`(보기·약점 탐색 문항 기록), `knowledge_tracing.py`: 입모양별 숙달 = 베타-이항 사후평균(prior a=b=1) × 최근 오답 감쇠(반감기 7일, 가중 0.25).
- 시각 난이도 `D = 0.35·I + 0.30·H + 0.20·M + 0.15·B` (I: 안 보이는 정도, H = h/(h+1) 동구형이음 수, M·B: 이웃·길이 성분. 근거 docstring).

### 2.3 발음 채점 D-GOP — `backend/dgop*.py`, `ctc_align.py`, `gop_variants.py`, `speak_service.py`
- 전사 비의존: 목표 문장을 알고 있으므로 CTC 정렬 후 목표 음소 사후확률(표준 GOP, naive)을 구간별 점수로. 처음엔 naive × confidence였으나 두 항 순위상관 0.980으로 정보가 없고 보정 방향이 반대여서 9/15에 naive로 교체(`docs/axis-b-scorer-redesign.md`). 구 식은 `gop_variants`에 비교용 보존.
- 모델: 한국어 wav2vec2/HuBERT 계열 정렬기(Aligner)+채점기(Scorer), 자모 49토큰. 체크포인트는 저장소 밖(허깅페이스 `duadnwls/liplab-dgop-{scorer,aligner}` 각 1.26GB, 문서 기준). 8비트 양자화로 1.2GB → 0.4GB(`quant_int8.py`), 스트리밍 학생 모델 104.6MB.
- 표시 상한 94.9(만점 불가, 의도적). 점수 보정 `data/dgop_calibration*.json`(severity 앵커 + log 보간). 문장 끝 모음 정렬 재분할(`DGOP_TAIL_RESEG`, 기본 켬, 끝 모음 시각 차 150 → 18 ms).
- 합격선 65, 숙달 문턱 4·5단계 68(청각장애 화자 608 확인 절반 합격률 73.1% − 5, 처음 77에서 리뷰 뒤 수정; 문서 `docs/scoring-608-newspk-2026-10.md`), 말하기 모음·자음 85·90, 개인 향상 경로 `speak_curriculum.gain_mastered`(최근 중앙값 50 이상, `_GAIN`: first/recent 10, delta 15, min 20).
- 소리 단위 피드백: `phone_reliability.py`, `phoneme_accuracy.py`, `phone_chip_value.py`. '대치 잡기'(다른 소리로 바꿔 말함 검출)는 사전등록 확인 판정 실패(`docs/scoring-subst-2026-10.md`)라 보류.
- 합성 저하 발화로 점수 순서 검증: 538 10화자 300문장 4단계 강도, 95.7% 유지. VocalTractLab 조음 합성으로 만든 합성 구음장애 발화(`vocal_tract_simulator.py`, `deaf_speech_synthesis.py`).

### 2.4 숙달 판정 — `backend/main.py` 상단 상수, `docs/mastery-ewma.md`
- 편향 보정 지수이동평균(EWMA): `E ← E + a(정답?100:0 − E)`, 추정값 `E / (1 − (1−a)^n)`, **a = 0.08, 문턱 85**(1·2단계, 최소 시도 8·6번). 저장은 기존 `mastery_score`·`attempts`에서 복원(스키마 불변). 3·4단계·말하기·듣기도 같은 추정값.
- 시뮬레이션(가상 학습자 2만, 시드 0 탐색/1·2 확인): 누적 70% 기준 거짓 숙달 12.4%·지연 39번 → 보정 EWMA 6.5%·28번, 숙련 학습자 8번(R0과 동일). 구간 창·BKT는 모두 나빴다.
- 표(`CLAUDE.md`): 3단계 최소 5·문턱 80·PASS 60, 4단계 최소 4·문턱 75·PASS 55. 한번 숙달한 단계는 유지. 숙달 순간 `mastered_attempts`·`mastered_at` 기록.
- 감속(적응 템포) 정답은 숙달에 성공 0.5로 반영, 숙달 추정 70 이상이면 감속 끔. 거짓 숙달 10.6 → 4.9%.
- 약점 기반 템포: 숙달도 0.7 미만 + 5번 이상 본 입모양 상위 3개 프레임만 1.35배 감속(`lib/visemeTiming.js`). 속도 사다리(`speed_ladder.py`): 최근 12번 중 10번(0.8 이상)이면 다음 속도 1.0 → 1.25 → 1.6 → 2.0배(538 실제 발화 속도는 입모양 313ms/음절 대 소리 166ms).
- 말하기 모음·자음은 EWMA에 더해 4단계 단어 풀의 소리 확인(최근 3번 중 2번 합격)까지 넘어야 숙달.

### 2.5 간격 반복(SRS) · FSRS 그림자 — `srs.py`, `fsrs_shadow.py`, `retention.py`
- SM-2 경량판: `EF_MIN=1.3`, `EF_START=2.5`, 간격 60일 이상이면 졸업(큐 제거). 품질 0~5, 오답 1이면 다음 날. 품질 3(보기 고른 정답·1.0배 미만 정답·4지선다 합격)은 간격은 유지하고 ease만 0.14 낮춤, 품질 4는 직접 입력 정답. 이 값은 '원칙적인 작은 변경'이며 자료로 고른 값이 아님(문서 인정).
- FSRS: 실제 교체가 아니라 그림자 모드로 SM-2와 병행 기록(기본 가중치 19개, `DECAY −0.5`, `FACTOR 19/81`, 찍기 0.25). 교체 판단은 복습 300건 이상 + 구간별 보정 차 5%p 이하 조건. 아직 교체 안 함.

### 2.6 지식추적·배치·적응검사
- 능력 추정: 격자 위 EAP(Bock-Mislevy 1982), 우연 정답 반영 사후평균. 배치 문항 선택도 EAP, 길이 고정 8 → 확신 시 멈춤(최대 12). 가상 학습자 시작 단계 일치 50.8 → 80.1%, 적응형 77.7 → 80.7%·평균 7.78문항(`docs/assessment-design.md` 9~12절, `docs/assessment-sim.json`).
- 듣기 배치 D: `D|g1|m4|s0.95|upper|mode|q0.8`, 16문항·300초 상한. 일치 88.1~92.9%, 심한 과배치 0~0.25%(가상 청취자).
- 학습 효과 리포트(`eval_metrics.py`): 유형 내 초기 대비 최근(9시행 이상 유형별 1/3 비교, k=n//3 가중), 유형 고정효과 보정 학습곡선 8구간. 잘못된 효과 색 표시 35~46 → 5% 미만.

### 2.7 듣기 계단법·SNR·보코더
- 계단: 훈련은 1-up-1-down(50% 수렴), 이후 개선(P4: 낱말 비율 걸음 목표 0.40 + 격자 사후 40% 지점, −20~+25 dB, `docs/listen-stair-target-sim-2026-10.md`). 검사 `TEST_STAIR`(start 10, big 4 / small 2 dB, 20문장).
- SNR 계산: 말소리 활성 구간 레벨(P.56), 합산 전력이 늘 같게 섞음. 소음 계단 가상 청취자(표준 청력도 Bisgaard 2010)에서 목표 범위 비율 0.75~0.89 (원래 0.54~0.64).
- 합성 음성 점검: 4,064클립 재인식·채점·신호 점검 통과 97.4%(보고서).
- 인공와우 모의: 대역별 포락선 잡음 보코더(`lib/listenTransforms.js`), 전화 대역·잔향 변환(오프라인).

### 2.8 난이도 자동 조절 요약
단계 잠금 + EWMA 숙달, 2단계 보기 선택(숙달 전·후 구성), 3단계 LLM 문장의 난이도 구간 필터, 입모양 약점 감속, 속도 사다리(자연 속도 위로), 듣기 수준 승급·강등, 소음 계단, 약점 입모양·소리 짝 추천(트랙 간 연결: 듣기에서 못 가른 소리 → 입모양으로 구별되면 독화 레슨, 같은 입모양이면 소리 단서 추천), 오늘 몫 추천 하나(`lib/todayNext.js`).

---

## 3. 콘텐츠 자산

| 자산 | 규모·파일 | 재사용 | 주의 |
|---|---|---|---|
| 독화 단어·최소대립쌍·문맥 추론 | `backend/data/curriculum/approved.json` 309KB: 단어 525(tier 1~), 쌍 914(`relation`: homophene/최소대립, `visemes`, `same_looking`), 문맥 181 / `curriculum.py` `WORD_BANK` 528, `CLOSURE_ITEMS` 328, `STAGE2_EXCLUDED` 80·`CLOSURE_EXCLUDED` 56 제외 | 가능(자체 제작, 규칙 게이트 통과) | 규칙 검수(`content_rules.py`)만 거쳤고 사람(언어치료사) 검수는 미완(보고서 5.2). 9/28 콘텐츠 감사 0위반 |
| 입모양 레슨 10그룹 | `curriculum.VISEME_LESSONS` | 가능 | 시각 구분 불가 쌍 처리 반영됨 |
| 상황별 문장·대화 | LLM 생성(Claude) + 폴백 `_SITUATION_DEFAULTS` | 생성 로직은 재설계 | 외부 API 비용·한도 필요 |
| 표준검사 폼 | `data/assessment/forms_v1·v2.json`(A/B 각 24문항, 은행 528, v2는 28곳 수정) | 구조 재사용 가능 | 규준 없음, 표본 부족 |
| 무의미 낱말 | `data/nonsense_words.json`(시드 20261006, 세트 8 + 보류 2, 6개/세트, 기준 0.9, wordfreq 제외 2,185) | 가능 | |
| 말하기 단계 문항 | `speak_curriculum.py`(단계 0~5, 확인 낱말 풀) | 구조 가능, 문항은 재검토 | 3단계 자음 초기엔 ㅅ ㅈ ㅊ ㅎ 없었음(P7)→추가 |
| 듣기 | 훈련 문장 120, AX 쌍 60, 대화 58, 일반화 낱말 20(교체 후보 4), Ling 6, 검사 폼 4(절반 규칙), 목소리 회피 목록(`listen_voice_avoid.json`) | 가능 | 일반화 낱말 일부(오빠·이모·컵) 사람 청취 확인 전 |
| 합성 음성 | `backend/data/sound/` 72MB, 클립 9,880개 파일(ogg+m4a 쌍, 약 4,940클립), 잡음 5종(`babble`, `ssn`, `talker1_f/m`, `talker2`) 각 ogg+m4a, `manifest.json` 1MB. 엔진 Supertonic 3(supertonic 1.3.1, total_steps 8, speed 1.05). 목소리 5: m1(M1)·f1(F1)·m2(M4)·f2(F3)·m3(M5, 검사 전용). 텍스트 1,303(m1·f1 전부) / 618(m2·f2) | 가능(조건부) | 상업 이용 가능하나 **'기계 생성임을 밝힐 것'** 의무가 사용 제한 중 걸림(`docs/sound-condition.md` 3.4). 가중치는 배포하지 않고 미리 만든 소리만 싣는다. 콘텐츠가 바뀌면 재합성 필요. 후보에서 뺀 것: XTTS-v2(비상업), MMS-TTS·F5-TTS·KSS 학습 모델(CC BY-NC류) |
| 3D 모델 | `frontend/public/models/realistic_face.glb` 1.4MB(Character Creator 두상, 메시 6, 모프 229, ARKit 52 + 혀 모프, 턱 뼈 회전으로 벌림), `faces/faces.json`(가상 화자 6종 매개변수), 성도 `public/vtl/`, 입모양 SVG `public/visemes/1~15.svg` | 모델은 새 컨셉에서 대체 가능성 큼 | Character Creator(Reallusion) 에셋 라이선스 조건 **미확인**(문서에 라이선스 표기 없음). 실제 인물 사진 기반 두상은 본인 동의 필요(`docs/avatar-faces.md`) |
| 독화 ML 모델 | `public/models/kr_d_lipread.onnx` 11.3MB(+meta), 표정 K 분류기 `public/k-model/facecue_k.onnx`. 보고서의 웹캠 확인용은 8비트 5.82MB, 경량 후보 C65 3.97MB | 학습 데이터 때문에 조건부 | AI Hub 538 이용 약관상 원자료 재배포 금지. 모델 가중치의 재배포 가능 여부는 '미확인' |
| 데이터 파생 상수 | `c_jamo_similarity.json`, `c4_data_derived.json`(자모 시각 혼동도·단어 528·문장 186), `phoneme-visual-space.json`, `phone_reliability_e1.json`, `dgop_calibration*.json` | 집계값이라 앱·공개 저장소에 둘 수 있다고 10/7 사용자 결정 | 538 유래 자모 유사도는 공개 묶음에서 기본 제외(`LIPLAB_PUBLISH_DATA_DERIVED=1`일 때만) |
| 공개 자원 묶음 | `release/korean-speechreading-resources-1.3.0/` CC BY 4.0 | 가능 | 이번 조사에서 내용 미확인 |
| 수어(제외 예정) | `data/ksl_dictionary.csv` 약 13,975행(국립국어원 한국수어사전, 공공누리 출처표시), `public/fingerspell/` 지문자 32장 | **버림** | 지문자 이미지는 Wikimedia Commons(User:Kwamikagami) CC BY-SA 3.0, 상속 조건 있음 |
| 하드웨어 | `hardware/liplab_face.ino`, 촉각(타도마)은 9/15 팀 결정으로 삭제(DB 테이블만 잔존) | 버림 | |
| 훈련 데이터(AI Hub) | 538(OLKAVS 한국어 시청각), 608(청각장애 화자), Zeroth-Korean(OpenSLR 40, 51.6시간) | 앱에 포함 안 됨 | 538·608은 재배포 불가, 안심존·IRB 요구(71434), 608은 본인인증 |

---

## 4. 보안·운영 기능

- 인증(확인, `backend/auth.py`): JWT HS256, 만료 7일, 토큰마다 `jti`(로그아웃 시 폐기 목록), 비밀번호 bcrypt(72바이트 초과 시 입력 검증으로 거부), 비밀키는 환경변수 `JWT_SECRET`. 데모 토큰은 무인증으로 발급되어 LLM·채점 호출 폭증 위험이 있어 별도 한도.
- 로그인 보호: 계정별 15분(900초) 창에서 5회(`login_guard.LIMIT=5`), DB 원자 갱신으로 다중 워커가 잠금을 공유. 이전 계정의 늦은 401이 새 계정을 로그아웃시키던 결함 수정(`lib/authFailure.js`).
- 요청 한도: IP·범위별 슬라이딩 윈도우(`ratelimit.py`, 단일 인스턴스 전제, 키 5,000·TTL 300초), IP는 Fly의 `Fly-Client-IP` 사용(X-Forwarded-For는 위조 가능해 불신). LLM 엔드포인트 분당: 상황 문장 15, 대화 20, 다자 15, 수어 20, 말하기 문항 30. 채점 대기열 상한 `LIPLAB_ML_QUEUE_MAX`(초과 시 503 + Retry-After 10), 본문 상한 멀티파트 12MB·기타 2MB, 오디오 10MB.
- 비용: LLM 하루 한도(`llm_budget.py`: 서버 전체 `LIPLAB_LLM_DAILY_MAX` 기본 1,500, IP별 `LIPLAB_LLM_CLIENT_DAILY_MAX` 150, KST 자정 초기화, 초과 시 저장 문장·대체 대사로 폴백). 가장 확실한 상한은 Anthropic 콘솔 월 한도.
- 업로드 보안(`upload_security.py`): 선언 MIME 외에 컨테이너 시그니처(RIFF/WAVE, ftyp 등) 검사. 녹음 형식 Safari 포함 지원.
- 헤더: CSP·X-Frame-Options SAMEORIGIN·HSTS(`main.py` 약 180~205행). `/docs` 등 API 문서 닫음(`test_api_docs_closed.py`).
- 소유권: 모든 API(약 130개)의 인증·소유권을 `scripts/api_security_inventory.py`로 표화(`docs/api-security-inventory.md`), 타인 자료 접근(IDOR) 회귀 `test_security3.py`. 정답은 서버가 재계산(클라이언트의 `correct` 불신, XP까지).
- 개인정보: 계정 데이터 내보내기·삭제·정정·학습 초기화, 로그아웃 시 기기 로컬 학습 답·보정값 삭제(`lib/localDataKeys.js`), 로그에서 IP·URL·입력 제거(`security_logging.py`), 녹음은 서버 저장 안 하고 메모리 처리(보고서 1.4). 의존성 감사 취약점 0건(npm·pip).
- 운영: Docker 멀티스테이지, Fly.io(`fly.toml`·`fly.dev.toml`), 기계 앱당 1대 고정, 쉬는 서버는 끄지 않고 일시정지(깨운 뒤 첫 채점 3.6초), 배포 관문(시험·빌드·채점 회귀·모델 파일 대조 → DB 사본 → 배포 후 점검), 이용 기록 `usage_events.py`, `ops_safety.py`.
- 방화벽 문서(`docs/ddos-firewall.md`): Fly엔 L7 방화벽이 없어 Cloudflare 무료 플랜을 앞에 두는 절차(도메인·Full strict·Bot Fight·WAF·`/api/*` 10초 50회 속도제한·`X-Origin-Auth` 비밀 헤더를 `LIPLAB_ORIGIN_SECRET`로 서버가 검증, `CF-Connecting-IP` 사용). **사용자 몫 설정이며 실제 적용 여부는 미확인.**
- 규제: 문구에서 '치료·청력 개선' 금지, 식약처 디지털치료기기 해당 여부 질의는 출시 전 미완(`docs/TODO.md`).

---

## 5. 검증된 수치와 출처 (보고서 4장 + 개별 문서)

| 영역 | 수치 | 조건 | 출처 |
|---|---|---|---|
| 자체 정렬기·채점기 | 공개 모델보다 +3.8%p [2.3, 5.5] | 538 새 화자 20명 | `docs/axis-a-training-plan.md`, 보고서 3.1 |
| 청각장애 화자 문장 판별 | AUC 0.971 [0.946, 0.994], 불합격 11.8%, 다른 문장 합격 1.5% | 608 새 화자 18명, 합격선 65 | `docs/scoring-608-newspk-2026-10.md` |
| 정상 vs 청각장애 화자 | 전사 기반 경로 불합격 18~20% 대 0.4% → 음향 경로로 교체 | | `docs/speak-transcript-scoring.md` |
| 합성 저하 순서 보존 | 95.7% | 538 10화자 300문장 | `docs/dgop-demo.md` |
| 끝 모음 정렬 | 150 → 18 ms(중앙값) | | `docs/dgop-final-vowel-*.md` |
| 스트리밍 학생 모델 | AUC 0.9031, 104.6MB, 지연 0.81초 | 608 | `docs/scorer-stream-*.md` |
| 억양 판정 | AUC 0.540 → 0.670(538 28명), 608 짝 낭독 AUC 0.918 | | 보고서 3.1.7 |
| 독화 모델(입술 ROI) | 어절 4지 58.7% [55.2, 62.1], 기존 대비 +28.6점, 목표 낱말 검증 AUC 0.917 [0.900, 0.932](40명), 새 화자 8명 0.949 | 538, 웹캠 목표 확인 | `docs/lipread-roi-2026-10.md`, `docs/lipread-verify-roi-2026-10.md` |
| 경량 C65 | 크기 −65%, 추론 −20% | 개발 12명 | 보고서 3.3 |
| 모델 실측 속도 | 75프레임 약 0.40초(추론 383ms), 적재 2.0초(맥 브라우저) | | STATUS 10/21 |
| 숙달 판정 | 거짓 숙달 12.4 → 6.5%, 지연 39 → 28번 | 가상 학습자 | `docs/mastery-ewma.md` |
| 배치검사 | 일치 50.8 → 80.1% | 가상 학습자 | `docs/assessment-design.md` |
| 듣기 배치 | 일치 88.1~92.9% | 가상 청취자 | `docs/listen-placement3-2026-10.md` |
| 듣기 합성 음성 | 통과 97.4% | 4,064클립 | `docs/sound-qa-2026-10.md` |
| 쉬운 한국어 | 이름표 95.5%, 파일 90.3% | | `docs/easy-korean-rebase-2026-10.md` |
| 문맥 문항 게이트 | 결함 주입 6종 통과 6 → 0 | | STATUS 10/27 |
| 품질 | 백엔드 963·프론트 442 통과, 채점 회귀 243사례 차이 0, 접근성 심각 위반 0·44px 미만 버튼 0, Android 에뮬 5설정×60경로 300건 통과 | | 보고서 4.4 |
| 성능 | 모델 적재 76 → 22초, 채점 시간 −18%, 1단계 응답 106KB → 6KB, 음높이 8.85 → 1.07ms | | 보고서 3.9.3 |
| 3D 아바타 | 반응 추정 거리 상관 개선 0.162 → 0.411(확인 화자), 20화자 학습 0.627, 텍스처 98→60MB | | `docs/avatar-validity-2026-10.md` 등 |

주의: (1) 위 수치는 대부분 '사전 등록 기준 통과'이지 사용자 학습 효과가 아니다. 학습 효과·전이는 사람 대상 측정이 아직 없다(30명에서 5%p 효과 검출력 0.40~0.59, 보고서 3.9.1). (2) 아바타 기계 판독은 기준 미달(16.0% < 25%), 선행 동시조음 E도 미달(Δ +0.044 < +0.05), 대치 잡기 확인 실패. (3) 9월 0.896 대비 Δ는 자료 정제 효과가 섞여 비교 불가(TODO).

---

## 6. 알려진 문제·한계·미완성, 자문과의 충돌

### 6.1 문서가 인정한 한계
1. 실제 당사자(난청·인공와우) 검증 없음. 파일럿은 청인 대상 예비까지만 주장 가능(`docs/pilot/claim-ledger.md`). 사용성·실물 기기 확인 대기.
2. 독화 정확도 주장 불가: 규칙 기반 아바타 하나로 훈련·평가(P1), 전이 불확실. 실제 화자 영상 라이브러리·다화자 얼굴은 백로그.
3. 말하기: 단독 모음 녹음이 없어 포먼트·혀 교정 측정 불가, 대치(다른 소리로 바꿈) 검출 실패, 실제 오조음 녹음 필요(S13).
4. 콘텐츠는 규칙 게이트만 통과, 전문가 검수 없음. 일반화 낱말·검사 문장 규준(SRT)·소리 합성 품질은 사람 청취 확인 대기.
5. 숙달·SRS 상수 일부는 '원칙적 변경'이며 실측 근거가 약함(SRS 품질 3·4, 감속 0.5). 감속 적응이 약점 있는 거의 모든 학습자에게 걸려 지연이 21 → 44번으로 늘 수 있음(mastery-ewma 9절).
6. 정직 한계: 레이트리미터 단일 인스턴스 전제, 시뮬레이션은 모형 가정(학습곡선·감속 향상 +0.10 등) 의존.
7. 구조 부채: `main.py` 약 8,000줄 단일 파일, 브랜치 병합으로 옛 코드 잔존(Closure 이중 호출 사례), 미사용 `features/` 파일·촉각 DB 테이블 잔존, CRLF/LF 혼재 36개 파일, 자체 테스트 러너 혼용.
8. 11/2 개편 한계: 입모양 3·4단계 '이어서'는 상황 입력 칸으로 가며 시작 버튼이 꺼져 있음, 트랙 추정 규칙의 `track` 오기록(read로 남음), 데모는 듣기 잠금을 검증할 수 없음.
9. 미결정 사항(TODO): 배포 시점, 기관용 기능(10/9: 만들지 않기로), 식약처 질의, 수어 제외 시 영향.

### 6.2 새 자문·브리프와의 충돌
| 자문·브리프 | 기존 앱 | 충돌 |
|---|---|---|
| 소리 먼저 → 못 구별하면 시각 힌트 → 입모양 숨기고 소리만 | 독화(소리 없는 입모양) 1~4단계가 기본 경로, 소리 듣기는 세 번째 트랙(10/7 추가), 소리 함께 보기는 답한 뒤에 기본 끔. 듣기 4단계 훈련은 '소리만 기본·4번에 1번 소리+입모양'(Bernstein 2013 근거)이라 일부는 이미 부합 | **훈련 순서가 반대.** 소리 입력 없는 사람에게 독화가 오히려 혼란이라는 자문과 충돌 |
| 스피치 바나나 실수 영역 훈련 | Ling 6소리·AX 쌍(자음 방식·소리 세기)·ㅅㅈㅊㅎ 고주파 추가는 있으나 스피치 바나나 주파수·청력도 기반 개인화는 없음 | 부분 일치 |
| 타겟 좁히기(소리 경험 있는/인공와우 직후) | 보청기·인공와우 사용자 '모두' + 독화 일반 학습자. 청력 수준·기기·발병 시기 분류 없음, 트랙 선택(배치)만 | 충돌(타겟 넓음, 분류 없음) |
| 기능 과다 → 핵심 하나 완벽히 | 화면 41개, 3트랙, 대화·시나리오·수어·웹캠·자유 발화·표준검사·파일럿·게임화·관리자까지 | **정면 충돌.** 11/2 개편이 탭만 4개로 줄였고 기능은 그대로 |
| 수어 빼기 | `sign_service`, `Sign.jsx`, 사전 CSV, 지문자 | 제거 대상 |
| 데이터 저장·분석·다음 난이도 조절 | 시행(`TrialAttempt`, `SpeakAttempt`, `listen_attempts`) 저장, 지식추적·EWMA·계단·추천 있음 | **이미 강점.** 단 장애 정도 변수가 난이도 입력에 없음 |
| 숙제용(치료사 연계), 글 아는 연령부터, 커리큘럼 선택 | 기관용 기능 만들지 않기로(10/9), 교사 화면 없음, 커리큘럼은 순차 잠금 고정 | 충돌 |
| 3D 얼굴은 보조자료로 | 3D 아바타가 독화 훈련의 핵심 자극 | 위상 재정의 필요 |
| 장애 정도에 따라 기능 동작 변경, 자기 입력 또는 테스트로 분류 | 배치(독화·듣기), 청력 자기 입력은 약함 | 신규 설계 영역 |

---

## 7. 재구축 권고

### 7.1 그대로 옮길 것 (순수 함수·데이터, 검증 근거 있음)
| 대상 | 이유 |
|---|---|
| `engine.py` 발음 규칙 + `VISEME_MAP` 10군 구조, 지속시간 표 | DB·네트워크 무의존, 표준 발음법 근거, 테스트 있음. 다만 아바타·표현층은 새로 |
| `scoring.py`(자모 정렬·시각 유사도), `sentence_feedback.py`(낱말 맞추기·첫소리만 보이기), `visual_difficulty.py`, `content_rules.py`, `jamo_vocab.py` | 순수 함수, 회귀 243사례, 우연 보정까지 검증 |
| 숙달 EWMA(a 0.08, 문턱 85, 편향 보정)와 시뮬레이터(`scripts/mastery_sim.py`) | 시뮬레이션으로 채택, 스키마 불변, 새 설계에서도 숙달 판정 기본값으로 유효. 문턱은 대상별 재조정 |
| `knowledge_tracing.py`, `srs.py`(SM-2 경량), `fsrs_shadow.py`(FSRS 도입 후보) | 순수 함수. FSRS는 실제 복습 기록이 쌓이면 교체 판단 |
| 듣기 알고리즘: 계단(`STAIR`, `TEST_STAIR`), 배치 D(`listen_placement.py`), P.56 SNR 믹서(`lib/listenMix.js`), 보코더·전화·잔향 변환, 소리 구별 쌍·수준 구조 | 새 설계의 핵심(소리 구별 → 힌트)과 직결. 가상 청취자 시뮬레이터와 함께 이식 |
| 데이터: `approved.json`(단어·쌍·문맥), `nonsense_words.json`, `listen_voice_avoid.json`, AX 쌍·훈련 문장·대화 항목, `ling` 6소리 | 자체 제작, 규칙 게이트 통과. 사람 검수 후 사용 |
| 합성 음성 클립 + 매니페스트 | 라이선스 표시 조건 지키면 재사용, 새 문항은 재합성 |
| 보안 패턴: 로그인 DB 원자 잠금, 서버 재계산 채점, 업로드 시그니처 검사, LLM 일일 예산, IDOR 회귀, 로그 개인정보 제거 | 일반적 패턴, 코드 작아 이식 쉬움 |
| 검증 방법론: 사전 등록 → 탐색(시드 0)·확인(시드 1) 분리, 가상 학습자 시뮬레이션, 학습 효과 지표 보정(`eval_metrics.py`) | 기존 최고 자산. 파일럿 검사 묶음 설계도 유용 |

### 7.2 다시 설계할 것
| 대상 | 이유 |
|---|---|
| 정보구조·사용자 흐름 | 소리 → 힌트(입모양) → 소리만 순서, 장애 정도별 분기가 첫 화면에서부터 필요. 기존 트랙 잠금 구조(독화 선행)는 부적합 |
| 사용자 분류 모델 | 청력 수준·착용 기기(보청기/인공와우)·발병 시기·소리 기억 유무 입력 + 간이 소리 테스트(Ling·AX)로 분류. 분류가 기능 활성(입모양 제공량, 소리 난이도 상한, 소음 단계 개방)을 바꾸게 설계 |
| 난이도 입력 | 현행은 정답률 위주. 장애 정도·스피치 바나나 영역별 오류를 반영해 소리 단계 자동 조절 |
| 아바타·입모양 표현층 | 기계 판독 16% 미달, 파이프 복잡(보정 맵, V1/V15/V3, 리그 맵). 보조자료 위상으로 단순화하고 실제 화자 영상 병행 검토 |
| 발화 채점 서비스 | GPU급 모델 1.2GB·적재 22초·대기열 이슈. 새 목표 사용자(소리 구별)에서 우선순위 낮음. 필요하면 스트리밍 학생 모델(104.6MB)로 분리 서비스 |
| 백엔드 구조 | `main.py` 단일 파일을 모듈 라우터로 분리, 도메인별 스키마·마이그레이션 정리, 촉각 테이블 등 잔재 제거 |
| 프론트 | 화면 41개를 핵심 흐름(오늘 할 일 → 훈련 → 기록)으로 압축, 한 화면 한 과제, 이해하기 쉬운 문구(쉬운 한국어 규칙은 재사용) |
| 치료사·숙제 연계 | 교사 화면 최소 범위(숙제 배정·기록 보기·내보내기) 재검토. 기존엔 '만들지 않음' 결정이라 근거 재확인 필요 |
| 콘텐츠 검수 | 언어치료사·복지관 검수 도입(자문 권고). 소리 구별 문항은 스피치 바나나 기반 재선정 |
| 임상 표현 | 의료기기 오해 방지 문구(치료·개선 금지)는 유지하되 법적 검토 필요 |

### 7.3 버릴 것
| 대상 | 이유 |
|---|---|
| 수어 일체(`sign_service`, `Sign.jsx`, KSL 사전 CSV, 지문자 이미지) | 사용자 결정·자문(수어 빼라), 지문자는 CC BY-SA 상속 조건 |
| 촉각/타도마 잔재(DB 테이블, `hardware/`) | 이미 삭제 결정 |
| 연구용 실험 코드·사전등록 문서 덩어리(ROI distill, V8, BS-lips, 아바타 v3, 포먼트 정규화, 대치 잡기, 선행 동시조음 E/E2, 화자 변이 V15·V3, 지각 대조 학습 등) | 기준 미달 또는 앱에 안 쓰임. 결과 요지만 보존(근거 가치) |
| 웹캠 독화 확인·입술 ROI 모델 | 새 핵심(소리 구별)과 거리가 멀고 538 학습 데이터 약관 불확실, 모델 적재 부담. 후속 단계 후보로만 |
| 게임화 과잉(XP·연속 일수·배지·일일 보상 자동 수령), 자유 발화, 다자 대화, LLM 대화 시나리오 | 기능 과다 지적. 대화·시나리오는 핵심 완성 후 별도 검토 |
| 병합 이력이 얽힌 `features/`·`layouts/` 미연결 파일 | 호출 없음 |
| `PROJECT_SUMMARY.md`류 초기 문서, `out/`·`data_out/`·`LIPLAB_고도화계획서.pdf` | 오래됨, 필요 부분만 이 문서로 흡수 |

### 7.4 이식 때 주의
- 모델 체크포인트·AI Hub 원자료는 저장소에 없다. 가져오려면 허깅페이스 비공개 저장소와 약관을 먼저 확인.
- Supertonic 가중치 비배포·'기계 생성' 표기를 새 UI에도 넣을 것.
- Character Creator 두상(GLB)과 지문자·KSL 데이터의 라이선스는 새로 확인 없이 재사용하지 말 것.
- 문서 숫자는 대개 '사전 기준 통과'이므로 새 앱에서 그대로 주장하지 말고, 당사자 대상 측정 뒤에만 효과 주장.

---

## 8. 참고 경로 모음
`D:\work\liplab-old` 하위: `CLAUDE.md`, `STATUS.md`, `docs/ia-redesign-2026-11-02.md`, `docs/curriculum-roadmap.md`, `docs/auditory-training-design.md`, `docs/listen-advance-plan-2026-10.md`, `docs/assessment-design.md`, `docs/mastery-ewma.md`, `docs/eval-metrics.md`, `docs/api-security-inventory.md`, `docs/ddos-firewall.md`, `docs/sound-condition.md`, `docs/TODO.md`, `docs/pilot/claim-ledger.md`.
통합 보고서 본문(파이썬 문자열): `D:\work\liplab-session\report_src_C\content_n.py`(본문), `more.py`, `snippets.json`(코드 발췌). `content_w.py`는 위 본문에 그림·표·참고문헌을 덧붙이는 조립 스크립트다.

미확인 항목: 실제 Fly 배포 상태와 Cloudflare 적용 여부, 538·608 모델 가중치 재배포 가능성, Character Creator 에셋 라이선스, `release/korean-speechreading-resources-1.3.0/` 내용, 이용 기록·DB 실제 이용 데이터 유무.
