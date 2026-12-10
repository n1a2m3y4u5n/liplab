// DC2 연습 묶음 공용 보조 도구 및 실제 앱 데이터 발췌
// 출처(읽기만 함): apps/web/src/screens/practice/scenes.ts, lips/content.ts, Done.tsx, EffortScale.tsx, Review.tsx

import { showLoading } from '../loading.js';

/** DC2 전용 스타일시트를 문서에 한 번만 붙인다 (공용 index.html을 건드리지 않는다) */
export function ensureDc2Styles() {
  if (typeof document === 'undefined') return;
  if (document.getElementById('dc2-extra-css')) return;
  const link = document.createElement('link');
  link.id = 'dc2-extra-css';
  link.rel = 'stylesheet';
  link.href = './screens/dc2-extra.css';
  document.head.appendChild(link);
}

/** 연습 시작 전 짧은 L1 물 채우기 로딩 (사장님 결정). clean/nol 모드에서는 즉시 이동한다. */
export async function startPracticeWithLoading(ctx, targetHash, phrase = '연습을 준비하고 있어요') {
  const qs = new URLSearchParams(location.search);
  if (qs.get('clean') === '1' || qs.get('nol') === '1') {
    ctx.go(targetHash);
    return;
  }
  const p = showLoading({ fillSec: 0.65, coverSec: 0.24 });
  const phraseEl = document.querySelector('.loading-overlay__phrase');
  if (phraseEl) phraseEl.textContent = phrase;
  await p;
  ctx.go(targetHash);
}

/* ── 독화 문제 세트 (ia.md 6절 5 + apps/web/src/lips/content.ts) ── */
export const LIPREAD_QUESTIONS = [
  { n: 3, word: '우유', options: ['우유', '오이', '여우', '아기'], hint: '첫소리 둥근 입술 (ㅜ → ㅠ)', tip: '우유는 작은 둥근 입술에서 시작해 옆으로 살짝 폈다가 다시 둥글게 모여요.' },
  { n: 4, word: '오이', options: ['오이', '우유', '아기', '어미'], hint: '앞으로 내민 둥근 입술 → 옆으로 편 입술', tip: 'ㅗ는 입술을 앞으로 내밀고, ㅣ는 입꼬리가 옆으로 당겨지며 윗니가 보여요.' },
  { n: 5, word: '바다', options: ['바다', '사자', '아빠', '나무'], hint: '처음에 두 입술이 꼭 닫혔다 열려요', tip: 'ㅂ은 두 입술이 한 번 닫혔다 열리고, ㅏ에서 턱이 크게 내려가요.' },
  { n: 6, word: '사자', options: ['사자', '바다', '오이', '우유'], hint: '윗니와 아랫니가 가까이 보여요', tip: 'ㅅ과 ㅈ은 이 사이가 가까이 보이고, 뒤 모음 ㅏ에서 턱이 크게 열려요.' },
];

/* ── 독화 나란히 비교 쌍 (lips/content.ts) ── */
export const LIP_COMPARE_PAIRS = [
  { id: 'ou', a: '오', b: '우', title: '오 · 우', note: 'ㅗ는 입술을 더 앞으로 내밀고 입 안이 넓어요. ㅜ는 더 작고 더 둥글어요. 옆모습에서 잘 보여요.' },
  { id: 'uyu', a: '우', b: '유', title: '우 · 유', note: 'ㅠ는 ㅣ처럼 옆으로 편 입에서 시작해 ㅜ로 모여요. 시작 모양을 봐요.' },
  { id: 'bp', a: '바', b: '파', title: '바 · 파', note: 'ㅍ은 입술이 떨어진 뒤 바람이 먼저 나와서 모음이 조금 늦게 와요. 아주 작은 차이예요.' },
  { id: 'bm', a: '바', b: '마', title: '바 · 마', note: '둘 다 입술이 한 번 닫혀요. 입만 보고는 같아서 앞뒤 말과 함께 알아요.' },
  { id: 'ae', a: '아', b: '어', title: '아 · 어', note: 'ㅏ가 턱이 더 크게 내려가요. ㅓ는 덜 벌리고 입술이 살짝 앞으로 나와요.' },
  { id: 'ie', a: '이', b: '으', title: '이 · 으', note: 'ㅣ는 입꼬리가 더 옆으로 가고 윗니가 보여요. ㅡ는 덜 펴져요.' },
];

export const LIP_QUICK_SAY = ['우유 주세요', '천천히 말씀해 주세요', '처방전 어디서 받아요?', '감사합니다'];

/* ── 말하기 연습 문항 (data/speakSentences.ts + wire/06-speak) ── */
export const SPEAK_QUESTIONS = [
  {
    n: 2, text: '천천히 말씀해 주세요', focus: '주세요',
    chunks: ['천 천 히', '말 씀 해', '주 세 요'],
    score: 82, prevScore: 76,
    coach: "끝부분 '주세요' 높낮이가 목표와 잘 맞았어요",
    targetPath: 'M 52 137 C 86 93, 122 75, 158 85 C 194 95, 224 59, 258 67 C 282 73, 296 95, 310 119',
    bandPath: 'M 52 122 C 86 78, 122 60, 158 70 C 194 80, 224 44, 258 52 C 282 58, 296 80, 310 104 L 310 134 C 296 110, 282 88, 258 82 C 224 74, 194 110, 158 100 C 122 90, 86 108, 52 152 Z',
    userPath: 'M 52 142 C 86 100, 120 84, 158 92 C 194 100, 224 54, 258 64 C 282 70, 296 92, 310 114',
    endDot: [310, 114],
  },
  {
    n: 3, text: '글로 써 주실 수 있나요?', focus: '있나요?',
    chunks: ['글 로 써', '주 실 수', '있 나 요?'],
    score: 85, prevScore: 79,
    coach: "물음표 끝부분 '있나요?'를 자연스럽게 올렸어요",
    targetPath: 'M 52 132 C 92 104, 130 98, 170 106 C 210 114, 246 86, 280 56 C 294 44, 304 38, 310 34',
    bandPath: 'M 52 118 C 92 90, 130 84, 170 92 C 210 100, 246 72, 280 42 C 294 30, 304 24, 310 20 L 310 48 C 304 52, 294 58, 280 70 C 246 100, 210 128, 170 120 C 130 112, 92 118, 52 146 Z',
    userPath: 'M 52 136 C 92 108, 132 104, 172 110 C 212 116, 248 82, 282 54 C 295 44, 304 40, 310 38',
    endDot: [310, 38],
  },
  {
    n: 4, text: '이 약은 언제 먹어요?', focus: '먹어요?',
    chunks: ['이 약 은', '언 제', '먹 어 요?'],
    score: 79, prevScore: 74,
    coach: "중간 '언제' 길이가 또렷하고 안정적이에요",
    targetPath: 'M 52 118 C 90 92, 128 84, 168 96 C 208 108, 246 80, 280 58 C 294 48, 304 42, 310 38',
    bandPath: 'M 52 104 C 90 78, 128 70, 168 82 C 208 94, 246 66, 280 44 C 294 34, 304 28, 310 24 L 310 52 C 304 56, 294 62, 280 72 C 246 94, 208 122, 168 110 C 128 98, 90 106, 52 132 Z',
    userPath: 'M 52 124 C 90 98, 128 90, 168 102 C 208 114, 246 86, 280 66 C 294 56, 304 50, 310 46',
    endDot: [310, 46],
  },
];

/* ── 상황 대화 장소 4곳 (apps/web/src/screens/practice/scenes.ts + round5/illust) ── */
export const SITUATION_PLACES = [
  {
    id: 'hospital',
    title: '병원',
    span: '접수 · 진료 · 수납',
    illust: 'place-hospital',
    phrases: [
      { text: '성함이 어떻게 되세요?', key: '성함', part: '접수' },
      { text: '생년월일 말씀해 주세요.', key: '생년월일', part: '접수' },
      { text: '어디가 불편해서 오셨어요?', key: '불편', part: '접수' },
      { text: '언제부터 아프셨어요?', key: '언제부터', part: '진료' },
      { text: '드시는 약 있으세요?', key: '약', part: '진료' },
      { text: '사흘 치 처방해 드릴게요.', key: '사흘', part: '수납·약' },
      { text: '수납은 1층에서 하세요.', key: '1층', part: '수납·약' },
      { text: '식후 30분에 드세요.', key: '식후', part: '수납·약' },
    ],
    scenarios: [
      {
        place: '접수 창구', said: '3시 반에 다시 오세요.', heard: [null, '반에 다시 오세요.'],
        options: ['네?', '몇 시에 다시 오라고 하셨어요?', '3시 반이라고 하셨나요?'], best: 2,
        why: '들은 부분을 말하며 확인하면 상대는 “네, 3시 반이요”만 하면 돼요. 숫자처럼 놓친 한 조각을 콕 집는 게 가장 짧아요.',
      },
      {
        place: '진료실 앞', said: '김지은 님, 2번 진료실로 들어오세요.', heard: ['김지은 님,', null, '진료실로 들어오세요.'],
        options: ['죄송한데 다시 한 번만요.', '몇 번 진료실이요?', '저 지금 못 들었어요.'], best: 1,
        why: '무엇을 못 들었는지 알 때는 그 부분만 물어요. 상대가 전체를 다시 말하지 않아도 돼요.',
      },
      {
        place: '수납 창구, 마스크를 쓴 직원', said: '오늘 진료비는 사천이백 원입니다.', heard: ['오늘', null, null, '입니다.'],
        options: ['네?', '얼마라고 하셨어요? 화면에 보여 주실 수 있나요?', '(그냥 카드를 낸다)'], best: 1,
        why: '많이 놓쳤을 때는 어떻게 보여 줄지 함께 부탁해요. 금액은 화면이나 영수증으로 보는 게 가장 정확해요.',
      },
    ],
    prep: [
      '접수에서 “이름을 부를 때 손짓으로도 알려 주세요” 카드 준비',
      '약 먹는 방법은 종이나 봉투 글씨로 확인 부탁하기',
      '검사 중 보청기·인공와우를 빼야 할 때 손 신호 미리 정하기',
    ],
  },
  {
    id: 'bank',
    title: '은행',
    span: '대기 · 창구 · 금액 확인',
    illust: 'place-bank',
    phrases: [
      { text: '번호표 뽑으셨어요?', key: '번호표', part: '대기' },
      { text: '237번 고객님, 3번 창구로 오세요.', key: '3번 창구', part: '대기' },
      { text: '신분증 주시겠어요?', key: '신분증', part: '창구' },
      { text: '비밀번호 눌러 주세요.', key: '비밀번호', part: '창구' },
      { text: '30만 원 맞으세요?', key: '30만 원', part: '금액·마무리' },
      { text: '영수증 드릴까요?', key: '영수증', part: '금액·마무리' },
    ],
    scenarios: [
      {
        place: '대기석, 번호를 부를 때', said: '237번 고객님, 3번 창구로 오세요.', heard: ['237번 고객님,', null, '창구로 오세요.'],
        options: ['네?', '몇 번 창구로 가면 돼요?', '(아무 창구로 그냥 간다)'], best: 1,
        why: '번호는 들었고 창구만 놓쳤어요. 놓친 부분만 물으면 상대는 숫자 하나만 다시 말하면 돼요.',
      },
      {
        place: '출금 창구, 금액을 확인할 때', said: '30만 원 찾으시는 거 맞으세요?', heard: ['30', null, '찾으시는 거 맞으세요?'],
        options: ['네, 맞아요.', '얼마라고 하셨어요?', '30만 원이요? 금액을 화면으로 보여 주시겠어요?'], best: 2,
        why: '금액은 짐작으로 “네” 하면 안 돼요. 들은 숫자로 확인하고, 화면이나 영수증으로 한 번 더 봐요.',
      },
    ],
    prep: [
      '대기실 번호 전광판이 잘 보이는 자리에 앉기',
      '금액·계좌번호는 “숫자로 적어 보여 주세요” 카드 쓰기',
      '유리 칸막이 앞에서는 천천히 말해 달라고 먼저 요청하기',
    ],
  },
  {
    id: 'meeting',
    title: '회의',
    span: '시작 · 안건 · 일정 마무리',
    illust: 'place-meeting',
    phrases: [
      { text: '화면 보이세요?', key: '화면', part: '시작' },
      { text: '오늘 안건은 세 가지예요.', key: '세 가지', part: '시작' },
      { text: '이번 건 금요일까지 가능할까요?', key: '금요일', part: '안건' },
      { text: '이 부분은 김 대리님이 맡아 주세요.', key: '김 대리', part: '안건' },
      { text: '회의를 2시에서 3시로 옮길게요.', key: '3시', part: '일정·마무리' },
      { text: '정리한 내용은 메일로 보낼게요.', key: '메일', part: '일정·마무리' },
    ],
    scenarios: [
      {
        place: '마감 이야기, 팀 회의 중', said: '이번 건 금요일까지 가능할까요?', heard: ['이번 건', null, '요일까지 가능할까요?'],
        options: ['네, 가능해요.', '언제까지라고 하셨어요?', '금요일이요, 목요일이요?'], best: 2,
        why: '‘요일’까지는 들었고 금요일인지 목요일인지만 헷갈려요. 둘 중 하나로 물으면 한 낱말로 답을 들을 수 있어요.',
      },
      {
        place: '시간 변경, 회의 끝 무렵', said: '회의를 2시에서 3시로 옮길게요.', heard: ['회의를 2시에서', null, '옮길게요.'],
        options: ['3시요, 4시요?', '(2시에 그대로 들어간다)', '몇 시로 옮기신다고요?'], best: 2,
        why: '바뀐 시간은 못 들었으니 놓친 부분만 바로 물어요. 결정된 시간은 채팅으로도 남겨 두세요.',
      },
    ],
    prep: [
      '화상 회의 자막 켜기 미리 확인하기',
      '한 사람씩 차례로 말해 달라고 회의 전에 부탁하기',
      '날짜·담당자·금액은 채팅이나 메모로 남기기',
    ],
  },
  {
    id: 'restaurant',
    title: '식당',
    span: '자리 · 주문 · 계산',
    illust: 'place-restaurant',
    phrases: [
      { text: '몇 분이세요?', key: '몇 분', part: '자리' },
      { text: '주문 도와드릴까요?', key: '주문', part: '주문' },
      { text: '맵지 않게 해 드릴까요?', key: '맵지 않게', part: '주문' },
      { text: '물 좀 주세요.', key: '물', part: '주문' },
      { text: '카드로 계산할게요.', key: '카드', part: '계산' },
      { text: '영수증 필요하세요?', key: '영수증', part: '계산' },
    ],
    scenarios: [
      {
        place: '시끄러운 식당, 주문할 때', said: '순한 맛으로 드릴까요, 보통 맛으로 드릴까요?', heard: [null, '맛으로 드릴까요?'],
        options: ['네, 주세요.', '맵기 고르는 거 맞나요? 순한 맛으로 주세요.', '(고개만 끄덕인다)'], best: 1,
        why: '들린 낱말을 기준으로 확인하면서 내가 원하는 답을 함께 말하면 바로 해결돼요.',
      },
      {
        place: '계산대, 주문 번호 호출', said: '14번 손님, 포장 나오셨습니다.', heard: [null, '손님, 포장 나오셨습니다.'],
        options: ['저 14번 맞나요?', '네?', '(계속 기다린다)'], best: 0,
        why: '내 번호를 직접 말하며 확인하면 시끄러운 매장에서도 한 번에 확인할 수 있어요.',
      },
    ],
    prep: [
      '주방·스피커에서 떨어진 조용한 자리 요청하기',
      '메뉴판을 손가락으로 가리켜서 주문하기',
      '호출 번호는 화면이나 진동벨로 받을 수 있는지 확인하기',
    ],
  },
];

/* ── 복습 세션 문항 (간격 반복 · 헷갈린 소리 쌍) ── */
export const REVIEW_ITEMS = [
  { n: 1, pair: '공과 콩', kind: '거센소리', lastMiss: '어제 헷갈림', answer: '콩', options: ['공', '콩'], wave: 'cho', onset: 0.36, tip: 'ㅋ은 ㄱ보다 입에서 바람이 세게 터져 나와요.' },
  { n: 2, pair: 'ㅍ과 ㅂ', kind: '입술소리', lastMiss: '2일 전 헷갈림', answer: '파', options: ['바', '파'], wave: 'cho', onset: 0.34, tip: 'ㅍ은 입술이 떨어진 뒤 바람 소리가 길게 따라와요.' },
  { n: 3, pair: 'ㅅ과 ㅆ', kind: '된소리', lastMiss: '2일 전 헷갈림', answer: '싸', options: ['사', '싸'], wave: 'jo', onset: 0.32, tip: 'ㅆ은 ㅅ보다 힘주어 단단하게 시작해요.' },
  { n: 4, pair: '소와 조', kind: '높은 소리', lastMiss: '오늘 복습', answer: '소', options: ['소', '조'], wave: 'so', onset: 0.45, tip: 'ㅅ은 바람이 길게 새고, ㅈ은 짧게 터져요.' },
  { n: 5, pair: '자와 차', kind: '높은 소리', lastMiss: '오늘 복습', answer: '차', options: ['자', '차'], wave: 'cho', onset: 0.38, tip: 'ㅊ은 ㅈ과 같은 자리지만 바람이 더 세요.' },
  { n: 6, pair: '손과 산', kind: '모음 구별', lastMiss: '3일 전 헷갈림', answer: '손', options: ['손', '산'], wave: 'so', onset: 0.40, tip: 'ㅗ는 입술이 둥글고 낮은 울림, ㅏ는 크게 열린 소리예요.' },
];

/* ── 듣기 단원별 대조/항목 (P2 듣기 단원 상세) ── */
export const UNIT_DETAILS = {
  L0: {
    done: 3, total: 3, state: '완료',
    rows: [
      { title: '초인종 · 전화벨', meta: '있음·없음', acc: 92, band: 'high', wave: 'so' },
      { title: '물 끓는 소리 · 박수', meta: '무슨 소리', acc: 88, band: 'mid', wave: 'jo' },
      { title: '짧은 소리 · 긴 소리', meta: '소리 수·길이', acc: 90, band: 'low', wave: 'a' },
    ],
  },
  L1: {
    done: 4, total: 4, state: '완료',
    rows: [
      { title: '1음절 · 2음절 · 3음절', meta: '음절 수', acc: 94, band: 'low', wave: 'a' },
      { title: '길고 짧은 소리', meta: '길이', acc: 86, band: 'mid', wave: 'so' },
      { title: '질문(올림) · 대답(내림)', meta: '높낮이', acc: 84, band: 'mid', wave: 'jo' },
      { title: '아 · 우 · 이 · 스 · 쉬 · 음', meta: '기본 6소리', acc: 88, band: 'high', wave: 'so' },
    ],
  },
  L2: {
    done: 3, total: 3, state: '완료',
    rows: [
      { title: 'ㅏ / ㅣ / ㅜ', meta: '큰 대조', acc: 95, band: 'low', wave: 'a' },
      { title: 'ㅓ / ㅗ', meta: '작은 대조', acc: 82, band: 'low', wave: 'a' },
      { title: 'ㅗ / ㅜ / ㅠ', meta: '이중모음', acc: 80, band: 'low', wave: 'a' },
    ],
  },
  L3: {
    done: 4, total: 12, state: '진행 중',
    rows: [
      { title: 'ㅁ / ㅅ / ㄷ', meta: '마 · 사 · 다', acc: 88, band: 'high', wave: 'so' },
      { title: 'ㄴ / ㄷ', meta: '나 · 다', acc: 85, band: 'mid', wave: 'jo' },
      { title: 'ㅁ / ㄴ', meta: '마 · 나', acc: 90, band: 'low', wave: 'a' },
      { title: 'ㅂ / ㄷ / ㄱ', meta: '바 · 다 · 가', acc: 82, band: 'mid', wave: 'jo' },
      { title: 'ㅅ / ㅈ', meta: '사 · 자', acc: 58, band: 'high', wave: 'so', recommended: true },
      { title: 'ㅈ / ㅊ', meta: '자 · 차', acc: 64, band: 'high', wave: 'cho' },
      { title: 'ㅅ / ㅊ', meta: '사 · 차', acc: 62, band: 'high', wave: 'so' },
      { title: 'ㅂ / ㅃ / ㅍ', meta: '바 · 빠 · 파', acc: 70, band: 'mid', wave: 'cho' },
      { title: 'ㄱ / ㄲ / ㅋ', meta: '가 · 까 · 카', acc: 68, band: 'mid', wave: 'cho' },
      { title: 'ㄷ / ㄸ / ㅌ', meta: '다 · 따 · 타', acc: null, band: 'mid', wave: 'jo' },
      { title: 'ㅅ / ㅆ', meta: '사 · 싸', acc: 60, band: 'high', wave: 'so' },
      { title: 'ㄴ / ㅁ / ㅇ 받침', meta: '간 · 감 · 강', acc: null, band: 'low', wave: 'a' },
    ],
  },
  L4: {
    done: 0, total: 6, state: '열림',
    rows: [
      { title: '딸 · 달 · 탈 · 쌀', meta: '가족', acc: null, band: 'high', wave: 'so' },
      { title: '밥 · 방 · 반 · 밤', meta: '음식', acc: null, band: 'low', wave: 'a' },
      { title: '콩 · 공 · 코', meta: '음식', acc: null, band: 'mid', wave: 'cho' },
      { title: '약 · 양 / 침 · 짐', meta: '병원', acc: null, band: 'high', wave: 'jo' },
      { title: '포도 · 파도 · 보도', meta: '음식', acc: null, band: 'mid', wave: 'cho' },
      { title: '아빠 · 오빠 · 아기', meta: '가족', acc: null, band: 'low', wave: 'a' },
    ],
  },
  L5: {
    done: 0, total: 4, state: '열림',
    rows: [
      { title: '물 좀 주세요', meta: '핵심어: 물', acc: null, band: 'low', wave: 'a' },
      { title: '봉투 주세요', meta: '핵심어: 봉투', acc: null, band: 'mid', wave: 'jo' },
      { title: '통장 주세요', meta: '핵심어: 통장', acc: null, band: 'mid', wave: 'cho' },
      { title: '차를 마셔요', meta: '핵심어: 차를', acc: null, band: 'high', wave: 'cho' },
    ],
  },
  L6: {
    done: 0, total: 3, state: '열림',
    rows: [
      { title: '카페 소음 속 문장', meta: '소음', acc: null, band: 'high', wave: 'so' },
      { title: '전화 음질로 듣기', meta: '전화 음질', acc: null, band: 'mid', wave: 'jo' },
      { title: '병원·지하철 안내 방송', meta: '안내 방송', acc: null, band: 'high', wave: 'so' },
    ],
  },
  L7: {
    done: 0, total: 3, state: '열림',
    rows: [
      { title: '사천이백 원 · 삼만 원', meta: '가격', acc: null, band: 'mid', wave: 'so' },
      { title: '3시 반 · 목요일 10시', meta: '시간·날짜', acc: null, band: 'mid', wave: 'jo' },
      { title: '2번 진료실 · 237번', meta: '번호·호실', acc: null, band: 'high', wave: 'so' },
    ],
  },
};

/* ── 완료 화면 힘듦 척도 안내 (EffortScale.tsx) ── */
export const EFFORT_FEEDBACK = {
  1: '힘듦 1/5로 기록했어요. 아주 편했군요. 다음엔 조금 더 다양한 목소리로 들려 드릴게요.',
  2: '힘듦 2/5로 기록했어요. 내일도 비슷한 속도로 차분하게 준비할게요.',
  3: '힘듦 3/5로 기록했어요. 딱 알맞은 난이도였어요. 같은 단계로 이어갈게요.',
  4: '힘듦 4/5로 기록했어요. 애쓰셨어요. 다음엔 0.75배속으로 조금 더 여유 있게 시작할게요.',
  5: '힘듦 5/5로 기록했어요. 오늘은 푹 쉬세요. 다음엔 문항 수를 줄여 가볍게 준비할게요.',
};
