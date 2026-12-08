/** Prototype data until the API exists. Shapes mirror what the API will return. */
export type Mastery = 'familiar' | 'practicing' | 'new';

export const learner = {
  name: '지은',
  band: 2,
  bandName: '소리 구별',
  weeklyGoal: 3,
  // Aided thresholds (dB HL) — typical sloping high-frequency loss, for the map's audibility line
  audiogram: [
    { hz: 250, db: 25 },
    { hz: 500, db: 30 },
    { hz: 1000, db: 38 },
    { hz: 2000, db: 50 },
    { hz: 4000, db: 62 },
    { hz: 8000, db: 70 },
  ],
};

export const mastery: Record<string, { state: Mastery; acc: number; trials: number }> = {
  u: { state: 'familiar', acc: 0.94, trials: 48 },
  eu: { state: 'practicing', acc: 0.71, trials: 22 },
  m: { state: 'familiar', acc: 0.92, trials: 40 },
  n: { state: 'familiar', acc: 0.9, trials: 36 },
  ng: { state: 'practicing', acc: 0.78, trials: 18 },
  o: { state: 'familiar', acc: 0.88, trials: 44 },
  eo: { state: 'practicing', acc: 0.69, trials: 30 },
  a: { state: 'familiar', acc: 0.97, trials: 52 },
  r: { state: 'practicing', acc: 0.74, trials: 20 },
  b: { state: 'practicing', acc: 0.8, trials: 26 },
  p: { state: 'practicing', acc: 0.66, trials: 24 },
  g: { state: 'practicing', acc: 0.7, trials: 18 },
  h: { state: 'new', acc: 0, trials: 0 },
  k: { state: 'new', acc: 0, trials: 4 },
  i: { state: 'familiar', acc: 0.9, trials: 38 },
  d: { state: 'practicing', acc: 0.72, trials: 16 },
  t: { state: 'new', acc: 0, trials: 2 },
  j: { state: 'practicing', acc: 0.61, trials: 28 },
  ch: { state: 'new', acc: 0, trials: 6 },
  s: { state: 'practicing', acc: 0.58, trials: 30 },
};

export const today = {
  unit: '높은 소리 자음',
  focus: ['ㅅ', 'ㅈ', 'ㅊ'],
  where: '첫소리에서',
  minutes: 10,
  plan: [
    { key: 'warm', label: '몸풀기', min: 1 },
    { key: 'core', label: '핵심', min: 6 },
    { key: 'review', label: '섞인 복습', min: 2 },
    { key: 'close', label: '마무리', min: 1 },
  ],
  reviewDue: 12,
  homework: { from: '박선영 선생님', title: 'ㅅ·ㅈ 구별', done: 1, total: 3 },
};

// Mon..Sun minutes practised this week (null = future)
export const week = [
  { d: '월', min: 11 },
  { d: '화', min: 0 },
  { d: '수', min: 9 },
  { d: '목', min: null },
  { d: '금', min: null },
  { d: '토', min: null },
  { d: '일', min: null },
] as const;
export const todayIndex = 2;

export const recent = [
  { when: '어제', unit: '모음 ㅓ·ㅗ', items: 24, first: 0.79, effort: 2 },
  { when: '월요일', unit: '받침 ㄴ·ㅁ·ㅇ', items: 28, first: 0.82, effort: 3 },
  { when: '지난 금요일', unit: '숫자 듣기 · 가격', items: 20, first: 0.7, effort: 3 },
];

export const cards = ['천천히 한 번 더 말씀해 주세요', '마스크를 잠깐 내려 주실 수 있나요?', '글로 써 주시겠어요?', '제 쪽을 보고 말씀해 주세요'];
