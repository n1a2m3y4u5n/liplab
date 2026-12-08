import type { Comm, Device, Goal, Onset, Profile } from '../../state/profile';

/** Prototype data for the 나 area (family recordings, therapist link) until the API exists. */
export const familyRecordings = [
  { id: 'mom', who: '엄마', done: 20, total: 20, at: '2026-11-30', state: 'ready' as const },
  { id: 'jun', who: '남편 준호', done: 8, total: 20, at: '2026-12-06', state: 'partial' as const },
];

export const therapist = {
  name: '박선영',
  role: '언어재활사',
  since: '2026-11-20',
  homework: [
    { id: 'hw1', title: 'ㅅ·ㅈ 구별', detail: '높은 소리 자음 · 첫소리', perWeek: 3, done: 1, due: '12월 14일' },
    { id: 'hw2', title: '병원 접수 상황 팩', detail: '듣기 10문항 · 요청 카드 2장', perWeek: 1, done: 0, due: '12월 14일' },
  ],
};

export const SEES: { key: string; label: string; hint: string }[] = [
  { key: 'records', label: '연습 기록과 정답률', hint: '언제, 무엇을, 첫 시도에 몇 개 맞혔는지' },
  { key: 'map', label: '내 소리 지도', hint: '헷갈리는 소리와 익숙해진 소리' },
  { key: 'effort', label: '힘듦 평정', hint: '연습이 끝날 때 고른 힘듦 1–5' },
  { key: 'notes', label: '내 귀 노트', hint: '기기·매핑 날짜와 메모' },
];

/** 20 everyday sentences for family voice: short, natural, rich in high consonants (ㅅ·ㅈ·ㅊ). */
export const VOICE_SENTENCES = [
  '밥 먹었어?',
  '오늘 날씨가 정말 좋다.',
  '몇 시에 집에 와?',
  '신발 신고 나가자.',
  '창문 좀 닫아 줄래?',
  '저녁에 찌개 끓일게.',
  '주말에 시장 가자.',
  '사과 세 개만 사 와.',
  '전화 왔었어.',
  '차 조심해서 다녀와.',
  '숟가락 좀 줄래?',
  '지금 출발했어.',
  '오늘 수업은 어땠어?',
  '천천히 먹어도 돼.',
  '약은 챙겨 먹었어?',
  '주차장에서 기다릴게.',
  '책상 위에 열쇠 있어.',
  '잘 자. 내일 봐.',
  '사랑해, 고마워.',
  '조금 쉬었다 하자.',
];

export const COMM_WORDS: Record<Comm, string> = {
  speech: '주로 말로 대화해요',
  sign: '주로 수어로 대화해요',
  both: '말과 수어를 함께 써요',
  text: '주로 글로 대화해요',
};
export const DEVICE_WORDS: Record<Device, string> = {
  none: '보청기나 인공와우를 쓰지 않아요',
  'ha-one': '보청기를 한쪽에 껴요',
  'ha-both': '보청기를 양쪽에 껴요',
  'ci-one': '인공와우를 한쪽에 써요',
  'ci-both': '인공와우를 양쪽에 써요',
  bimodal: '보청기와 인공와우를 함께 써요',
  other: '다른 기기를 써요',
};
export const ONSET_WORDS: Record<Onset, string> = {
  birth: '태어날 때부터 듣기가 어려웠어요',
  prelingual: '말을 배우기 전부터 듣기가 어려웠어요',
  postlingual: '말을 배운 뒤에 듣기가 어려워졌어요',
  recent: '최근 1년 안에 듣기가 어려워졌어요',
  unknown: '언제부터인지는 잘 모르겠어요',
};
export const RATING_WORDS: Record<1 | 2 | 3 | 4 | 5, string> = {
  1: '조용한 곳에서 한 사람과 대화하는 것도 어려워요',
  2: '조용한 곳에서 한 사람과는 조금 알아들어요',
  3: '조용한 곳에서 한 사람과는 대화할 수 있어요',
  4: '여럿이 있어도 조용하면 대화할 수 있어요',
  5: '시끄러운 곳에서도 대부분 알아들어요',
};
export const GOAL_WORDS: Record<Goal, string> = {
  family: '가족 대화',
  phone: '전화',
  meeting: '회의·수업',
  noise: '시끄러운 곳',
  public: '병원·관공서',
  speaking: '말하기',
  music: '음악',
  just: '그냥 익숙해지기',
};

export function profileSentences(p: Profile): string[] {
  const out: string[] = [];
  if (p.device && p.healthConsent) out.push(DEVICE_WORDS[p.device]);
  if (p.comm) out.push(COMM_WORDS[p.comm]);
  if (p.onset) out.push(ONSET_WORDS[p.onset]);
  if (p.selfRating) out.push(RATING_WORDS[p.selfRating]);
  return out;
}

export const daysSince = (iso: string, today = new Date()) =>
  Math.max(0, Math.round((today.getTime() - new Date(iso).getTime()) / 86400000));
export const dateKo = (iso: string) => new Date(iso).toLocaleDateString('ko-KR', { month: 'long', day: 'numeric' });
