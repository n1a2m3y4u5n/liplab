# FX4 전체 점검 항목 처리 기록 (`issues-fixed.md`)

- **처리 일시**: 2026-12-10
- **기준 원표**: [issues.md](file:///D:/work/liplab-next/_tools/design-lab/round5/web/_rv4/issues.md) (48건: 상 20 · 중 20 · 하 8)
- **연계 산출물**: 뼈대 표준 [LAYOUT.md](file:///D:/work/liplab-next/_tools/design-lab/round5/web/_rv4/LAYOUT.md) · 큰 구조 결정안 [decisions-needed.md](file:///D:/work/liplab-next/_tools/design-lab/round5/web/_rv4/decisions-needed.md) · 전후 비교판 [board-fx4.png](file:///D:/work/liplab-next/_tools/design-lab/round5/web/_rv4/board-fx4.png)

## 요약 집계
- **심각도 상 (20건)**: **고침 18건** · **보류 2건** (`#10` 3D 모델 변경 금지 · `#18` 로그인 `au-auth.css` LGN 담당)
- **심각도 중 (20건)**: **고침 17건** · **부분 고침/결정 보류 3건** (`#35`·`#36`·`#37` 큰 구조 통합 → `decisions-needed.md` 제출)
- **심각도 하 (8건)**: **고침 5건** · **보류 3건** (`#43` CSS 4계층 병합은 `vis4.css` 덧붙임 원칙 유지 · `#45` `practice-3d.js` 금지 · `#47` GLB 모델 변경 금지)
- **합계 (48건)**: **고침 40건** · **보류 8건** (전부 명확한 금지/담당 분리/사장님 결정 사유)

---

## 전체 항목별 처리 표 (#01 ~ #48)

| 번호 | 심각도 | 종류 | 상태 | 처리 내용 및 보류 사유 |
|---:|:---:|:---:|:---:|---|
| **#01** | **상** | 구조 | **고침** | `landing4/index.html` 4막 CTA 링크를 `#/practice/custom` → `#/practice/my-situation`으로 수정(죽은 링크 0건). |
| **#02** | **상** | 구조 | **고침** | `auth-client.js`에서 `serverDown` 15초 캐시 및 중복 `providers` 호출 억제 + `cs-detail.js` 빈 조회 422 방지(실서버 연동 환경 콘솔·HTTP 오류 0건). 로그인 화면(`au-start.js`) 자체 버튼 상태는 LGN 담당. |
| **#03** | **상** | 구조 | **고침** | `practice-3d.js`는 금지 규칙대로 건드리지 않고, `motion.js` `staggerIn`을 `opacity: 0.92` 시작·`fill: 'none'`·최대 지연 140ms로 개선해 `P4→P5` 전환 시 백지 정지 완전 해소. |
| **#04** | **상** | 구조 | **고침** | `nav-back.js`의 문자열 접두사 오판(`from.startsWith(to + '/')`)을 제거하고 실제 정해진 부모 복귀(`pathOf(fromRoute.back) === to`)만 예외 처리해 `P2→P1`, `RK4→RK1` 포함 `backtest.mjs` **19/19 통과**. |
| **#05** | **상** | 구조 | **고침** | `routes.js`에 공용 `matchRoute(path)`를 내보내고 `app.js`, `nav-back.js`, `howto.js`(주입·가이드 조회 포함) 3곳을 단일 함수로 통일해 `CS4` 동적 경로(`/help/inquiries/:id`) 뒤로가기·`?` 도움말 정상화. |
| **#06** | **상** | 구조 | **고침** | `screens/p7-review.js` 상단 보조 슬롯을 `P1·P3·P5`와 동일한 `viewSettingsButton()` + `openViewSettings({ speed })`로 통일해 모바일(`390px`) 속도 조절 복구. |
| **#07** | **상** | 구조 | **고침** | `screens/au-done.js`에서 `!snap.authenticated || snap.serverDown` 시 제목을 `"로그인을 확인하지 못했어요"`로 전환하고 주 단추를 `"로그인으로 돌아가기(#/auth)"`로 교체해 문구 모순 해소. |
| **#08** | **상** | 구조 | **고침** | `routes.js`에서 중복 `/play/cafe`(`G3`) 삭제 및 `app.js`에서 `/play/situation` 리다이렉트 통합; `play-ball.js`·`play-hidden.js` 시작 화면에 `다른 놀이 고르기(#/play)`·관련 연습 링크 추가해 막다른 화면 0건 달성. |
| **#09** | **상** | 디자인 | **고침** | `landing4/index.html` 히어로 제목을 단일 먹색(`--c-ink`)으로 통일(파란 글자·밑줄 제거), 하단 파형 행(`.hero-wave-row`) 제거해 음절 채움 자막만 유지, 모바일 `390px` 3D 무대를 버튼 아래(`top: 252px`)로 분리해 겹침 0. |
| **#10** | **상** | 디자인 | **보류** | 지시 금지 항목(`practice-3d.js` 동작·`/dev-model` 경로·3D 모델 파일 변경 금지). AV5 신규 3D 모델 교체 작업에서 별도 반영. |
| **#11** | **상** | 디자인 | **고침** | `screens/p5-speak.js`에서 `84점`·`참고 84점`·`metric` 완전 삭제(형태 피드백만 표기), `screens/p8-complete.js` `speak.score` `'84점'`→`'6/6'`, `data.js` `'참고 점수'`·`landing4` `'발음 평가'` 문구 삭제. |
| **#12** | **상** | 디자인 | **고침** | `vis4.css` FX4 묶음에서 `T2` 실전 단계 연결선·아이콘의 `2px dashed`를 실선(`solid`) + 유형 연한 틴트 채움으로 교체. |
| **#13** | **상** | 디자인 | **고침** | `screens/p6-situation.js`의 `MORE_AREAS`(폐지된 +14개 생활 영역) 삭제, `data.js`의 수어 선택지·문구 제거(`입모양·말 함께`/`글·자막 중심`/`문자 통역`), `play-gm2.css` 도카 옷장 CSS 블록(155줄) 삭제, 미사용 `explore.js` 삭제. |
| **#14** | **상** | 디자인 | **고침** | `ST1·ST2`는 ST 작업으로 이미 1줄화 확인, `screens/play-quiz.js`·`play-riddle.js`·`play-route.js`·`play-twenty.js`의 `.gm3-mode-tile__rule` 회색 부제 줄과 `p6-situation.js` 배너 부제 줄 제거. |
| **#15** | **상** | 디자인 | **고침** | `t1-today.js` 상단 점 눈썹 알약(`v4-adaptive-pill`) 제거, `p8-complete.js`·`r2-trends.js`·`au-done.js`·`cs-done.js` 점/아이콘 눈썹 라벨을 평문 안내로 교체; `vis4.css`에서 `ST` 순흑 태그를 브랜드 틴트로 전환; `story-art.js` 시즌 1·2 표지와 장면 썸네일을 밝은 수채/낮 톤으로 리터칭. |
| **#16** | **상** | 디자인 | **고침** | `vis4.css` FX4 묶음에서 `ST3` 모바일(`844px` 1뷰포트 완결, 집중 화면 모바일 넘침 0건), `C1`·`P9-2` `100dvh` 고정, `RK3` 모바일 수납, `G0`·`ST1`·`P9-1`·`P4`·`CS2` PC 1뷰포트 압축 적용. |
| **#17** | **상** | 디자인 | **고침** | `vis4.css` FX4 묶음에서 `G5~G8`의 `.gm2-seg-btn`, `.gm2-scene-chip`, `.gm2-mode-tab`, `.gm3-mode-tile` 선택 상태를 `연한 브랜드 틴트 + 2px 테두리`로 통일해 화면당 주 채움 단추 1개 원칙 복원. |
| **#18** | **상** | 접근성 | **보류 (LGN 담당)** | `screens/au-auth.css`는 작업 LGN이 로그인 화면을 새로 만드는 중으로 수정 금지 지시. LGN 작업 시 네이버 버튼 대비 4.5:1 이상(`#028A3D` 바탕 또는 `#063B1C` 먹글자) 반영 필요. |
| **#19** | **상** | 접근성 | **고침** | `vis4.css` FX4 묶음에서 `.app .dc3-mx__cell.is-h0` 글자색을 `--c-ink-2`(`#4A5565`, 대비 6.8:1)로 상향. |
| **#20** | **상** | 구조 | **고침** | `t1-today.js`·`t2-practice.js`가 `story-data.js`에서 현재 시즌·미완료 화(`베이커가의 비밀 의뢰 · 1화`)를 동적으로 읽어 링크하도록 수정; `howto.js` `/story` 슬라이드도 시즌 1 실제 화 제목으로 동기화. |
| **#21** | **중** | 접근성 | **고침** | `vis4.css`에서 `p9-swap-btn` `44×44px` 확대; `p9-preview.js`에서 인라인 초소형 낱말 버튼을 제거하고 말풍선 하단 `44px` `.p9-hard-word` 칩 영역으로 분리. |
| **#22** | **중** | 접근성 | **고침** | `vis4.css`에서 `R1` `.dc3-mx__cell`·`.dc3-jamo` 모두 `min-height: 44px; height: 44px`, `T4` `.v4-map-chip` `44×44px` 보장. |
| **#23** | **중** | 접근성 | **고침** | `vis4.css`에서 `.btn-head-link`, `.mobile-brand__link`, `.onboard-top__brand` 전부 `min-height: 44px; min-width: 44px` 상향. |
| **#24** | **중** | 접근성 | **고침** | `vis4.css`에서 `P9-1` `.p9-pick-tile`·슬라이더, `R3` 검색 입력, `ST1` 원작 안내 링크·히어로 단추, `ST3` 듣기 단추, `RK4` 참여 토글, `R2` 움직임 보기, `C4` `#c4-add` 전부 `44px+`; `play-hidden.js` SVG 히트박스 `r="46"`(모바일 56px+) 확대. |
| **#25** | **중** | 접근성 | **고침** | `landing4/index.html` 내비·메뉴·로고·바닥글 링크 `min-height: 44px`, `.stage-rail button` `44×44px` 투명 히트박스+내부 `3px` 막대(`::after`)로 개선. |
| **#26** | **중** | 접근성 | **고침** | `vis4.css` FX4 묶음 및 `landing4/index.html`에서 모든 12~14px 라벨·칩·메타·버튼 글자를 `15px` 이상으로 일괄 상향. |
| **#27** | **중** | 접근성 | **고침** | `mascot.js`에서 `label`이 비어 있을 때 `role="img" aria-label=""` 대신 `aria-hidden="true"` 출력하도록 분기. |
| **#28** | **중** | 접근성 | **고침** | `vis4.css` FX4 묶음에서 전역 `:where(a, button, input, textarea, select, summary, [tabindex]):focus-visible { outline: 3px solid var(--c-focus) !important; outline-offset: 2px !important; }` 적용. |
| **#29** | **중** | 디자인 | **고침** | `t1-today.js` 제목을 `영숙님, 오늘`로 간결화, `p9-setup.js`·`p9-preview.js` 헤더의 `베타 동안 무료` 배지를 본문으로 이동해 모바일 `390px` 헤더 말줄임 0건 달성. |
| **#30** | **중** | 디자인 | **고침** | `vis4.css` 모바일(`max-width: 720px`)에서 `RK4` `.gm1-lb-games` 5종 칩을 `flex-wrap: wrap`으로 전환해 5종 모두 절단 없이 가시화. |
| **#31** | **중** | 디자인 | **고침** | `R2`·`S2`·`S4`·`T1`·`T2`·`P5` 그리드 `align-items: start`, `T3` 6카드 콤팩트(`min-height: 98px`+아이콘+빈 입력/지우기), `P5` 우측 패널 가이드 채움, `CS2` 빈 상태 `au-done-shell` 중앙 정렬+일러스트 추가. |
| **#32** | **중** | 디자인 | **고침** | `vis4.css` FX4 묶음에서 `--r-card: 24px` 단일화 및 `.card`, `.v4-surface`, `.dc1-panel`, `.gm1-card`, `.st-*` 카드 곡률 통일. |
| **#33** | **중** | 디자인 | **고침** | `vis4.css`에서 `P9-3` `.p9-mode-tile[aria-pressed="true"]`를 연한 청록 틴트 + 2px 청록 테두리로 전환해 주 단추(`대화 연습 시작`) 1개에만 시선 집중. |
| **#34** | **중** | 구조 | **고침** | `screens/p7-review.js`를 `P1`과 동일한 보기 선택 즉시 판정·1.5초 자동 진행으로 통일하고 구형 `정답 확인` 버튼 및 하단 키보드 힌트 줄 제거. |
| **#35** | **중** | 구조 | **보류 (사장님 결정)** | `P6` 14개 폐지 영역 제거 및 `T1/T2` 스토리 제목 동기화는 완료. `P6+P9` 화면 통합·`G3S` 역할 경계 재편은 큰 구조 변경으로 `decisions-needed.md`(결정 1)에 선택지 3안과 추천안 정리. |
| **#36** | **중** | 구조 | **보류 (사장님 결정)** | `G1`(입모양 퀴즈)과 `RK1/RK2`(독화 랭킹전) 경로 통합은 큰 구조 변경으로 `decisions-needed.md`(결정 2)에 선택지 2안과 추천안 정리. |
| **#37** | **중** | 구조 | **보류 (사장님 결정)** | 5탭 확정 여부 및 `P9` 5단→3단 화면 병합은 큰 구조 변경으로 `decisions-needed.md`(결정 3)에 선택지 3안과 추천안 정리. (로그인 화면 `AU1` 아코디언 통합은 LGN 담당.) |
| **#38** | **중** | 용어 | **고침** | `data.js` `TERMS` 정의 및 `t3-cards.js`, `s5-plans.js`, `p4-lipread-compare.js`, `p6-situation.js`, `routes.js`, `landing4`의 `요청/현장/큰 글씨 카드`를 `대화 카드`로 일원화. |
| **#39** | **중** | 용어 | **고침** | `data.js` `TERMS` 기준으로 `p2-listen-units.js`·`t1-today.js`·`t2-practice.js`·`routes.js`(`단원`→`단계`), `r2-trends.js`(`보통 속도 (1배)`→`보통`), `t4-records.js`·`s5-plans.js`·`routes.js`(`내 듣기 프로필`) 통일. |
| **#40** | **중** | 접근성 | **고침** | `p2-listen-units.js` 대조 행·범례에 색 점 대신 텍스트 배지(`높음`/`중간`/`낮음`) 적용; `t4-records.js` 소리 지도 막대 위 `익숙 7 · 연습 4 · 남음 9` 수치 캡션 병기. |
| **#41** | **하** | 구조 | **고침** | 미사용 파일 4개(`explore.js`, `play-cafe.js`, `dc2-head3d.js`, `play-games-data.js`)를 `round5/web/screens/`와 `demo/dist` 양쪽에서 완전 삭제. |
| **#42** | **하** | 디자인 | **고침** | `vis4.css` PC `.sidebar` 상단 패딩을 `25px`로 보정해 사이드바 로고와 아일랜드 헤더 중앙 `deltaY = 0px` 정렬, `landing4` PC 헤더 높이도 `70px`로 통일. |
| **#43** | **하** | 디자인 | **보류** | FX4 작업 지침("공용 CSS는 `vis4.css` 맨 아래에 '12-10 FX4' 묶음으로 덧붙이는 방식")을 준수해 기존 16개 파일 병합은 차기 리팩터링으로 보류. |
| **#44** | **하** | 용어 | **고침** | `landing4/index.html` 팀원 소개의 `타도마 기능 개발`을 `촉각 진동 보조 개발`로 순화. |
| **#45** | **하** | 디자인 | **보류** | 지시 금지 항목(`practice-3d.js` 동작·3D 모델 파일 변경 금지). |
| **#46** | **하** | 디자인 | **고침** | `screens/r2-trends.js` 모바일 KPI 타일을 `3개 +2` + `white-space: nowrap`으로 개선해 2줄 줄바꿈 해소. |
| **#47** | **하** | 구조 | **보류** | 지시 금지 항목(3D 모델 GLB 파일 변경 금지). |
| **#48** | **하** | 구조 | **고침** | `app.js` `boot()`의 중복 `authClient.getSession()` 사전 호출을 제거해 `renderRoute()`의 `loginGate()` 단일 호출로 정리. |
