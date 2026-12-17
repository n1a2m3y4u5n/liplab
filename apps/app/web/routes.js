// 립랩 5바퀴 · 32화면 라우트 표 (round3/plan/ia.md 4절과 1:1 일치)
// layout:
//   'tab'     1층 최상위 (아래 5탭 / PC 사이드바)
//   'sub'     2층 세부 (아래 5탭 / PC 사이드바 + 머리글 뒤로 단추)
//   'focus'   문제 풀이 집중 화면 (탭·사이드바 숨김 + 위 진행 막대)
//   'full'    전체 화면 (완료·큰 글씨 보여 주기·마주 보고 글로)
//   'onboard' 처음 시작 · 정도 분류 (탭·사이드바 숨김 + 건너뛰기)

export const ROUTES = [
  // 0층 · 시작·정도 분류 (5)
  { id: 'O1', path: '/onboarding/welcome', title: '귀에 쓰는 기기', group: '0층 · 시작과 정도 분류', layout: 'onboard',
    summary: '서비스 한 줄 소개, 비의료 고지, 정도 분류 시작', load: () => import('./screens/o1-welcome.js') },
  { id: 'O2', path: '/onboarding/level', title: '첫 연습 고르기', group: '0층 · 시작과 정도 분류', layout: 'onboard', back: '#/onboarding/welcome',
    summary: '무엇부터 연습할지 하나 고르기(고른 것이 첫 연습). 발병 시기·주 의사소통은 아직 묻지 않음', load: () => import('./screens/o2-level.js') },
  { id: 'O3', path: '/onboarding/audiogram', title: '청력 검사표', group: '0층 · 시작과 정도 분류', layout: 'onboard', back: '#/onboarding/result',
    summary: '건강정보 별도 동의 후 주파수별 역치 입력(선택)', load: () => import('./screens/o3-audiogram.js') },
  { id: 'O4', path: '/onboarding/sound-check', title: '소리 체크', group: '0층 · 시작과 정도 분류', layout: 'onboard', back: '#/onboarding/level',
    summary: '준비 → Ling-6 알아차리기 → 구별 → 낱말 → 소음 숫자', load: () => import('./screens/o4-sound-check.js') },
  { id: 'O5', path: '/onboarding/result', title: '내 시작점', group: '0층 · 시작과 정도 분류', layout: 'onboard', back: '#/onboarding/sound-check',
    summary: '접근 밴드(0~4) + 첫 20자모 소리 지도 + 첫 5분 연습 시작', load: () => import('./screens/o5-result.js') },

  // 1층 · 최상위 하단 5탭 + 헤더 설정 (5)
  { id: 'T1', path: '/today', title: '오늘', group: '1층 · 하단 5탭과 설정', layout: 'tab', tab: 'today',
    summary: '오늘 맞춤 추천 1개 바로 시작, 4유형 바로가기, 이번 주·복습/숙제', load: () => import('./screens/t1-today.js') },
  { id: 'T2', path: '/practice', title: '연습', group: '1층 · 하단 5탭과 설정', layout: 'tab', tab: 'practice',
    summary: '타일 5개: 지금 단계의 듣기·입 모양·말해 보기 칸(통과 표시) + 틀린 것 복습·상황 대화(CURR7)', load: () => import('./screens/t2-practice.js') },
  { id: 'T3', path: '/cards', title: '카드', group: '1층 · 하단 5탭과 설정', layout: 'tab', tab: 'cards',
    summary: '직접 입력 큰 글씨 + 자주 쓰는 대화 카드 6장 + 마주 보고 글로·함께 카드', load: () => import('./screens/t3-cards.js') },
  { id: 'T4', path: '/records', title: '기록', group: '1층 · 하단 5탭과 설정', layout: 'tab', tab: 'records',
    summary: '네 유형 진척, 연습 달력, 헷갈린 짝, 복습', load: () => import('./screens/t4-records.js') },
  { id: 'H1', path: '/settings', title: '프로필과 설정', group: '1층 · 하단 5탭과 설정', layout: 'tab', tab: 'settings',
    summary: '내 정도 프로필, 접근성 빠른 조절, 숙제 연결, 요금제, 데이터', load: () => import('./screens/h1-settings.js') },

  // 2층 · 연습 실행 (8)
  { id: 'P1', path: '/practice/listen', title: '듣기 문제', group: '2층 · 연습 실행', layout: 'focus', back: '#/practice',
    summary: '① 소리만(2~4지) → 맞으면 다음, 틀리면 ② 입 모양 힌트(실시간 3D 얼굴과 함께 듣기, 앞서 틀린 보기 흐림) → ③ 소리만 다시(맞으면 재시험 기록에 남김·통과 계산은 첫 시도만, 또 틀리면 정답 보여 주고 다음). 생활 소리·소음 구별 문항은 힌트 없이 정답 표시 → 다음', load: () => import('./screens/p1-listen.js') },
  { id: 'T2M', path: '/practice/map', title: '내 길', group: '2층 · 연습 실행', layout: 'focus', tab: 'practice', back: '#/practice',
    summary: '6단계(소리·모음·자음·낱말·문장·대화) × 3칸(듣기 · 입 모양 · 말해 보기) 지도. 칸 누르면 바로 연습, PC는 오른쪽 판에 칸 설명·통과까지 숫자·헷갈린 짝', load: () => import('./screens/path-map.js') },
  { id: 'COACH', path: '/coach', title: '코치', group: '2층 · 연습 실행', layout: 'focus', back: '#/today',
    summary: 'AI 코치 대화: 기록으로 만든 첫 말, 빠른 질문 칩, 계획 카드(바뀐 수치 8→4, [그대로][적용]). 적용하면 오늘 탭 코치 추천이 바뀜. PC는 오른쪽 오늘 계획 판', load: () => import('./screens/coach.js') },
  { id: 'P2S', path: '/practice/stages', title: '단계 고르기', group: '2층 · 연습 실행', layout: 'focus', tab: 'practice', back: '#/practice',
    summary: '유형 하나의 1~6단계 목록(지금 여기·추천) + 고른 단계 시작(듣기는 소리 짝 자동 섞기)', load: () => import('./screens/stage-page.js') },
  { id: 'P2', path: '/practice/listen/units', title: '듣기', group: '2층 · 연습 실행', layout: 'sub', tab: 'practice', back: '#/practice',
    summary: '1~8단계 대조 목록·조건(속도·소음) 직접 선택', load: () => import('./screens/p2-listen-units.js') },
  { id: 'P3', face3d: true, path: '/practice/lipread', title: '독화 문제', group: '2층 · 연습 실행', layout: 'focus', back: '#/practice',
    summary: '실시간 3D 얼굴 무대·시작/끝 재생·0.75배속·보기 4개 선택(문제 중에는 글자 대신 입 모양 글 힌트)', load: () => import('./screens/p3-lipread.js') },
  { id: 'P3S', face3d: true, path: '/practice/lipread/sentence', title: '독화 문장 읽기', group: '2층 · 연습 실행', layout: 'focus', back: '#/practice',
    summary: '실시간 3D 얼굴이 짧은 문장을 소리 없이 말함 · 다시 보기·천천히 보기 · 입 모양 비슷한 문장 4개 중 고르기', load: () => import('./screens/p3-lipread-sentence.js') },
  { id: 'P4', face3d: true, path: '/practice/lipread/compare', title: '입 모양 비교', group: '2층 · 연습 실행', layout: 'sub', tab: 'practice', back: '#/practice',
    summary: 'ㅍ·ㅗ/ㅜ/ㅠ 나란히 비교 및 입력 문장 3D 입모양 보기', load: () => import('./screens/p4-lipread-compare.js') },
  { id: 'P5', face3d: true, path: '/practice/speak', title: '말하기', group: '2층 · 연습 실행', layout: 'focus', back: '#/practice',
    summary: '목표 대비 실시간 높낮이 선·크기 막대·형태 피드백·재녹음', load: () => import('./screens/p5-speak.js') },
  { id: 'P5-R', path: '/practice/speak/rhythm', title: '길이와 박자', group: '2층 · 연습 실행', layout: 'focus', back: '#/practice',
    summary: '짧게·길게 막대 박자를 아— 소리로 따라 내기(소리 켜짐·꺼짐 길이 재기, 단추로도)', load: () => import('./screens/p5-rhythm.js') },
  { id: 'P5-V', face3d: true, path: '/practice/speak/vowel', title: '모음 만들기', group: '2층 · 연습 실행', layout: 'focus', back: '#/practice',
    summary: '마이크 포먼트로 모음 지도 위 점, 목표 모음 칸에 머물기(아로 목소리 맞춤)', load: () => import('./screens/p5-vowel.js') },
  { id: 'P6', path: '/practice/situation', title: '상황 대화', group: '2층 · 연습 실행', layout: 'sub', tab: 'practice', back: '#/practice',
    summary: '맨 위 한 줄 입력으로 내 상황 만들기 + 대표 장소 대화 연습', load: () => import('./screens/p6-situation.js') },
  { id: 'P7', path: '/practice/review', title: '복습', group: '2층 · 연습 실행', layout: 'sub', tab: 'practice', back: '#/practice',
    summary: '틀린 말·어려웠던 말을 한 곳에: 듣기 칸, 틀린 횟수, 다시 풀기', load: () => import('./screens/p7-review.js') },
  { id: 'P8', path: '/practice/complete', title: '연습 완료', group: '2층 · 연습 실행', layout: 'full', back: '#/practice',
    summary: '새로 익숙해진 소리, 구체 칭찬, 5단계 힘듦 평정, 내일 복습 예약', load: () => import('./screens/p8-complete.js') },
  { id: 'P9-1', path: '/practice/my-situation', title: '내 상황 만들기', group: '2층 · 연습 실행', layout: 'sub', tab: 'practice', back: '#/practice',
    summary: '왼쪽 상황·역할·난이도·길이 / 오른쪽 대화 미리 보기(휴대폰은 접기), 대화 연습 시작', load: () => import('./screens/p9-setup.js') },
  { id: 'P9-2', path: '/practice/my-situation/loading', title: '대화 만드는 중', group: '2층 · 연습 실행', layout: 'full', back: '#/practice/my-situation',
    summary: 'L1 물이 차오름 로딩 화면', load: () => import('./screens/p9-loading.js') },
  { id: 'P9-4', path: '/practice/my-situation/play', title: '대화 연습', group: '2층 · 연습 실행', layout: 'focus', back: '#/practice',
    summary: '상대 차례 3D 얼굴·자막 3단계·이해 확인, 내 차례 녹음·참고 높낮이 선·대화 카드', load: () => import('./screens/p9-play.js') },
  { id: 'P9-5', path: '/practice/my-situation/done', title: '대화 마침', group: '2층 · 연습 실행', layout: 'full', back: '#/practice',
    summary: '다시 하기, 대화 카드로 저장, 복습, 기기 내 목록 저장', load: () => import('./screens/p9-done.js') },

  // 2층 · 카드 세부 (4)
  { id: 'C1', path: '/cards/show', title: '큰 글씨 보여 주기', group: '2층 · 카드 세부', layout: 'full', back: '#/cards',
    summary: '화면 가득 큰 글씨, 상대 쪽 180° 뒤집기, 화면 꺼짐 방지', load: () => import('./screens/c1-card-show.js') },
  { id: 'C2', path: '/cards/edit', title: '카드 편집', group: '2층 · 카드 세부', layout: 'sub', tab: 'cards', back: '#/cards',
    summary: '자주 쓰는 문장 추가·수정·순서 변경', load: () => import('./screens/c2-card-edit.js') },
  { id: 'C3', path: '/cards/across', title: '마주 보고 글로', group: '2층 · 카드 세부', layout: 'full', back: '#/cards',
    summary: '상하 분할 대화 + 지원 기기 한정 기기 안 받아 적기(미저장)', load: () => import('./screens/c3-across.js') },
  { id: 'C4', path: '/cards/together', title: '함께 카드', group: '2층 · 카드 세부', layout: 'sub', tab: 'cards', back: '#/cards',
    summary: '나와 대화하는 법 편집·링크 공유(로그인 없이 열람)', load: () => import('./screens/c4-together.js') },
  { id: 'C5', path: '/cards/view', title: '함께 카드 보기', group: '2층 · 카드 세부', layout: 'full', back: '#/today',
    summary: '링크로 받은 나와 대화하는 법을 로그인 없이 열어 보기', load: () => import('./screens/c5-card-view.js') },

  // 2층 · 기록 세부 (4)
  { id: 'R1', path: '/records/sound-map', title: '소리 지도', group: '2층 · 기록 세부', layout: 'sub', tab: 'records', back: '#/records',
    summary: '자모별 첫 시도 정답률·혼동 짝 확인·바로 연습 진입', load: () => import('./screens/r1-sound-map.js') },
  { id: 'R2', path: '/records/trends', title: '주간 추이', group: '2층 · 기록 세부', layout: 'sub', tab: 'records', back: '#/records',
    summary: '새 목소리·소음 조건 전이 결과와 힘듦 추이', load: () => import('./screens/r2-trends.js') },

  // 2층 · 설정 세부 (5) — 문의는 나 목록에서 바로 문의하기(CS1)로, 의견은 어디서나 의견 보내기 창으로
  { id: 'S1', path: '/settings/profile', title: '내 듣기 정보', group: '2층 · 설정 세부', layout: 'sub', tab: 'settings', back: '#/settings',
    summary: '내 듣기 프로필 수정, 4주 주기 비진단 소리 체크 재실시', load: () => import('./screens/s1-profile.js') },
  { id: 'S2', path: '/settings/accessibility', title: '보기·접근성', group: '2층 · 설정 세부', layout: 'sub', tab: 'settings', back: '#/settings',
    summary: '글자 크기, 큰 버튼, 무음 시각 전용, 기본 속도, 자동 재생, 좌우 밸런스, 움직임 줄이기', load: () => import('./screens/s2-accessibility.js') },
  { id: 'S4', path: '/settings/homework', title: '숙제', group: '2층 · 설정 세부', layout: 'sub', tab: 'settings', back: '#/settings',
    summary: '연결 코드 입력·동의, 배정 과제 확인', load: () => import('./screens/s4-homework.js') },
  { id: 'S5', path: '/settings/plans', title: '요금제 설정', group: '2층 · 설정 세부', layout: 'sub', tab: 'settings', back: '#/settings',
    summary: '베타 전부 무료 안내 / 출시 후 기본·플러스·가족·치료사·나눔 요금', load: () => import('./screens/s5-plans.js') },
  { id: 'S8', path: '/settings/privacy', title: '개인정보 동의', group: '2층 · 설정 세부', layout: 'sub', tab: 'settings', back: '#/settings',
    summary: 'AI 코치 국외 이전 동의 켜고 끄기, 건강정보 동의로 가기', load: () => import('./screens/s8-privacy.js') },
  { id: 'S6', path: '/settings/account', title: '계정', group: '2층 · 설정 세부', layout: 'sub', tab: 'settings', back: '#/settings',
    summary: '가입/로그인, 건강정보 동의 철회, 표/전체 기록 파일 내보내기, 계정 삭제', load: () => import('./screens/s6-account.js') },

  // 인증 · 로그인·가입·복구 (4)
  { id: 'AU1', path: '/auth', title: '로그인', group: '인증 · 로그인과 계정', layout: 'onboard', back: '#/today',
    summary: '앱 첫 관문: 카카오·네이버·구글 로그인(공식 로고). 이메일 로그인은 이 기기에서 쓴 적이 있을 때만 작은 링크', load: () => import('./screens/au-start.js') },
  { id: 'AU2', path: '/auth/email', title: '이메일 로그인', group: '인증 · 로그인과 계정', layout: 'onboard', back: '#/auth',
    summary: '이메일·비밀번호 가입과 로그인, 비밀번호 보기, 칸별 오류 안내', load: () => import('./screens/au-email.js') },
  { id: 'AU3', path: '/auth/reset', title: '지운 계정 되살리기', group: '인증 · 로그인과 계정', layout: 'onboard', back: '#/auth/email',
    summary: '삭제 예정 계정 되살리기(?mode=restore). 그 밖의 #/auth/reset 은 로그인 시작으로', load: () => import('./screens/au-reset.js') },
  { id: 'AU4', path: '/auth/done', title: '로그인 완료', group: '인증 · 로그인과 계정', layout: 'full', back: '#/today',
    summary: '로그인·가입 완료 후 원래 자리로 돌아가기(지나가는 화면)', load: () => import('./screens/au-done.js') },

  // 고객 지원 · 문의: 답이 필요한 1:1 (4). 답 없이 보내는 의견은 feedback-ui.js
  { id: 'CS1', path: '/help/contact', title: '문의하기', group: '지원 · 문의', layout: 'sub', tab: 'settings', back: '#/settings',
    summary: '유형 6종, 글로 문의 쓰기, 그림 첨부, 화면 정보 선택 전송', load: () => import('./screens/cs-contact.js') },
  { id: 'CS4', path: '/help/inquiries/:id', title: '문의 내용', group: '지원 · 문의', layout: 'sub', tab: 'settings', back: '#/help/contact?tab=mine',
    summary: '문의 대화형 상세 및 추가 질문 보내기', load: () => import('./screens/cs-detail.js') },

  // 예외 · 오류와 오프라인 (1)
  { id: 'E1', path: '/error', title: '연결 안내', group: '예외 · 오류와 오프라인', layout: 'full', back: '#/today',
    summary: '오프라인·불러오기 실패·없는 경로 안내와 복구', load: () => import('./screens/e1-error.js') },

  // VIS4 · 놀이 · 독화 랭킹전
  { id: 'G0', path: '/play', title: '놀이', group: '놀이 · 즐길 콘텐츠', layout: 'tab', tab: 'play',
    summary: '대표 놀이 3종, 가볍게 즐기는 놀이 4종, 4종 놀이 랭킹', load: () => import('./screens/play-hub.js') },
  { id: 'G0S', path: '/play/stages', title: '단계 고르기', group: '놀이 · 즐길 콘텐츠', layout: 'focus', tab: 'play', back: '#/play',
    summary: '놀이 하나의 단계 목록(지금 여기·추천) + 고른 단계 시작', load: () => import('./screens/stage-page.js') },
  { id: 'G1', path: '/play/quiz', title: '독화 퀴즈', group: '놀이 · 즐길 콘텐츠', layout: 'focus', tab: 'play', back: '#/play',
    summary: '연습용 캐주얼 퀴즈: 3D 얼굴과 큰 보기 4개, 60초 고리, 콤보 · 랭킹은 독화 랭킹전', load: () => import('./screens/play-quiz.js') },
  { id: 'G2', path: '/play/ball', title: '목소리 공', group: '놀이 · 즐길 콘텐츠', layout: 'focus', tab: 'play', back: '#/play',
    summary: '목소리 높낮이에 따라 공이 오르내리며 거리 기록', load: () => import('./screens/play-ball.js') },
  { id: 'G3S', path: '/play/situation', title: '손님 응대', group: '놀이 · 즐길 콘텐츠', layout: 'focus', tab: 'play', back: '#/play',
    summary: '가게 8곳 손님 응대 게임 — 소음·속도가 단계마다 올라가요', load: () => import('./screens/play-situation.js') },
  { id: 'G5', path: '/play/route', title: '길 찾기', group: '놀이 · 즐길 콘텐츠', layout: 'focus', tab: 'play', back: '#/play',
    summary: '2D 동네 지도에서 안내 음성을 듣고 목적지 찾기(40미션)', load: () => import('./screens/play-route.js') },
  { id: 'G6', path: '/play/twenty', title: '스무고개', group: '놀이 · 즐길 콘텐츠', layout: 'focus', tab: 'play', back: '#/play',
    summary: '2D 도카의 네·아니요 소리와 입모양으로 맞히는 150개 정답', load: () => import('./screens/play-twenty.js') },
  { id: 'G7', path: '/play/hidden', title: '소리 숨은그림', group: '놀이 · 즐길 콘텐츠', layout: 'focus', tab: 'play', back: '#/play',
    summary: '20개 생활 장면에서 들린 소리를 찾아 누르기·자막 모드', load: () => import('./screens/play-hidden.js') },
  { id: 'G8', path: '/play/riddle', title: '수수께끼·속담', group: '놀이 · 즐길 콘텐츠', layout: 'focus', tab: 'play', back: '#/play',
    summary: '앞말을 듣거나 입모양으로 보고 뒷말 고르기(120문항)', load: () => import('./screens/play-riddle.js') },
  { id: 'RK1', path: '/rank', title: '랭킹전', group: '독화 랭킹전', layout: 'focus', tab: 'play', back: '#/play',
    summary: '입모양 랭킹의 유일한 곳 — 이번 주 시즌, 내 리그 배지, 참여 켜기(선택)', load: () => import('./screens/rank-entry.js') },
  { id: 'RK2', face3d: true, path: '/rank/play', title: '랭킹전 경기', group: '독화 랭킹전', layout: 'focus', tab: 'play', back: '#/play',
    summary: '소리 꺼짐 3D 얼굴 60초 공정 경기', load: () => import('./screens/rank-play.js') },
  { id: 'RK3', path: '/rank/result', title: '랭킹전 결과', group: '독화 랭킹전', layout: 'full', tab: 'play', back: '#/play',
    summary: '내 점수와 최고 기록, 내 리그 위아래 몇 명과 승급 예상', load: () => import('./screens/rank-result.js') },
  { id: 'RK4', path: '/rank/board', title: '랭킹전 순위표', group: '독화 랭킹전', layout: 'focus', tab: 'play', back: '#/play',
    summary: '4종 놀이 30명 리그 순위표, 승급·유지 구역, 지난주, 명예의 전당', load: () => import('./screens/rank-board.js') },
];

export const ROUTE_MAP = new Map(ROUTES.map((r) => [r.path, r]));

/** 동적 경로(/help/inquiries/:id)와 리다이렉트를 포함한 공용 라우트 매칭 */
export function matchRoute(rawPath) {
  let path = rawPath || '/today';
  if (path === '/explore') path = '/practice/situation';
  if (path === '/settings/help') path = '/help/contact'; // 옛 '문의 및 리뷰' 중간 화면은 없앴다
  if (path === '/help/contact/done' || path === '/help/inquiries') path = '/help/contact'; // 접수 확인·내 문의 목록은 문의하기 화면의 '내 문의' 칸으로 합쳤다(?tab=mine)
  if (path === '/records/hard-words') path = '/practice/review'; // 어려웠던 말은 복습 한 곳으로 합쳤다(12-15)
  if (path === '/play/doka') path = '/play';
  if (path === '/play/cafe') path = '/play/situation';
  if (path === '/practice/my-situation/preview') path = '/practice/my-situation'; // FX5: 설정+미리보기 한 화면
  const direct = ROUTE_MAP.get(path);
  if (direct) return { route: direct, params: {}, canonicalPath: path };
  if (path.startsWith('/help/inquiries/')) {
    const id = path.slice('/help/inquiries/'.length);
    if (id && !id.includes('/')) {
      const route = ROUTE_MAP.get('/help/inquiries/:id');
      if (route) return { route, params: { id: decodeURIComponent(id) }, canonicalPath: path };
    }
  }
  return { route: undefined, params: {}, canonicalPath: path };
}
