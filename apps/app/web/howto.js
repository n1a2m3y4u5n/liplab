// 립랩 5바퀴 · 친절한 두 겹 사용법 (소개 카드 + 화면 위 짚어 주기) (howto.js)
// - 1겹: 2D 도카가 안내하는 이 화면 소개 카드 (PC 640px 안팎 / 휴대폰 넉넉한 아래 시트)
// - 2겹: '화면에서 알려 주기'를 누르면 실제 화면 요소를 밝게 뚫어 순서대로 짚어 줌(howto-coach.js)
// - 규칙: '이제 보지 않기'를 누른 것만 숨김, 닫기/'바로 시작'은 다음에 또 뜸, 머리줄 '?'로 다시 열기.
// - 화면 파일(screens/*.js)은 고치지 않는다.

import { matchRoute } from './routes.js';
import { icon, doka, toast, esc } from './components.js';
import { reducedMotion } from './motion.js';
import { isExhibit, hasSeenGuide, markGuideSeen } from './exhibit.js';
import {
  startCoachTour,
  stopCoachTour,
  isCoachActive,
  resolveAvailableSteps,
  getLastCoachStats,
} from './howto-coach.js';

const STORAGE_KEY = 'liplab.howto.hidden';
const APP_INTRO_ID = 'app-intro';

// 로그인·결과·로딩·오류·온보딩·문의·설정은 자동으로 띄우지 않는다.
const AUTO_EXCLUDED_PATHS = new Set([
  '/auth', '/auth/email', '/auth/reset', '/auth/done',
  '/help/contact', '/help/contact/done', '/help/inquiries', '/help/inquiries/:id',
  '/onboarding/welcome',
  '/onboarding/level',
  '/onboarding/audiogram',
  '/onboarding/sound-check',
  '/onboarding/result',
  '/practice/complete',
  '/practice/my-situation/loading',
  '/practice/my-situation/done',
  '/error',
  '/story/done',
  '/rank/result',
  '/play/doka',
  '/settings',
  '/settings/profile',
  '/settings/accessibility',
  '/settings/homework',
  '/settings/plans',
  '/settings/account',
  '/settings/help',
]);

// 시간이 흐르거나 시작 전 화면이 있는 놀이·랭킹전: 시작 전 화면에서만 자동 표시
const TIMED_START_PATHS = new Set([
  '/rank/play',
  '/play/quiz',
  '/play/ball',
  '/play/cafe',
  '/play/situation',
  '/play/route',
  '/play/twenty',
  '/play/hidden',
  '/play/riddle',
]);

/* ───────────────────────── 저장소 (막혀도 오류 0) ───────────────────────── */

const memoryHidden = new Set();

function readHiddenSet() {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return new Set(memoryHidden);
    const arr = JSON.parse(raw);
    if (Array.isArray(arr)) {
      memoryHidden.clear();
      arr.forEach((id) => { if (typeof id === 'string' && id) memoryHidden.add(id); });
    }
  } catch {
    // 저장소 차단 환경에서는 메모리 목록 유지
  }
  return new Set(memoryHidden);
}

function saveHiddenSet(set) {
  memoryHidden.clear();
  set.forEach((id) => memoryHidden.add(id));
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify([...set]));
  } catch {
    // 저장소 차단 환경 무시
  }
}

function isHidden(id) {
  // 전시 모드: 저장된 '이제 보지 않기'는 무시하고, 이번 방문에 이미 본 것만 숨긴다.
  if (isExhibit()) return hasSeenGuide(id);
  return readHiddenSet().has(id);
}

function hideGuide(id) {
  if (isExhibit()) { markGuideSeen(id); return; }
  const s = readHiddenSet();
  s.add(id);
  saveHiddenSet(s);
}

/* ───────────────────────── 37개 화면 + 앱 전체 사용법 사전 ───────────────────────── */
// 모든 항목: 1겹 소개(label, greeting, pose, title, desc, flow) + 2겹 짚기(steps[])
// - 쉬운 말, 존댓말, 한 문장 25자 안팎
// - 쉬운 말, 존댓말, 한 문장 25자 안팎, 비의료 원칙, 말하기는 '참고'만

const APP_INTRO_GUIDE = {
  id: APP_INTRO_ID,
  label: '립랩 처음 안내',
  tone: 'brand',
  pose: 'happy',
  greeting: '처음이시죠? 같이 둘러볼게요',
  title: '소리가 눈에 보이는 연습실, 립랩이에요',
  desc: '소리가 잘 안 들려도 입모양과 글자로 연습해요. 하루 5분만 가볍게 시작하면 돼요. 막히면 위 물음표 단추를 언제든 눌러 주세요.',
  flow: ['다섯 메뉴 보기', '글자·속도 설정', '오늘 할 일'],
  steps: [
    {
      selector: 'aside.sidebar .nav-item[data-tab="today"], nav.tabbar .tab-item[data-tab="today"]',
      targetLabel: '오늘 메뉴',
      title: '여기는 ‘오늘’이에요',
      body: '앱을 열면 매일 여기로 와요. 오늘 해 볼 5분 연습을 바로 보여 드려요.',
      prefer: 'right',
    },
    {
      selector: 'aside.sidebar .nav-item[data-tab="practice"], nav.tabbar .tab-item[data-tab="practice"]',
      targetLabel: '연습 메뉴',
      title: '여기는 ‘연습’이에요',
      body: '듣기·입모양 보기·말하기·상황 대화를 골라 연습해요. 소리 없이도 할 수 있어요.',
      prefer: 'right',
    },
    {
      selector: 'aside.sidebar .nav-item[data-tab="play"], nav.tabbar .tab-item[data-tab="play"]',
      targetLabel: '놀이 메뉴',
      title: '여기는 ‘놀이’예요',
      body: '입모양 퀴즈(연습용)나 스무고개처럼 가볍게 즐기는 놀이가 모여 있어요.',
      prefer: 'right',
    },
    {
      selector: 'aside.sidebar .nav-item[data-tab="cards"], nav.tabbar .tab-item[data-tab="cards"]',
      targetLabel: '카드 메뉴',
      title: '여기는 ‘카드’예요',
      body: '병원이나 카페에서 자주 쓰는 말을 큰 글씨로 바로 보여 줄 수 있어요.',
      prefer: 'right',
    },
    {
      selector: 'aside.sidebar .nav-item[data-tab="records"], nav.tabbar .tab-item[data-tab="records"]',
      targetLabel: '기록 메뉴',
      title: '여기는 ‘기록’이에요',
      body: '연습한 날과 헷갈린 소리를 모아 봐요. 병원 참고용 보고서도 만들어요.',
      prefer: 'right',
    },
    {
      selector: 'aside.sidebar .nav-item[data-tab="settings"], .app-header a[href="#/settings"]',
      targetLabel: '설정',
      title: '글자 크기와 속도는 ‘설정’에 있어요',
      body: '글자가 작거나 말이 빠르면 여기서 키우고 천천히 맞출 수 있어요.',
      prefer: 'right',
    },
    {
      selector: '.v4-t1-hero, .v4-surface, #view section',
      targetLabel: '오늘의 연습',
      title: '이제 ‘오늘 할 일’부터 시작해 봐요',
      body: '하루 한 번, 여기 추천 연습만 눌러도 충분해요. 언제든 천천히 해 보세요.',
      prefer: 'left',
    },
  ],
};

const PLAY_SITUATION_GUIDE = {
  id: 'play-situation',
  label: '소음 속 손님 응대 안내',
  tone: 'talk',
  pose: 'cheer',
  greeting: '현장처럼 가볍게 연습해요',
  title: '카페·약국 등 8곳의 주문을 알아들어요',
  desc: '시끄러운 곳에서 손님 말을 알아듣는 놀이예요. 한 판은 금방 끝나요. 안 들리면 자막 힌트를 켜서 볼 수 있어요.',
  flow: ['장소 고르기', '기록 보기', '시작하기'],
  steps: [
    {
      selector: '.gm1-sit-grid',
      targetLabel: '가게 8곳 목록',
      title: '연습할 장소를 먼저 골라요',
      body: '카페, 편의점, 약국, 은행 등 8곳 중에서 마음에 드는 곳을 골라 보세요.',
    },
    {
      selector: 'button.gm1-sit-tile[data-sit-pick="pharmacy"], button.gm1-sit-tile',
      targetLabel: '장소 선택 단추',
      title: '지금 ‘약국’을 한 번 눌러 보세요',
      body: '장소를 누르면 아래 시작 단추가 그 장소 이름으로 바로 바뀌어요.',
      tryIt: true,
    },
    {
      selector: '#gs-start',
      targetLabel: '손님 맞이 시작 단추',
      title: '준비되면 여기서 시작해요',
      body: '누르면 손님이 말을 걸어와요. 막히면 다시 듣기와 자막을 켜면 돼요.',
    },
  ],
};

const SCREEN_GUIDES = {
  // ── 1층 · 하단 5탭 ──
  '/today': {
    id: 'today',
    label: '오늘 화면 안내',
    tone: 'brand',
    pose: 'happy',
    greeting: '오늘도 반가워요! 같이 살펴볼게요',
    title: '오늘 해 볼 5분 연습이 준비돼 있어요',
    desc: '뭘 할지 고민하지 않아도 맞춤 연습을 올려 드려요. 한 판은 약 5분이면 끝나요. 소리가 안 들려도 소리 그림과 힌트로 풀 수 있어요.',
    flow: ['오늘 연습 보기', '비교 듣기 해 보기', '내 선명도 보기'],
    steps: [
      {
        selector: '.v4-t1-hero',
        targetLabel: '오늘의 추천 연습 카드',
        title: '여기가 오늘의 추천 연습이에요',
        body: '최근에 헷갈린 소리를 맞춰 골라 두었어요. 5분이면 한 판이 끝나요.',
        prefer: 'right',
      },
      {
        selector: '#btn-t1-compare',
        targetLabel: '비교 듣기 단추',
        title: '먼저 두 소리를 비교해 보세요',
        body: '비슷한 소리가 어떻게 다른지 바로 들려줘요. 지금 눌러 보셔도 좋아요.',
        tryIt: true,
      },
      {
        selector: '.v4-t1-hero__btns .btn-primary',
        targetLabel: '5분 연습 시작 단추',
        title: '이 단추를 누르면 바로 시작해요',
        body: '파란 큰 단추를 누르면 오늘 연습으로 들어가요. 중간에 쉬어도 괜찮아요.',
      },
      {
        selector: '.v4-open-card',
        targetLabel: '소리 지도 선명도 카드',
        title: '내가 익숙해진 소리를 한눈에 봐요',
        body: '연습이 쌓일수록 숫자가 올라가요. ‘기록’을 누르면 자세히 볼 수 있어요.',
      },
      {
        selector: '.v4-t1-hub-tiles',
        targetLabel: '이번 주 테마와 이야기 이어 보기',
        title: '테마 표현과 이야기도 바로 열어요',
        body: '계절 표현이나 보던 이야기가 있을 때 여기서 한 번에 이어 볼 수 있어요.',
      },
    ],
  },

  '/practice': {
    id: 'practice',
    label: '연습 화면 안내',
    tone: 'listen',
    pose: 'happy',
    greeting: '원하는 연습을 골라 볼게요',
    title: '듣기·독화·말하기·상황 대화 중 골라요',
    desc: '네 가지 연습 중 오늘 하고 싶은 걸 고르는 곳이에요. 소리 없이 입모양만 연습할 수도 있어요. 막히면 위 물음표를 눌러 보세요.',
    flow: ['연습 종류 고르기', '추천 이어하기', '단계별 골라 풀기'],
    steps: [
      {
        selector: '#t2-types',
        targetLabel: '네 가지 연습 선택 줄',
        title: '위에서 연습 종류를 골라요',
        body: '듣기, 독화(입모양), 말하기, 상황 대화 네 가지가 나란히 있어요.',
      },
      {
        selector: 'button.hub-type-tile[data-type="lips"]',
        targetLabel: '독화 단추',
        title: '지금 ‘독화’를 눌러 바꿔 보세요',
        body: '소리 없이 입모양만 보는 연습이에요. 누르면 아래 화면이 바로 바뀌어요.',
        tryIt: true,
      },
      {
        selector: '#btn-t2-start',
        targetLabel: '추천 연습 시작 단추',
        title: '추천 단계는 여기서 바로 시작해요',
        body: '지금 내 수준에 맞는 단계를 올려 두었어요. 한 판은 약 5분이에요.',
      },
      {
        selector: '#t2-slot section.card, .v4-stepper-row',
        targetLabel: '단계별 흐름 목록',
        title: '원하는 단계를 직접 고를 수도 있어요',
        body: '쉬운 단계부터 실생활 소음 단계까지 언제든 골라 다시 풀 수 있어요.',
      },
      {
        selector: isExhibit() ? '.v4-lane-card[data-type="talk"]' : '.v4-lane-card[data-type="story"], .v4-lane-card',
        targetLabel: isExhibit() ? '상황별 대화 바로가기' : '스토리와 상황별 대화 바로가기',
        title: isExhibit() ? '상황 대화도 여기 있어요' : '이야기 모드와 상황 대화도 여기 있어요',
        body: isExhibit() ? '병원·카페 같은 실제 상황 대화를 아래에서 바로 연습할 수 있어요.' : '드라마처럼 대화하는 스토리 모드도 아래에서 바로 들어갈 수 있어요.',
      },
    ],
  },

  '/play': {
    id: 'play',
    label: '놀이 화면 안내',
    tone: 'lips',
    pose: 'cheer',
    greeting: '재미있게 즐기며 익혀 봐요',
    title: '부담 없이 즐기는 7가지 놀이가 있어요',
    desc: '퀴즈·스무고개·길 찾기처럼 게임처럼 푸는 곳이에요. 한 판은 1~3분이면 끝나요. 소리 없이 자막과 입모양으로도 다 즐길 수 있어요.',
    flow: ['대표 놀이 고르기', '가벼운 놀이 보기', '랭킹 살펴보기'],
    steps: [
      {
        selector: 'a.v4-game-card',
        targetLabel: '대표 놀이 카드',
        title: '위는 대표 놀이 세 가지예요',
        body: '입모양 퀴즈(연습용), 목소리 공 띄우기, 소음 속 손님 응대를 바로 열 수 있어요.',
      },
      {
        selector: '.v4-extra-game-grid',
        targetLabel: '가볍게 즐기는 놀이 네 가지',
        title: '가볍게 즐기는 놀이도 네 가지 있어요',
        body: '길 찾기, 스무고개, 소리 숨은그림, 속담 잇기가 모여 있어요. 기록도 남아요.',
      },
      {
        selector: '.gm1-hub-rank-card',
        targetLabel: '놀이 랭킹 카드',
        title: '원하면 주간 랭킹에도 참여해요',
        body: '소리를 끄고 입모양만으로 공정하게 겨뤄요. 참여는 선택이라 안 해도 돼요.',
      },
    ],
  },

  '/cards': {
    id: 'cards',
    label: '카드 화면 안내',
    tone: 'brand',
    pose: 'happy',
    greeting: '밖에서 바로 쓸 수 있어요',
    title: '하고 싶은 말을 큰 글씨로 보여 줘요',
    desc: '병원·은행·카페에서 말하기 어려울 때 쓰는 화면이에요. 인터넷이 끊겨도 바로 열려요. 누르기만 하면 글자가 화면 가득 커져요.',
    flow: ['직접 글 쓰기', '자주 쓰는 말 누르기', '마주 보고 대화'],
    steps: [
      {
        selector: '#t3-text',
        targetLabel: '문장 입력 칸',
        title: '하고 싶은 말을 여기 적어요',
        body: '급할 때 짧은 말을 바로 적을 수 있어요. 적고 아래 단추를 누르면 커져요.',
      },
      {
        selector: '#t3-show',
        targetLabel: '화면 가득 크게 보여 주기 단추',
        title: '누르면 글자가 화면 가득 커져요',
        body: '상대에게 휴대폰을 그대로 보여 주면 돼요. 뒤집기 기능도 들어 있어요.',
      },
      {
        selector: '.dc3-tiles',
        targetLabel: '자주 쓰는 말 카드 6장',
        title: '자주 쓰는 말은 한 번만 눌러요',
        body: '‘천천히 말씀해 주세요’ 같은 카드를 누르면 바로 큰 글씨로 떠요.',
      },
      {
        selector: '.dc3-t3__left .list.is-card, .list.is-card',
        targetLabel: '마주 보고 글로와 함께 카드 목록',
        title: '마주 보고 글로 대화도 할 수 있어요',
        body: '상대와 글자를 주고받거나, 나와 대화하는 법 카드를 만들어 공유해요.',
      },
    ],
  },

  '/records': {
    id: 'records',
    label: '기록 화면 안내',
    tone: 'brand',
    pose: 'happy',
    greeting: '차곡차곡 쌓인 기록을 봐요',
    title: '익숙해진 소리와 헷갈린 짝을 모아 봐요',
    desc: '연습을 얼마나 했는지 한눈에 보는 곳이에요. 어떤 소리가 아직 어려운지 알려 드려요. 병원에 가져갈 1장 보고서도 여기서 열어요.',
    flow: ['선명도 확인', '소리 지도 보기', '헷갈린 짝 복습'],
    steps: [
      {
        selector: '.v4-t4-hero',
        targetLabel: '소리 지도 선명도 요약',
        title: '내 연습 흐름이 맨 위에 보여요',
        body: '익숙해진 소리 비율과 이번 달 연습 일수를 한눈에 확인할 수 있어요.',
      },
      {
        selector: 'button.dc3-map-tab[data-map-mode="lips"]',
        targetLabel: '독화 소리 지도 탭',
        title: '지금 ‘독화’를 눌러 바꿔 보세요',
        body: '듣기·독화·말하기별로 어떤 자모가 익숙한지 나눠서 볼 수 있어요.',
        tryIt: true,
      },
      {
        selector: '.dc3-review',
        targetLabel: '헷갈린 짝 상위 3 카드',
        title: '자주 헷갈린 짝만 바로 복습해요',
        body: '비슷해서 틀렸던 소리를 모아 두었어요. ‘복습’을 누르면 바로 연습해요.',
      },
      {
        selector: '.dc3-past-card',
        targetLabel: '지난 연습 기록 카드',
        title: '지난번 틀린 문항도 다시 풀어요',
        body: '날짜별 연습을 보고, 틀렸던 문제만 쏙 골라 다시 해 볼 수 있어요.',
      },
    ],
  },

  // ── 2층 · 연습 실행 ──
  '/practice/listen': {
    id: 'practice-listen',
    label: '듣기 문제 안내',
    tone: 'listen',
    pose: 'happy',
    greeting: '처음이시죠? 같이 해 볼게요',
    title: '소리와 파도 그림을 보고 글자를 골라요',
    desc: '들리는 소리에 맞는 글자를 고르는 연습이에요. 12문제면 한 판이 끝나요. 소리가 작거나 헷갈려도 다시 듣기와 입모양 힌트가 있어요.',
    flow: ['소리 그림 보기', '다시 듣기', '글자 고르기', '진행 막대'],
    steps: [
      {
        selector: '#listen-wave, .listen-wave-card',
        targetLabel: '소리 파도 그림',
        title: '소리를 눈으로도 함께 봐요',
        body: '소리가 나올 때 파도 모양이 그려져요. 첫소리와 모음 길이를 눈으로 봐요.',
        prefer: 'right',
      },
      {
        selector: '#btn-listen-play',
        targetLabel: '소리 재생 단추',
        title: '지금 이 단추를 눌러 다시 들어 보세요',
        body: '가운데 큰 단추를 누르면 소리가 다시 나와요. 몇 번이든 눌러도 괜찮아요.',
        tryIt: true,
      },
      {
        selector: '.listen-answer',
        targetLabel: '보기 글자 칸',
        title: '알맞은 글자를 여기서 눌러요',
        body: '맞다고 생각되는 글자를 눌러 보세요. 틀려도 두 소리를 비교해 들려드려요.',
        prefer: 'left',
      },
      {
        selector: '#btn-listen-vset',
        targetLabel: '보기 설정 단추',
        title: '안 들리면 천천히·입모양을 켜요',
        body: '여기 ‘보기 설정’에서 0.75배속이나 입모양 힌트를 언제든 켤 수 있어요.',
      },
      {
        selector: '#focus-progress, #focus-top',
        targetLabel: '위 진행 막대',
        title: '12문제면 한 판이 끝나요',
        body: '위 막대가 끝까지 차면 오늘 연습 완료예요. 왼쪽 X로 언제든 쉴 수 있어요.',
      },
    ],
  },

  '/practice/listen/units': {
    id: 'practice-listen-units',
    label: '듣기 단계 상세 안내',
    tone: 'listen',
    pose: 'happy',
    greeting: '내 속도에 맞춰 골라 볼게요',
    title: '단계와 속도·소음을 직접 정해요',
    desc: '생활 소리부터 자음·낱말·숫자까지 8단계가 있어요. 원하는 묶음만 골라 연습할 수 있어요. 느리게 듣거나 소음을 켜 볼 수도 있어요.',
    flow: ['단계 고르기', '속도 바꾸기', '묶음 선택'],
    steps: [
      {
        selector: '.p2-unit-btn[data-unit="L3"], .p2-unit-btn',
        targetLabel: '듣기 8단계 선택 단추',
        title: '위에서 원하는 단계를 골라요',
        body: '생활 소리부터 숫자 듣기까지 차례로 있어요. 아무 단계나 열 수 있어요.',
      },
      {
        selector: '#p2-speed button[data-speed="0.75"], #p2-speed',
        targetLabel: '0.75배 속도 단추',
        title: '지금 ‘0.75배’를 눌러 천천히 맞춰 보세요',
        body: '말이 빠르면 0.75배나 0.5배로 천천히 들을 수 있어요.',
        tryIt: true,
      },
      {
        selector: '#p2-noise',
        targetLabel: '조용한 곳과 생활 소음 선택',
        title: '조용한 곳과 생활 소음을 골라요',
        body: '익숙해지면 ‘생활 소음’을 켜서 실제 밖에서 듣는 것처럼 연습해요.',
      },
      {
        selector: '.prac-step-row.is-current, .prac-step-row',
        targetLabel: '대조 묶음 목록',
        title: '연습할 소리 짝을 눌러 시작해요',
        body: '마음에 드는 소리 짝을 누르거나 아래 시작 단추를 누르면 바로 풀어요.',
      },
    ],
  },

  '/practice/lipread': {
    id: 'practice-lipread',
    label: '독화 문제 안내',
    tone: 'lips',
    pose: 'happy',
    greeting: '처음이시죠? 같이 해 볼게요',
    title: '3D 입모양을 보고 말을 맞히는 연습이에요',
    desc: '소리가 없어도 입술 움직임만 보고 낱말을 익혀요. 8문제면 한 판이 끝나요. 잘 안 보이면 다시 보기와 천천히를 몇 번이든 누르세요.',
    flow: ['입모양 보기', '다시 보기·천천히', '보기 고르기', '진행 막대'],
    steps: [
      {
        selector: '.lip-canvas-wrap, #lip-3d-canvas',
        targetLabel: '3D 얼굴 입모양 화면',
        title: '여기 입모양을 봐요',
        body: '얼굴의 입술이 어떻게 벌어지고 다물어지는지 살펴보세요. 소리 없이도 돼요.',
        prefer: 'right',
      },
      {
        selector: '#lip-fp-replay',
        targetLabel: '다시 보기 단추',
        title: '지금 ‘다시 보기’를 눌러 보세요',
        body: '놓쳤거나 틀렸을 때 몇 번이든 다시 볼 수 있어요. 한 번 눌러 볼까요?',
        tryIt: true,
      },
      {
        selector: '.face-player-bar',
        targetLabel: '다시 보기·천천히·입 크게 조작 줄',
        title: '천천히·입 크게도 함께 써요',
        body: '‘천천히’는 느리게 보여 줘요. ‘입 크게’는 입술을 가까이 확대해 드려요.',
      },
      {
        selector: '.lip-answer-col .opt-grid, .lip-answer-col',
        targetLabel: '보기 4개',
        title: '아는 말을 여기서 눌러요',
        body: '입모양과 맞는 낱말 하나를 골라요. 틀려도 다시 보기로 한 번 더 볼 수 있어요.',
        prefer: 'left',
      },
      {
        selector: '#btn-lip-vset',
        targetLabel: '보기 설정 단추',
        title: '막히면 자막 힌트나 소리를 켜요',
        body: '여기 ‘보기 설정’에서 자막 힌트나 소리를 함께 켜고 연습할 수 있어요.',
      },
      {
        selector: '#focus-progress, #focus-top',
        targetLabel: '위 진행 막대',
        title: '8문제면 한 판이 끝나요',
        body: '위 막대가 끝까지 차면 완료예요. 쉬고 싶을 땐 왼쪽 X를 눌러 나가요.',
      },
    ],
  },

  '/practice/lipread/compare': {
    id: 'practice-lipread-compare',
    label: '입모양 비교 안내',
    tone: 'lips',
    pose: 'happy',
    greeting: '비슷한 입모양을 나란히 봐요',
    title: '헷갈리는 두 입모양을 나란히 비교해요',
    desc: '‘오’와 ‘우’처럼 비슷한 입술을 양쪽에서 동시에 보여 드려요. 시간 제한 없이 천천히 살펴봐요. 소리 없이 눈으로만 봐도 잘 보여요.',
    flow: ['두 입모양 비교', '천천히 보기', '다른 짝 고르기'],
    steps: [
      {
        selector: '.p4-dual-stage',
        targetLabel: '두 3D 입모양 비교 화면',
        title: '양쪽 입모양 차이를 한눈에 봐요',
        body: '왼쪽과 오른쪽이 차례로 움직여요. 입술이 얼마나 동그랗게 모이는지 비교해요.',
        prefer: 'right',
      },
      {
        selector: '#p4-fp-slow',
        targetLabel: '천천히 단추',
        title: '지금 ‘천천히’를 눌러 보세요',
        body: '속도를 늦추면 작은 입술 차이도 훨씬 또렷하게 보여요.',
        tryIt: true,
      },
      {
        selector: '.p4-pair-grid',
        targetLabel: '비교할 입모양 짝 목록',
        title: '궁금한 다른 짝을 골라 봐요',
        body: '‘바·마’, ‘아·어’처럼 헷갈리는 짝을 누르면 바로 바꿔서 보여 드려요.',
        prefer: 'left',
      },
      {
        selector: '#btn-p4-vset',
        targetLabel: '보기 설정 단추',
        title: '직접 쓴 문장도 입모양으로 봐요',
        body: '‘보기 설정’에서 아무 말 입력 모드로 바꾸면 원하는 문장도 보여 드려요.',
      },
    ],
  },

  '/practice/speak': {
    id: 'practice-speak',
    label: '말하기 연습 안내',
    tone: 'speak',
    pose: 'happy',
    greeting: '점수 부담 없이 편하게 말해요',
    title: '목소리 높낮이를 눈으로 보며 따라 말해요',
    desc: '글자를 보고 따라 말하면 내 목소리 선이 화면에 그려져요. 6문장이면 한 판이 끝나요. 점수 없이 참고용으로만 보여 드리니 안심하세요.',
    flow: ['따라 할 문장', '높낮이 선 보기', '본보기 듣기', '말하기 시작'],
    steps: [
      {
        selector: '.speak-phrase',
        targetLabel: '따라 말할 문장',
        title: '먼저 이 문장을 눈으로 읽어요',
        body: '일상에서 자주 쓰는 짧은 문장이 나와요. 천천히 마음속으로 읽어 보세요.',
      },
      {
        selector: '.speak-pitch-card',
        targetLabel: '목소리 높낮이 선 화면',
        title: '내 목소리가 선으로 그려져요',
        body: '연한 띠를 따라가면 자연스러워요. 평가가 아니라 참고용이라 부담 없어요.',
        prefer: 'right',
      },
      {
        selector: '#btn-speak-sample-pc, #btn-speak-sample-m',
        targetLabel: '본보기 듣기 단추',
        title: '지금 ‘본보기 듣기’를 눌러 보세요',
        body: '말하기 전에 본보기 소리를 먼저 들어 볼 수 있어요. 안 들려도 선을 보고 말해요.',
        tryIt: true,
      },
      {
        selector: '#btn-speak-mic-pc, #btn-speak-mic-m',
        targetLabel: '말하기 시작 단추',
        title: '이 단추를 누르고 따라 말해요',
        body: '누른 뒤 편한 목소리로 말해 보세요. 마음에 안 들면 몇 번이든 다시 말해요.',
      },
      {
        selector: '#focus-progress, #focus-top',
        targetLabel: '위 진행 막대',
        title: '6문장이면 한 판이 끝나요',
        body: '어려운 문장은 오른쪽 ‘보기 설정’에서 건너뛰고 다음으로 갈 수 있어요.',
      },
    ],
  },

  '/practice/situation': {
    id: 'practice-situation',
    label: '상황 대화 안내',
    tone: 'talk',
    pose: 'happy',
    greeting: '꼭 필요한 곳부터 연습해요',
    title: '병원·은행·식당 대화를 미리 익혀요',
    desc: '실제 장소에서 자주 나오는 말을 미리 연습하는 곳이에요. 못 들었을 때 정중하게 되묻는 말도 익혀요. 소리 없이 자막으로도 다 볼 수 있어요.',
    flow: ['상황 적기', '내 상황 만들기', '장소 고르기'],
    steps: [
      {
        selector: '#p6-make-input',
        targetLabel: '상황 입력 칸',
        title: '맨 위 칸에 겪을 일을 적어요',
        body: '‘다음 주 치과 스케일링’처럼 짧게 적고 ‘내 상황 만들기’를 누르면 대화가 만들어져요.',
      },
      {
        selector: '.p6-make__more',
        targetLabel: '역할·난이도까지 정하기 링크',
        title: '더 자세히 정하고 싶을 땐 여기예요',
        body: '역할과 난이도까지 고르는 화면으로 가요. 바로 만들어도 괜찮아요.',
      },
      {
        selector: '#p6-picker-grid',
        targetLabel: '장소 8곳 선택 타일',
        title: '자주 가는 장소를 골라 보세요',
        body: '병원, 은행, 식당, 약국 중 하나를 누르면 바로 표현 연습으로 들어가요.',
      },
      {
        selector: 'a.p6-place-tile[data-place-card="hospital"]',
        targetLabel: '병원 타일',
        title: '예시로 ‘병원’부터 눌러 볼 수 있어요',
        body: '접수부터 진료실까지 자주 쓰는 말과 되묻는 표현이 준비돼 있어요.',
      },
    ],
  },

  '/practice/review': {
    id: 'practice-review',
    label: '복습 화면 안내',
    tone: 'listen',
    pose: 'happy',
    greeting: '헷갈린 소리만 쏙 뽑았어요',
    title: '틀렸던 소리 짝만 모아 다시 풀어요',
    desc: '지난 연습에서 비슷해서 헷갈린 소리만 모았어요. 6문제라 2~3분이면 끝나요. 비교 듣기와 입모양 힌트를 쓰며 차근차근 익혀요.',
    flow: ['소리 그림 보기', '비교 듣기', '두 글자 중 고르기'],
    steps: [
      {
        selector: '#rev-wave, .listen-wave-card',
        targetLabel: '복습 소리 파도 그림',
        title: '소리와 파도 모양을 같이 봐요',
        body: '비슷한 두 소리의 파도 모양 차이를 눈으로 먼저 확인해 보세요.',
        prefer: 'right',
      },
      {
        selector: '#btn-rev-compare',
        targetLabel: '비교 듣기 단추',
        title: '지금 ‘비교 듣기’를 눌러 보세요',
        body: '헷갈린 두 글자를 나란히 들려줘요. 차이를 익힌 뒤 고르면 훨씬 쉬워요.',
        tryIt: true,
      },
      {
        selector: '.listen-answer',
        targetLabel: '보기 두 글자',
        title: '두 글자 중 맞는 쪽을 눌러요',
        body: '헷갈리면 ‘다시 듣기’를 몇 번이든 누르고 골라도 괜찮아요.',
        prefer: 'left',
      },
      {
        selector: '#btn-rev-vset',
        targetLabel: '보기 설정 단추',
        title: '느리게 듣기와 입모양 힌트도 있어요',
        body: '안 들릴 때는 여기 ‘보기 설정’에서 0.75배속이나 입모양을 켜 보세요.',
      },
    ],
  },

  '/practice/my-situation': {
    id: 'practice-my-situation',
    label: '내 상황 만들기 안내',
    tone: 'talk',
    pose: 'happy',
    greeting: '곧 겪을 일을 미리 연습해요',
    title: '앞으로 갈 상황을 적으면 대화를 만들어요',
    desc: '치과 예약이나 은행 업무처럼 곧 겪을 일을 미리 연습해요. 만들면 대본을 먼저 읽어 보고, 어려운 말도 담아 둘 수 있어요. 적은 내용은 이 기기 안에만 남아요.',
    flow: ['상황 적기', '난이도 정하기', '대본 미리 보기', '연습 시작'],
    steps: [
      {
        selector: '#p9-prompt-input',
        targetLabel: '연습할 상황 입력 칸',
        title: '여기에 겪을 상황을 짧게 적어요',
        body: '‘다음 주 치과 스케일링’처럼 편하게 적으면 알맞은 대화를 짜 드려요.',
      },
      {
        selector: 'button.p9-pick-tile[data-level="easy"], .p9-tile-grid',
        targetLabel: '난이도 쉽게 단추',
        title: '지금 ‘쉽게’를 눌러 난이도를 골라 보세요',
        body: '말 빠르기와 소음 정도를 정해요. ‘내 수준대로’를 두셔도 좋아요.',
        tryIt: true,
      },
      {
        selector: '#p9-summary',
        targetLabel: '미리 보기 요약 카드',
        title: '어떻게 만들어질지 여기서 확인해요',
        body: '장소와 대화 길이가 오른쪽에 정리돼요. 확인한 뒤 만들면 돼요.',
      },
      {
        selector: '#btn-p9-create',
        targetLabel: '대화 만들기 단추',
        title: '다 정했으면 ‘대화 만들기’를 눌러요',
        body: '누르면 잠시 뒤 대화 문장이 만들어져요. 같은 화면에서 바로 미리 볼 수 있어요.',
      },
      {
        selector: '.p9-bubbles',
        targetLabel: '미리 보기 대화 말풍선',
        title: '만들어진 대화를 먼저 읽어 봐요',
        body: '상대와 내가 나눌 말이에요. 마음에 안 드는 줄은 바꿀 수 있어요.',
        prefer: 'right',
      },
      {
        selector: 'button.p9-hard-word',
        targetLabel: '어려운 낱말 담기 단추',
        title: '밑줄 낱말을 눌러 담아 보세요',
        body: '어려운 낱말을 누르면 ‘어려웠던 말 모음’에 저장돼요.',
        tryIt: true,
      },
      {
        selector: '#btn-p9-start-play',
        targetLabel: '대화 연습 시작 단추',
        title: '준비되면 여기서 시작해요',
        body: '누르면 한 마디씩 주고받는 연습이 열려요. 쉬어 가도 괜찮아요.',
      },
    ],
  },

  '/practice/my-situation/play': {
    id: 'practice-my-situation-play',
    label: '내 상황 대화 안내',
    tone: 'talk',
    pose: 'happy',
    greeting: '실제처럼 천천히 주고받아요',
    title: '상대 입모양을 보고 알맞은 답을 골라요',
    desc: '만든 대화를 한 차례씩 연습하는 화면이에요. 6차례면 한 판이 끝나요. 못 들었어도 ‘다시 말해 주세요’ 단추가 있으니 안심하세요.',
    flow: ['입모양 보기', '다시 보기', '내용 고르기', '되묻기 단추'],
    steps: [
      {
        selector: '#p9-3d-stage, .p9-face-col',
        targetLabel: '3D 상대 얼굴 화면',
        title: '상대 얼굴의 입모양을 봐요',
        body: '상대가 말할 때 입모양과 자막이 함께 나와요. 소리 없이도 따라갈 수 있어요.',
        prefer: 'right',
      },
      {
        selector: '#p9-fp-replay',
        targetLabel: '다시 보기 단추',
        title: '지금 ‘다시 보기’를 눌러 보세요',
        body: '놓친 말은 몇 번이든 다시 볼 수 있어요. 옆 ‘천천히’와 ‘입 크게’도 좋아요.',
        tryIt: true,
      },
      {
        selector: '.p9-quiz-opts, .p9-play-col',
        targetLabel: '이해 확인 보기',
        title: '상대가 한 말에 맞는 답을 골라요',
        body: '잘 알아들었는지 고르는 곳이에요. 틀려도 다시 알려 드리니 괜찮아요.',
        prefer: 'left',
      },
      {
        selector: '#btn-p9-repair',
        targetLabel: '못 들었어요 · 다시 말해 주세요 단추',
        title: '정말 안 들리면 이 단추를 눌러요',
        body: '‘다시 말해 주세요’를 누르면 더 천천히, 자막을 열어서 다시 보여 드려요.',
      },
      {
        selector: '#focus-progress, #focus-top',
        targetLabel: '위 진행 막대',
        title: '위 막대가 다 차면 연습 끝이에요',
        body: '끝나면 방금 쓴 문장을 대화 카드로 저장해 밖에서도 바로 쓸 수 있어요.',
      },
    ],
  },

  // ── 스토리 모드 ──
  '/story': {
    id: 'story-seasons',
    label: '스토리 모드 안내',
    tone: 'brand',
    pose: 'cheer',
    greeting: '이야기 속 주인공이 되어 봐요',
    title: '명작 이야기로 즐겁게 대화를 연습해요',
    desc: '셜록 홈즈나 춘향전 같은 이야기를 대화로 즐기는 곳이에요. 한 화는 약 5분이에요. 소리 없이 글자와 입모양으로도 끝까지 볼 수 있어요.',
    flow: ['이어 보기', '다른 시즌 구경', '원하는 화 선택'],
    steps: [
      {
        selector: '.st-hero',
        targetLabel: '현재 시즌 대표 카드',
        title: '지금 보고 있는 시즌이에요',
        body: '‘이어 보기’를 누르면 보던 화부터 바로 시작해요. 중간에 멈춰도 저장돼요.',
        prefer: 'right',
      },
      {
        selector: 'button.st-season-tile[data-season="2"], #st-season-grid',
        targetLabel: '다른 시즌 선택 카드',
        title: '지금 다른 시즌을 한 번 눌러 보세요',
        body: '다른 이야기를 누르면 오른쪽 화 목록이 그 이야기로 바뀌어요.',
        tryIt: true,
      },
      {
        selector: '.st-ep-panel',
        targetLabel: '시즌 화 목록',
        title: '원하는 화를 눌러 바로 들어가요',
        body: '이미 본 화도 언제든 다시 볼 수 있어요. 어려운 말은 자동으로 복습에 담겨요.',
        prefer: 'left',
      },
    ],
  },

  '/story/intro': {
    id: 'story-intro',
    label: '화 시작 장면 안내',
    tone: 'talk',
    pose: 'happy',
    greeting: '들어가기 전에 배경을 먼저 봐요',
    title: '등장인물과 줄거리를 먼저 살펴봐요',
    desc: '이번 화에 누가 나오고 어떤 일인지 알려 주는 화면이에요. 한 화는 약 5분 걸려요. 틀려도 막히지 않고 다시 말해 주니 편하게 시작하세요.',
    flow: ['장면 그림 보기', '등장인물 확인', '이야기 시작'],
    steps: [
      {
        selector: '.st-intro-visual',
        targetLabel: '이번 화 장면 그림',
        title: '이번 화의 배경과 시간이에요',
        body: '어디서 벌어지는 이야기인지 그림으로 먼저 보여 드려요.',
        prefer: 'right',
      },
      {
        selector: '.st-cast-grid',
        targetLabel: '등장인물 목록',
        title: '누가 나오는지 미리 살펴봐요',
        body: '이름을 한 번 보고 들어가면 대화할 때 훨씬 쉽게 이해돼요.',
      },
      {
        selector: '.st-intro-panel .btn-primary',
        targetLabel: '이야기 시작 단추',
        title: '준비되면 ‘이야기 시작’을 눌러요',
        body: '소리가 안 들려도 자막과 천천히 듣기가 있으니 걱정하지 마세요.',
      },
    ],
  },

  '/story/play': {
    id: 'story-play',
    label: '이야기 진행 안내',
    tone: 'lips',
    pose: 'happy',
    greeting: '한 줄씩 천천히 읽고 들어요',
    title: '등장인물과 대화를 주고받으며 풀어요',
    desc: '장면을 보면서 대사를 읽고 답을 고르는 화면이에요. 시간 제한이 없어 천천히 읽어도 돼요. 못 들은 말은 언제든 다시 들을 수 있어요.',
    flow: ['장면 보기', '대사 읽기·듣기', '천천히 듣기', '다음 대사'],
    steps: [
      {
        selector: '#st-stage-card',
        targetLabel: '장면 그림과 말하는 인물',
        title: '지금 누가 말하는지 여기서 봐요',
        body: '장면 그림과 함께 현재 말하는 인물을 표시해 드려요.',
        prefer: 'left',
      },
      {
        selector: '#st-chat-stream > :first-child, #st-chat-stream',
        targetLabel: '대사 말풍선과 듣기 단추',
        title: '대사를 글자로 읽고 ‘듣기’로 들어요',
        body: '말풍선 위 ‘듣기’를 누르면 그 대사만 몇 번이든 다시 들을 수 있어요.',
        prefer: 'right',
      },
      {
        selector: '#st-speed-btn',
        targetLabel: '0.75배 느리게 단추',
        title: '지금 눌러서 천천히 듣기로 바꿔 보세요',
        body: '말이 빠르게 느껴질 때 누르면 0.75배 속도로 또렷하게 들려드려요.',
        tryIt: true,
      },
      {
        selector: '#st-next-btn, #st-next-wrap',
        targetLabel: '다음 대사 단추',
        title: '다 읽었으면 ‘다음 대사’를 눌러요',
        body: '질문이 나와도 틀리면 다시 말해 주니까 부담 없이 골라 보세요.',
      },
      {
        selector: '#focus-progress, #focus-top',
        targetLabel: '위 진행 막대',
        title: '위 막대가 끝까지 차면 이번 화 완료예요',
        body: '중간에 나가도 괜찮아요. 나중에 다시 들어와 이어 볼 수 있어요.',
      },
    ],
  },

  // ── 놀이 7종 (8경로) ──
  '/play/quiz': {
    id: 'play-quiz',
    label: '입모양 퀴즈(연습용) 안내',
    tone: 'lips',
    pose: 'cheer',
    greeting: '소리 없이 눈으로만 맞혀요',
    title: '60초 동안 입모양만 보고 맞히는 연습이에요',
    desc: '소리를 끄고 입술 모양만으로 낱말을 고르는 퀴즈예요. 한 판은 딱 60초예요. 3번 연속 맞히면 시간이 3초씩 늘어나 더 신나요.',
    flow: ['규칙 보기', '내 기록 보기', '60초 시작'],
    steps: [
      {
        selector: '.gm1-hero-box',
        targetLabel: '입모양 퀴즈(연습용) 소개 영역',
        title: '소리는 꺼지고 입모양만 나와요',
        body: '누구나 소리 없이 똑같은 조건으로 풀어요. 낱말은 300개나 준비돼 있어요.',
        prefer: 'right',
      },
      {
        selector: '.gm1-stat-pair',
        targetLabel: '내 연습 최고 기록',
        title: '내 연습 기록이 여기에 남아요',
        body: '맞힌 문제 수와 연속 보너스를 보여 줘요. 기록은 내 기기에만 남아요.',
      },
      {
        selector: 'a[href="#/rank"]',
        targetLabel: '독화 랭킹전 도전 단추',
        title: '겨루고 싶으면 ‘독화 랭킹전’이 따로 있어요',
        body: '이 퀴즈는 연습용이에요. 순위는 독화 랭킹전에서만 겨뤄요. 안 해도 괜찮아요.',
      },
      {
        selector: '#gq-start',
        targetLabel: '60초 시작 단추',
        title: '준비되면 이 단추를 눌러 시작해요',
        body: '경기 중에도 ‘다시 보기’와 ‘입 크게’ 단추를 언제든 누를 수 있어요.',
      },
    ],
  },

  '/play/ball': {
    id: 'play-ball',
    label: '목소리 공 띄우기 안내',
    tone: 'speak',
    pose: 'cheer',
    greeting: '점수 부담 없이 가볍게 놀아요',
    title: '목소리나 손가락으로 공을 띄워요',
    desc: '목소리 높낮이에 따라 공이 오르내리며 날아가는 놀이예요. 소리를 내기 어려울 땐 화면을 길게 눌러서도 놀 수 있어요. 참고용 리듬 놀이예요.',
    flow: ['바람 세기 고르기', '마이크로 시작', '길게 누르기로 시작'],
    steps: [
      {
        selector: 'button.gm1-level-tile[data-lv="1"], .gm1-level-grid',
        targetLabel: '1단계 잔잔한 바람 단추',
        title: '지금 ‘잔잔한 바람’을 눌러 골라 보세요',
        body: '1단계가 가장 천천히 움직여 처음 하실 때 편해요. 익숙해지면 2·3단계로 가요.',
        tryIt: true,
      },
      {
        selector: '#gb-start-mic',
        targetLabel: '마이크로 비행 시작 단추',
        title: '목소리로 놀 땐 이 단추를 눌러요',
        body: '‘아—’ 하고 소리를 높이면 공이 올라가요. 점수는 참고용이니 편하게 내세요.',
      },
      {
        selector: '#gb-start-hold',
        targetLabel: '길게 누르기로 시작 단추',
        title: '소리 내기 어려울 땐 손으로 놀아요',
        body: '조용한 곳이나 목소리가 피곤할 땐 화면을 누르거나 스페이스바로 띄워요.',
      },
    ],
  },

  '/play/cafe': PLAY_SITUATION_GUIDE,
  '/play/situation': PLAY_SITUATION_GUIDE,

  '/play/route': {
    id: 'play-route',
    label: '길 찾기 미션 안내',
    tone: 'listen',
    pose: 'happy',
    greeting: '동네 지도에서 목적지를 찾아요',
    title: '안내 말을 보고 알맞은 건물을 눌러요',
    desc: '동네 지도에서 안내에 따라 빵집·약국 등을 찾는 놀이예요. 5곳을 찾으면 한 판이 끝나요. 소리 없이 입모양과 자막으로도 할 수 있어요.',
    flow: ['지도 미리 보기', '보기 방식 고르기', '미션 시작'],
    steps: [
      {
        selector: '.gm2-map-wrap, .gm2-start-hero',
        targetLabel: '2D 동네 지도 미리 보기',
        title: '이런 동네 지도에서 건물을 찾아요',
        body: '안내 말을 들은 뒤 지도에서 알맞은 건물을 손으로 누르면 돼요.',
        prefer: 'right',
      },
      {
        selector: 'button.gm2-mode-tab[data-start-mode="caption"], button.gm2-mode-tab',
        targetLabel: '소리 + 자막 단추',
        title: '지금 편한 안내 방식을 눌러 보세요',
        body: '‘소리 + 자막’이나 ‘입모양 보기(소리 끔)’ 중 편한 쪽을 고를 수 있어요.',
        tryIt: true,
      },
      {
        selector: '#gm2-route-start',
        targetLabel: '미션 시작 단추',
        title: '준비되면 ‘미션 시작’을 눌러요',
        body: '중간에 놓쳐도 ‘다시 듣기’와 ‘0.75배’를 언제든 쓸 수 있어요.',
      },
    ],
  },

  '/play/twenty': {
    id: 'play-twenty',
    label: '스무고개 안내',
    tone: 'speak',
    pose: 'cheer',
    greeting: '저 도카랑 스무고개 해요!',
    title: '질문을 골라 정답을 맞히는 스무고개예요',
    desc: '질문을 누르면 저 도카가 네·아니요로 대답해 드려요. 4문제면 한 판이 끝나요. 소리가 안 들려도 표정과 입모양·글자로 바로 알 수 있어요.',
    flow: ['모드 고르기', '소리·입모양 고르기', '시작하기'],
    steps: [
      {
        selector: '.gm2-start-hero',
        targetLabel: '스무고개 소개 영역',
        title: '도카의 표정과 답을 보고 추리해요',
        body: '고개를 끄덕이거나 젓는 표정, 글자 힌트로 정답을 좁혀 가는 놀이예요.',
        prefer: 'right',
      },
      {
        selector: 'button.gm2-mode-tab[data-tq-sound="1"], button.gm2-mode-tab',
        targetLabel: '입모양 + 글 (소리 끔) 단추',
        title: '지금 ‘입모양 + 글’을 눌러 볼까요?',
        body: '소리 없이도 편하게 놀 수 있어요. 소리를 함께 들으려면 왼쪽을 누르세요.',
        tryIt: true,
      },
      {
        selector: '#gm2-tq-start',
        targetLabel: '스무고개 시작 단추',
        title: '준비되면 여기서 시작해요',
        body: '질문은 직접 안 쳐도 돼요. 준비된 질문 단추 중 하나만 누르면 답해 드려요.',
      },
    ],
  },

  '/play/hidden': {
    id: 'play-hidden',
    label: '소리 숨은그림 안내',
    tone: 'talk',
    pose: 'happy',
    greeting: '그림 속 소리 주인을 찾아요',
    title: '생활 장면에서 들린 소리를 찾아 눌러요',
    desc: '부엌·거실·카페 같은 그림에서 어떤 물건 소리인지 찾는 놀이예요. 4개를 찾으면 한 판 끝이에요. 소리 없이 ‘자막 카드’로도 풀 수 있어요.',
    flow: ['장면 고르기', '자막 카드 고르기', '시작하기'],
    steps: [
      {
        selector: '.gm2-start-panel .gm2-scene-chip, .gm2-start-panel',
        targetLabel: '20개 생활 장면 고르기',
        title: '먼저 마음에 드는 장면을 골라요',
        body: '아침 부엌, 비 오는 거실 등 20개 장면 중 보고 싶은 곳을 누르세요.',
      },
      {
        selector: 'button.gm2-seg-btn[data-play-mode="caption"]',
        targetLabel: '자막 카드 단추',
        title: '지금 ‘자막 카드’를 눌러 보세요',
        body: '소리가 잘 안 들려도 글자 단서나 입모양을 보고 그림에서 찾을 수 있어요.',
        tryIt: true,
      },
      {
        selector: '#gm2-hidden-start',
        targetLabel: '장면 시작 단추',
        title: '준비되면 이 단추를 눌러 시작해요',
        body: '찾기 어려울 땐 안에 있는 ‘힌트’ 단추를 누르면 위치를 살짝 알려 드려요.',
      },
    ],
  },

  '/play/riddle': {
    id: 'play-riddle',
    label: '말 수수께끼 안내',
    tone: 'listen',
    pose: 'happy',
    greeting: '익숙한 속담과 수수께끼예요',
    title: '앞말을 보고 이어질 뒷말을 골라요',
    desc: '속담이나 수수께끼 앞말을 듣거나 입모양으로 보고 뒷말을 맞혀요. 6문제면 한 판이 끝나요. 자막과 입모양 보기도 바로 고를 수 있어요.',
    flow: ['주제 고르기', '보기 방식 고르기', '6문제 시작'],
    steps: [
      {
        selector: '.gm2-start-hero',
        targetLabel: '수수께끼와 속담 미리 보기',
        title: '앞말에 이어질 뒷말을 맞히는 놀이예요',
        body: '익숙한 우리말 속담과 재치 있는 수수께끼 120문제가 들어 있어요.',
        prefer: 'right',
      },
      {
        selector: 'button.gm2-seg-btn[data-filter="속담 잇기"], button.gm2-seg-btn',
        targetLabel: '속담 잇기 선택 단추',
        title: '지금 ‘속담 잇기’를 눌러 골라 보세요',
        body: '전체, 수수께끼, 속담 잇기 중 오늘 풀고 싶은 주제를 고를 수 있어요.',
        tryIt: true,
      },
      {
        selector: 'button.gm2-mode-tab[data-rd-view="lips"], button.gm2-mode-tab',
        targetLabel: '입모양 보기 단추',
        title: '소리 + 자막과 입모양 보기를 골라요',
        body: '소리가 안 들려도 ‘입모양 보기’로 바꿀 수 있어요. 중간에 속도도 늦춰요.',
      },
      {
        selector: '#gm2-riddle-start',
        targetLabel: '6문제 시작 단추',
        title: '준비되면 ‘6문제 시작’을 눌러요',
        body: '보기 4개 중 알맞은 뒷말을 누르면 바로 해설까지 보여 드려요.',
      },
    ],
  },

  // ── 독화 랭킹전 ──
  '/rank': {
    id: 'rank-entry',
    label: '독화 랭킹전 안내',
    tone: 'listen',
    pose: 'cheer',
    greeting: '소리 없이 공정하게 겨뤄요',
    title: '일주일마다 열리는 입모양 랭킹전이에요',
    desc: '모두 소리를 끄고 같은 낱말 문제로 60초 동안 풀어요. 비슷한 실력끼리 모여 부담이 적어요. 참여는 선택이라 안 켜도 괜찮아요.',
    flow: ['내 리그 확인', '경기 시작', '순위표 보기'],
    steps: [
      {
        selector: '.v4-rank-hero',
        targetLabel: '이번 주 시즌과 내 리그 카드',
        title: '이번 주 시즌과 내 리그가 보여요',
        body: '소리는 꺼지고 모두 똑같은 문제로 겨뤄요. 남은 기간도 여기서 확인해요.',
        prefer: 'right',
      },
      {
        selector: '#rk-start',
        targetLabel: '60초 경기 시작 단추',
        title: '준비되면 60초 경기를 시작해요',
        body: '누르면 바로 시간이 흐르지 않아요. 시작 전 안내 화면에서 한 번 더 확인해요.',
      },
      {
        selector: '#rk-board-btn',
        targetLabel: '리더보드 단추',
        title: '내 주변 순위는 여기서 확인해요',
        body: '비슷한 실력대 30명 중 내 위치를 봐요. 원하면 순위를 숨길 수도 있어요.',
      },
      {
        selector: '.v4-rank-hist-list',
        targetLabel: '지난 시즌 기록',
        title: '지난주 기록도 차곡차곡 남아요',
        body: '매주 월요일 새로 시작해요. 지난주보다 늘어난 내 기록을 볼 수 있어요.',
      },
    ],
  },

  '/rank/play': {
    id: 'rank-play',
    label: '랭킹전 경기 안내',
    tone: 'listen',
    pose: 'cheer',
    greeting: '시작 전에 규칙을 꼭 확인해요',
    title: '60초 동안 입모양만 보고 푸는 경기예요',
    desc: '공정하게 겨루기 위해 소리와 자막 없이 3D 입모양만 나와요. 시작 단추를 누르기 전까지는 시간이 흐르지 않아요. 다시 보기와 입 크게는 쓸 수 있어요.',
    flow: ['이번 주 주제', '60초 경기 시작', '리더보드'],
    steps: [
      {
        selector: '.gm1-hero-box',
        targetLabel: '이번 주 경기 주제 카드',
        title: '이번 주 문제 주제를 먼저 봐요',
        body: '모두 같은 세트 문제로 60초 동안 풀어요. 경기 중 다시 보기도 가능해요.',
        prefer: 'right',
      },
      {
        selector: '#rk-go-play',
        targetLabel: '60초 공정 경기 시작 단추',
        title: '마음 준비가 되면 여기를 눌러요',
        body: '이 단추를 누르는 순간 60초가 시작돼요. 끝난 뒤에도 여러 번 도전할 수 있어요.',
      },
      {
        selector: '.gm1-card a.btn-secondary',
        targetLabel: '리더보드 보기 단추',
        title: '순위표를 먼저 보고 와도 돼요',
        body: '랭킹 참여는 언제든 켜고 끌 수 있어요. 내 기록만 남겨도 괜찮아요.',
      },
    ],
  },

  '/rank/board': {
    id: 'rank-board',
    label: '순위표 안내',
    tone: 'listen',
    pose: 'happy',
    greeting: '부담 없이 내 기록을 봐요',
    title: '5가지 놀이의 주간 순위표예요',
    desc: '비슷한 실력대 30명 안에서 내 위치를 보여 드려요. 닉네임을 바꾸거나 순위를 아예 숨길 수도 있어요. 참여는 언제든 선택이에요.',
    flow: ['놀이 고르기', '지난주 보기', '참여 켜고 끄기'],
    steps: [
      {
        selector: '.gm1-lb-game-chip',
        targetLabel: '4종 놀이 선택 칩',
        title: '보고 싶은 놀이를 위에서 골라요',
        body: '독화 랭킹전 등 4종 순위를 나눠 볼 수 있어요.',
      },
      {
        selector: 'button.gm1-lb-tab[data-tab="last"], .gm1-lb-tabs',
        targetLabel: '지난주 탭 단추',
        title: '지금 ‘지난주’를 눌러 살펴보세요',
        body: '이번 주 내 리그뿐 아니라 지난주 결과와 명예의 전당도 볼 수 있어요.',
        tryIt: true,
      },
      {
        selector: '#lb-hide-btn, #lb-toggle-join',
        targetLabel: '순위 숨기기·참여 설정 단추',
        title: '순위가 부담되면 여기서 숨겨요',
        body: '숨기기나 참여 끄기를 누르면 내 이름이 순위표에 나오지 않아요.',
      },
      {
        selector: '.gm1-lb-list-card',
        targetLabel: '30명 리그 순위 목록',
        title: '내 위아래 순위를 편하게 확인해요',
        body: '상위 5명은 다음 주에 한 단계 위 리그로 올라가요.',
      },
    ],
  },

  // ── 카드 세부 ──
  '/cards/show': {
    id: 'cards-show',
    label: '큰 글씨 보여 주기 안내',
    tone: 'brand',
    pose: 'happy',
    greeting: '상대에게 바로 보여 주세요',
    title: '문장을 화면 가득 크게 띄우는 화면이에요',
    desc: '시끄러운 곳에서 상대에게 글자를 바로 보여 줄 때 써요. 화면이 자동으로 꺼지지 않게 지켜 드려요. 글자 크기와 방향도 바로 바꿀 수 있어요.',
    flow: ['큰 글씨 확인', '180도 돌리기', '글자 크기 조절'],
    steps: [
      {
        selector: '#c1-stage',
        targetLabel: '큰 글씨 표시 영역',
        title: '글자가 화면 가득 크게 보여요',
        body: '상대 눈앞에 그대로 내밀어 보여 주시면 돼요. 인터넷 없이도 열려요.',
      },
      {
        selector: '#c1-flip',
        targetLabel: '상대 쪽으로 돌리기 단추',
        title: '지금 ‘상대 쪽으로 돌리기’를 눌러 보세요',
        body: '휴대폰을 돌리지 않아도 글자가 180도 뒤집혀 맞은편 사람이 읽기 편해요.',
        tryIt: true,
      },
      {
        selector: '#c1-vset',
        targetLabel: '보기 설정 단추',
        title: '글자 크기를 여기서 바로 키워요',
        body: '문장이 길거나 더 크게 보여 주고 싶을 때 ‘보기 설정’을 눌러 조절해요.',
      },
    ],
  },

  '/cards/edit': {
    id: 'cards-edit',
    label: '카드 만들기·편집 안내',
    tone: 'brand',
    pose: 'happy',
    greeting: '자주 쓰는 말을 미리 적어 둬요',
    title: '장소별로 내 대화 카드를 정리해요',
    desc: '병원·은행·식당에서 자주 하는 말을 미리 적어 두는 곳이에요. 급할 때 찾지 않고 한 번에 띄울 수 있어요. 순서도 내 마음대로 바꿔요.',
    flow: ['장소 고르기', '카드 추가', '문장 고치기·순서'],
    steps: [
      {
        selector: '#c2-seg button[data-value="hospital"], #c2-seg',
        targetLabel: '장소 분류 선택',
        title: '지금 ‘병원’을 눌러 카드를 바꿔 보세요',
        body: '일반, 병원, 은행, 식당 등 장소별로 카드를 나눠 정리할 수 있어요.',
        tryIt: true,
      },
      {
        selector: '#c2-add',
        targetLabel: '카드 추가 단추',
        title: '새 문장은 ‘카드 추가’로 넣어요',
        body: '내 이름이나 자주 하는 부탁을 미리 적어 두면 밖에서 아주 편해요.',
      },
      {
        selector: '#c2-list',
        targetLabel: '저장된 카드 목록',
        title: '카드를 눌러 고치거나 순서를 바꿔요',
        body: '연필 단추로 글자를 고치고, 위 ‘순서’ 탭에서 위아래 순서를 바꿀 수 있어요.',
      },
      {
        selector: '#c2-mode, #c2-pshow, #c2-preview',
        targetLabel: '문장·순서 전환 단추',
        title: '자주 쓰는 말은 순서를 위로 올려요',
        body: '‘순서’를 누르면 카드 위아래 순서를 바꿀 수 있어요. 꼭 쓰는 말을 맨 위에 두세요.',
      },
    ],
  },

  '/cards/across': {
    id: 'cards-across',
    label: '마주 보고 글로 안내',
    tone: 'brand',
    pose: 'happy',
    greeting: '마주 앉아 글로 대화해요',
    title: '화면을 위아래로 나눠 상대와 글로 대화해요',
    desc: '병원 접수처나 가족과 마주 앉아 글로 대화할 때 쓰는 화면이에요. 오간 대화는 화면을 닫으면 기기에서 바로 지워져 안심할 수 있어요.',
    flow: ['맞은편 칸', '180도 돌리기', '내 쪽 빠른 말', '닫으면 삭제'],
    steps: [
      {
        selector: 'section.dc3-c3__half.is-other',
        targetLabel: '맞은편 사람 대화 칸',
        title: '위쪽은 맞은편 사람이 보는 칸이에요',
        body: '상대가 여기 직접 적거나 자주 쓰는 질문을 눌러 답할 수 있어요.',
      },
      {
        selector: '#c3-flip',
        targetLabel: '180도 돌리기 단추',
        title: '지금 ‘180° 돌리기’를 눌러 보세요',
        body: '위쪽 칸이 180도 돌아가서 맞은편 사람이 바로 똑바로 읽을 수 있어요.',
        tryIt: true,
      },
      {
        selector: 'section.dc3-c3__half.is-me',
        targetLabel: '내 쪽 대화 칸',
        title: '아래쪽에서 내 말을 적거나 눌러요',
        body: '자주 쓰는 말을 한 번만 눌러 보내거나, 아래 칸에 직접 적어 보내세요.',
      },
      {
        selector: '#c3-foot',
        targetLabel: '자동 삭제 안내',
        title: '대화는 화면을 닫으면 바로 지워져요',
        body: '어디에도 저장되지 않아 개인정보가 남을 걱정이 없어요.',
      },
    ],
  },

  '/cards/together': {
    id: 'cards-together',
    label: '함께 카드 안내',
    tone: 'brand',
    pose: 'happy',
    greeting: '나를 배려하는 법을 쉽게 알려요',
    title: '나와 편하게 대화하는 법을 한 장에 담아요',
    desc: '‘얼굴을 보고 말해 주세요’ 같은 부탁을 매번 말하기 힘들 때 쓰는 카드예요. 링크나 QR로 보내면 상대가 로그인 없이 바로 읽어요.',
    flow: ['문장 고치기', '한 줄 추가', '링크·QR 보내기'],
    steps: [
      {
        selector: '#c4-lines',
        targetLabel: '나와 대화하는 법 문장 목록',
        title: '상대에게 부탁할 말을 정리해요',
        body: '각 줄 옆 연필 단추를 눌러 내 상황에 맞게 편하게 고칠 수 있어요.',
        prefer: 'right',
      },
      {
        selector: '#c4-add',
        targetLabel: '한 줄 추가 단추',
        title: '꼭 알리고 싶은 말은 추가해요',
        body: '‘왼쪽 귀가 더 잘 들려요’ 같은 내 맞춤 안내를 한 줄 더 넣을 수 있어요.',
      },
      {
        selector: '.dc3-c4__sheet',
        targetLabel: '상대에게 보일 카드 미리 보기',
        title: '상대 휴대폰에 이렇게 깔끔하게 떠요',
        body: '미리 보기를 확인하고 마음에 들면 아래 단추로 바로 공유해요.',
        prefer: 'left',
      },
      {
        selector: '#c4-link, #c4-qr',
        targetLabel: '링크 보내기와 카메라 코드 단추',
        title: '링크나 QR 코드로 바로 보여 줘요',
        body: '받는 사람은 앱을 깔거나 로그인하지 않아도 휴대폰으로 바로 읽어요.',
      },
    ],
  },

  // ── 기록 세부 ──
  '/records/sound-map': {
    id: 'records-sound-map',
    label: '20자모 소리 지도 안내',
    tone: 'listen',
    pose: 'happy',
    greeting: '자모별 기록을 자세히 봐요',
    title: '20자모 중 익숙한 소리와 헷갈린 짝을 봐요',
    desc: '자음과 모음마다 얼마나 익숙해졌는지 색으로 보여 드려요. 헷갈리는 칸을 누르면 바로 연습으로 이어져요. 듣기·독화·말하기별로 볼 수 있어요.',
    flow: ['연습 종류 바꾸기', '헷갈린 짝 지도', '바로 연습하기'],
    steps: [
      {
        selector: 'button.dc3-map-tab[data-r1-mode="lips"], .dc3-map-tabs',
        targetLabel: '듣기·독화·말하기 탭',
        title: '지금 ‘독화’를 눌러 지도를 바꿔 보세요',
        body: '듣기, 독화, 말하기마다 내 자모 지도를 따로 확인할 수 있어요.',
        tryIt: true,
      },
      {
        selector: '.dc3-mx-card',
        targetLabel: '헷갈린 짝 지도',
        title: '숫자가 큰 칸이 자주 헷갈린 짝이에요',
        body: '색이 진한 칸을 누르면 그 두 소리만 모아 바로 연습할 수 있어요.',
      },
      {
        selector: '#r1-det',
        targetLabel: '선택한 자모 상세 카드',
        title: '자모 하나를 고르면 자세한 기록이 나와요',
        body: '아래 ‘바로 연습’ 단추를 누르면 그 소리를 바로 연습하러 갈 수 있어요.',
      },
    ],
  },

  '/records/trends': {
    id: 'records-trends',
    label: '주간·전이 추이 안내',
    tone: 'brand',
    pose: 'happy',
    greeting: '조금씩 나아지는 흐름을 봐요',
    title: '최근 4주 변화와 조건별 기록을 봐요',
    desc: '속도·소음 조건마다 얼마나 잘 맞혔는지 그래프로 보여 드려요. 연습할 때 느낀 힘듦 변화도 함께 봐요. 내 속도에 맞게 쉬어 가며 보세요.',
    flow: ['4주 변화 요약', '문항·퍼센트 전환', '힘듦 추이 보기'],
    steps: [
      {
        selector: '.v4-t4-hero',
        targetLabel: '최근 4주 변화 요약',
        title: '지난 4주 동안의 변화가 맨 위에 보여요',
        body: '소음이나 새 목소리 환경에서 얼마나 익숙해졌는지 한눈에 확인해요.',
      },
      {
        selector: '#r2-seg button[data-value="pct"], #r2-seg',
        targetLabel: '문항·퍼센트 전환 단추',
        title: '지금 ‘퍼센트’를 눌러 표시를 바꿔 보세요',
        body: '맞힌 문항 수로 보거나 퍼센트로 바꿔서 읽기 편한 쪽으로 볼 수 있어요.',
        tryIt: true,
      },
      {
        selector: '#r2-tr',
        targetLabel: '조건별 기록 막대',
        title: '속도와 소음별 기록을 비교해 봐요',
        body: '0.75배속과 보통 속도, 조용한 곳과 소음 환경의 차이를 한눈에 봐요.',
      },
      {
        selector: '.dc3-trend',
        targetLabel: '힘듦 추이 카드',
        title: '느낀 힘듦이 줄어드는 흐름도 함께 봐요',
        body: '점수보다 내가 덜 피곤해지는 게 중요해요. 무리 없이 조절해 보세요.',
      },
    ],
  },

  '/records/hard-words': {
    id: 'records-hard-words',
    label: '어려웠던 말 모음 안내',
    tone: 'listen',
    pose: 'happy',
    greeting: '담아 둔 말을 한 번에 복습해요',
    title: '연습 중 담아 둔 낱말과 문장 모음이에요',
    desc: '연습이나 이야기에서 표시해 둔 어려운 말이 여기 모여요. 필요한 말만 골라서 한꺼번에 복습할 수 있어요. 익숙해진 말은 지워도 돼요.',
    flow: ['낱말 찾기', '선택 바꾸기', '묶어서 다시 풀기'],
    steps: [
      {
        selector: '#r3-q',
        targetLabel: '낱말 검색 칸',
        title: '원하는 낱말을 여기서 바로 찾아요',
        body: '‘처방전’처럼 기억나는 글자만 쳐도 해당하는 말을 금방 찾아 드려요.',
      },
      {
        selector: '#r3-all',
        targetLabel: '선택 해제·전체 선택 단추',
        title: '지금 눌러서 선택을 바꿔 보세요',
        body: '전체 선택을 풀고 오늘 복습하고 싶은 말 몇 개만 고를 수 있어요.',
        tryIt: true,
      },
      {
        selector: '#r3-list',
        targetLabel: '어려웠던 말 목록',
        title: '각 줄을 눌러 선택하거나 지워요',
        body: '이제 잘 들리는 말은 오른쪽 휴지통 단추로 깔끔하게 비울 수 있어요.',
      },
      {
        selector: '#r3-go',
        targetLabel: '묶어서 다시 풀기 단추',
        title: '고른 말들을 한꺼번에 복습해요',
        body: '이 단추를 누르면 선택한 낱말과 문장만 모아 바로 연습이 시작돼요.',
      },
    ],
  },

  '/records/report': {
    id: 'records-report',
    label: '병원 제출 보고서 안내',
    tone: 'brand',
    pose: 'happy',
    greeting: '상담 때 참고 자료로 쓰세요',
    title: '최근 4주 연습 기록을 1장으로 정리해요',
    desc: '병원이나 센터 상담 때 보여 줄 참고 자료를 만드는 화면이에요. 넣고 싶은 항목만 골라 담을 수 있어요. 인쇄하거나 파일로 저장해 가져가세요.',
    flow: ['넣을 내용 고르기', '보고서 미리 보기', '인쇄·공유하기'],
    steps: [
      {
        selector: '.dc3-r4__opts .list.is-card, .dc3-r4__opts',
        targetLabel: '넣을 내용 선택 목록',
        title: '보고서에 넣을 항목을 켜고 꺼요',
        body: '헷갈린 짝, 조건별 기록, 이름 표시 여부를 원하시는 대로 고를 수 있어요.',
        prefer: 'right',
      },
      {
        selector: '#r4-paper, #r4-host',
        targetLabel: '보고서 1장 미리 보기',
        title: '종이 1장에 이렇게 깔끔하게 담겨요',
        body: '항목을 바꿀 때마다 오른쪽 미리 보기가 바로 바뀌어 확인하기 쉬워요.',
        prefer: 'left',
      },
      {
        selector: '#r4-print',
        targetLabel: '인쇄하기 단추',
        title: '종이로 뽑거나 파일로 저장해요',
        body: '인쇄하기, 문서 파일 저장, 기기로 공유하기 중 편한 방법을 쓰세요.',
      },
    ],
  },

  '/help/inquiries/:id': {
    id: 'help-inquiry-detail',
    label: '문의 내용 안내',
    tone: 'brand',
    pose: 'happy',
    greeting: '답변을 차근차근 확인해요',
    title: '보낸 문의와 립랩 답변을 모아 봐요',
    desc: '내가 보낸 질문과 립랩 팀의 답변을 대화처럼 차례로 확인해요. 더 궁금한 점이 있으면 아래에서 바로 추가 질문을 보낼 수 있어요.',
    flow: ['문의 내용 보기', '추가 질문·돌아가기', '이전 화면으로'],
    steps: [
      {
        selector: '#cs-thread, #cs-detail-root .au-card, #cs-detail-root',
        targetLabel: '문의 대화 내용',
        title: '보낸 문의와 답변이 여기 보여요',
        body: '주고받은 내용을 시간 순서대로 천천히 읽어 볼 수 있어요.',
      },
      {
        selector: '#cs-reply-body, #cs-reply-form, #cs-detail-root a.btn',
        targetLabel: '추가 질문 입력 또는 목록 돌아가기',
        title: '추가 질문이나 목록 이동은 여기서 해요',
        body: '해결되지 않은 점이 있으면 이어서 묻거나 내 문의 목록으로 돌아가요.',
      },
      {
        selector: '.app-header a.btn-icon, .app-header',
        targetLabel: '뒤로 가기 단추',
        title: '다 보셨으면 왼쪽 화살표로 나가요',
        body: '언제든 다시 들어와 답변 내용을 확인할 수 있어요.',
      },
    ],
  },
};

/* ───────────────────────── 경로 & 화면 상태 유틸 ───────────────────────── */

function currentPath() {
  const raw = (location.hash || '').replace(/^#/, '');
  if (!raw || raw === '/') return '/today';
  const [p] = raw.split('?');
  const path = p.startsWith('/') ? p : `/${p}`;
  return matchRoute(path).canonicalPath;
}

function guideForPath(path) {
  const { route } = matchRoute(path);
  if (!route) return null;
  return SCREEN_GUIDES[route.path] || SCREEN_GUIDES[path] || null;
}

function isLoadingVisible() {
  return !!document.querySelector('.loading-overlay');
}

function isSafeToAutoOpen(path) {
  const { route } = matchRoute(path);
  if (!route) return false;
  if (AUTO_EXCLUDED_PATHS.has(path) || AUTO_EXCLUDED_PATHS.has(route.path)) return false;
  if (isLoadingVisible()) return false;
  // 새 디자인 화면에는 예전 단추를 짚는 사용법을 띄우지 않는다(사용법을 새로 그리면 이 줄을 뺀다)
  if (document.getElementById('app')?.dataset.nd) return false;
  if (route.layout === 'onboard') return false;
  const view = document.getElementById('view');
  if (!view || !view.children.length) return false;
  const app = document.getElementById('app');
  if (app && app.dataset.screen && app.dataset.screen !== route.id) return false;

  if (TIMED_START_PATHS.has(path)) {
    if (view.querySelector('[data-phase="play"]')) return false;
    const hasStart = view.querySelector(
      '[data-phase="start"], .gm2-start-panel, #rk-go-play, #gq-start, #gb-start, #gb-start-mic, #gs-start, #gm2-route-start, #gm2-tq-start, #gm2-hidden-start, #gm2-riddle-start'
    );
    if (!hasStart) return false;
  }
  return true;
}

/* ───────────────────────── 1겹: 소개 카드 UI & 키보드 제어 ───────────────────────── */

let activeModal = null;
let appIntroDoneInSession = false;
let pendingAfterIntroPath = null;
let autoCheckTimer = 0;
let lastAutoCheckedKey = '';

function ensureRoot() {
  let root = document.getElementById('howto-root');
  if (!root) {
    root = document.createElement('div');
    root.id = 'howto-root';
    document.body.appendChild(root);
  }
  return root;
}

function getFocusable(container) {
  return [...container.querySelectorAll(
    'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
  )].filter((el) => el.offsetParent !== null && !el.hidden);
}

function isCalmMode() {
  return reducedMotion() || document.documentElement.dataset.dc1Calm === 'true';
}

function closeActive({ instant = false, restoreFocus = true, runNext = false } = {}) {
  if (isCoachActive()) {
    stopCoachTour({ restoreFocus, reason: 'close' });
  }
  if (!activeModal) return;
  const cur = activeModal;
  activeModal = null;

  document.removeEventListener('keydown', cur.onKey, true);

  const finish = () => {
    cur.scrim.remove();
    if (restoreFocus) {
      const target = cur.prevFocus && cur.prevFocus.isConnected
        ? cur.prevFocus
        : (document.querySelector('[data-howto-trigger]') || document.getElementById('view'));
      target?.focus?.({ preventScroll: true });
    }
    if (runNext && cur.onAfterClose) {
      cur.onAfterClose();
    }
  };

  if (instant || isCalmMode()) {
    finish();
    return;
  }
  cur.scrim.classList.add('is-closing');
  window.setTimeout(finish, 180);
}

function openGuide(guide, { onAfterClose = null, triggerEl = null } = {}) {
  if (!guide) return false;
  if (isExhibit()) markGuideSeen(guide.id);
  if (activeModal || isCoachActive()) {
    closeActive({ instant: true, restoreFocus: false, runNext: false });
  }

  const root = ensureRoot();
  const prevFocus = triggerEl || document.activeElement;
  const { available } = resolveAvailableSteps(guide);
  const hasSteps = available.length > 0;
  const curPath = (location.hash || '').replace(/^#/, '').split('?')[0] || '/today';

  const scrim = document.createElement('div');
  scrim.className = 'howto-scrim';
  scrim.dataset.howtoId = guide.id;
  scrim.dataset.tone = guide.tone || 'brand';

  const flowItems = (guide.flow && guide.flow.length)
    ? guide.flow
    : available.slice(0, 4).map((s) => s.title);

  const flowHtml = flowItems.length
    ? `<ol class="howto-flow" aria-label="안내 순서">
        ${flowItems.map((label, i) => `
          <li class="howto-flow__item">
            <span class="howto-flow__num" aria-hidden="true">${i + 1}</span>
            <span class="howto-flow__txt">${esc(label)}</span>
          </li>
        `).join('')}
      </ol>`
    : '';

  const stepCountLabel = hasSteps ? `화면에서 알려 주기 (${available.length}곳)` : '화면에서 알려 주기';

  scrim.innerHTML = `
    <div class="howto-dialog" role="dialog" aria-modal="true" aria-labelledby="howto-dialog-title" aria-describedby="howto-dialog-desc" tabindex="-1">
      <div class="howto-grip" aria-hidden="true"></div>
      <div class="howto-head">
        <span class="howto-head__label">${esc(guide.label)}</span>
        <button type="button" class="howto-close" data-howto-close aria-label="안내 닫기">
          ${icon('x', { size: 'sm' })}
        </button>
      </div>

      <div class="howto-hero" data-tone="${esc(guide.tone || 'brand')}">
        <div class="howto-hero__doka" aria-hidden="true">
          ${doka({ pose: guide.pose || 'happy', size: 78, blink: false, label: '' })}
        </div>
        <div class="howto-hero__copy">
          <p class="howto-greeting">${esc(guide.greeting || '처음이시죠? 같이 해 볼게요')}</p>
          <h2 class="howto-title" id="howto-dialog-title">${esc(guide.title)}</h2>
        </div>
      </div>

      <p class="howto-desc" id="howto-dialog-desc">${esc(guide.desc)}</p>

      ${flowHtml}

      <div class="howto-actions">
        ${hasSteps
          ? `<button type="button" class="howto-btn howto-btn--primary" data-howto-tour>
              ${icon('hand', { size: 'sm' })}
              <span>${esc(stepCountLabel)}</span>
            </button>
            <button type="button" class="howto-btn howto-btn--secondary" data-howto-start>바로 시작</button>`
          : `<button type="button" class="howto-btn howto-btn--primary" data-howto-start>바로 시작</button>`}
      </div>

      <div class="howto-foot">
        <button type="button" class="howto-hide" data-howto-hide>이제 보지 않기</button>
        <a class="howto-ask" href="#/help/contact?from=${encodeURIComponent(curPath)}" data-howto-ask>그래도 모르겠어요 · 문의하기</a>
      </div>
    </div>
  `;

  const dialog = scrim.querySelector('.howto-dialog');

  const onKey = (e) => {
    if (!dialog) return;

    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopImmediatePropagation();
      closeActive({ restoreFocus: true, runNext: true });
      return;
    }

    if (e.key === 'Tab') {
      const list = getFocusable(dialog);
      if (!list.length) {
        e.preventDefault();
        return;
      }
      const first = list[0];
      const last = list[list.length - 1];
      const curEl = document.activeElement;
      if (e.shiftKey) {
        if (curEl === first || !dialog.contains(curEl)) {
          e.preventDefault();
          last.focus({ preventScroll: true });
        }
      } else if (curEl === last || !dialog.contains(curEl)) {
        e.preventDefault();
        first.focus({ preventScroll: true });
      }
      return;
    }

    if (e.key === ' ' && !dialog.contains(e.target)) {
      e.preventDefault();
      e.stopImmediatePropagation();
    }
  };

  scrim.addEventListener('click', (e) => {
    if (e.target === scrim) {
      closeActive({ restoreFocus: true, runNext: true });
      return;
    }
    if (e.target.closest('[data-howto-ask]')) {
      closeActive({ instant: true, restoreFocus: false, runNext: false });
      return;
    }
    if (e.target.closest('[data-howto-close]') || e.target.closest('[data-howto-start]')) {
      closeActive({ restoreFocus: true, runNext: true });
      return;
    }
    if (e.target.closest('[data-howto-hide]')) {
      hideGuide(guide.id);
      toast('이 사용법을 숨겼어요 · 오른쪽 위 ? 단추로 다시 열어요', { icon: 'check-circle' });
      closeActive({ restoreFocus: true, runNext: true });
      return;
    }
    if (e.target.closest('[data-howto-tour]')) {
      const nextAfter = onAfterClose;
      const savedTrigger = prevFocus;
      closeActive({ instant: true, restoreFocus: false, runNext: false });
      startCoachTour({
        guide,
        triggerEl: savedTrigger,
        onHide: () => {
          hideGuide(guide.id);
          toast('이 사용법을 숨겼어요 · 오른쪽 위 ? 단추로 다시 열어요', { icon: 'check-circle' });
        },
        onFinish: () => {
          if (typeof nextAfter === 'function') nextAfter();
        },
        onClose: () => {
          if (typeof nextAfter === 'function') nextAfter();
        },
      });
    }
  });

  root.appendChild(scrim);
  activeModal = { scrim, guide, prevFocus, onKey, onAfterClose };
  document.addEventListener('keydown', onKey, true);

  // 주 진행 단추에 초점: Enter로 바로 '화면에서 알려 주기' 실행 가능, 닫기 오클릭 방지
  const primaryBtn = dialog.querySelector('[data-howto-tour]') || dialog.querySelector('[data-howto-start]') || dialog;
  primaryBtn?.focus?.({ preventScroll: true });
  return true;
}

/* ───────────────────────── 머리줄 '?' 단추 자동 삽입 ───────────────────────── */

function createTriggerButton(targetGuide, isFocusBar = false) {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'howto-trigger';
  btn.setAttribute('data-howto-trigger', targetGuide.id);
  if (isFocusBar) btn.setAttribute('data-howto-focus-btn', '1');
  btn.setAttribute('aria-label', '사용법');
  btn.setAttribute('title', '사용법');
  btn.innerHTML = icon('question', { size: 'sm' });
  btn.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    openGuide(targetGuide, { triggerEl: btn });
  });
  return btn;
}

function injectHelpTrigger() {
  if (document.getElementById('app')?.dataset.nd) return;
  const path = currentPath();
  const { route } = matchRoute(path);
  const focusTop = document.getElementById('focus-top');
  const existingFocusBtn = focusTop?.querySelector('[data-howto-focus-btn]');

  // 설정 화면에서는 '?'를 누르면 앱 전체 사용법을 열어 준다.
  const guide = guideForPath(path) || (path === '/settings' ? APP_INTRO_GUIDE : null);

  if (!route || !guide) {
    existingFocusBtn?.remove();
    return;
  }

  const view = document.getElementById('view');
  const appHeader = view?.querySelector('.app-header');

  if (appHeader) {
    existingFocusBtn?.remove();
    if (appHeader.querySelector('[data-howto-trigger]')) return;
    let actions = appHeader.querySelector('.app-header__actions');
    if (!actions) {
      const row = appHeader.querySelector('.app-header__row') || appHeader;
      actions = document.createElement('div');
      actions.className = 'app-header__actions';
      row.appendChild(actions);
    }
    actions.appendChild(createTriggerButton(guide, false));
    return;
  }

  if (route.layout === 'focus' && focusTop) {
    if (existingFocusBtn) {
      if (existingFocusBtn.getAttribute('data-howto-trigger') === guide.id) return;
      existingFocusBtn.remove();
    }
    focusTop.appendChild(createTriggerButton(guide, true));
    return;
  }

  existingFocusBtn?.remove();

  // 전체 화면 카드(C1·C3) 상단/중앙 막대 오른쪽에도 자연스럽게 배치
  const fullBar = view?.querySelector('.dc3-c1__bar, .dc3-c3__mid-acts');
  if (fullBar && !fullBar.querySelector('[data-howto-trigger]')) {
    fullBar.appendChild(createTriggerButton(guide, false));
  }
}

/* ───────────────────────── 자동 표시 스케줄러 (겹침 0) ───────────────────────── */

function maybeOpenForCurrentRoute(force = false) {
  const path = currentPath();
  injectHelpTrigger();

  if (activeModal || isCoachActive()) return;
  if (!isSafeToAutoOpen(path)) return;

  const visitKey = `${path}::${document.getElementById('app')?.dataset.screen || ''}`;
  if (!force && visitKey === lastAutoCheckedKey) return;
  lastAutoCheckedKey = visitKey;

  // 1순위: 앱 첫 진입 전체 사용법
  if (!appIntroDoneInSession && !isHidden(APP_INTRO_ID)) {
    appIntroDoneInSession = true;
    pendingAfterIntroPath = path === '/today' ? null : path;
    openGuide(APP_INTRO_GUIDE, {
      onAfterClose: () => {
        const nextPath = pendingAfterIntroPath;
        pendingAfterIntroPath = null;
        if (!nextPath || currentPath() !== nextPath) return;
        const g = guideForPath(nextPath);
        if (!g || isHidden(g.id) || !isSafeToAutoOpen(nextPath)) return;
        window.setTimeout(() => {
          if (!activeModal && !isCoachActive() && currentPath() === nextPath && isSafeToAutoOpen(nextPath)) {
            openGuide(g);
          }
        }, isCalmMode() ? 0 : 120);
      },
    });
    return;
  }

  // 2순위: 현재 화면 모드별 사용법
  const g = guideForPath(path);
  if (g && !isHidden(g.id)) {
    openGuide(g);
  }
}

function scheduleCheck({ resetVisit = false, delay = 140 } = {}) {
  if (resetVisit) lastAutoCheckedKey = '';
  window.clearTimeout(autoCheckTimer);
  autoCheckTimer = window.setTimeout(() => {
    if (isLoadingVisible()) {
      watchLoadingUntilGone();
      return;
    }
    maybeOpenForCurrentRoute();
  }, delay);
}

let bodyObserver = null;
function watchLoadingUntilGone() {
  if (bodyObserver) return;
  bodyObserver = new MutationObserver(() => {
    if (!isLoadingVisible()) {
      bodyObserver.disconnect();
      bodyObserver = null;
      scheduleCheck({ resetVisit: true, delay: 140 });
    }
  });
  bodyObserver.observe(document.body, { childList: true });
}

/* ───────────────────────── 외부 API & 초기화 ───────────────────────── */

function resetAllHowto() {
  memoryHidden.clear();
  try {
    window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    // 저장소 차단 환경 무시
  }
  appIntroDoneInSession = false;
  lastAutoCheckedKey = '';
  window.dispatchEvent(new CustomEvent('liplab:howto-reset'));
}

window.liplabHowto = {
  openAppIntro(opts) { return openGuide(APP_INTRO_GUIDE, opts); },
  openForPath(path = currentPath(), opts) {
    const g = guideForPath(path) || APP_INTRO_GUIDE;
    return openGuide(g, opts);
  },
  startCoach(path = currentPath(), opts) {
    const g = path === '*' ? APP_INTRO_GUIDE : (guideForPath(path) || APP_INTRO_GUIDE);
    return startCoachTour({ guide: g, ...opts });
  },
  close(opts) { closeActive(opts); },
  reset: resetAllHowto,
  getHidden() { return [...readHiddenSet()]; },
  getLastStats: getLastCoachStats,
  listGuides() {
    return [
      { path: '*', id: APP_INTRO_GUIDE.id, label: APP_INTRO_GUIDE.label, steps: APP_INTRO_GUIDE.steps.length },
      ...Object.entries(SCREEN_GUIDES).map(([path, g]) => ({
        path, id: g.id, label: g.label, steps: g.steps.length,
      })),
    ];
  },
  exportAllGuides() {
    const seen = new Set();
    const out = [];
    const push = (path, g) => {
      if (seen.has(g.id)) return;
      seen.add(g.id);
      out.push({
        path,
        id: g.id,
        label: g.label,
        tone: g.tone,
        greeting: g.greeting,
        title: g.title,
        desc: g.desc,
        flow: g.flow || [],
        steps: g.steps || [],
      });
    };
    push('*', APP_INTRO_GUIDE);
    Object.entries(SCREEN_GUIDES).forEach(([p, g]) => push(p, g));
    return out;
  },
};

function attachViewObserver() {
  const view = document.getElementById('view');
  if (view) {
    if (view.dataset.howtoObserved) return;
    view.dataset.howtoObserved = '1';
    const viewObs = new MutationObserver(() => {
      injectHelpTrigger();
      if (!activeModal && !isCoachActive() && !isLoadingVisible()) {
        scheduleCheck({ delay: 120 });
      }
    });
    viewObs.observe(view, { childList: true, subtree: false });
    return;
  }
  const app = document.getElementById('app');
  if (!app) return;
  const appObs = new MutationObserver(() => {
    if (document.getElementById('view')) {
      appObs.disconnect();
      attachViewObserver();
      scheduleCheck({ resetVisit: true, delay: 140 });
    }
  });
  appObs.observe(app, { childList: true, subtree: true });
}

function bootHowto() {
  window.addEventListener('hashchange', () => {
    pendingAfterIntroPath = null;
    closeActive({ instant: true, restoreFocus: false, runNext: false });
    scheduleCheck({ resetVisit: true, delay: 160 });
  });

  attachViewObserver();
  scheduleCheck({ resetVisit: true, delay: 200 });
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', bootHowto, { once: true });
} else {
  bootHowto();
}
