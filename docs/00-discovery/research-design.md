# LIPLAB 디자인 레퍼런스와 규칙 조사 (2026-12-08)

대상: 청각장애인(아동 보호자~노년 중도실청)용 한국어 학습 앱, 반응형 웹 후 iOS/Android. 출처 URL이 없는 문장은 이 조사의 제안(추측), 못 연 것은 '미확인'. 숫자는 출처가 있을 때만 썼다.

## 0. 요약
1. 스킬들의 공통 결론: **"결정하지 않은 기본값"이 AI 티다.** 보라-파랑 그라데이션, 아이콘 원 3열 카드, 가운데 정렬 남발, 균일한 큰 모서리, 이모지 아이콘.
2. 상위 사례(Duolingo, Toss, Headspace, Apple 수상작) 공통점: 한 화면 한 가지 일, 쉬운 말, 규칙 있는 캐릭터 세계, 의미 있는 곳에만 움직임.
3. 이 앱의 특수 조건: 소리 피드백을 못 쓰고, 한국어 읽기 수준 편차가 크다. **글보다 그림·움직임·진동을 짝으로** 쓴다.
4. 글꼴은 Pretendard Variable(OFL, 가변)이 안전한 기본. SUIT, Wanted Sans도 OFL·가변. Gmarket Sans는 라이선스 설명이 엇갈려 보류.
5. 추천 방향: A "도카의 방", B "소리 물결", C "종이 위의 잉크"(6절).

## 1. 설치된 스킬에서 추출한 규칙 (읽기만, 실행 안 함)
경로 약칭: `S`=`C:\Users\korea\.claude\skills`, `K`=`D:\work\kb-skills\liplab-reviewed-v1\plugins`, `T`=`S\synced\a05e1fdb-…\design-taste-frontend`. `liplab-taste`는 랜딩·마케팅용이고 앱 화면은 `T`를 쓰라고 스스로 안내한다(`K\liplab-taste\skills\taste-skill\SKILL.md` 4행).

### 1.1 AI 티(slop) 목록 (중복 제거)
**구성**: 아이콘 원 + 제목 + 두 줄 설명 3열 카드("가장 눈에 띄는 AI 레이아웃", `S\gstack-design-review\SKILL.md` 604~616행); 전부 가운데 정렬; 같은 모양 카드 그리드; 카드 안의 카드, 카드로 쌓은 앱 화면, 카드 + 그림자 만능 컨테이너(`S\impeccable\reference\craft-floor.md`); 히어로 지표 템플릿, 지어낸 숫자·후기·로고(`S\hallmark\SKILL.md` 27행); 제목 위 작은 라벨(eyebrow), 01/02/03 번호, "New ·" 배지; 빈 곳 메우는 스파크라인·진행 링·가짜 아바타·회색 막대 가짜 대시보드(`T\SKILL.md` 385행); 대시보드 템플릿(색 칠한 사이드바 + 활성 알약, "Welcome back 👋", 아이콘 원 KPI 4개, +12.5%, 얼룩말 표; `T\references\app-screens.md` 7~11행).
**색·표면**: 보라/남색 그라데이션, 그라데이션 글자·주 버튼; 크림 + 테라코타, 검정 + 네온 + 발광(`gstack-design-consultation\sections\proposal-and-preview.md` 213행); 둥근 카드 한쪽 색 띠; 얇은 테두리 + 넓은 그림자; 장식용 유리 패널, 떠다니는 알약 내비; 휴지 상태 그림자·0 오프셋 후광; 블롭·물결 구분선.
**글자**: system-ui를 주 글꼴로("타이포를 포기한" 신호); Inter·Roboto·Poppins 같은 기본값 글꼴(`S\hallmark\references\fonts.md`); 한 단어만 기울임·색 강조, 극단적 음수 자간, 작은 대문자 넓은 자간 라벨, 장식용 고정폭; "Welcome to…", "시작하기/더 알아보기"만 있는 버튼.
**그림**: 이모지를 아이콘으로, 서로 다른 스타일 아이콘 혼용, **도형 조립 일러스트와 "생성된 SVG 낙서·마스코트를 아트 디렉션 대신 쓰기"**(gstack 631행; DOKA에 직접 해당, 6.1).
**동작**: `transition: all`, 폭·높이 애니메이션, 전 섹션 동일 등장, scale(0) 등장, bounce, 맥박 점, ease-in UI(`craft-floor.md`, `K\liplab-design\skills\emil-design-eng\SKILL.md` 121행); 행복한 경로만 설계, 브라우저 기본 선택색·포커스·스크롤바 방치.
> 이 목록은 영어권 마케팅 사이트 기준이다. 아동·노년용 학습 앱에서 "그림자·장식 전면 금지"는 차갑게 보일 수 있어 6절에서 조정했다.

### 1.2 앱 화면 규칙
- **색은 데이터에, 껍데기엔 아껴서.** 실제 제품 화면 23개 측정: 색 픽셀 중앙값 약 3%, 17개는 5% 이하, 17개는 카드 그림자 없음(`T\references\app-screens.md` 12~22행).
- 화면은 **그 화면의 질문에 먼저 답하고**, 제품 이름·범위가 보이고, 가장 잦은 일이 한 번에 닿는다. 조용하기만 한 화면은 풍부한 화면에 졌다는 블라인드 평가 기록이 있다 → 절제 + 제품 실물(내 기록)이 필요(같은 파일 "A warning learned in testing").
- 네이티브: iOS는 탭 바 2~5, 대형 제목, 시스템 컨트롤·SF Symbols·Dynamic Type(`S\impeccable\reference\ios.md`); Android는 Material 3 역할 토큰, 폭별 바/레일, 시스템 뒤로가기(`android.md`). 웹 앱화: hover 게이트, `touch-action: manipulation`, 입력칸 16px 이상, `env(safe-area-inset-*)`(`K\liplab-design\skills\mobile-native\SKILL.md`).
- 컨트롤 8상태(기본·hover·포커스·눌림·비활성·로딩·오류·빈)(`S\hallmark\references\interaction-and-states.md`).

### 1.3 수치 규칙
| 항목 | 규칙 | 출처 |
|---|---|---|
| 대비 | 본문 4.5:1, 큰 글 3:1, 색 면 위 보조 글은 그 색조로 | `craft-floor.md` |
| 서체 | 최대 2개(보통 1개) | `T\SKILL.md` 385행 |
| 시간 | 누름 100~160ms, hover 150~200ms, 메뉴 150~250ms, 대화상자 250~450ms, 진입 연출 500~900ms, 퇴장은 약 70% | `T\references\motion.md` 100~101행, emil 125~135행 |
| 곡선 | 진입 ease-out `cubic-bezier(0.22,1,0.36,1)`, ease-in은 퇴장만 | `motion.md` 107~111행 |
| 속성 | transform·opacity만, 대표 연출 한 곳 | `craft-floor.md` |
| 터치 | 웹 AA 24px, 권장 44px | `K\liplab-design\skills\accessibility\SKILL.md` 243행 |
| 동작 줄이기 | `prefers-reduced-motion`에서 페이드로 교체 | 같은 파일 290행 |

### 1.4 규칙 충돌과 판단
스킬의 "그라데이션·휴지 그림자 금지"는 DOKA(그라데이션 몸통)와 부딪힌다 → **마스코트 몸통에만 입체 허용, UI 표면은 평평**. "지어낸 수치 금지"는 BRIEF의 "훈련 데이터가 실제 저장·분석" 요구와 일치. "이모지 금지"는 기존 앱의 문구 규칙(해요체, 이모지 없음)과 일치.

## 2. 웹 조사
### 2.1 Apple Design Awards 2025
접근성 부문은 **Speechify**("접근성을 핵심에 두고", Dynamic Type·VoiceOver)와 **Art of Fauna**(전체 VoiceOver·햅틱). 즐거움 부문 **CapWords**는 사진 속 사물을 스티커로 만들며 9개 언어 단어를 스스로 익힘. PBJ는 햅틱, Watch Duty는 "명료함과 신뢰성". https://www.apple.com/newsroom/2025/06/apple-unveils-winners-and-finalists-of-the-2025-apple-design-awards/ , https://developer.apple.com/design/awards/2025/
읽을 점: 접근성은 별도 모드가 아니라 기본 설계. CapWords처럼 "사용자의 일상"이 콘텐츠가 된다(LIPLAB은 사용자 일상 문장을 훈련 재료로, 제안). 기사에 색·모션 수치는 없다(미확인).

### 2.2 Apple HIG와 iOS 26 Liquid Glass
- Liquid Glass는 **콘텐츠 위에 뜨는 컨트롤·내비 층**. HIG: 콘텐츠 층에 쓰지 말 것, 맞춤 컨트롤엔 아껴 쓸 것, clear 변형은 사진·영상 같은 배경 위에서만, 밝은 배경엔 35% 어두운 덮개 고려. 투명도 줄이기·대비 높이기에서 모양이 바뀐다. https://developer.apple.com/design/human-interface-guidelines/materials.md
- 접근성: 글자 확대 최소 200%, iOS 기본 17pt/최소 11pt, 대비 4.5:1(큰 글 3:1), 컨트롤 기본 44×44pt/최소 28pt, 주변 여백 약 12pt(베즐 있음)/24pt(없음). **소리 신호는 햅틱과, 소리 안내는 시각과 짝**, 시간제 사라지는 UI 최소화, 확대·블러 진입은 페이드로, 제스처엔 버튼 대안, 위험 동작은 2번 확인. https://developer.apple.com/design/human-interface-guidelines/accessibility.md
- 시사점: 웹은 Liquid Glass를 흉내 내지 않고 평평한 불투명 면을 쓴다. 네이티브 단계에서 시스템 컨트롤에 맡긴다.

### 2.3 Material 3 Expressive
Google 연구: 46개 연구, 18,000명 이상. 핵심 요소를 **최대 4배 빨리** 찾았고 **45세 이상도 젊은 층과 비슷한 속도**. 18~24세 최대 87% 선호, 전 연령 순긍정. 큰 버튼과 고대비 테두리가 시력·움직임 차이에 유리. 반례: 텍스트 라벨을 없애면 사용성 저하, 일부는 차분한 디자인 선호. https://design.google/library/expressive-material-design-google-research
구성: 깊은 톤 팔레트·더 많은 토큰, 가변 글꼴 축(굵기·너비)을 모션 피드백에 사용, 모서리 변형(shape morphing), 스프링 모션(Wear 문서 기준): https://developer.android.com/design/ui/wear/guides/get-started/design-language . 스프링 토큰 수치는 미확인.
시사점: **크고 대비 뚜렷하고 라벨 있는 표현적 디자인이 노년에도 유리.** 스프링·변형은 동작 줄이기 시 끈다.

### 2.4 Toss
- 단순함: 단계마다 "꼭 필요한가?", 화면당 할 일 하나·다음 버튼 하나, 경고는 실수 때만, 송금 첫 화면은 금액 입력 하나. 첫 화면에 서비스를 늘어놓아도 사용자·매출 변화가 없었고 고객이 알아채지 못했다. 어려운 용어는 쉬운 말로. https://toss.im/tossfeed/article/importance-simplicity
- Toss Product Sans: 한글 2,350자로 시작했다가 채팅에서 글자가 안 떠 **11,172자 전체**로. 숫자·영문은 한글보다 크고 조금 굵게, 4·1·7은 머리를 넓힘, 실시간 숫자는 고정폭, 버튼 안 글자 수직 중앙을 OS별 시험. 줄간격 수치 없음, 라이선스 언급 없음(사용 불가로 본다). https://toss.im/tossfeed/article/beginning-of-tps
- 모션: 글 없이 이해되는 정보 전달, 로딩·완료는 체크 애니메이션, 좋은 일엔 색종이, 나쁜 소식은 가볍게. Lottie 위주, 3D는 용량 제한 없는 채널만. 시간·곡선 수치 없음. https://toss.im/tossfeed/article/why-motion-in-finance

### 2.5 당근, 뱅크샐러드, KRDS
당근 SEED는 토큰 하나로 React·iOS·Android 전달(2차 기사만, 접근성·따뜻함 원칙은 미확인): https://designcompass.org/2026/07/27/daangn-seed-design-system-rebranding/ . 뱅크샐러드는 근거 문서 못 찾음(미확인). **KRDS(정부 디자인 시스템)** 가 수치를 명시해 유용(4절): https://www.krds.go.kr/html/site/style/style_03.html

### 2.6 Duolingo
- 캐릭터 4요소: 단순 기하 구성, 아주 크고 사랑스러운 눈, 구별되는 몸, 떨어진 발. 정답마다 캐릭터별 고유 동작, 연속 정답엔 중간 보상 동작. 디자인에 약 18개월. https://blog.duolingo.com/building-character/
- 입: 월드 캐릭터 10명에 각각 **20개 이상 입 세트**(시각소), "움직일 때 믿을 만한가"가 기준. 입 상태는 몸 자세 상태와 **별도로 동시에** 돌고(Rive 상태 기계), 깜빡임·끄덕임·눈썹은 대기 동작. 타이밍 데이터로 구동해 영상보다 전송량이 작다. https://blog.duolingo.com/world-character-visemes → **DOKA 입 표현의 가장 직접적 선례.**
- Duo 재형상화: 실루엣 최우선, 약간 비튼(quarter-turn) 각도, 색·종은 고정. https://blog.duolingo.com/reshaping-duo/
- 철학: "교육 회사가 아니라 즐거움·동기 회사", 캐릭터 반응이 곧 보상, 학습 경로를 나무에서 **하나의 길**로. https://developer.apple.com/news/?id=jhkvppla
- 색·글꼴(2차): Feather Green 핵심색, Eel 글자, Snow 바탕, 자체 글꼴 Feather Bold. 공식 사이트가 이동해 HEX 미확인. https://www.designweek.co.uk/duolingo-rebrand-avoids-silicon-valley-tropes-and-reflects-companys-quirky-personality/
- 이 앱엔 소리·악센트 연출을 시각·촉각으로 번역해야 한다(4.1).

### 2.7 Headspace, Calm, Speak, Brilliant, Oura
- Headspace: 일러스트·색은 "따뜻하고 친근"이라는 사명의 일부. 탭을 없애고 **Today 하나 + Explore에 깊이**("표면은 단순, 깊이는 아래"), 목적 중심 쉬운 이름. https://developer.apple.com/news/?id=fkfnhq8u
- Calm: BUCK의 2025 시각 체계는 은은한 빛·행동하는 캐릭터·이야기를 감싸는 그라데이션. https://buck.co/work/calm-sleep-visual-system . "수면 준비도 바"는 과제를 마칠수록 차는 시각 신호. https://blog.calm.com/blog/calm-sleep-press-release
- Speak: 홈을 "다음 한 걸음" 중심으로 개편, 적응형 경로. https://help.speak.com/en/articles/11430473-explore-your-new-home-screen
- Brilliant, Oura: 근거 못 찾음(미확인, 후속 조사).

## 3. 한국어 글꼴
| 글꼴 | 라이선스 | 가변 | 굵기 | 비고 | 출처 |
|---|---|---|---|---|---|
| Pretendard 1.3.9 | SIL OFL(단독 판매 제외 상업·수정·재배포) | 지원 | 9 | 동적 서브셋 지원(개수·용량 미확인) | https://github.com/orioncactus/pretendard |
| Pretendard GOV | KRDS 기본, 조건 미확인 | 미확인 | 400·500·700 | 기본 17px | KRDS 링크 |
| SUIT | SIL OFL, 한글은 본고딕 기반 | 지원 | 미확인 | jsDelivr CSS, npm `@sun-typeface/suit` | https://github.com/sun-typeface/SUIT |
| Wanted Sans | SIL OFL | 지원 | 7 | 본고딕 기반 | https://github.com/wanteddev/wanted-sans |
| Spoqa Han Sans Neo | SIL OFL | 미언급 | 구버전 4(Neo 5는 2차) | `@import` CSS, 서브셋 배포 | https://github.com/spoqa/spoqa-han-sans |
| Gmarket Sans | 출처 간 엇갈림 → **보류** | 미확인 | 3 | 표제용 | https://en.sandoll.co.kr/GmarketSans (약관 본문 못 읽음) |
| Toss Product Sans | 공개 언급 없음 | - | - | 사용 불가 | 2.4 |
- **숫자**: tabular 숫자 지원은 위 글꼴 모두 공식 문서로 확인 못 함(미확인) → 렌더 시험. **웹 용량**: 확인 수치 없음 → 동적 서브셋 + `font-display: swap`, 빌드 후 전송량을 측정해 예산 결정.
- **본문 기준(KRDS)**: 최소 16px(Pretendard GOV 17px), 행간 150% 이상(상대 단위), 자간 0(큰 제목만 1px), 제목:본문 1.25~1.5배, 굵기 약 4종 이내, 큰 본문 19/보통 17/작은 15/최소 13px. https://www.krds.go.kr/html/site/style/style_03.html
- **연구**: 한글 웹 실험(2003)은 줄당 약 50자와 줄 간격 100%에서 읽기 속도가 높았음(당시 조건이라 KRDS 150%와 직접 비교 불가). https://koreascience.or.kr/article/JAKO200310103403108.pdf . 고령자 웹 가독성 연구(2007)는 행간·자간 차이에 만족도 차이 없음. https://koreascience.kr/article/JAKO200723421069426.page?lang=ko
- **제안값**: 폰 본문 **18px/행간 1.55~1.6**, 자간 0~-0.01em, 제목 행간 1.3~1.4, 한 줄 한글 약 25~35자(폰)/35~45자(PC), 설정으로 20~24px·200% 확대. 1.6 직접 근거는 없음(미확인; KRDS·Apple 합성 기본값). 한글은 획이 조밀해 본문 400~450 굵기, 얇은 굵기는 큰 크기에서만.
- **조합**: 한 가족으로 끝낸다. Pretendard 단독이 안전하나 흔해 "기본값"으로 보일 수 있다(추측) → 개성은 글꼴이 아니라 마스코트·색·모션·문구에서.

## 4. 접근성과 쾌적함
### 4.1 소리 대신 시각·촉각
- 청각장애·난청 사용자 설문(CHI 2019): 거의 모두가 **시각과 햅틱 둘 다** 원했고 약 75%는 서로 다른 기기에 두길 원함. https://soundability.eecs.umich.edu/img/portfolio/Findlater_WerableSurveyForDHH-CHI2019.pdf (검색 요약 기준). 햅틱은 자막을 대체하지 않고 보완(학생 보고서), 단어당 단일 진동 75Hz 선호(27명). 표본 작아 **근거 수준 낮음**.
- 실무(Smashing 2025): 소리 알림엔 문자 대체, 구별되는 진동 패턴, 전화만 연락 수단으로 두지 않기, 자막에 비음성 소리·화자 표시. https://www.smashingmagazine.com/2025/12/how-design-for-with-deaf-people/
- **적용(제안)**
| 사건 | 시각 | 촉각(앱) |
|---|---|---|
| 정답 | 색 + 체크 모양 + DOKA 반응 + 색종이 600~900ms | 짧은 성공 햅틱 |
| 오답 | 색 + 다른 모양 + 틀린 부분 강조 + DOKA 갸웃 | 짧은 경고 햅틱 |
| 소리 재생 중 | 파형 막대 움직임 + "재생 중" 글자 | 시작 때 약한 햅틱 |
| 세기 훈련 | 파형 높이·원 크기 | 세기 비례 진동(옵션) |
- iOS Safari 진동 API 지원은 미확인 → 웹은 시각이 주, 햅틱은 앱에서 보강, 끌 수 있게. 소리 입력이 있는 사용자에게 소리를 쓰는 것은 정상이되 **소리 단독 상태 전달은 없게**.

### 4.2 글·자막·쉬운 글
- 농인 중 한국어를 외국어처럼 어려워하는 사람이 있다(국립국어원 설명, 검색 요약): https://www.korean.go.kr/front/page/pageView.do?page_id=P000300 . 농인 학생 국어 문해력 지수가 비장애 학생의 약 65%라는 기사 수치는 오래되었고 원문 미확인: https://www.segye.com/newsView/20221219513119
- "입모양으로는 말의 약 30%만 보인다"는 Smashing 글의 서술(원 근거 미확인)이므로 자막 필수의 방증으로만 쓴다. 수어 사용을 가정하지 않는다.
- 지침(제안): 쉬운 한국어 + 그림 + 한 문장 한 생각, 어려운 낱말엔 쉬운 풀이, 한자어·외래어 순화(Toss 선례), 안내는 15자 안팎 제목 + 필요 시 한 줄. 영상·소리 자료엔 자막과 글 기록, 자막 크기·배경 설정. WCAG 3.1.5(읽기 수준, AAA)는 원문 미확인: https://www.w3.org/TR/WCAG22/

### 4.3 노년 사용성
- JMIR mHealth 2023 체계적 고찰(40편, 27개 지침): 가장 중요한 둘은 **화면 단순화와 터치 대상 크기·간격 확대**, 대비 민감도·시력·색 구별 저하가 글자 식별·누름 정확도·읽기 속도에 영향(본문 열람 실패, 검색 요약). https://mhealth.jmir.org/2023/1/e43186 . 2025 리뷰: 단순 내비, 큰 글·터치 대상, 오류 허용. https://pmc.ncbi.nlm.nih.gov/articles/PMC12350549/ . 수치는 출처마다 달라 합의값 없음(Bentley의 12pt·16px 여백은 경험칙).
- **적용**: 터치 **48px, 주 버튼 56px**, 대상 간격 12px 이상, 한 화면 주 행동 하나, 하단 탭 3~4개 + 글 라벨, 제스처엔 버튼 대안, 자동 사라지는 알림 금지. 본문 대비 **7:1 목표**(최저 4.5:1; KRDS는 선명 모드 본문 15:1). 정답·오답은 색 + 모양 + 글.

### 4.4 저시력·동작 줄이기·인지 부하
- 200% 확대에도 안 깨지게 rem·줄바꿈, 다크·고대비, 포커스 링 3:1(WCAG 1.4.11).
- `prefers-reduced-motion: reduce`에서 확대·이동·블러를 페이드로 바꾸되 피드백은 유지(MDN: 확대·이동은 전정 장애 유발). https://developer.mozilla.org/en-US/docs/Web/CSS/@media/prefers-reduced-motion . 앱 안에도 자체 "움직임 적게" 설정(DOKA 연출·색종이 끄기). 색종이는 번쩍임 없이 낙하만(WCAG 2.3.1 원문 미확인).
- 인지 부하: 화면당 한 과제, 다단계는 한 화면 한 동작(HIG Assistive Access), 되돌리기 어려운 동작은 2번 확인, 진행 상태 항상 표시, 메뉴 깊이 2 이내.

## 5. 결론
### 5.1 디자인 원칙 (12)
1. **한 화면, 한 가지 할 일.** 주 버튼 하나(Toss).
2. **소리는 언제나 짝을 가진다.** 소리는 시각으로, 필요하면 진동으로.
3. **글보다 모양과 움직임 먼저, 글은 쉬운 한국어로.**
4. **색은 의미에만.** 대부분 중립 바탕, 정답·오답은 색 + 모양 + 글 3중.
5. **크고 또렷하게.** 본문 18px, 터치 48px, 주 버튼 56px, 대비 7:1 목표, 200% 확대.
6. **DOKA는 규칙 있는 한 캐릭터.** 한 실루엣, 상태 6종(듣는 중·따라 보는 중·맞음·틀림·쉬는 중·격려), 입 시각소는 별도 계층(Duolingo 방식).
7. **움직임은 아껴서.** 누름 100~160ms, 전환 150~250ms, 대표 연출은 레슨 완료 한 곳 600~1200ms, ease-out, transform·opacity만, 동작 줄이기 시 페이드.
8. **내 기록이 화면을 채운다.** 실제 저장된 약점·연속일수·다음 난이도. 가짜 지표·장식 없음.
9. **서체 한 가족, 모서리 3단계.** 안쪽 요소는 바깥보다 작게(동심원).
10. **장애 정도에 따라 단서의 종류와 순서가 바뀐다.** 소리 입력 없는 사용자는 시각 단서 중심, 있는 사용자는 소리 구별 먼저(BRIEF).
11. **모든 상태를 설계한다.** 빈·로딩·오류·오프라인·긴 글·큰 글자·다크·고대비·포커스.
12. **해요체, 짧고 따뜻하게, 칭찬은 구체적으로.** "'ㅏ'와 'ㅓ'를 구별했어요". 실패에 책임을 두지 않는다.

### 5.2 금지 목록 (28)
1. 보라→파랑·분홍 그라데이션 배경, 그라데이션 글자·버튼.
2. 아이콘 원 + 제목 + 두 줄 설명 3열 카드.
3. 전부 가운데 정렬.
4. 모든 요소에 같은 큰 둥근 모서리.
5. 카드 안의 카드, 카드로만 쌓은 앱 화면.
6. 모든 카드 같은 그림자, 후광, 방사형 조명, 발광.
7. 한쪽에만 굵은 색 띠를 두른 카드.
8. 장식용 유리·블러, 떠다니는 알약 내비.
9. 이모지를 아이콘·불릿·제목 장식으로.
10. 스타일·굵기가 섞인 아이콘(한 세트·한 선 굵기).
11. 블롭·떠다니는 도형·물결 구분선.
12. 가짜 후기·수치·로고·진행 링·스파크라인.
13. "환영합니다 👋", "학습 여정을 잠금 해제하세요" 식 광고 문구.
14. "시작하기/더 알아보기"만 있는 버튼(결과를 말하는 문구: "오늘 소리 훈련 5분 시작").
15. 제목 위 작은 라벨, 01·02·03 번호, "NEW" 알약.
16. 시스템 글꼴(맑은 고딕·system-ui) 그대로, 서체 3개 이상.
17. 대비 4.5:1 미만의 연한 회색 보조 글, 13px 미만 본문.
18. 정답·오답을 빨강/초록 색만으로.
19. 소리만으로 전달되는 상태·알림, 시간제로 사라지는 안내.
20. 도형 조립 일러스트와 "그럴듯한" 마스코트 낙서(DOKA는 정해진 상태 세트와 손질된 선으로만).
21. `transition: all`, bounce, scale(0) 등장, 모두 똑같이 올라오는 등장, 무한 맥박.
22. 일상 클릭마다 터지는 색종이(의미 있는 성취 한 곳만).
23. 모달 남발(인라인·시트·새 화면으로 풀 수 있는 것).
24. 행복한 경로만 있는 화면.
25. 회색 자리표시 상자 출시, 브라우저 기본 선택색·포커스·스크롤바 방치.
26. 웹페이지 이식 느낌(hover 의존, 웹식 뒤로가기, 직접 만든 스위치·피커; 네이티브 단계).
27. 모든 화면에 마스코트를 얹기, 마스코트가 말풍선으로 긴 설명하기.
28. 연속일수 압박·죄책감 알림 등 수치심을 주는 게임화(대상이 아동 보호자·노년).

점검: `S\hallmark\scripts\sloplint.mjs`, `S\impeccable\scripts\impeccable detect`는 **이번에 실행하지 않았다**(구현 단계에서 실행 허가 후 화면별로). 최종 판정은 난청·인공와우·노년 중도실청 소수의 실사용 과제 평가로.

## 6. 추천 방향 3안
공통: 서체 한 가족, 터치 48px, 본문 18px/행간 1.6, 정답·오답 3중 표시, 햅틱·움직임 끄기 설정, DOKA 상태 6종.

### 6.1 DOKA 공통 처리
스킬은 "생성된 SVG 낙서 마스코트"를 AI 티로 본다 → **실루엣 먼저**(Duolingo), 디자이너가 손으로 다듬은 벡터 한 벌과 상태별 원본. 코드로 조립한 형태는 임시본. 현 DOKA의 보라 그라데이션·하이라이트는 **몸통 한 곳만 두 톤 + 하이라이트 하나**로 허용하고 UI 표면은 평평하게. 몸 상태와 입 시각소를 분리(Duolingo; avatar-brand-inventory 5.1 A안과 C안의 결합), 6상태는 색 없이도 눈 모양·기울기·입으로 구별.

### 6.2 안 A "도카의 방" (보라 유지, 따뜻하고 단정)
- 무드: 보라 한 색 + 따뜻한 중립. 기존 자산을 가장 많이 살림. 위험: 보라는 AI 기본색으로도 보이므로 **면적 5% 이하**, 구별은 모양·문구·마스코트가.
- 팔레트(대비 직접 계산): 바탕 `#FAF9FC`, 면 `#FFFFFF`, 글자 `#1B1730`(16.5:1), 보조 `#4A4560`(8.7:1), 주색 `#5B34B8`(흰 바탕 8.0:1), 연한 주색 `#EEE8FB`(위 주색 글자 6.7:1), 보상 포인트 `#FF8A5B`(면·장식만, 글자 금지), 정답 `#1E7A4C`(5.3:1), 오답 `#B42318`(6.6:1). 기존 트랙색(발화 `#c02670`, 듣기 `#117a7e`)은 면적을 줄이고 아이콘 모양으로도 구별.
- 글꼴: Pretendard Variable 400/500/700.
- 모서리·그림자: 8/16/28px, 카드는 그림자 없이 `#E7E3F0` 1px 또는 톤 차이, 떠 있는 것(시트·토스트)만 `0 8px 24px rgba(27,23,48,0.12)`.
- 모션: 누름 120ms, 전환 200ms `cubic-bezier(0.22,1,0.36,1)`, 완료 900ms 한 번(DOKA 폴짝 + 번쩍임 없는 색종이).
- DOKA: 홈 상단에 작게, 정답·오답 반응, 완료·404·빈 상태에 크게. 말하는 입은 로딩·성공에서만.

### 6.3 안 B "소리 물결" (청록, 소리 구별 중심)
- 무드: 맑은 청록 + 따뜻한 노랑 포인트, 소리 파형이 시각 어휘. "소리 구별 → 힌트 → 피드백"을 형태로 표현. 위험: 마스코트 추상화.
- 팔레트: 바탕 `#F3F9F8`, 면 `#FFFFFF`, 글자 `#10282B`(14.5:1), 보조 `#3F5A5C`(7.0:1), 주색 `#0B6E73`(흰 바탕 6.0:1), 포인트 `#F6B93B`(어두운 글자 `#1A1A1A` 위 9.9:1, 강조에만), 정답 `#1E7A4C`, 오답 `#9A3412`(7.3:1).
- 글꼴: Wanted Sans Variable(제목·숫자) + Pretendard Variable(본문). 둘 다 본고딕 기반이라 혼용 위화감은 낮을 것으로 보나 눈 비교 필요(미확인). 어려우면 SUIT 단독.
- 모서리·그림자: 12/20/32px, 파형 막대는 끝이 둥근 4~6px, 그림자 거의 없음. 파형은 장식이 아니라 **실제 소리 크기 데이터**.
- 모션: 파형은 재생 중에만, 정답은 파형이 안정되는 모양으로 마무리, 동작 줄이기 시 정지 높이로 표현.
- DOKA: 몸통 가장자리가 소리 크기에 맥동(옵션), 입 시각소는 독화 트랙에서만.

### 6.4 안 C "종이 위의 잉크" (크림 + 잉크 블루, 성인 중도실청 중심)
- 무드: 일기장 같은 따뜻한 종이 + 선명한 잉크 청색. 어른스럽고 차분, 글을 크게. 위험: 스킬은 "크림 + 테라코타"를 AI 기본값으로 보므로 **주색은 잉크 청색, 포인트 한 가지**.
- 팔레트: 바탕 `#FFF8EC`, 글자 `#231F1A`(15.5:1), 보조 `#5A5148`(7.4:1), 주색 `#2F4BC0`(바탕 6.9:1, 흰 글자 7.3:1), 포인트 `#FFB703`(어두운 글자와만 10.0:1), 정답 `#15803D`(4.75:1), 오답 `#C2410C`(4.9:1)(둘은 굵게·큰 글자로).
- 글꼴: 본문 Pretendard Variable, 큰 제목에만 한글 명조 계열 하나(예: Noto Serif KR, OFL로 알려졌으나 **미확인**).
- 모서리·그림자: 6/12/20px, 1.5px 테두리, 그림자 없음, 강조는 굵기·크기로.
- 모션: 가장 절제. 전환 160ms, 완료는 DOKA 윙크 + 도장(scale 1.08→1, 300ms).
- DOKA: 작은 도장·여백 속 조연. 성인의 "유치하다" 거부감 방지.

### 6.5 선택 기준
아동 보호자 쪽은 A·B, 노년 중도실청 쪽은 C가 맞을 가능성(추측). 위험이 가장 낮은 것은 **A를 기본으로 B의 파형을 듣기 트랙 어휘로 가져오는 혼합**이다. 이는 판단일 뿐이므로 3안 모두 홈·훈련 중·결과 3화면 시안을 만들어 사용자 반응으로 정한다.

## 7. 미확인·후속
Brilliant·Oura·뱅크샐러드·당근 SEED 원칙과 수치, Duolingo 공식 HEX, M3 Expressive 스프링 값, Liquid Glass 세부 수치; 글꼴 서브셋 용량·tabular 숫자·Gmarket Sans·Pretendard GOV 라이선스 원문; 행간 1.6 직접 연구, WCAG 3.1.5·2.3.1 원문, iOS Safari 진동; 한국어 쉬운 글·자막 실험 연구(국내 학술 DB); 구현 단계의 sloplint 실행.
