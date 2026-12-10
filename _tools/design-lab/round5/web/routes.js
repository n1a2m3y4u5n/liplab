// 립랩 5바퀴 · 32화면 라우트 표 (round3/plan/ia.md 4절과 1:1 일치)
// layout:
//   'tab'     1층 최상위 (아래 5탭 / PC 사이드바)
//   'sub'     2층 세부 (아래 5탭 / PC 사이드바 + 머리글 뒤로 단추)
//   'focus'   문제 풀이 집중 화면 (탭·사이드바 숨김 + 위 진행 막대)
//   'full'    전체 화면 (완료·큰 글씨 보여 주기·마주 보고 글로)
//   'onboard' 처음 시작 · 정도 분류 (탭·사이드바 숨김 + 건너뛰기)

import { appHeader, button, esc } from './components.js';

export const ROUTES = [
  // 0층 · 시작·정도 분류 (5)
  { id: 'O1', path: '/onboarding/welcome', title: '환영', group: '0층 · 시작과 정도 분류', layout: 'onboard',
    summary: '서비스 한 줄 소개, 비의료 고지, 정도 분류 시작', load: () => import('./screens/o1-welcome.js') },
  { id: 'O2', path: '/onboarding/level', title: '정도 분류 질문', group: '0층 · 시작과 정도 분류', layout: 'onboard',
    summary: '기기·발병 시기·평소 듣기·주 의사소통·목표·하루 시간(한 화면 한 질문)', load: () => import('./screens/o2-level.js') },
  { id: 'O3', path: '/onboarding/audiogram', title: '오디오그램 입력', group: '0층 · 시작과 정도 분류', layout: 'onboard',
    summary: '건강정보 별도 동의 후 주파수별 역치 입력(선택)', load: () => import('./screens/o3-audiogram.js') },
  { id: 'O4', path: '/onboarding/sound-check', title: '비진단 소리 체크', group: '0층 · 시작과 정도 분류', layout: 'onboard',
    summary: '준비 → Ling-6 알아차리기 → 구별 → 낱말 → 소음 숫자', load: () => import('./screens/o4-sound-check.js') },
  { id: 'O5', path: '/onboarding/result', title: '내 시작점 결과', group: '0층 · 시작과 정도 분류', layout: 'onboard',
    summary: '접근 밴드(0~4) + 첫 20자모 소리 지도 + 첫 5분 연습 시작', load: () => import('./screens/o5-result.js') },

  // 1층 · 최상위 하단 5탭 + 헤더 설정 (5)
  { id: 'T1', path: '/today', title: '오늘', group: '1층 · 하단 5탭과 설정', layout: 'tab', tab: 'today',
    summary: '오늘 맞춤 추천 1개 바로 시작, 4유형 바로가기, 이번 주·복습/숙제', load: () => import('./screens/t1-today.js') },
  { id: 'T2', path: '/practice', title: '연습', group: '1층 · 하단 5탭과 설정', layout: 'tab', tab: 'practice',
    summary: '수준 맞춤 추천 + 4대 유형(듣기·독화·말하기·상황 대화) 직접 선택', load: () => import('./screens/t2-practice.js') },
  { id: 'T3', path: '/cards', title: '카드', group: '1층 · 하단 5탭과 설정', layout: 'tab', tab: 'cards',
    summary: '직접 입력 큰 글씨 + 자주 쓰는 대화 카드 6장 + 마주 보고 글로·함께 카드', load: () => import('./screens/t3-cards.js') },
  { id: 'T4', path: '/records', title: '기록', group: '1층 · 하단 5탭과 설정', layout: 'tab', tab: 'records',
    summary: '네 유형 진척, 연습 달력, 헷갈린 짝, 어려웠던 말 모음, 병원 보고서', load: () => import('./screens/t4-records.js') },
  { id: 'H1', path: '/settings', title: '설정', group: '1층 · 하단 5탭과 설정', layout: 'tab', tab: 'settings',
    summary: '내 정도 프로필, 접근성 빠른 조절, 숙제 연결, 요금제, 데이터', load: () => import('./screens/h1-settings.js') },

  // 2층 · 연습 실행 (8)
  { id: 'P1', path: '/practice/listen', title: '듣기 문제', group: '2층 · 연습 실행', layout: 'focus', back: '#/today',
    summary: '소리 재생·연속 파형·2~4지 보기 → 비교 듣기 → 3D 힌트 → 소리만 재시험', load: () => import('./screens/p1-listen.js') },
  { id: 'P2', path: '/practice/listen/units', title: '듣기 단계 상세', group: '2층 · 연습 실행', layout: 'sub', tab: 'practice', back: '#/practice',
    summary: '1~8단계 대조 목록·조건(속도·소음) 직접 선택', load: () => import('./screens/p2-listen-units.js') },
  { id: 'P3', path: '/practice/lipread', title: '독화 문제', group: '2층 · 연습 실행', layout: 'focus', back: '#/practice',
    summary: '실시간 3D 얼굴 무대·시작/끝 재생·0.75배속·글자 병기·보기 선택', load: () => import('./screens/p3-lipread.js') },
  { id: 'P4', path: '/practice/lipread/compare', title: '독화 비교·아무 말 입모양', group: '2층 · 연습 실행', layout: 'sub', tab: 'practice', back: '#/practice',
    summary: 'ㅍ·ㅗ/ㅜ/ㅠ 나란히 비교 및 입력 문장 3D 입모양 보기', load: () => import('./screens/p4-lipread-compare.js') },
  { id: 'P5', path: '/practice/speak', title: '말하기 연습', group: '2층 · 연습 실행', layout: 'focus', back: '#/practice',
    summary: '목표 대비 실시간 높낮이 선·크기 막대·형태 피드백·재녹음', load: () => import('./screens/p5-speak.js') },
  { id: 'P6', path: '/practice/situation', title: '상황 대화 연습', group: '2층 · 연습 실행', layout: 'sub', tab: 'practice', back: '#/practice',
    summary: '맨 위 한 줄 입력으로 내 상황 만들기 + 대표 장소 대화 연습', load: () => import('./screens/p6-situation.js') },
  { id: 'P7', path: '/practice/review', title: '복습 세션', group: '2층 · 연습 실행', layout: 'focus', back: '#/today',
    summary: '간격 반복(FSRS) 헷갈린 소리 쌍 집중 재시험', load: () => import('./screens/p7-review.js') },
  { id: 'P8', path: '/practice/complete', title: '연습 완료', group: '2층 · 연습 실행', layout: 'full', back: '#/today',
    summary: '새로 익숙해진 소리, 구체 칭찬, 5단계 힘듦 평정, 내일 복습 예약', load: () => import('./screens/p8-complete.js') },
  { id: 'P9-1', path: '/practice/my-situation', title: '내 상황 만들기', group: '2층 · 연습 실행', layout: 'sub', tab: 'practice', back: '#/practice/situation',
    summary: '왼쪽 상황·역할·난이도·길이 / 오른쪽 대화 미리 보기(휴대폰은 접기), 대화 연습 시작', load: () => import('./screens/p9-setup.js') },
  { id: 'P9-2', path: '/practice/my-situation/loading', title: '대화 만드는 중', group: '2층 · 연습 실행', layout: 'full', back: '#/practice/my-situation',
    summary: 'L1 물이 차오름 로딩 화면', load: () => import('./screens/p9-loading.js') },
  { id: 'P9-4', path: '/practice/my-situation/play', title: '내 상황 대화 연습', group: '2층 · 연습 실행', layout: 'focus', back: '#/practice/my-situation?made=1',
    summary: '상대 차례 3D 얼굴·자막 3단계·이해 확인, 내 차례 녹음·참고 높낮이 선·대화 카드', load: () => import('./screens/p9-play.js') },
  { id: 'P9-5', path: '/practice/my-situation/done', title: '내 상황 연습 마침', group: '2층 · 연습 실행', layout: 'full', back: '#/practice/my-situation',
    summary: '다시 하기, 대화 카드로 저장, 어려웠던 말 복습, 기기 내 목록 저장', load: () => import('./screens/p9-done.js') },

  // 2층 · 카드 세부 (4)
  { id: 'C1', path: '/cards/show', title: '큰 글씨 보여 주기', group: '2층 · 카드 세부', layout: 'full', back: '#/cards',
    summary: '화면 가득 큰 글씨, 상대 쪽 180° 뒤집기, 화면 꺼짐 방지', load: () => import('./screens/c1-card-show.js') },
  { id: 'C2', path: '/cards/edit', title: '카드 만들기·편집', group: '2층 · 카드 세부', layout: 'sub', tab: 'cards', back: '#/cards',
    summary: '자주 쓰는 문장 추가·수정·순서 변경', load: () => import('./screens/c2-card-edit.js') },
  { id: 'C3', path: '/cards/across', title: '마주 보고 글로', group: '2층 · 카드 세부', layout: 'full', back: '#/cards',
    summary: '상하 분할 대화 + 지원 기기 한정 기기 안 받아 적기(미저장)', load: () => import('./screens/c3-across.js') },
  { id: 'C4', path: '/cards/together', title: '함께 카드', group: '2층 · 카드 세부', layout: 'sub', tab: 'cards', back: '#/cards',
    summary: '나와 대화하는 법 편집·링크 공유(로그인 없이 열람)', load: () => import('./screens/c4-together.js') },
  { id: 'C5', path: '/cards/view', title: '함께 카드 보기', group: '2층 · 카드 세부', layout: 'full', back: '#/today',
    summary: '링크로 받은 나와 대화하는 법을 로그인 없이 열어 보기', load: () => import('./screens/c5-card-view.js') },

  // 2층 · 기록 세부 (4)
  { id: 'R1', path: '/records/sound-map', title: '20자모 소리 지도 상세', group: '2층 · 기록 세부', layout: 'sub', tab: 'records', back: '#/records',
    summary: '자모별 첫 시도 정답률·혼동 짝 확인·바로 연습 진입', load: () => import('./screens/r1-sound-map.js') },
  { id: 'R2', path: '/records/trends', title: '주간·전이 추이', group: '2층 · 기록 세부', layout: 'sub', tab: 'records', back: '#/records',
    summary: '새 목소리·소음 조건 전이 결과와 힘듦 추이', load: () => import('./screens/r2-trends.js') },
  { id: 'R3', path: '/records/hard-words', title: '어려웠던 말 모음', group: '2층 · 기록 세부', layout: 'sub', tab: 'records', back: '#/records',
    summary: '연습 중 표시해 둔 낱말과 문장 목록, 찾기, 묶어서 복습하기', load: () => import('./screens/r3-hard-words.js') },
  { id: 'R4', path: '/records/report', title: '병원 제출 보고서', group: '2층 · 기록 세부', layout: 'sub', tab: 'records', back: '#/records',
    summary: '최근 4주 연습·헷갈린 짝·조건별 기록 1장 인쇄·공유', load: () => import('./screens/r4-report.js') },

  // 2층 · 설정 세부 (6)
  { id: 'S1', path: '/settings/profile', title: '내 듣기 프로필·체크 다시', group: '2층 · 설정 세부', layout: 'sub', tab: 'settings', back: '#/settings',
    summary: '내 듣기 프로필 수정, 4주 주기 비진단 소리 체크 재실시', load: () => import('./screens/s1-profile.js') },
  { id: 'S2', path: '/settings/accessibility', title: '보기·접근성 설정', group: '2층 · 설정 세부', layout: 'sub', tab: 'settings', back: '#/settings',
    summary: '글자 크기, 큰 버튼, 무음 시각 전용, 기본 속도, 자동 재생, 좌우 밸런스, 움직임 줄이기', load: () => import('./screens/s2-accessibility.js') },
  { id: 'S4', path: '/settings/homework', title: '선생님·보호자 숙제', group: '2층 · 설정 세부', layout: 'sub', tab: 'settings', back: '#/settings',
    summary: '연결 코드 입력·동의, 배정 과제 확인', load: () => import('./screens/s4-homework.js') },
  { id: 'S5', path: '/settings/plans', title: '요금제', group: '2층 · 설정 세부', layout: 'sub', tab: 'settings', back: '#/settings',
    summary: '베타 전부 무료 안내 / 출시 후 기본·플러스·가족·치료사·나눔 요금', load: () => import('./screens/s5-plans.js') },
  { id: 'S6', path: '/settings/account', title: '계정·내 데이터', group: '2층 · 설정 세부', layout: 'sub', tab: 'settings', back: '#/settings',
    summary: '가입/로그인, 건강정보 동의 철회, 표/전체 기록 파일 내보내기, 계정 삭제', load: () => import('./screens/s6-account.js') },
  { id: 'S7', path: '/settings/help', title: '도움말 · 피드백 · 약관', group: '2층 · 설정 세부', layout: 'sub', tab: 'settings', back: '#/settings',
    summary: '자주 묻는 질문, 의견 보내기, 이용 약관과 개인정보 처리 안내', load: () => import('./screens/s7-help.js') },

  // 인증 · 로그인·가입·복구 (4)
  { id: 'AU1', path: '/auth', title: '로그인', group: '인증 · 로그인과 계정', layout: 'onboard', back: '#/today',
    summary: '앱 첫 관문: 카카오·네이버·구글·애플 로그인, 이메일로 계속', load: () => import('./screens/au-start.js') },
  { id: 'AU2', path: '/auth/email', title: '이메일 로그인', group: '인증 · 로그인과 계정', layout: 'onboard', back: '#/auth',
    summary: '이메일·비밀번호 가입과 로그인, 비밀번호 보기, 칸별 오류 안내', load: () => import('./screens/au-email.js') },
  { id: 'AU3', path: '/auth/reset', title: '계정 복구', group: '인증 · 로그인과 계정', layout: 'onboard', back: '#/auth/email',
    summary: '비밀번호 찾기 안내와 삭제 예정 계정 되살리기', load: () => import('./screens/au-reset.js') },
  { id: 'AU4', path: '/auth/done', title: '로그인 완료', group: '인증 · 로그인과 계정', layout: 'full', back: '#/today',
    summary: '로그인·가입 완료 후 원래 자리로 돌아가기(지나가는 화면)', load: () => import('./screens/au-done.js') },

  // 고객 지원 · 문의 (4)
  { id: 'CS1', path: '/help/contact', title: '문의하기', group: '지원 · 문의', layout: 'sub', tab: 'settings', back: '#/settings/help',
    summary: '유형 6종, 글로 문의 쓰기, 그림 첨부, 화면 정보 선택 전송', load: () => import('./screens/cs-contact.js') },
  { id: 'CS2', path: '/help/contact/done', title: '문의 접수 완료', group: '지원 · 문의', layout: 'full', back: '#/settings/help',
    summary: '접수 번호, 답장 받는 곳, 비로그인 확인 링크', load: () => import('./screens/cs-done.js') },
  { id: 'CS3', path: '/help/inquiries', title: '내 문의', group: '지원 · 문의', layout: 'sub', tab: 'settings', back: '#/settings/help',
    summary: '내 문의 목록(상태 칩, 줄 높이 고정) 및 접수 번호 찾기', load: () => import('./screens/cs-list.js') },
  { id: 'CS4', path: '/help/inquiries/:id', title: '문의 내용', group: '지원 · 문의', layout: 'sub', tab: 'settings', back: '#/help/inquiries',
    summary: '문의 대화형 상세 및 추가 질문 보내기', load: () => import('./screens/cs-detail.js') },

  // 예외 · 오류와 오프라인 (1)
  { id: 'E1', path: '/error', title: '연결 안내', group: '예외 · 오류와 오프라인', layout: 'full', back: '#/today',
    summary: '오프라인·불러오기 실패·없는 경로 안내와 복구', load: () => import('./screens/e1-error.js') },

  // VIS4 · 스토리 모드 · 놀이 · 독화 랭킹전 (12)
  { id: 'ST1', path: '/story', title: '스토리 모드', group: '스토리 모드', layout: 'sub', tab: 'practice', back: '#/practice',
    summary: '시즌 표지, 이어 보기, 다음 화 공개 예정', load: () => import('./screens/story-seasons.js') },
  { id: 'ST2', path: '/story/intro', title: '화 시작 장면', group: '스토리 모드', layout: 'full', back: '#/story',
    summary: '큰 2D 장면 그림과 등장인물', load: () => import('./screens/story-intro.js') },
  { id: 'ST3', path: '/story/play', title: '이야기 진행', group: '스토리 모드', layout: 'focus', back: '#/story',
    summary: '3D 얼굴·소리, 답 고르기와 되묻기 분기, 틀려도 다시 말해 줌', load: () => import('./screens/story-play.js') },
  { id: 'ST4', path: '/story/done', title: '화 마침', group: '스토리 모드', layout: 'full', back: '#/story',
    summary: '어려운 말 복습 자동 등록 및 다음 화 열기', load: () => import('./screens/story-done.js') },
  { id: 'G0', path: '/play', title: '놀이', group: '놀이 · 즐길 콘텐츠', layout: 'tab', tab: 'play',
    summary: '대표 놀이 3종, 가볍게 즐기는 놀이 4종, 4종 놀이 랭킹', load: () => import('./screens/play-hub.js') },
  { id: 'G1', path: '/play/quiz', title: '60초 입모양 퀴즈', group: '놀이 · 즐길 콘텐츠', layout: 'focus', tab: 'play', back: '#/play',
    summary: '연습용 캐주얼 퀴즈: 3D 얼굴과 큰 보기 4개, 60초 고리, 콤보 · 랭킹은 독화 랭킹전', load: () => import('./screens/play-quiz.js') },
  { id: 'G2', path: '/play/ball', title: '목소리 공 띄우기', group: '놀이 · 즐길 콘텐츠', layout: 'focus', tab: 'play', back: '#/play',
    summary: '목소리 높낮이에 따라 공이 오르내리며 거리 기록', load: () => import('./screens/play-ball.js') },
  { id: 'G3S', path: '/play/situation', title: '소음 속 손님 응대', group: '놀이 · 즐길 콘텐츠', layout: 'focus', tab: 'play', back: '#/play',
    summary: '가게 8곳 손님 응대 게임 — 소음·속도가 단계마다 올라가요', load: () => import('./screens/play-situation.js') },
  { id: 'G5', path: '/play/route', title: '길 찾기 미션', group: '놀이 · 즐길 콘텐츠', layout: 'focus', tab: 'play', back: '#/play',
    summary: '2D 동네 지도에서 안내 음성을 듣고 목적지 찾기(40미션)', load: () => import('./screens/play-route.js') },
  { id: 'G6', path: '/play/twenty', title: '스무고개', group: '놀이 · 즐길 콘텐츠', layout: 'focus', tab: 'play', back: '#/play',
    summary: '2D 도카의 네·아니요 소리와 입모양으로 맞히는 150개 정답', load: () => import('./screens/play-twenty.js') },
  { id: 'G7', path: '/play/hidden', title: '소리 숨은그림', group: '놀이 · 즐길 콘텐츠', layout: 'focus', tab: 'play', back: '#/play',
    summary: '20개 생활 장면에서 들린 소리를 찾아 누르기·자막 모드', load: () => import('./screens/play-hidden.js') },
  { id: 'G8', path: '/play/riddle', title: '말 수수께끼·속담 잇기', group: '놀이 · 즐길 콘텐츠', layout: 'focus', tab: 'play', back: '#/play',
    summary: '앞말을 듣거나 입모양으로 보고 뒷말 고르기(120문항)', load: () => import('./screens/play-riddle.js') },
  { id: 'RK1', path: '/rank', title: '독화 랭킹전', group: '독화 랭킹전', layout: 'sub', tab: 'play', back: '#/play',
    summary: '입모양 랭킹의 유일한 곳 — 이번 주 시즌, 내 리그 배지, 참여 켜기(선택)', load: () => import('./screens/rank-entry.js') },
  { id: 'RK2', path: '/rank/play', title: '독화 랭킹전 경기', group: '독화 랭킹전', layout: 'focus', tab: 'play', back: '#/rank',
    summary: '소리 꺼짐 3D 얼굴 60초 공정 경기', load: () => import('./screens/rank-play.js') },
  { id: 'RK3', path: '/rank/result', title: '독화 랭킹전 결과', group: '독화 랭킹전', layout: 'full', tab: 'play', back: '#/rank',
    summary: '내 점수와 최고 기록, 내 리그 위아래 몇 명과 승급 예상', load: () => import('./screens/rank-result.js') },
  { id: 'RK4', path: '/rank/board', title: '놀이 랭킹 리더보드', group: '독화 랭킹전', layout: 'sub', tab: 'play', back: '#/play',
    summary: '4종 놀이 30명 리그 순위표, 승급·유지 구역, 지난주, 명예의 전당', load: () => import('./screens/rank-board.js') },
];

export const ROUTE_MAP = new Map(ROUTES.map((r) => [r.path, r]));

/** 동적 경로(/help/inquiries/:id)와 리다이렉트를 포함한 공용 라우트 매칭 */
export function matchRoute(rawPath) {
  let path = rawPath || '/today';
  if (path === '/explore') path = '/practice/situation';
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

/** 2단계 작업자가 채울 화면 자리 공용 틀 */
export function placeholder({ id, title, summary, back, layout }) {
  const showHeader = layout === 'tab' || layout === 'sub' || layout === 'full';
  const head = showHeader
    ? appHeader({ title, back, settings: layout === 'tab' && id !== 'H1' })
    : '';
  return `<div class="page">
    ${head}
    <section class="placeholder" aria-label="${esc(title)} 자리">
      <p class="placeholder__id">${esc(id)}</p>
      <h2 class="placeholder__title">${esc(title)}</h2>
      <p class="placeholder__mark">2단계에서 채움</p>
      ${summary ? `<p class="t-meta" style="max-width:34ch;margin-top:4px">${esc(summary)}</p>` : ''}
      ${layout === 'onboard' || layout === 'full' ? `<div style="margin-top:16px;width:100%;max-width:260px">${button({ label: '오늘 화면으로', variant: 'secondary', block: true, href: '#/today' })}</div>` : ''}
    </section>
  </div>`;
}
