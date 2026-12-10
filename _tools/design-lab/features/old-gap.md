# 예전 립랩(`liplab-old`) vs 새 립랩(`liplab-next`) 기능 비교 및 격차 분석

- **작성일:** 2026-12-09
- **비교 대상:** `D:\work\liplab-old` (41개 페이지, 125개 API 데코레이터, `docs/00-discovery/old-app-inventory.md`) vs `D:\work\liplab-next` (`apps/web/src/screens/`, `apps/api/src/`, `_tools/design-lab/round3/plan/ia.md`)
- **가치 근거:** `D:\work\liplab-next\docs\00-discovery\research-lived-experience.md`
- **총 예전 기능 수:** 42개 (있음 11개 · 일부 13개 · 없음 18개)

---

## 살릴 것 상위 10

| 순위 | 예전 기능 | 판정 | 추천 | 들어갈 자리 (`ia.md`) | 크기 | 핵심 까닭 (당사자 가치 · `lived-experience.md` 근거) |
|---|---|---|---|---|---|---|
| 1 | **상황별 문장 생성 & AI 자유 대화 (`ScenarioHub`, `Practice`, `Conversation`, `MultiConversation`)** | 일부 | 다르게 살림 | `P6 상황 대화` (`practice/situations/:pack`) | 중 | 회의·병원·식당 등 실제 소통 장벽(§2.1) 대비에 고정 팩만으로는 금방 바닥나므로, 비용 한도 내 변형 문장·되묻기 생성을 덧붙임 |
| 2 | **최소대립쌍 A/B 두 아바타 나란히 비교 (`WordStage` + `MouthCompare`)** | 일부 | 살림 | `P4 독화 비교` (`practice/lips/:lesson/shapes`) | 소 | `LipShapes`가 이미 존재하므로 오답 직후 정답·오답 3D 입모양을 나란히 즉시 재생해 변별 학습 강화(§3.3) |
| 3 | **틀린 낱말 첫소리만 남기는 2차 힌트 (`sentence_feedback.py`)** | 없음 | 살림 | `P1 듣기 문제` / `P3 독화 문제` (`Session.tsx`, `LipsPractice.tsx`) | 소 | 바로 정답을 주지 않고 음절 초성 단서로 다시 생각하게 해 좌절감 감소 및 자기효능감 유지(§4.2·§6.2) |
| 4 | **어려웠던 말 북마크(저장) & 모아 풀기 (`Bookmarks.jsx`)** | 없음 | 살림 | `T4 기록` / `P7 복습` (`practice/review`) | 소 | 병원·직장에서 자주 부딪히는 낱말을 직접 모아 두고 반복 연습·복습할 수 있어 실생활 전이 높음(§2.1·§5) |
| 5 | **문맥 추론(빈칸 채우기) 훈련 (`Closure.jsx`)** | 없음 | 살림 | `P6 상황 대화` / `T2 연습 > 독화` | 소 | 소음·마스크로 일부 음절을 놓쳤을 때 문맥으로 빈칸을 추론하는 실전 전략 훈련(§2.1·§3.3) |
| 6 | **약점 입모양 자동 감속 & 속도 사다리 (`useSlowWeak`, `speed_ladder.py`)** | 일부 | 살림 | `P3 독화 문제` / `P1 듣기 문제` (`Session.tsx`) | 소 | 0.75배속 수동 토글 외에 취약 자모·연속 정답에 따른 자동 속도 조절로 인공와우·고령자의 청취 피로 완화(§1.3·§6.2) |
| 7 | **블루투스 지연 보정 & 소리 동기화 (`soundSync.js`)** | 일부 | 살림 | `H1/S2 보기·접근성 설정` (`me/Settings.tsx`) | 소 | 보청기·인공와우 블루투스 직결 시 오디오 지연으로 입모양과 소리가 어긋나는 문제 해결(§1.3·`Settings.tsx` 연동) |
| 8 | **인공와우 모의(보코더) 및 전화·잔향 환경 연습 (`listenTransforms.js`, `ListenPractice`)** | 일부 | 다르게 살림 | `P2 듣기 단원 상세` (`practice/listen/:unit`) | 중 | `rooms.ts`에 잔향(RT60) 기반이 있으므로 전화 대역·잔향 조건 선택을 단원 연습 UI에 노출해 실생활 난청 환경 대비(§2.1) |
| 9 | **배치 적응형 검사 & 지연 유지 검사 (`Placement.jsx`, `retention.py`)** | 일부 | 다르게 살림 | `O4 소리 체크` / `T4 기록` (`onboarding/Check`, `records/Trends`) | 중 | 4주 재체크(`S1`)에 간단한 전이·유지 확인을 붙여 "점수는 올랐는데 체감이 없다"는 괴리 점검(§3.1) |
| 10 | **인앱 피드백 제출 (`Feedback.jsx`)** | 없음 | 살림 | `H1 설정` (`me/MeHome.tsx`) | 소 | 당사자 사용성 검증이 아직 없는 상태에서(§6.6) 고령·난청 사용자가 불편을 즉시 신고할 창구 확보 |

---

## 전체 예전 기능 비교표 (42개)

### 1. 온보딩 · 배치 · 계정 (6개)

| # | 예전 기능 | 예전 파일/화면 | 새 앱 판정 | 새 앱 근거 파일/화면 |
|---|---|---|---|---|
| 1 | 랜딩 페이지 & 서비스 소개 | `Landing.jsx` (`/`, `/about`) | **없음** | `onboarding/Welcome.tsx` (앱 첫 실행 환영 화면만 존재, 별도 마케팅 랜딩 없음) |
| 2 | 회원가입·로그인·비밀번호 변경 | `Login.jsx`, `auth.py`, `/api/auth/*` | **있음** | `me/Account.tsx` (`/me/account`), `apps/api/src/liplab_api/modules/auth/` |
| 3 | 데모 자동 입장('둘러보기') | `App.jsx` (`AuthGate`), `POST /api/auth/demo` | **다름(있음)** | 로그인 없이 로컬 우선 시작 후 가입(`onboarding/Welcome.tsx` → `me/Account.tsx`) |
| 4 | 약관·개인정보 처리방침 쉬운 풀이 | `Legal.jsx` (`/terms`, `/privacy`) | **일부** | `me/Privacy.tsx` (`/me/privacy`, 개인정보 동의·철회·내보내기 중심) |
| 5 | 트랙 선택 온보딩 | `Onboarding.jsx`, `POST /api/curriculum/track` | **있음** | `onboarding/Onboarding.tsx` (`/onboarding/:step`, 기기·청력·목표·시간 입력) |
| 6 | 독화·듣기 적응형 배치검사 | `Placement.jsx`, `assessment.py`, `listen_placement.py` | **일부** | `onboarding/Check.tsx` (`/check/:stage`: Calibrate/Detect/Discriminate/Words/Din) |

### 2. 학습 종류 — 독화 트랙 (8개)

| # | 예전 기능 | 예전 파일/화면 | 새 앱 판정 | 새 앱 근거 파일/화면 |
|---|---|---|---|---|
| 7 | 1단계 입모양 인지(10그룹 퀴즈) | `VisemeLiteracy.jsx` (`/learn/viseme`) | **있음** | `practice/Lips.tsx`, `practice/LipsPractice.tsx` (`/practice/lips/:lesson`) |
| 8 | 2단계 음절·단어 최소대립쌍 & A/B 입모양 비교 | `WordStage.jsx`, `MouthCompare.jsx` | **일부** | `practice/Lips.tsx` (`LipShapes` 나란히 보기 지원, 오답 직후 자동 A/B 비교는 없음) |
| 9 | 3단계 상황별 문장 독화(LLM 생성) | `Practice.jsx`, `ScenarioHub.jsx` | **일부** | `practice/Situations.tsx` (`/practice/situations/:pack`, 고정 큐레이션 팩만 제공) |
| 10 | 4단계 AI 자유 대화 & 다자 대화 | `Conversation.jsx`, `MultiConversation.jsx` | **없음** | `Situations.tsx`에 고정 대화·되묻기만 있고 AI 턴 생성·다자 대화 없음 |
| 11 | 문맥 추론(빈칸 3지선다) | `Closure.jsx` (`/learn/closure`) | **없음** | `apps/web/src/screens/` 내 해당 화면 없음 |
| 12 | 무의미 낱말(Nonsense) 짝 맞추기 | `NonsensePairing.jsx` (`/learn/nonsense`) | **없음** | `apps/web/src/screens/` 내 해당 화면 없음 |
| 13 | 엔드리스 연습(무한 반복 모드) | `EndlessPractice.jsx` (`/learn/endless`) | **없음** | `apps/web/src/screens/` 내 해당 화면 없음 |
| 14 | 3D 입모양 + 웹캠 독화 검증(ONNX `kr_d_lipread.onnx`) | `LipSyncPlayer3D.jsx`, `WebcamMouthCheck.jsx` | **일부** | `avatar3d/`(3D 얼굴), `practice/Mirror.tsx`(웹캠 입모양 거울은 있으나 ONNX 단어 채점 없음) |

### 3. 학습 종류 — 발화 · 소리 듣기 · 수어 (9개)

| # | 예전 기능 | 예전 파일/화면 | 새 앱 판정 | 새 앱 근거 파일/화면 |
|---|---|---|---|---|
| 15 | 발화 6단계 훈련 (발성·운율·모음·자음·단어·문장) | `SpeakingPractice.jsx`, `dgop*.py` | **있음** | `practice/Speak.tsx` (`S1~S5`: 크기·높낮이·박자·모음 지도·문장), `modules/speaking/` |
| 16 | 내 문장 입모양·성도 옆모습 보기(`FreeSpeak`) | `FreeSpeak.jsx` (`/pronounce`), `VocalTract.jsx` | **일부** | `practice/LipsSay.tsx` (`/practice/lips/say` 3D 입모양만 있음, 성도 VTL 옆모습 없음) |
| 17 | 소리 듣기 6단계 (Ling6·AX·낱말·문장·소음·대화) | `ListeningPractice.jsx`, `listen_curriculum.py` | **있음** | `practice/units/UnitHome.tsx`, `UnitPractice.tsx` (`L0~L7`), `Session.tsx` |
| 18 | 오늘의 듣기 15분 & 듣기 자유 연습 5종 | `ListenToday.jsx`, `ListenPractice.jsx` | **일부** | `today/Today.tsx`(오늘 1과제), `practice/PracticeHome.tsx` |
| 19 | 소리 교실 (자모·소리 원리 참고실) | `ListenClassroom.jsx` (`/listen/classroom`) | **일부** | `records/RecordsMap.tsx`(20자모 소리 지도에서 바로 듣기·연습 연동) |
| 20 | 인공와우 보코더 모의 & 전화·잔향 조건 | `listenTransforms.js`, `?sim=ci` | **일부** | `listen/rooms.ts`(잔향 계산 코드는 있으나 UI 노출·CI 보코더 모의 없음) |
| 21 | 블루투스 오디오 지연 보정 & 소리 함께 다시 보기 | `soundSync.js`, `SoundReplayBar.jsx` | **일부** | `me/Settings.tsx`(블루투스 직결 토글만 있음, 지연 ms 보정 없음), `lipSound.tsx` |
| 22 | 한국수어(KSL) 사전·지문자·문장 선택 번역 | `Sign.jsx`, `SignSelectionOverlay.jsx`, `sign_service.py` | **없음** | 의도적 제외 (`old-app-inventory.md` §7.3, `ia.md` 밴드 0 카드 분기) |
| 23 | 틀린 낱말 첫소리만 남기는 2차 피드백 & 감속·속도 사다리 | `sentence_feedback.py`, `useSlowWeak.js`, `speed_ladder.py` | **일부** | `Session.tsx`(0.75x 수동 토글만 있고 첫소리 힌트·자동 속도 사다리 없음) |

### 4. 복습 · 과제 · 게임화 · 알림 (6개)

| # | 예전 기능 | 예전 파일/화면 | 새 앱 판정 | 새 앱 근거 파일/화면 |
|---|---|---|---|---|
| 24 | 간격 반복(SRS / FSRS) 복습 세션 | `Review.jsx`, `ReviewLanding.jsx`, `srs.py`, `fsrs_shadow.py` | **있음** | `practice/Review.tsx`, `modules/adaptive/engine/review.py`, `modules/review/` |
| 25 | 저장한 문장(북마크) 모아 풀기 | `Bookmarks.jsx` (`/review/saved`), `/api/bookmarks` | **없음** | `apps/web/src/screens/` 내 북마크 기능 없음 |
| 26 | 오늘의 과제 & 자동 보상 수령 | `TodayPage.jsx`, `daily_tasks.py` | **없음** | `today/Today.tsx`는 맞춤 추천 1개 집중형으로 일일 과제 목록 없음 |
| 27 | 게임화 (XP · 레벨 · 연속 일수 스트릭 · 배지 12종) | `badges.js`, `analytics.py`, `database.py` | **없음** | `records/RecordsHome.tsx`(연습 일수·시간만 표시, XP/레벨/배지 의도적 배제) |
| 28 | 말하기 전용 복습 랜딩 | `SpeakingReviewLanding.jsx` (`/review/speaking`) | **없음** | `practice/Review.tsx`가 듣기·독화 중심 |
| 29 | 알림 / 푸시 리마인더 | `liplab-old` 미구현(웹 푸시 없음) | **없음** | `liplab-next`에도 푸시 알림 미구현 |

### 5. 기록 · 분석 · 설정 · 접근성 (6개)

| # | 예전 기능 | 예전 파일/화면 | 새 앱 판정 | 새 앱 근거 파일/화면 |
|---|---|---|---|---|
| 30 | 활동 달력·요약·입모양별 점수·혼동 행렬 | `RecordsPage.jsx`, `AnalysisDetail.jsx` | **있음** | `records/RecordsHome.tsx`, `records/RecordsMap.tsx` (20자모 소리 지도·혼동 짝) |
| 31 | 학습 효과 리포트 (학습곡선·숙달 시행수) | `EvalReport.jsx` (`/analysis/eval`), `eval_metrics.py` | **일부** | `records/Trends.tsx`, `records/Report.tsx` (병원 제출용 4주 보고서로 재구성) |
| 32 | 접근성 설정 (글자 확대·고대비·모션 줄이기) | `A11ySettings.jsx` (전역 플로팅 버튼) | **있음** | `me/Settings.tsx` (`/me/settings`, 200% 확대·큰 버튼·좌우 밸런스·모션 줄이기 포함) |
| 33 | 학습자 청력·기기 프로필 & 데이터 내보내기/삭제/초기화 | `ProfilePage.jsx`, `LearnerInfoForm.jsx`, `/api/account/*` | **있음** | `me/Profile.tsx`, `me/Audiogram.tsx`, `me/Privacy.tsx`, `me/Account.tsx` |
| 34 | 순차 단계 잠금 (`StageGate`) | `App.jsx` (`StageGate`), `CurriculumPath.jsx` | **없음** | `ia.md` 결정에 따라 잠금 전면 해제(추천 표식만 제공) |
| 35 | *(참고: 새 앱에만 있는 현장/기록 도구)* | *(예전 앱에 없음)* | **신규** | `cards/`(대화 카드·마주 보고 글로·함께 카드), `records/Notes.tsx`(내 귀 노트), `me/Family.tsx`(가족 목소리), `me/Links.tsx`(숙제 연결) |

### 6. 연구 · 파일럿 · 관리자 · 수익화/운영 (7개)

| # | 예전 기능 | 예전 파일/화면 | 새 앱 판정 | 새 앱 근거 파일/화면 |
|---|---|---|---|---|
| 36 | 사용자 인앱 피드백 제출 | `Feedback.jsx` | **없음** | `apps/web/src/` 내 피드백 모달 없음 |
| 37 | 관리자 피드백·콘텐츠 검수·KMSAV 검수 | `AdminFeedback.jsx`, `ContentReview.jsx`, `KmsavReview.jsx` | **없음** | 관리자 웹 UI 없음 (`GOALS.md` §4 비포함) |
| 38 | 파일럿 5층 검사 배터리 & 무의미/AV 비교 | `PilotBattery.jsx`, `AvComparison.jsx`, `pilot_battery.py` | **일부** | `lab/ListenTest.tsx`, `lab/avatar/AvatarLab.tsx` (`import.meta.env.DEV` 개발 빌드 한정) |
| 39 | 지연 유지 검사(Retention) & 규준 벤치마크 | `retention.py`, `/api/assessment/retention*` | **없음** | `onboarding/Check.tsx` 1회성 선별만 존재 |
| 40 | 공개 자원 묶음 & 외부 채점 API | `/api/public/resources`, `/api/public/score` | **없음** | `modules/` 내 공개 채점 API 없음 |
| 41 | 수익화 장치 (요금제·권한·결제) | `liplab-old` 미구현 (전면 무료/데모) | **있음(확장)** | `me/Plan.tsx`, `modules/billing/`, `modules/entitlements/` (베타 무료 → 구독 구조) |
| 42 | LLM 일일 비용 예산·레이트리밋·업로드 시그니처 보안 | `llm_budget.py`, `ratelimit.py`, `upload_security.py` | **일부** | `liplab_api/security/` (레이트리밋·동시접속·암호화·감사로그 있으나 LLM 예산 모듈 없음) |

---

## '없음 · 일부' 기능 상세 평가 (29개 대상)

> 표의 **당사자 가치**는 `docs/00-discovery/research-lived-experience.md`를 근거로, **배치**는 `ia.md` 화면 ID를 기준으로 적었다.

| # | 기능 (판정) | 당사자 가치 (`lived-experience.md` 근거) | 새 구성 배치 (`ia.md`) | 크기 | 추천 & 까닭 |
|---|---|---|---|---|---|
| 1 | 랜딩 페이지 (없음) | 웹 유입 첫인상 제공, 앱 내 가치는 낮음(§0) | 웹 루트(외부) | 소 | **버림** — 앱 설치·온보딩 진입(`O1`)으로 충분하며 출시 시 별도 정적 페이지로 분리 |
| 4 | 약관 쉬운 풀이 (일부) | 65세+ 53.9% 고령층(§1.2)·건강정보 동의(§6.5)에 유용 | `S6 계정·내 데이터` | 소 | **살림** — 건강정보(오디오그램) 수집 전 쉬운 말 안내를 `Privacy.tsx`에 보강 |
| 6 | 적응형 배치검사 (일부) | 등록 외 경도·중등도 포함 정밀 시작점(§1.1) | `O4 소리 체크` | 중 | **다르게 살림** — 1회 24문항 대신 `Check.tsx` 5단계 + 4주 재체크(`S1`) 유지 |
| 8 | A/B 입모양 비교 (일부) | 입모양 유사 단어 변별 한계 보완(§3.3) | `P4 독화 비교` | 소 | **살림** — `LipShapes`가 이미 있어 오답 직후 2개 아바타 동시 재생만 연결 |
| 9 | 상황별 문장 LLM 생성 (일부) | 회의·병원·식당 실생활 대비(§2.1) | `P6 상황 대화` | 중 | **다르게 살림** — 고정 팩 기반에 오프라인 캐시된 LLM 변형 문장만 보충 |
| 10 | AI 자유 대화·다자 대화 (없음) | 회의·다자 소통 요구 높음(§2.1)이나 피로·비용 큼 | `P6 상황 대화` | 대 | **다르게 살림** — 자유 LLM 채팅은 버리고, 다자 화자 전환 듣기/되묻기만 후순위 검토 |
| 11 | 문맥 추론 빈칸 채우기 (없음) | 마스크·소음 환경에서 놓친 말 추론(§2.1·§3.3) | `P6 상황 대화` / `P3` | 소 | **살림** — 실전 청취 전략으로 가치가 높고 기존 `CLOSURE_ITEMS` 자산 재사용 가능 |
| 12 | 무의미 낱말 짝 맞추기 (없음) | 어휘 추측 배제 순수 음소 변별(§3.1 자음 11~86%) | `P2 듣기 단원` | 소 | **버림** — 당사자에게 지루함·순응도 저하 위험(§3.2), 연구용(`lab`)으로만 유지 |
| 13 | 엔드리스 연습 (없음) | 세션 길이 제한·청취 피로 방지 원칙(§6.2)과 충돌 | — | 소 | **버림** — 무제한 풀이는 청취 피로를 키워 짧은 5~10분 세션 원칙에 어긋남 |
| 14 | 웹캠 ONNX 독화 검증 (일부) | 카메라 거울 피드백은 유용하나 채점 낙인 위험(§4.1) | `P5 말하기` / `P4` | 대 | **버림** — 현재 `Mirror.tsx` 온디바이스 3지표 거울로 충분(538 데이터 약관 불확실) |
| 16 | 성도 옆모습 `FreeSpeak` (일부) | 조음 위치 이해 보조(§3.4), 다만 난이도 높음 | `P4 독화 비교` / `P5` | 중 | **버림** — `LipsSay.tsx` 3D 입모양 보기가 이미 있으며 성도 단면은 직관성 낮음 |
| 18 | 오늘의 듣기 15분·자유 5종 (일부) | 매일 짧은 5~10분 루틴 유지(§0·§3.2) | `T1 오늘` / `T2 연습` | 소 | **다르게 살림** — `T1 오늘` 추천 + `T2 연습` 4유형으로 이미 통합됨 |
| 19 | 소리 교실 (일부) | 자모별 음향·시각 특성 참고(§3.1) | `R1 20자모 소리 지도` | 소 | **다르게 살림** — 별도 교실 대신 `RecordsMap.tsx` 자모 타일에서 바로 듣기 제공 |
| 20 | CI 보코더·전화·잔향 (일부) | 전화·화상·카페 소음이 최우선 미충족 요구(§2.1) | `P2 듣기 단원 상세` | 중 | **다르게 살림** — 청인용 CI 모의는 빼고, 전화 대역·잔향(`rooms.ts`) 조건 선택만 UI 노출 |
| 21 | 블루투스 지연 보정 (일부) | 보청기·CI 직결 시 입모양-소리 어긋남 해소(§1.3) | `S2 보기·접근성 설정` | 소 | **살림** — `Settings.tsx`에 이미 직결 토글이 있으므로 ms 미세 보정 슬라이더 추가 |
| 22 | 한국수어(KSL) 일체 (없음) | 수어는 존중하되 구어 앱 내 어설픈 번역 지양(§2.3·§5) | `T3 카드` (외부 안내) | 대 | **버림** — 자문 및 `ia.md` 결정에 따라 제거 유지(외부 자료 링크만 고려) |
| 23 | 첫소리 힌트·자동 감속·속도 사다리 (일부) | 틀려도 낙담하지 않고 단계적 적응(§4.2·§6.2) | `P1 듣기` / `P3 독화` | 소 | **살림** — 오답 시 초성 단서 제공 + 약점 자동 감속으로 청취 피로 및 좌절 완화 |
| 25 | 북마크 저장 & 모아 풀기 (없음) | 병원·직장 필수 문장 개인화 반복(§2.1·§5) | `T4 기록` / `P7 복습` | 소 | **살림** — 사용자가 직접 저장한 낱말/문장을 `Review.tsx`에서 다시 연습 |
| 26 | 오늘의 과제·자동 보상 (없음) | 외적 보상은 순응도 근거 약함(§6.2) | `T1 오늘` | 소 | **버림** — `ia.md`의 `오늘 추천 1개` + `선생님 숙제`로 대체 완료 |
| 27 | 게임화(XP·레벨·스트릭·배지) (없음) | 연속일수 압박·점수 줄세우기 지양(§4.1·§6.2) | — | 중 | **버림** — 고령층·피로 높은 사용자에게 스트릭 강박은 역효과 |
| 28 | 말하기 전용 복습 (없음) | 발화 트랙은 선택제·참고용(§3.4) | `P5 말하기` | 소 | **버림** — 말하기는 필요 시 단원 재연습으로 충분 |
| 29 | 알림 / 푸시 리마인더 (없음) | 꾸준한 연습(adherence) 보조(§0·§3.2) | `S2 설정` | 중 | **다르게 살림** — 강제 알림 대신 사용자가 정한 시간에만 울리는 선택형 1일 1회 로컬 알림 |
| 31 | 학습 효과 리포트 (일부) | 진료 시 의사·치료사 공유 가치 큼(§5·§6.5) | `R4 병원 제출 보고서` | 소 | **다르게 살림** — `Report.tsx`가 이미 존재하므로 전이 추이 지표만 보강 |
| 34 | 순차 단계 잠금 (없음) | 사용자 자율 선택권 보장(§6.2·`ia.md`) | — | 소 | **버림** — `ia.md` 원칙상 잠금 없음 유지(추천 배지만 표시) |
| 36 | 인앱 피드백 제출 (없음) | 당사자 사용성 검증·불편 접수 필수(§6.6) | `H1 설정` | 소 | **살림** — 설정 화면 하단에 간단한 의견 보내기 창구 추가 |
| 37 | 관리자 검수 도구 (없음) | 언어치료사·복지관 콘텐츠 검수 필요(§6.6) | 별도 운영 도구 | 중 | **다르게 살림** — 앱 내 대신 정적 JSON/CSV 검수 시트 워크플로우로 처리 |
| 38 | 파일럿 5층 검사 배터리 (일부) | 출시 전 당사자 3세그먼트 검증용(§6.6) | `/lab/*` (개발용) | 중 | **다르게 살림** — 현재 `lab/` 개발 라우트 유지(출시 빌드 제외) |
| 39 | 지연 유지 검사 & 규준 (없음) | 장기 기억·실생활 전이 확인(§3.1) | `T4 기록` / `S1` | 중 | **다르게 살림** — 4주 주기 재체크(`S1`)에 이전 대비 변화 비교로 통합 |
| 40 | 공개 자원·채점 API (없음) | 당사자 직접 효용 없음 | — | 소 | **버림** — 연구 산출물 공개 시 별도 저장소로 분리 |
| 42 | LLM 일일 비용 예산 (일부) | 무료/저가 구독 지속성 확보(운영) | `apps/api/security/` | 소 | **살림** — 상황 문장 LLM 생성(1순위)을 다시 붙일 때 `llm_budget.py` 필수 이식 |

---

## 사장님 요청 확인 (예전 요청 중 미완료 · 진행 중 항목)

`D:\work\liplab-session\대화록.md`, `D:\work\liplab-old\docs\TODO.md`, `D:\work\liplab-next\.harness\GOALS.md` 대조 결과:

1. **전 화면 디자인 전면 재작업 (`GOALS.md` §6, 2026-12-09 사장님 지시)** — **진행 중/미완료**
   - 사유: *"6개월차 신입이 AI로 만든 것 같음, 근본없음"* → 근본 있는 디자인 언어로 전 화면 재작업 항목이 `GOALS.md`에 미체크(`[ ]`)로 남아 있음.
2. **실사용 배포본 3D 두상 사용 허락 및 판독 실험 (`GOALS.md` §4·§6)** — **사람 결정 대기**
   - 실시간 3D 얼굴은 구현되었으나, 메타휴먼/CC 에셋 라이선스 확인 및 사람 대상 판독 실험은 미완.
3. **언어치료사·당사자 검수 및 식약처 의료기기 질의 (`TODO.md` §1·§3, `GOALS.md` §4)** — **미완료**
   - 듣기·독화 문항의 언어치료사 검수, 일반화 낱말 사람 블라인드 청취, 출시 전 식약처 질의가 `TODO.md`에서 계속 이월됨.
4. **기계 생성 음성(Supertonic) 라이선스 고지 (`old-app-inventory.md` §3·§7.4)** — **일부 반영**
   - `ia.md` 화면 선언(`P1`)에는 고지가 들어갔으나, 실제 모든 재생 화면과 설정 라이선스 화면(`me/Licenses.tsx`) 일괄 반영 점검 필요.
5. **11/2 개편 지시(`directive-1102-ia.md`, `대화록.md` 3766행)의 '내부 UI 구조 개편'** — **새 립랩(`ia.md`)으로 대체 완료**
   - 4탭(`오늘·연습·카드·기록`) + 상단 `설정` 구조로 재편되어 반영됨.
