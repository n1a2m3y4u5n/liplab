import type { Comm, Device, Goal, Memory, Onset, Reading } from '../../state/profile';

/** Wording for profile answers, shared by the questions, the desktop profile sheet and the start screen. */
export const LABELS = ['청각장애인', '농인', '난청인', '인공와우 사용자'] as const;

export const COMM: Record<Comm, string> = {
  speech: '말로 해요',
  sign: '수어로 해요',
  both: '말과 수어를 함께 써요',
  text: '글로 해요',
};
export const COMM_SHORT: Record<Comm, string> = { speech: '말', sign: '수어', both: '말과 수어', text: '글' };

export const DEVICE: Record<Device, string> = {
  none: '쓰지 않아요',
  'ha-one': '보청기 한쪽',
  'ha-both': '보청기 양쪽',
  'ci-one': '인공와우 한쪽',
  'ci-both': '인공와우 양쪽',
  bimodal: '보청기와 인공와우',
  other: '다른 기기',
};
export const isCI = (d: Device | null) => d === 'ci-one' || d === 'ci-both' || d === 'bimodal';

export const ONSET: Record<Onset, string> = {
  birth: '태어날 때부터',
  prelingual: '말을 배우기 전',
  postlingual: '말을 배운 뒤',
  recent: '최근 1년 안',
  unknown: '잘 모르겠어요',
};

export const MEMORY: Record<Memory, string> = {
  yes: '말소리를 기억해요',
  some: '조금 기억해요',
  little: '거의 기억나지 않아요',
};

export const READING: Record<Reading, string> = {
  fluent: '잘 읽어요',
  slow: '천천히 읽어요',
  'not-yet': '아직 어려워요',
};

export const GOAL: Record<Goal, string> = {
  family: '가족과 대화',
  phone: '전화',
  meeting: '회의·수업',
  noise: '시끄러운 곳',
  public: '병원·관공서',
  speaking: '말하기',
  music: '음악',
  just: '그냥 익숙해지기',
};

/** 평소 듣기 (selfRating 1..5): the hardest situation that still works. */
export const HEARING: Record<1 | 2 | 3 | 4 | 5, { where: string; how: string }> = {
  // no-break spaces inside each half, so a narrow tile breaks only at the dot
  1: { where: '조용한 곳 · 한 사람', how: '이때도 알아듣기 어려워요' },
  2: { where: '조용한 곳 · 한 사람', how: '이 정도는 알아들어요' },
  3: { where: '조용한 곳 · 여러 사람', how: '여럿이 말해도 따라가요' },
  4: { where: '시끄러운 곳 · 한 사람', how: '잡음이 있어도 한 사람은 알아들어요' },
  5: { where: '시끄러운 곳 · 여러 사람', how: '잡음 속 여럿과도 괜찮아요' },
};

/** Months since CI activation, or null. */
export function ciMonths(iso: string | null, now = new Date()): number | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return Math.max(0, (now.getFullYear() - d.getFullYear()) * 12 + now.getMonth() - d.getMonth());
}
