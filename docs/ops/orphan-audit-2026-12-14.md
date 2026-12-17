# 고아 코드 점검 (2026-12-14, 브랜치 product-orphan)

방법: git 추적 파일 전체에서 파일 이름 문자열 참조(import·동적 import·설정·빌드 스크립트·시험·서비스워커 목록 포함)를 따라 시작점(index.html, 설정, 도구)에서 닿는지 계산했고, JS 내보내기는 다른 파일 어디에서도 안 쓰이는지 세었다. 기록 쓰는 화면(learn-store·t1-today·t4-records·p7-review·r1-sound-map·nd-today.css·s*·au-*·보고서)은 다른 탭 작업 중이라 건드리지 않았다.

## 1차로 지운 것 (확신 높음)
| 파일 | 이유 | 크기 |
|---|---|---|
| apps/app/web/screens/dc2-three/ (7개) | screens/lib/three 와 바이트까지 같은 사본, 어디서도 참조 없음 | 2.4 MB |
| apps/app/web/listen-clips.js | 이름 참조 0, 소리 목록 자료였으나 쓰는 곳 없음 | 103 KB |
| apps/app/web/screens/dc2-illust.js | 이름 참조 0 (CSS 클래스만 남음) | 20 KB |
| apps/app/web/wire.css | 이름 참조 0 | 2 KB |
| apps/app/web/assets/icons/ (132 svg) | 실행 중 안 불러옴(icons.js 에 경로 내장). 빌드가 dist 로 복사만 하던 것 → vite.config 복사 목록에서도 뺌 | 약 130 KB |
| apps/app/web/_auth·_cls·_exh·_gen·_hear·_howto·_ipad·_mo·_perf·_qa·_rv4·_tab·_tools·_vis4·_vis4b·_wire (233개) | 옛 시험·측정 결과·일회용 스크립트. 저장소 안 어디서도 참조 없음, 빌드에 안 들어감 | 약 1.7 MB |

## 2차 후보 (이번에 안 지움)
- 로그인 쪽 au-surf.js (24 KB, 이름 참조 0; au-auth.css 의 .au-surf-* 도 같이) — 로그인 탭 작업 중.
- 다른 파일에서 안 쓰이는 내보내기(함수·상수). 안쪽에서도 안 쓰이는 것(확신 높음): learn-store.js conditionGroups·effortWeeks·getChecks·getVoice·learnSummary·pendingUploads, learner.js reviewOrder·setLearnerEnabled, motion.js staggerIn, nd.js nGauge·nPlayLine·shapesReady, reminder.js testReminder, dc1-extra.js(PREF_*·bindChoices·choiceList·guideList·useCss), dc2-extra.js(EFFORT_FEEDBACK·LIPREAD_QUESTIONS·LIP_QUICK_SAY·SITUATION_PLACES·SPEAK_QUESTIONS·UNIT_DETAILS·ensureDc2Styles·startPracticeWithLoading), dc3-extra.js(LIP_GROUPS·SHOW_SEQ·fillIllust·fitText·illustSlot), nd-hidden-art.js(HIDDEN_ART·HIDDEN_START), nd-talk-parts.js nkLineWave, p9-data.js(P9_EXAMPLES·P9_LENGTHS·P9_ROLES·ensureP9CSS·getModeMeta·isGenerated·loadSituationIntoState·removeSavedSituation·saveDialogueToCards·toInitialHint·toggleHardWord), play-gm1-data.js RANK_WEEK_TITLE, play-gm1-shared.js(HALL_OF_FAME·bindSaveCardButtons·ensureGm1CSS·getLastWeekLeague·getRankBestScore·getRankJoined·getThisWeekLeague·renderGameResult·renderRankNeighborsBlock·setRankJoined·speakKorean), play-gm2-common.js(bindResultScreen·celebrateHit·ensureGm2Css·gentleRetry·preloadKo·renderLipGuideHtml·renderResultScreen·updateLipGuide), practice-extra.js(EFFORT_LEVELS·LIP_QUICK_PHRASES·ensurePracticeCSS·startWithWaterLoading), support-client.js(CATEGORY_LABEL·STATUS_LABEL·clearLastCreated). 확신: 중간(파일이 큰 묶음이라 한꺼번에 줄일 때 화면 시험 필요).
- 안쪽에서만 쓰여 `export` 만 빼면 되는 것: motion2.js·theme.js·nd.js 의 여러 함수(내보내기 211개 중 약 90개).
- 안 쓰이는 CSS 클래스는 이번 점검에 넣지 못함(자동 판정이 동적 클래스 이름 때문에 믿을 수 없어 화면별 확인이 필요).
- apps/api·apps/scorer·_tools·docs 의 고아는 이번에 파일 단위로 따지지 못함(2차).
- 개발 서버(vite dev)에서 /onboarding/welcome 이 JSON 모듈 MIME 오류를 내는 것은 이번 삭제와 무관한 기존 현상(빌드·실제 서버는 정상).

## 전후 숫자 (apps/app)
| | 전 | 후 |
|---|---|---|
| git 추적 파일 | 655 | 289 (-366) |
| 추적 파일 크기 | 19.43 MB | 15.26 MB (-4.17 MB) |
| 빌드 dist 파일 수 | 407 | 273 |
| 빌드 dist 크기 | 9,934,784 B | 9,878,808 B (-55 KB) |

확인: 빌드 성공, test:native·test:learner 통과, 57개 경로 × 390·1440 넘침 0·JS 오류 0(개발 서버 JSON 모듈 기존 현상 제외). API·채점기 시험은 이번 삭제가 파이썬 쪽을 건드리지 않아 돌려 확인하지 못함(환경 문제로 출력 없음).
