// 립랩 5바퀴 · 시안에 쓰는 실제 내용
// 출처: D:\work\liplab-next\apps\web\src (읽기만 함)
//   data/curriculum.ts, data/phonemes.ts, data/speakSentences.ts, data/listen/words.json,
//   data/listen/sentences.json, state/cards.ts, lips/content.ts
// 사람 이름·날짜·진척 숫자는 ia.md 6절 '보여 줄 실제 데이터'의 시안 값(영숙님 등)을 쓴다.
// 2단계 작업자는 글을 지어내지 말고 여기서 가져다 쓴다. 모자라면 위 원본에서 더 옮긴다.

/* ── 시안 사용자와 오늘 값 (ia.md 6절) ───────────────────────────── */
export const USER = {
  name: '영숙',
  greeting: '영숙님, 오늘의 연습',
  device: '한쪽 보청기',
  band: 2,
  goalDays: 3,
  // 오늘·연습한 날 표시는 learn-store.js applyLearning() 이 실제 날짜와 기록 달력으로 채운다.
  week: [
    { label: '월', state: 'none' }, { label: '화', state: 'none' }, { label: '수', state: 'none' },
    { label: '목', state: 'none' }, { label: '금', state: 'none' }, { label: '토', state: 'none' },
    { label: '일', state: 'none' },
  ],
  weekDays: 2,
  weekMinutes: 24,
  familiar: 7,
  earNoteDate: '12월 4일',
};

export const TODAY = {
  title: '듣기 3단계 · ㅅ과 ㅈ',
  meta: '5분 · 12문항',
  pair: ['소', '조'],
  go: 'ㅅ·ㅈ 듣기 5분 시작',
  review: { line: '복습 예약 · 공·콩 외 2짝', pairs: [['공과 콩', '거센소리'], ['ㅍ과 ㅂ', '입술소리'], ['ㅅ과 ㅆ', '된소리']] },
  types: [
    { id: 'listen', name: '듣기', icon: 'ear', step: '3단계', to: '#/practice/listen/units' },
    { id: 'lips', name: '독화', icon: 'lips', step: '1단계', to: '#/practice/lipread' },
    { id: 'speak', name: '말하기', icon: 'mic', step: '선택', to: '#/practice/speak' },
    { id: 'talk', name: '상황 대화', icon: 'chat', step: '병원', to: '#/practice/situation' },
  ],
};

/* ── 비의료·기계 음성 고지 (liplab-context.md 3절) ───────────────── */
export const NOTICE = {
  listen: '',
  lips: '',
  speak: '',
  general: '',
  level: '',
  preview: '언어재활사 검수 전 미리보기예요.',
};

/* ── 듣기 단원 (curriculum.ts UNITS) ─────────────────────────────── */
export const LISTEN_UNITS = [
  { id: 'L0', title: '생활 소리', stage: '감지·구별', summary: '초인종, 전화벨, 물 끓는 소리처럼 생활 속 소리를 알아차려요.', steps: ['있음·없음', '무슨 소리', '소리 수·길이'] },
  { id: 'L1', title: '말소리의 모양', stage: '구별', summary: '음절 수, 길고 짧음, 질문과 대답의 높낮이를 구별해요.', steps: ['음절 수', '길이', '높낮이', 'Ling-6'] },
  { id: 'L2', title: '모음', stage: '구별·확인', summary: '크게 다른 모음부터 ㅓ/ㅗ, ㅐ/ㅔ 같은 작은 차이까지 가요.', steps: ['큰 대조', '작은 대조', '이중모음'] },
  { id: 'L3', title: '자음', stage: '구별·확인', summary: '소리 내는 방식, 위치, 높은 소리, 가/까/카, 받침 순서로 가요.', steps: ['방식', '위치', '높은 소리', '평음·경음·격음', '받침'] },
  { id: 'L4', title: '낱말', stage: '확인', summary: '1음절부터 3음절까지, 가족·음식·병원 같은 주제별로 들어요.', steps: ['1음절', '2음절 주제별', '3음절'] },
  { id: 'L5', title: '구와 문장', stage: '확인·이해', summary: '짧은 구에서 문장, 질문에 답하기까지. 핵심어로 채점해요.', steps: ['구', '짧은 문장', '질문에 답하기'] },
  { id: 'L6', title: '실생활', stage: '이해', summary: '소음 속 문장, 전화 음질, 안내 방송을 들어요.', steps: ['소음', '전화 음질', '안내 방송'] },
  { id: 'L7', title: '숫자 듣기', stage: '확인', summary: '가격, 시간, 날짜, 전화번호, 호실을 들어요.', steps: ['가격', '시간·날짜', '번호'] },
];

/* 연습 허브 듣기 단계 (ia.md 6절 3) */
export const LISTEN_STEPS = [
  { n: 1, title: '소리 알아차리기', state: 'done' },
  { n: 2, title: '모음', state: 'done' },
  { n: 3, title: '자음', state: 'now', progress: [4, 6] },
  { n: 4, title: '낱말과 숫자', state: 'next' },
  { n: 5, title: '문장', state: 'next' },
  { n: 6, title: '실생활', state: 'next' },
];

/* L3 자음 대조 (curriculum.ts CONTRASTS 일부) — band: 소리 높이 */
export const CONSONANT_CONTRASTS = [
  { step: '방식', set: ['ㅁ', 'ㅅ', 'ㄷ'], examples: ['마', '사', '다'], band: 'high' },
  { step: '방식', set: ['ㄴ', 'ㄷ'], examples: ['나', '다'], band: 'mid' },
  { step: '위치', set: ['ㅁ', 'ㄴ'], examples: ['마', '나'], band: 'low' },
  { step: '위치', set: ['ㅂ', 'ㄷ', 'ㄱ'], examples: ['바', '다', '가'], band: 'mid' },
  { step: '높은 소리', set: ['ㅅ', 'ㅈ'], examples: ['사', '자'], band: 'high' },
  { step: '높은 소리', set: ['ㅈ', 'ㅊ'], examples: ['자', '차'], band: 'high' },
  { step: '높은 소리', set: ['ㅅ', 'ㅊ'], examples: ['사', '차'], band: 'high' },
  { step: '평음·경음·격음', set: ['ㅂ', 'ㅃ', 'ㅍ'], examples: ['바', '빠', '파'], band: 'mid' },
  { step: '평음·경음·격음', set: ['ㄱ', 'ㄲ', 'ㅋ'], examples: ['가', '까', '카'], band: 'mid' },
  { step: '평음·경음·격음', set: ['ㄷ', 'ㄸ', 'ㅌ'], examples: ['다', '따', '타'], band: 'mid' },
  { step: '평음·경음·격음', set: ['ㅅ', 'ㅆ'], examples: ['사', '싸'], band: 'high' },
  { step: '받침', set: ['ㄴ', 'ㅁ', 'ㅇ'], examples: ['간', '감', '강'], band: 'low' },
];

/* 듣기 문제 (P1) 문항: answer = 들려준 소리, options = 2×2 보기, onset = 첫소리 구간 끝(0~1) */
export const LISTEN_ITEMS = [
  { n: 4, answer: '소', options: ['소', '조', '초', '고'], two: ['소', '조'], wave: 'so', onset: 0.45, tip: 'ㅅ은 바람이 이 사이로 길게 새요.' },
  { n: 5, answer: '자', options: ['사', '자', '차', '가'], two: ['사', '자'], wave: 'jo', onset: 0.3, tip: 'ㅈ은 짧게 막혔다가 터져요.' },
  { n: 6, answer: '차', options: ['자', '차', '사', '타'], two: ['자', '차'], wave: 'cho', onset: 0.36, tip: 'ㅊ은 ㅈ과 같은 자리, 바람이 더 세요.' },
  { n: 7, answer: '손', options: ['손', '산', '선', '순'], two: ['손', '선'], wave: 'so', onset: 0.42, tip: '모음 ㅗ는 낮은 소리 쪽이에요.' },
  { n: 8, answer: '사', options: ['사', '싸', '자', '차'], two: ['사', '싸'], wave: 'so', onset: 0.48, tip: 'ㅆ은 ㅅ보다 단단하게 시작해요.' },
];

/* L4 낱말 (listen/words.json 일부) */
export const WORDS = [
  { word: '딸', topic: '가족', alts: ['달', '탈', '쌀'] },
  { word: '밥', topic: '음식', alts: ['방', '반', '밤'] },
  { word: '콩', topic: '음식', alts: ['공', '코'] },
  { word: '약', topic: '병원', alts: ['양'] },
  { word: '침', topic: '병원', alts: ['짐', '칩', '임'] },
  { word: '손', topic: '병원', alts: ['산', '순', '솔'] },
  { word: '차', topic: '교통', alts: ['자', '사', '카'] },
  { word: '삼', topic: '숫자', alts: ['산', '상', '살'] },
  { word: '포도', topic: '음식', alts: ['파도', '보도', '포로'] },
  { word: '아빠', topic: '가족', alts: ['오빠', '아기'] },
];

/* L5 구·문장 (listen/sentences.json 일부) */
export const PHRASES = [
  { text: '물 좀 주세요', key: '물', alt: ['불', '풀'] },
  { text: '봉투 주세요', key: '봉투', alt: ['통장', '영수증'] },
  { text: '통장 주세요', key: '통장', alt: ['봉투', '영수증'] },
  { text: '차를 마셔요', key: '차를', alt: ['물을', '술을'] },
];

/* ── 20자모 소리 지도 (phonemes.ts) — state: 시안 값(ia.md 6절 8) ─── */
export const PHONEMES = [
  { label: 'ㅜ', band: 'low', kind: 'vowel', state: 'familiar' },
  { label: 'ㅡ', band: 'low', kind: 'vowel', state: 'todo' },
  { label: 'ㅁ', band: 'low', kind: 'consonant', state: 'familiar' },
  { label: 'ㄴ', band: 'low', kind: 'consonant', state: 'familiar' },
  { label: 'ㅇ', band: 'low', kind: 'consonant', state: 'familiar' },
  { label: 'ㅗ', band: 'low', kind: 'vowel', state: 'todo' },
  { label: 'ㅓ', band: 'low', kind: 'vowel', state: 'todo' },
  { label: 'ㅏ', band: 'low', kind: 'vowel', state: 'familiar' },
  { label: 'ㄹ', band: 'low', kind: 'consonant', state: 'familiar' },
  { label: 'ㅂ', band: 'mid', kind: 'consonant', state: 'todo' },
  { label: 'ㅍ', band: 'mid', kind: 'consonant', state: 'practicing' },
  { label: 'ㄱ', band: 'mid', kind: 'consonant', state: 'todo' },
  { label: 'ㅎ', band: 'mid', kind: 'consonant', state: 'todo' },
  { label: 'ㅋ', band: 'mid', kind: 'consonant', state: 'todo' },
  { label: 'ㅣ', band: 'mid', kind: 'vowel', state: 'familiar' },
  { label: 'ㄷ', band: 'mid', kind: 'consonant', state: 'todo' },
  { label: 'ㅌ', band: 'mid', kind: 'consonant', state: 'todo' },
  { label: 'ㅈ', band: 'high', kind: 'consonant', state: 'practicing' },
  { label: 'ㅊ', band: 'high', kind: 'consonant', state: 'practicing' },
  { label: 'ㅅ', band: 'high', kind: 'consonant', state: 'practicing' },
];
export const BAND_LABEL = { low: '낮은 소리', mid: '중간 소리', high: '높은 소리' };
export const MAP_STATE_LABEL = { familiar: '익숙함', practicing: '연습 중', todo: '아직 안 함' };
export const CONFUSED = { pair: 'ㅅ ↔ ㅈ', acc: 58, go: '헷갈린 ㅅ·ㅈ 바로 복습하기' };

/* ── 독화 (curriculum.ts LIP_LESSONS, lips/content.ts) ───────────── */
export const LIP_LESSONS = [
  { id: 'closed', n: 1, title: '입술이 닫히는 소리', jamo: ['ㅁ', 'ㅂ', 'ㅍ'], summary: '셋 다 입술이 한 번 닫혀요. 모양보다 떨어지는 순간을 봐요.' },
  { id: 'round', n: 2, title: '둥근 입술', jamo: ['ㅗ', 'ㅜ', 'ㅠ'], summary: 'ㅗ는 입술을 내밀고 조금 둥글게, ㅜ는 더 작고 더 둥글게, ㅠ는 ㅣ에서 ㅜ로 미끄러져요.' },
  { id: 'spread', n: 3, title: '펴진 입술', jamo: ['ㅣ', 'ㅡ', 'ㅔ', 'ㅐ'], summary: '입꼬리가 옆으로 당겨져요. 벌어진 정도로 구별해요.' },
  { id: 'open', n: 4, title: '크게 벌림', jamo: ['ㅏ', 'ㅓ'], summary: '턱이 내려가요. ㅏ가 더 크게, ㅓ는 조금 덜 벌리고 둥글어요.' },
  { id: 'teeth', n: 5, title: '이가 보이는 소리', jamo: ['ㅅ', 'ㅈ', 'ㅊ'], summary: '윗니와 아랫니가 가까이 보여요. 셋은 입으로 비슷해서 소리와 함께 봐요.' },
  { id: 'hidden', n: 6, title: '안 보이는 소리', jamo: ['ㄱ', 'ㅋ', 'ㅎ', 'ㅇ'], summary: '입으로는 구별되지 않아요. 앞뒤 말과 소리로 알아요.', limit: '입모양만으로는 구별할 수 없어요. 이건 입모양의 한계예요. 듣기 연습과 문맥이 함께 필요해요.' },
];
export const LIP_ITEM = { n: 3, total: 8, question: '입모양을 보고 낱말을 골라 보세요', options: ['우유', '오이', '여우', '아기'], answer: '우유' };
export const LIP_PAIRS = [
  { a: '오', b: '우', note: 'ㅗ는 입술을 더 앞으로 내밀고 입 안이 넓어요. ㅜ는 더 작고 더 둥글어요. 옆모습에서 잘 보여요.' },
  { a: '우', b: '유', note: 'ㅠ는 ㅣ처럼 옆으로 편 입에서 시작해 ㅜ로 모여요. 시작 모양을 봐요.' },
  { a: '바', b: '마', note: '둘 다 입술이 한 번 닫혀요. 입만 보고는 같아요.' },
  { a: '바', b: '파', note: 'ㅍ은 입술이 떨어진 뒤 바람이 먼저 나와서 모음이 조금 늦게 와요. 아주 작은 차이예요.' },
];

/* ── 말하기 (curriculum.ts SPEAK_UNITS, speakSentences.ts) ───────── */
export const SPEAK_UNITS = [
  { id: 'S1', n: 1, title: '목소리 크기', what: '목표 크기 띠 안에서 말해요.' },
  { id: 'S2', n: 2, title: '높낮이', what: '질문은 끝을 올리고, 대답은 내려요.' },
  { id: 'S3', n: 3, title: '길이와 박자', what: '음절 박자, 길고 짧은 소리.' },
  { id: 'S4', n: 4, title: '모음 만들기', what: 'ㅏ·ㅣ·ㅜ·ㅗ·ㅓ·ㅡ를 만들어요.' },
  { id: 'S5', n: 5, title: '문장 읽기', what: '짧은 문장을 소리 내어 읽고, 높낮이 선과 소리 크기를 봐요.' },
];
export const SPEAK_SENTENCES = [
  { id: 'daily', title: '인사와 부탁', where: '처음 만날 때 · 다시 들을 때', sentences: ['안녕하세요.', '천천히 말해 주세요.', '다시 한번 말해 주시겠어요?', '글로 써 주실 수 있나요?', '오늘 날씨가 좋네요.', '도와주셔서 고맙습니다.'] },
  { id: 'clinic', title: '병원과 약국', where: '접수 · 진료 · 약 받기', sentences: ['예약하고 왔어요.', '머리가 아파요.', '어제부터 열이 났어요.', '이 약은 언제 먹어요?', '진료비는 어디서 내요?'] },
  { id: 'shop', title: '가게와 식당', where: '주문 · 계산', sentences: ['이거 얼마예요?', '물 좀 주세요.', '카드로 계산할게요.', '포장해 주세요.', '메뉴판 좀 보여 주세요.'] },
];
export const SPEAK_ITEM = { n: 2, total: 6, text: '천천히 말해 주세요.', score: 82 };

/* ── 상황 대화 (curriculum.ts PACKS, HOSPITAL) ────────────────────── */
export const PACKS = [
  { id: 'hospital', title: '병원', where: '접수, 진료, 수납', icon: 'hospital', ready: true },
  { id: 'pharmacy', title: '약국', where: '처방전, 복약 안내', icon: 'hospital', ready: false },
  { id: 'bank', title: '은행', where: '번호표, 창구', icon: 'bank', ready: true },
  { id: 'office', title: '주민센터', where: '민원 창구', icon: 'buildings', ready: false },
  { id: 'meeting', title: '회의', where: '여러 사람, 화면', icon: 'users', ready: true },
  { id: 'phone', title: '전화', where: '예약, 확인 전화', icon: 'phone', ready: true },
  { id: 'restaurant', title: '식당 주문', where: '주문, 계산', icon: 'fork', ready: false },
  { id: 'taxi', title: '택시', where: '목적지, 요금', icon: 'car', ready: false },
];
export const HOSPITAL_PHRASES = [
  { text: '성함이 어떻게 되세요?', key: '성함', part: '접수' },
  { text: '생년월일 말씀해 주세요.', key: '생년월일', part: '접수' },
  { text: '처음 오셨어요?', key: '처음', part: '접수' },
  { text: '어디가 불편해서 오셨어요?', key: '불편', part: '접수' },
  { text: '앉아서 기다리시면 불러 드릴게요.', key: '기다리시면', part: '접수' },
  { text: '언제부터 아프셨어요?', key: '언제부터', part: '진료' },
  { text: '열이 나세요?', key: '열', part: '진료' },
  { text: '드시는 약 있으세요?', key: '약', part: '진료' },
  { text: '사흘 치 처방해 드릴게요.', key: '사흘', part: '수납·약' },
  { text: '수납은 1층에서 하세요.', key: '1층', part: '수납·약' },
  { text: '다음 주 수요일에 다시 오세요.', key: '수요일', part: '수납·약' },
  { text: '식후 30분에 드세요.', key: '식후', part: '수납·약' },
];
/* 되묻기 연습: heard의 null = 못 들은 조각, best = 가장 좋은 되묻기 */
export const REPAIR_SCENARIOS = [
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
    place: '수납 창구, 마스크를 쓴 직원', said: '오늘 진료비는 사천이백 원입니다.', heard: ['오늘', null, null, '입니다.'],
    options: ['네?', '얼마라고 하셨어요? 화면에 보여 주실 수 있나요?', '(그냥 카드를 낸다)'], best: 1,
    why: '많이 놓쳤을 때는 어떻게 보여 줄지 함께 부탁해요. 금액은 화면이나 영수증으로 보는 게 가장 정확해요.',
  },
];

/* ── 대화 카드 (state/cards.ts 씨앗 + ia.md 6절 7) ───────────────── */
export const CARD_PLACEHOLDER = '예: 처방전은 어디서 받나요?';
export const QUICK_CARDS = [
  '천천히 말씀해 주세요',
  '제 얼굴을 보고 말씀해 주세요',
  '글로 적어 주시겠어요?',
  '마스크를 잠깐 내려 주실 수 있나요?',
  '처방전은 어디서 받나요?',
  '예약자 이름은 김영숙입니다',
];
export const CARD_SITUATIONS = [
  { key: 'general', label: '일반' }, { key: 'hospital', label: '병원' }, { key: 'bank', label: '은행' },
  { key: 'office', label: '관공서' }, { key: 'meeting', label: '회의' }, { key: 'restaurant', label: '식당' }, { key: 'phone', label: '전화' },
];
export const CARDS = [
  { situation: 'general', text: '천천히 한 번 더 말씀해 주세요', note: '잘 듣지 못해서 그래요', pinned: true },
  { situation: 'general', text: '글로 써 주시겠어요?', pinned: true },
  { situation: 'general', text: '제 쪽을 보고 말씀해 주세요', note: '입모양을 보면 더 잘 알아들어요' },
  { situation: 'general', text: '다른 말로 바꿔서 말씀해 주세요' },
  { situation: 'general', text: '크게 말하지 않으셔도 돼요. 천천히만 말씀해 주세요' },
  { situation: 'hospital', text: '마스크를 잠깐 내려 주실 수 있나요?', note: '입모양을 봐야 알아들을 수 있어요', pinned: true },
  { situation: 'hospital', text: '제 이름을 부르실 때 손짓으로도 알려 주세요', note: '대기실에서는 부르는 소리를 못 들을 수 있어요' },
  { situation: 'hospital', text: '약 먹는 방법을 종이에 적어 주세요' },
  { situation: 'hospital', text: '검사 중에는 보청기를 빼서 잘 못 들어요. 손 신호를 미리 정해 주세요' },
  { situation: 'bank', text: '제가 소리를 잘 못 들어요. 번호표 대신 진동벨이 있을까요?', pinned: true },
  { situation: 'bank', text: '번호를 부르시면 손짓도 해 주세요', note: '부르는 소리는 놓치기 쉬워요' },
  { situation: 'bank', text: '금액은 숫자로 적어 보여 주세요', note: '숫자는 비슷하게 들려서 헷갈려요' },
  { situation: 'office', text: '제 차례가 되면 손짓으로 알려 주세요' },
  { situation: 'office', text: '적어야 할 곳을 손가락으로 짚어 주세요' },
  { situation: 'office', text: '문자 통역이나 글 안내를 신청할 수 있나요?' },
  { situation: 'meeting', text: '한 사람씩 차례로 말씀해 주세요' },
  { situation: 'meeting', text: '말하기 전에 손을 살짝 들어 주세요', note: '누가 말하는지 알면 따라가기 쉬워요' },
  { situation: 'meeting', text: '결정된 내용은 채팅이나 메모로 남겨 주세요' },
  { situation: 'meeting', text: '화상 회의에서는 자막을 켜 주세요' },
  { situation: 'restaurant', text: '메뉴판을 손가락으로 가리켜서 주문할게요' },
  { situation: 'restaurant', text: '주문 번호가 나오면 화면이나 손짓으로 알려 주세요' },
  { situation: 'restaurant', text: '조용한 자리에 앉을 수 있을까요?' },
  { situation: 'phone', text: '전화는 잘 못 들어요. 문자로 연락해 주세요' },
  { situation: 'phone', text: '예약 확인은 문자로 보내 주시겠어요?' },
  { situation: 'phone', text: '숫자는 글로 적어서 보여 주세요', note: '숫자는 비슷하게 들려서 헷갈려요' },
];
/* 함께 카드 '나와 대화하는 법' (state/cards.ts) */
export const TOGETHER_LINES = [
  '말을 걸기 전에 제 이름을 부르거나 살짝 손짓해 주세요',
  '얼굴을 보며 말해 주세요. 입모양이 큰 도움이 돼요',
  '제가 잘 들리는 쪽에서 말해 주세요',
  '천천히, 또박또박 말해 주세요. 크게 소리칠 필요는 없어요',
  '제가 못 알아들으면 같은 말 대신 다른 말로 바꿔 주세요',
  '숫자, 날짜, 이름은 글로 한 번 더 보여 주세요',
];

/* ── 정도 분류 (ia.md 6절 1) ─────────────────────────────────────── */
export const LEVEL_QUESTIONS = [
  { q: '어떤 기기를 쓰고 있나요?', options: ['보청기', '인공와우', '둘 다', '쓰지 않아요', '잘 모르겠어요'] },
  { q: '평소 말소리가 어느 정도 들리나요?', options: ['조용한 곳에서 1:1 대화 가능', '입모양을 같이 봐야 이해됨', '소리는 들리나 말소리 구별 어려움', '소리가 거의 들리지 않음'] },
  { q: '주로 어떻게 이야기하나요?', options: ['말로', '입모양·말 함께', '글·자막 중심', '상황에 따라 다름'] },
  { q: '어떤 순간이 가장 힘든가요?', options: ['병원·약국', '회의·수업', '시끄러운 곳', '전화'] },
  { q: '하루에 얼마나 연습할까요?', options: ['5분', '10분', '15분'] },
];
export const LING6 = ['아', '우', '이', '스', '쉬', '음'];
export const AUDIOGRAM_HZ = [250, 500, 1000, 2000, 4000, 8000];

/* ── 기록·설정 (ia.md 2절, 4절) ──────────────────────────────────── */
export const RECORD_TOOLS = [
  { title: '어려웠던 말 모음', value: '6개', to: '#/records/hard-words', icon: 'notebook' },
  { title: '병원에 보여 줄 보고서', value: '최근 4주', to: '#/records/report', icon: 'file' },
];
export const SETTINGS_QUICK = ['글자 크게', '큰 버튼', '소리 없이 화면으로만', '기본 속도', '움직임 줄이기', '진동'];
export const PLANS = [
  { title: '베타', line: '지금은 모든 기능이 무료예요.' },
  { title: '기본', line: '대화 카드와 소통 도구는 영구 무료예요.' },
  { title: '플러스', line: '모든 연습과 기록 보고서' },
  { title: '가족', line: '가족 4명까지 함께' },
  { title: '치료사', line: '숙제 배정과 진행 확인' },
  { title: '나눔', line: '형편에 맞춰 무료로 써요' },
];

export const TERMS = {
  card: '대화 카드',
  step: '단계',
  speeds: ['0.5배', '0.75배', '보통', '1.25배'],
  profile: '내 듣기 프로필',
  ranking: '놀이 랭킹',
};

/* ── VIS4 · 끝이 없는 열린 지표 · 장기 콘텐츠 · 스토리 · 놀이 · 독화 랭킹전 ── */
export const OPEN_METRICS = {
  clarity: 35,
  clarityNext: 45,
  realTier: '실전 입문',
  realNext: '카페 소음 + 보통 빠르기',
  monthDays: 7,
  monthGoal: 10,
  adaptiveNote: '요즘 헷갈린 ㅅ·ㅈ에 복습 2짝을 섞었어요',
};

export const WEEKLY_THEME = {
  week: 49,
  kicker: '이번 주 테마',
  title: '겨울 병원·약국 표현',
  meta: '10문항 · 감기 접수부터 복약 안내까지',
  illust: 'intro-life-hospital',
  href: '#/practice/situation?place=hospital',
};

export const SERIES_LIST = [
  {
    id: 'season1',
    season: '시즌 1',
    title: '새 직장 첫 달',
    epNow: 3,
    epTotal: 8,
    illust: 'intro-life-meeting',
    summary: '첫 출근 인사부터 점심 주문, 주간 회의까지',
    episodes: [
      { n: 1, title: '첫 출근 안내 데스크', state: 'done', place: '로비', chars: ['민수(안내)', '나'], cond: '조용한 곳', hardWords: ['방문증', '엘리베이터', '오른쪽'] },
      { n: 2, title: '팀장님과 첫 인사', state: 'done', place: '회의실', chars: ['지연(팀장)', '나'], cond: '보통 빠르기', hardWords: ['일정표', '좌석', '담당'] },
      { n: 3, title: '점심시간 카페 주문', state: 'now', place: '동네 카페', chars: ['서연(직원)', '동료', '나'], cond: '카페 소음 입문', hardWords: ['디카페인', '영수증', '진동벨'] },
      { n: 4, title: '주간 회의 일정 맞추기', state: 'upcoming', unlock: '다음 주 월요일 공개', place: '소회의실', chars: ['지연(팀장)', '준호(동료)', '나'], cond: '여러 목소리', hardWords: ['수요일', '공유', '마감'] },
      { n: 5, title: '은행에서 급여 통장 만들기', state: 'upcoming', unlock: '2주 뒤 공개', place: '은행', chars: ['직원', '나'], cond: '창구 소음', hardWords: ['신분증', '이체', '한도'] },
    ],
  },
  {
    id: 'season2',
    season: '시즌 2',
    title: '우리 동네 단골집',
    epNow: 1,
    epTotal: 6,
    illust: 'place-restaurant',
    summary: '식당, 약국, 미용실 단골이 되어 가는 이야기',
    episodes: [
      { n: 1, title: '단골 약국 첫 방문', state: 'now', place: '약국', chars: ['약사님', '나'], cond: '조용한 곳', hardWords: ['처방전', '식후', '복용'] },
      { n: 2, title: '칼국수집 자리 잡기', state: 'upcoming', unlock: '다음 화 예정', place: '식당', chars: ['사장님', '나'], cond: '식당 소음', hardWords: ['포장', '곱빼기', '계산'] },
    ],
  },
];

export const STORY_TURNS = [
  {
    speaker: '서연(카페 직원)',
    speech: '어서 오세요! 따뜻하게 드릴까요, 차갑게 드릴까요?',
    mouthText: '따뜻하게 드릴까요 차갑게 드릴까요',
    retrySpeech: '천천히 다시 말씀드릴게요. 따뜻한 음료로 드릴까요, 차가운 음료로 드릴까요?',
    options: [
      { label: '따뜻한 디카페인 라떼로 주세요', kind: 'answer', ok: true, reply: '네, 따뜻한 디카페인 라떼 한 잔이요!' },
      { label: '차갑게 한 잔 부탁드려요', kind: 'answer', ok: true, reply: '시원한 아이스로 준비해 드릴게요!' },
      { label: '죄송한데 온도 부분만 다시 말씀해 주실래요?', kind: 'repair', ok: true, reply: '물론이죠! 따뜻하게 드릴지, 차갑게 드릴지 여쭤봤어요.' },
      { label: '영수증은 괜찮아요', kind: 'wrong', ok: false, reply: '아, 계산 전이에요! 먼저 따뜻하게 드릴지 차갑게 드릴지 천천히 다시 여쭤볼게요.' },
    ],
  },
  {
    speaker: '서연(카페 직원)',
    speech: '진동벨 울리면 왼쪽 픽업대에서 받아 가세요.',
    mouthText: '진동벨 울리면 왼쪽에서 받아 가세요',
    retrySpeech: '여기 진동벨 드릴게요. 진동이 울리면 왼쪽 창구에서 받아 가시면 돼요.',
    options: [
      { label: '네, 왼쪽 창구에서 기다릴게요', kind: 'answer', ok: true, reply: '고맙습니다! 금방 준비해 드릴게요.' },
      { label: '어느 쪽에서 받는지 손으로 가리켜 주시겠어요?', kind: 'repair', ok: true, reply: '네! 바로 여기 왼쪽 창구예요. 진동벨 울리면 오세요.' },
      { label: '포장해서 갈게요', kind: 'wrong', ok: false, reply: '아, 드실 곳은 확인했어요! 받아 가실 자리만 천천히 다시 알려 드릴게요.' },
    ],
  },
];

export const PLAY_GAMES = [
  { id: 'quiz', title: '60초 입모양 퀴즈', tag: '입모양 연습 · 60초', best: '최고 14문제', illust: 'intro-feat-lipread', type: 'lips', href: '#/play/quiz' },
  { id: 'ball', title: '목소리 공 띄우기', tag: '높낮이 조절', best: '최고 180m', illust: 'intro-feat-speak', type: 'speak', href: '#/play/ball' },
  { id: 'situation', title: '소음 속 손님 응대', tag: '가게 8곳 · 소음', best: '가게 8곳 · 최고 12손님', illust: 'place-restaurant', type: 'talk', href: '#/play/cafe' },
];

export const PLAY_EXTRA_GAMES = [
  { id: 'wayfinding', title: '길 찾기', chip: '40미션', icon: 'car', type: 'listen', href: '#/play/route' },
  { id: 'twenty', title: '스무고개', chip: '150문제', icon: 'question', type: 'speak', href: '#/play/twenty' },
  { id: 'hidden', title: '소리 숨은그림', chip: '20장면', icon: 'ear', type: 'talk', href: '#/play/hidden' },
  { id: 'riddle', title: '수수께끼·속담', chip: '120문제', icon: 'chat', type: 'lips', href: '#/play/riddle' },
];

export const RANK_SEASON = {
  name: '12월 둘째 주 시즌',
  theme: '생활 낱말과 인사',
  daysLeft: 4,
  league: '은 리그',
  leagueTier: 3,
  myBest: 16,
  myScore: 15,
  history: [
    { week: '12월 첫째 주', league: '구리 리그', score: 14, outcome: '승급' },
    { week: '11월 넷째 주', league: '새싹 리그', score: 11, outcome: '승급' },
    { week: '11월 셋째 주', league: '새싹 리그', score: 9, outcome: '유지' },
  ],
  neighbors: [
    { nick: '맑은파도', score: 18, zone: 'up' },
    { nick: '봄날산책', score: 16, zone: 'up' },
    { nick: '영숙(나)', score: 15, zone: 'me', isMe: true },
    { nick: '조용한아침', score: 14, zone: 'keep' },
    { nick: '따뜻한차', score: 13, zone: 'keep' },
  ],
};

export const EXPLORE_AREAS = [
  { id: 'hospital', name: '병원·약국', count: '48문항', icon: 'hospital', href: '#/practice/situation?place=hospital', type: 'talk' },
  { id: 'cafe', name: '식당·카페', count: '42문항', icon: 'fork', href: '#/practice/situation?place=restaurant', type: 'talk' },
  { id: 'bank', name: '은행·관공서', count: '36문항', icon: 'bank', href: '#/practice/situation?place=bank', type: 'listen' },
  { id: 'work', name: '직장·회의', count: '44문항', icon: 'users', href: '#/practice/situation?place=meeting', type: 'listen' },
  { id: 'phone', name: '전화·안내 방송', count: '32문항', icon: 'phone', href: '#/practice/situation?place=phone', type: 'lips' },
  { id: 'daily', name: '교통·쇼핑·여행', count: '54문항', icon: 'car', href: '#/practice/listen/units', type: 'speak' },
];
