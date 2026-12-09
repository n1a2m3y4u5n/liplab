import type { Comm, Device, Goal, Onset, Profile } from '../../state/profile';
import type { Scope } from '../../state/sharing';

/**
 * What a linked teacher or guardian can be allowed to see: the API's scopes (apps/api modules/sharing SCOPES), in
 * screen order. Each is derived on the server from the backed-up practice log; nothing else is ever shared.
 */
export const SEES: { key: Scope; label: string; hint: string }[] = [
  { key: 'summary', label: '연습한 날과 시간', hint: '언제, 며칠, 몇 분 연습했는지' },
  { key: 'sounds', label: '내 소리 지도', hint: '익숙해진 소리, 연습 중인 소리, 자주 바꿔 들은 짝' },
  { key: 'sessions', label: '연습 기록과 정답률', hint: '회차마다 무엇을 연습했고 첫 시도에 몇 개 맞혔는지' },
  { key: 'effort', label: '힘듦 평정', hint: '연습이 끝날 때 고른 힘듦 1–5' },
];
/** Said wherever sharing is decided, so nobody has to guess. */
export const NEVER_SHARED = '녹음, 청력 프로필, 소리 체크 결과, 내 귀 노트, 카드는 어떤 경우에도 보이지 않아요.';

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

/** Short tags under the name on 나 (v4): a few words each, never a sentence. */
export const DEVICE_SHORT: Record<Device, string> = {
  none: '보청기 안 씀',
  'ha-one': '보청기 한쪽',
  'ha-both': '보청기 양쪽',
  'ci-one': '인공와우 한쪽',
  'ci-both': '인공와우 양쪽',
  bimodal: '보청기와 인공와우',
  other: '다른 기기',
};
export const COMM_SHORT: Record<Comm, string> = {
  speech: '주로 말로 대화',
  sign: '주로 수어로 대화',
  both: '말과 수어로 대화',
  text: '주로 글로 대화',
};
/** The device is health information: shown only after the health consent (same rule as `profileSentences`). */
export function profileTags(p: Profile): string[] {
  const out: string[] = [];
  if (p.device && p.healthConsent) out.push(DEVICE_SHORT[p.device]);
  if (p.comm) out.push(COMM_SHORT[p.comm]);
  return out;
}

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
