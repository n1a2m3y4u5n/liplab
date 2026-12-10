// DC2 · 연습 묶음 공용 데이터·보조 함수 (공용 파일을 고치지 않고 screens/ 안에서 확장)
// 출처: D:\work\liplab-next\apps\web\src (data/curriculum.ts, lips/content.ts, screens/practice/scenes.ts)

import { showLoading } from '../loading.js';

let cssInjected = false;
export function ensurePracticeCSS() {
  if (cssInjected || document.querySelector('link[href*="practice-extra.css"]')) { cssInjected = true; return; }
  cssInjected = true;
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = './screens/practice-extra.css';
  link.dataset.dc2Css = '1';
  document.head.appendChild(link);
}

/** 연습 시작 전 짧은 물 차오름 로딩 (round4/loading2 L1 부품 재사용) */
export async function startWithWaterLoading(ctx, hash) {
  const qs = new URLSearchParams(location.search);
  const skip = qs.get('clean') === '1' || qs.get('nol') === '1';
  if (!skip) {
    await showLoading({ fillSec: 0.52, coverSec: 0.22 });
  }
  ctx.go(hash);
}

/* ── P2 듣기 단원별 전체 대조 (apps/web/src/data/curriculum.ts CONTRASTS) ── */
export const UNIT_CONTRASTS = {
  L0: [
    { step: '있음·없음', set: ['초인종', '조용함'], examples: ['딩동', '조용함'], band: 'mid' },
    { step: '무슨 소리', set: ['초인종', '전화벨'], examples: ['딩동', '따르릉'], band: 'high' },
    { step: '무슨 소리', set: ['물 끓는 소리', '알람'], examples: ['보글', '삐삐'], band: 'high' },
    { step: '무슨 소리', set: ['문 두드림', '이름 부름'], examples: ['똑똑', '지은아'], band: 'low' },
    { step: '소리 수·길이', set: ['한 번', '두 번'], examples: ['똑', '똑똑'], band: 'low' },
    { step: '소리 수·길이', set: ['길게', '짧게'], examples: ['삐—', '삐'], band: 'low' },
  ],
  L1: [
    { step: '음절 수', set: ['가', '가나'], examples: ['1음절', '2음절'], band: 'low' },
    { step: '음절 수', set: ['가나', '가나다'], examples: ['2음절', '3음절'], band: 'low' },
    { step: '길이', set: ['아', '아—'], examples: ['짧게', '길게'], band: 'low' },
    { step: '높낮이', set: ['네?', '네.'], examples: ['올라감', '내려감'], band: 'low' },
    { step: 'Ling-6', set: ['아', '우', '이'], examples: ['낮음', '중간'], band: 'mid' },
    { step: 'Ling-6', set: ['쉬', '스'], examples: ['높은 소리'], band: 'high' },
  ],
  L2: [
    { step: '큰 대조', set: ['ㅏ', 'ㅣ'], examples: ['아', '이'], band: 'mid' },
    { step: '큰 대조', set: ['ㅏ', 'ㅜ'], examples: ['아', '우'], band: 'low' },
    { step: '큰 대조', set: ['ㅣ', 'ㅜ'], examples: ['이', '우'], band: 'mid' },
    { step: '작은 대조', set: ['ㅓ', 'ㅗ'], examples: ['어', '오'], band: 'low' },
    { step: '작은 대조', set: ['ㅐ', 'ㅔ'], examples: ['애', '에'], band: 'mid' },
    { step: '작은 대조', set: ['ㅜ', 'ㅡ'], examples: ['우', '으'], band: 'low' },
    { step: '이중모음', set: ['ㅑ', 'ㅛ'], examples: ['야', '요'], band: 'low' },
    { step: '이중모음', set: ['ㅛ', 'ㅠ'], examples: ['요', '유'], band: 'low' },
  ],
  L3: [
    { step: '방식', set: ['ㅁ', 'ㅅ', 'ㄷ'], examples: ['마', '사', '다'], band: 'high', done: true },
    { step: '방식', set: ['ㄴ', 'ㄷ'], examples: ['나', '다'], band: 'mid', done: true },
    { step: '위치', set: ['ㅁ', 'ㄴ'], examples: ['마', '나'], band: 'low', done: true },
    { step: '위치', set: ['ㅂ', 'ㄷ', 'ㄱ'], examples: ['바', '다', '가'], band: 'mid', done: true },
    { step: '높은 소리', set: ['ㅅ', 'ㅈ'], examples: ['사', '자'], band: 'high', current: true },
    { step: '높은 소리', set: ['ㅈ', 'ㅊ'], examples: ['자', '차'], band: 'high' },
    { step: '높은 소리', set: ['ㅅ', 'ㅊ'], examples: ['사', '차'], band: 'high' },
    { step: '평음·경음·격음', set: ['ㅂ', 'ㅃ', 'ㅍ'], examples: ['바', '빠', '파'], band: 'mid' },
    { step: '평음·경음·격음', set: ['ㄱ', 'ㄲ', 'ㅋ'], examples: ['가', '까', '카'], band: 'mid' },
    { step: '평음·경음·격음', set: ['ㄷ', 'ㄸ', 'ㅌ'], examples: ['다', '따', '타'], band: 'mid' },
    { step: '평음·경음·격음', set: ['ㅅ', 'ㅆ'], examples: ['사', '싸'], band: 'high' },
    { step: '받침', set: ['ㄴ', 'ㅁ', 'ㅇ'], examples: ['간', '감', '강'], band: 'low' },
  ],
  L4: [
    { step: '1음절', set: ['손', '산', '선'], examples: ['손', '산', '선'], band: 'high' },
    { step: '1음절', set: ['밥', '방', '반'], examples: ['밥', '방', '반'], band: 'low' },
    { step: '2음절 주제별', set: ['가족'], examples: ['엄마', '아빠', '이모'], band: 'low' },
    { step: '2음절 주제별', set: ['병원'], examples: ['접수', '진료', '처방'], band: 'high' },
    { step: '2음절 주제별', set: ['음식'], examples: ['김치', '국수', '수저'], band: 'high' },
    { step: '3음절', set: ['주민센터', '보건소'], examples: ['주민센터', '보건소'], band: 'high' },
  ],
  L5: [
    { step: '구', set: ['따뜻한 물', '차가운 물'], examples: ['핵심어 구별'], band: 'mid' },
    { step: '짧은 문장', set: ['물 주세요', '불 켜 주세요'], examples: ['물', '불'], band: 'low' },
    { step: '짧은 문장', set: ['주제 보고', '주제 없이'], examples: ['오늘 날씨 좋네요'], band: 'mid' },
    { step: '질문에 답하기', set: ['어디', '언제'], examples: ['어디 가요?'], band: 'mid' },
    { step: '질문에 답하기', set: ['누구', '뭐'], examples: ['누구 왔어요?'], band: 'mid' },
  ],
  L6: [
    { step: '소음', set: ['조용함', '생활 소음'], examples: ['짧은 문장'], band: 'mid' },
    { step: '전화 음질', set: ['보통', '전화 음질'], examples: ['높은 소리 줄어듦'], band: 'mid' },
    { step: '안내 방송', set: ['지하철', '병원 호출'], examples: ['이번 역은…'], band: 'high' },
  ],
  L7: [
    { step: '가격', set: ['삼천 원', '사천 원'], examples: ['3,000원', '4,000원'], band: 'high' },
    { step: '시간·날짜', set: ['세 시', '네 시'], examples: ['3시', '4시'], band: 'high' },
    { step: '시간·날짜', set: ['칠 일', '팔 일'], examples: ['7일', '8일'], band: 'high' },
    { step: '번호', set: ['공일공', '공일일'], examples: ['010', '011'], band: 'mid' },
    { step: '번호', set: ['삼백이 호', '이백삼 호'], examples: ['302호', '203호'], band: 'high' },
  ],
};

/* ── P3 독화 문제 문항 (ia.md 6절 5 + apps/web/src/lips/content.ts) ── */
export const LIP_QUESTIONS = [
  {
    n: 3, total: 8, answer: '우유', options: ['우유', '오이', '여우', '아기'],
    captionHint: '첫소리 둥근 입술 · ㅜ에서 ㅠ로 이어짐',
    tip: 'ㅜ는 작고 둥글게 모이고, ㅠ는 ㅣ처럼 옆으로 폈다가 ㅜ로 모여요.',
    textCue: '첫 글자에서 입술이 작고 둥글게 모였다가, 둘째 글자에서 옆으로 살짝 펴진 뒤 다시 둥글게 모여요.',
  },
  {
    n: 4, total: 8, answer: '오이', options: ['우유', '오이', '아기', '나무'],
    captionHint: '첫소리 내민 둥근 입술 · 둘째 옆으로 펴짐',
    tip: 'ㅗ는 입술을 앞으로 내밀고, ㅣ는 입꼬리가 옆으로 당겨지며 윗니가 보여요.',
    textCue: '첫 글자에서 입술을 앞으로 둥글게 내밀었다가, 둘째 글자에서 입꼬리가 옆으로 넓어져요.',
  },
  {
    n: 5, total: 8, answer: '바다', options: ['바다', '사자', '아기', '오이'],
    captionHint: '첫소리 입술이 한 번 닫혔다 열림',
    tip: 'ㅂ은 입술이 한 번 꼭 닫혔다가 열리며, ㅏ에서 턱이 크게 내려가요.',
    textCue: '입술이 먼저 꼭 붙었다가 크게 벌어지고, 이어서 입술이 열린 채 턱이 한 번 더 내려가요.',
  },
  {
    n: 6, total: 8, answer: '사자', options: ['사자', '바다', '우유', '엄마'],
    captionHint: '윗니와 아랫니가 가까이 보임',
    tip: 'ㅅ과 ㅈ은 윗니와 아랫니가 가까이 보인 뒤 턱이 내려가요.',
    textCue: '입술이 닫히지 않고 치아가 가까이 보인 채로 시작해 크게 벌어져요.',
  },
];

/* ── P4 독화 비교 쌍 (data.js LIP_PAIRS + lips/content.ts) ── */
export const LIP_COMPARE_PAIRS = [
  { id: 'o-u', a: '오', b: '우', tag: '둥근 입술', note: 'ㅗ는 입술을 더 앞으로 내밀고 입 안이 넓어요. ㅜ는 더 작고 더 둥글어요. 옆모습에서 잘 보여요.' },
  { id: 'u-yu', a: '우', b: '유', tag: '이중모음', note: 'ㅠ는 ㅣ처럼 옆으로 편 입에서 시작해 ㅜ로 모여요. 시작 모양을 봐요.' },
  { id: 'ba-ma', a: '바', b: '마', tag: '닫히는 소리', note: '둘 다 입술이 한 번 닫혀요. 입만 보고는 같아서 앞뒤 말과 소리로 알아요.' },
  { id: 'ba-pa', a: '바', b: '파', tag: '거센소리', note: 'ㅍ은 입술이 떨어진 뒤 바람이 먼저 나와서 모음이 조금 늦게 와요. 아주 작은 차이예요.' },
  { id: 'a-eo', a: '아', b: '어', tag: '크게 벌림', note: 'ㅏ가 턱이 더 내려가요. ㅓ는 덜 벌리고 입술이 살짝 앞으로 나와요.' },
  { id: 'sa-ja', a: '사', b: '자', tag: '이가 보임', note: '이가 가까이 보이는 건 같아요. ㅈ은 입술이 아주 조금 앞으로 나와요.' },
];

export const LIP_QUICK_PHRASES = [
  '우유', '천천히 말해 주세요', '처방전은 어디서 받나요?', '안녕하세요', '포도', '바다',
];

/* ── P5 말하기 연습 문항 (ia.md 6절 6 + data.js SPEAK_SENTENCES) ── */
export const SPEAK_SESSION_ITEMS = [
  {
    n: 2, total: 6,
    parts: ['천천히', '말씀해', '주세요'],
    focusIdx: 2,
    score: 82, prevScore: 76,
    coach: "끝부분 '주세요' 높낮이가 목표와 잘 맞았어요",
    targetPath: 'M 76 220 C 154 152, 232 122, 320 136 C 406 150, 476 98, 560 108 C 622 116, 662 156, 696 196',
    bandPath: 'M 76 196 C 154 128, 232 98, 320 112 C 406 126, 476 74, 560 84 C 622 92, 662 132, 696 172 L 696 220 C 662 180, 622 140, 560 132 C 476 122, 406 174, 320 160 C 232 146, 154 176, 76 244 Z',
    userPath: 'M 76 230 C 154 164, 230 138, 320 148 C 406 158, 476 90, 560 104 C 622 114, 662 150, 696 184',
    endY: 184,
  },
  {
    n: 3, total: 6,
    parts: ['다시 한번', '말해', '주시겠어요?'],
    focusIdx: 2,
    score: 79, prevScore: 72,
    coach: "질문 끝 '주시겠어요?'에서 높낮이를 자연스럽게 올렸어요",
    targetPath: 'M 76 210 C 160 170, 240 160, 330 164 C 420 168, 500 136, 580 112 C 636 96, 672 78, 696 68',
    bandPath: 'M 76 186 C 160 146, 240 136, 330 140 C 420 144, 500 112, 580 88 C 636 72, 672 54, 696 44 L 696 92 C 672 102, 636 120, 580 136 C 500 160, 420 192, 330 188 C 240 184, 160 194, 76 234 Z',
    userPath: 'M 76 216 C 160 176, 244 168, 332 170 C 420 172, 498 142, 578 120 C 636 102, 670 84, 696 76',
    endY: 76,
  },
  {
    n: 4, total: 6,
    parts: ['글로', '써 주실 수', '있나요?'],
    focusIdx: 2,
    score: 85, prevScore: 80,
    coach: "목소리 크기가 '알맞게' 구간 안에서 고르게 유지됐어요",
    targetPath: 'M 76 196 C 160 156, 245 144, 335 156 C 425 168, 505 128, 585 104 C 638 88, 672 76, 696 72',
    bandPath: 'M 76 172 C 160 132, 245 120, 335 132 C 425 144, 505 104, 585 80 C 638 64, 672 52, 696 48 L 696 96 C 672 100, 638 112, 585 128 C 505 152, 425 192, 335 180 C 245 168, 160 180, 76 220 Z',
    userPath: 'M 76 200 C 160 160, 245 148, 335 158 C 425 166, 505 130, 585 108 C 638 92, 672 80, 696 74',
    endY: 74,
  },
  {
    n: 5, total: 6,
    parts: ['이 약은', '언제', '먹어요?'],
    focusIdx: 1,
    score: 84, prevScore: 78,
    coach: "'언제' 구간에서 또박또박 끊어 말해 잘 들렸어요",
    targetPath: 'M 76 208 C 165 168, 250 132, 345 126 C 440 120, 520 144, 600 116 C 645 100, 674 84, 696 78',
    bandPath: 'M 76 184 C 165 144, 250 108, 345 102 C 440 96, 520 120, 600 92 C 645 76, 674 60, 696 54 L 696 102 C 674 108, 645 124, 600 140 C 520 168, 440 144, 345 150 C 250 156, 165 192, 76 232 Z',
    userPath: 'M 76 212 C 165 174, 250 138, 345 130 C 440 124, 520 148, 600 122 C 645 106, 674 90, 696 84',
    endY: 84,
  },
];

/* ── P6 상황 대화 장면별 실제 데이터 (apps/web/src/screens/practice/scenes.ts) ── */
export const SITUATION_SCENES = [
  {
    id: 'hospital', title: '병원', span: '접수부터 수납까지', illust: 'place-hospital', icon: 'hospital', ready: true,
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
        why: '들은 부분을 말하며 확인하면 상대는 “네, 3시 반이요”만 하면 돼요. 숫자처럼 잘 못 들은 한 조각을 콕 집는 게 가장 짧아요.',
      },
      {
        place: '진료실 앞', said: '김지은 님, 2번 진료실로 들어오세요.', heard: ['김지은 님,', null, '진료실로 들어오세요.'],
        options: ['죄송한데 다시 한 번만요.', '몇 번 진료실이요?', '저 지금 못 들었어요.'], best: 1,
        why: '무엇을 못 들었는지 알 때는 그 부분만 물어요. 상대가 전체를 다시 말하지 않아도 돼요.',
      },
      {
        place: '수납 창구, 마스크를 쓴 직원', said: '오늘 진료비는 사천이백 원입니다.', heard: ['오늘', null, '입니다.'],
        options: ['네?', '얼마라고 하셨어요? 화면에 보여 주실 수 있나요?', '(그냥 카드를 낸다)'], best: 1,
        why: '많이 놓쳤을 때는 어떻게 보여 줄지 함께 부탁해요. 금액은 화면이나 영수증으로 보는 게 가장 정확해요.',
      },
    ],
    cards: [
      '마스크를 잠깐 내려 주실 수 있나요?',
      '제 이름을 부르실 때 손짓으로도 알려 주세요',
      '약 먹는 방법을 종이에 적어 주세요',
      '처방전은 어디서 받나요?',
    ],
  },
  {
    id: 'bank', title: '은행', span: '번호표부터 금액 확인까지', illust: 'place-bank', icon: 'bank', ready: true,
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
    cards: [
      '제가 소리를 잘 못 들어요. 번호표 대신 진동벨이 있을까요?',
      '번호를 부르시면 손짓도 해 주세요',
      '금액은 숫자로 적어 보여 주세요',
      '천천히 한 번 더 말씀해 주세요',
    ],
  },
  {
    id: 'meeting', title: '회의', span: '안건부터 일정 바꾸기까지', illust: 'place-meeting', icon: 'users', ready: true,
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
        why: '‘요일’까지는 들었고 금요일인지 목요일인지만 헷갈려요. 둘 중 하나로 물으면 상대는 한 낱말로 답하고, 회의도 끊기지 않아요.',
      },
      {
        place: '일 나누기, 팀 회의 중', said: '이 부분은 김 대리님이 맡아 주세요.', heard: ['이 부분은', null, '맡아 주세요.'],
        options: ['누가 맡는다고 하셨어요?', '(내가 맡는 줄 알고 받아 적는다)', '네?'], best: 0,
        why: '누가 맡는지가 이 말의 핵심이에요. 짐작해서 받아 적지 말고 그 부분만 물어요.',
      },
    ],
    cards: [
      '한 사람씩 차례로 말씀해 주세요',
      '말하기 전에 손을 살짝 들어 주세요',
      '결정된 내용은 채팅이나 메모로 남겨 주세요',
      '화상 회의에서는 자막을 켜 주세요',
    ],
  },
  {
    id: 'restaurant', title: '식당 주문', span: '주문부터 계산까지', illust: 'place-restaurant', icon: 'fork', ready: true,
    phrases: [
      { text: '몇 분이세요?', key: '몇 분', part: '자리' },
      { text: '주문하시겠어요?', key: '주문', part: '주문' },
      { text: '매운맛은 어느 정도로 할까요?', key: '매운맛', part: '주문' },
      { text: '포장해 드릴까요, 드시고 가세요?', key: '포장', part: '주문' },
      { text: '영수증 필요하세요?', key: '영수증', part: '계산' },
    ],
    scenarios: [
      {
        place: '식당 주문 창구', said: '포장해 드릴까요, 여기서 드시고 가세요?', heard: ['포장해 드릴까요,', null, '가세요?'],
        options: ['네?', '매장에서 먹고 갈게요.', '포장이요, 먹고 가는 거요?'], best: 1,
        why: '앞부분 ‘포장’을 들었다면 내가 원하는 쪽을 바로 말해 주면 대화가 자연스럽게 이어져요.',
      },
    ],
    cards: [
      '메뉴판을 손가락으로 가리켜서 주문할게요',
      '주문 번호가 나오면 화면이나 손짓으로 알려 주세요',
      '조용한 자리에 앉을 수 있을까요?',
      '카드로 계산할게요',
    ],
  },
];

/* ── P7 복습 세션 문항 (TODAY.review.pairs + CONFUSED 기반) ── */
export const REVIEW_ITEMS = [
  {
    n: 1, total: 6, pair: ['공', '콩'], kind: '거센소리',
    answer: '콩', options: ['공', '콩'], wave: 'cho', onset: 0.36,
    compare: [{ syll: '공', kind: 'jo', onset: 0.28, tone: 'a' }, { syll: '콩', kind: 'cho', onset: 0.38, tone: 'b' }],
    tip: 'ㅋ은 ㄱ보다 첫소리에 거센 바람 구간이 길게 이어져요.',
  },
  {
    n: 2, total: 6, pair: ['파', '바'], kind: '입술소리',
    answer: '파', options: ['바', '파'], wave: 'cho', onset: 0.38,
    compare: [{ syll: '바', kind: 'jo', onset: 0.26, tone: 'a' }, { syll: '파', kind: 'cho', onset: 0.38, tone: 'b' }],
    tip: 'ㅍ은 입술이 떨어진 뒤 바람이 먼저 나와 첫소리 구간이 더 길어요.',
  },
  {
    n: 3, total: 6, pair: ['사', '싸'], kind: '된소리',
    answer: '사', options: ['사', '싸'], wave: 'so', onset: 0.45,
    compare: [{ syll: '사', kind: 'so', onset: 0.45, tone: 'a' }, { syll: '싸', kind: 'jo', onset: 0.30, tone: 'b' }],
    tip: 'ㅅ은 바람이 부드럽게 새고, ㅆ은 단단하게 시작해 모음으로 바로 붙어요.',
  },
  {
    n: 4, total: 6, pair: ['소', '조'], kind: '높은 소리',
    answer: '소', options: ['소', '조', '초', '고'], wave: 'so', onset: 0.44,
    compare: [{ syll: '소', kind: 'so', onset: 0.44, tone: 'a' }, { syll: '조', kind: 'jo', onset: 0.30, tone: 'b' }],
    tip: 'ㅅ은 이 사이로 바람이 길게 새고, ㅈ은 잠깐 막혔다가 터져요.',
  },
  {
    n: 5, total: 6, pair: ['자', '차'], kind: '높은 소리',
    answer: '차', options: ['자', '차', '사', '타'], wave: 'cho', onset: 0.36,
    compare: [{ syll: '자', kind: 'jo', onset: 0.30, tone: 'a' }, { syll: '차', kind: 'cho', onset: 0.36, tone: 'b' }],
    tip: 'ㅊ은 ㅈ과 같은 자리지만 바람 소리가 더 길고 세게 나와요.',
  },
  {
    n: 6, total: 6, pair: ['손', '산'], kind: '모음 구별',
    answer: '손', options: ['손', '산', '선', '순'], wave: 'so', onset: 0.40,
    compare: [{ syll: '손', kind: 'so', onset: 0.40, tone: 'a' }, { syll: '산', kind: 'a', onset: 0.35, tone: 'b' }],
    tip: 'ㅗ는 입술이 둥글고 낮은 울림이 많고, ㅏ는 턱이 크게 열려 밝게 울려요.',
  },
];

/* ── P8 연습 완료 5단계 힘듦 평정 ── */
export const EFFORT_LEVELS = [
  { value: 1, label: '아주 쉬움' },
  { value: 2, label: '쉬움' },
  { value: 3, label: '보통' },
  { value: 4, label: '조금 힘듦' },
  { value: 5, label: '많이 힘듦' },
];
