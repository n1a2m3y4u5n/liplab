import { createStore } from './store';
import { profileStore, type Device, type Profile } from './profile';

/**
 * Request cards + the "나와 대화하는 법" card (02-learning-design §6.4–6.5). Always free (06-monetization §1.1):
 * nothing here may ever check an entitlement. Local until the API exists; same shape the API will return.
 */
export type Situation = 'hospital' | 'bank' | 'office' | 'meeting' | 'restaurant' | 'phone' | 'general';

export type RequestCard = {
  id: string;
  text: string;
  note: string | null; // smaller second line for the reader
  situation: Situation;
  pinned: boolean;
  custom: boolean;
  uses: number;
  lastUsed: string | null;
  createdAt: string;
};

export type Side = 'left' | 'right' | 'same' | null;
export type TogetherLine = { id: string; text: string; on: boolean; source: string; auto: boolean };
export type Together = {
  name: string;
  side: Side;
  /** null = follow the profile automatically; once edited, the user's lines are kept. */
  lines: TogetherLine[] | null;
  token: string;
  tokenAt: string;
  updatedAt: string | null;
};

export type CardsState = {
  cards: RequestCard[];
  together: Together;
  /** show mode keeps the card light (paper + ink) even in dark mode: a bright desk reads it better */
  showLight: boolean;
};

export const SITUATIONS: { key: Situation; label: string }[] = [
  { key: 'hospital', label: '병원' },
  { key: 'bank', label: '은행' },
  { key: 'office', label: '관공서' },
  { key: 'meeting', label: '회의' },
  { key: 'restaurant', label: '식당' },
  { key: 'phone', label: '전화' },
  { key: 'general', label: '일반' },
];
export const SITUATION_LABEL = Object.fromEntries(SITUATIONS.map((s) => [s.key, s.label])) as Record<Situation, string>;

const T0 = '2026-12-01T09:00:00.000Z';

/**
 * 검사 카드는 쓰는 기기에 맞는 말로(인공와우 사용자 채점 2026-12-09: '보청기를 빼서'는 내 기기 말이 아니다).
 * 사용자가 고친 문장은 건드리지 않는다: 이 넷 중 하나일 때만 기기가 바뀌면 함께 바꾼다.
 */
const EXAM_TEXT = {
  ha: '검사 중에는 보청기를 빼서 잘 못 들어요. 손 신호를 미리 정해 주세요',
  ci: '검사 중에는 인공와우 외부 장치를 빼야 해서 못 들어요. 손 신호를 미리 정해 주세요',
  both: '검사 중에는 보청기와 인공와우 외부 장치를 빼야 해서 못 들어요. 손 신호를 미리 정해 주세요',
  none: '검사 중에는 소리를 잘 못 들을 수 있어요. 손 신호를 미리 정해 주세요',
} as const;
export function examText(device: Device | null): string {
  if (device === 'ci-one' || device === 'ci-both') return EXAM_TEXT.ci;
  if (device === 'bimodal') return EXAM_TEXT.both;
  if (device === 'none' || device === 'other') return EXAM_TEXT.none;
  return EXAM_TEXT.ha; // 보청기, 또는 아직 모름(기기는 건강정보 동의 뒤에만 받는다)
}
// Situations are told apart by their icon and group, never by a colour: coral·saffron·iris mean sound frequency only.
type Seed = [id: string, situation: Situation, text: string, note: string | null, pinned?: boolean];
const SEED: Seed[] = [
  ['g-slow', 'general', '천천히 한 번 더 말씀해 주세요', '잘 듣지 못해서 그래요', true],
  ['g-write', 'general', '글로 써 주시겠어요?', null, true],
  ['g-face', 'general', '제 쪽을 보고 말씀해 주세요', '입모양을 보면 더 잘 알아들어요'],
  ['g-rephrase', 'general', '다른 말로 바꿔서 말씀해 주세요', null],
  ['g-loud', 'general', '크게 말하지 않으셔도 돼요. 천천히만 말씀해 주세요', null],
  ['h-mask', 'hospital', '마스크를 잠깐 내려 주실 수 있나요?', '입모양을 봐야 알아들을 수 있어요', true],
  ['h-name', 'hospital', '제 이름을 부르실 때 손짓으로도 알려 주세요', '대기실에서는 부르는 소리를 못 들을 수 있어요'],
  ['h-medicine', 'hospital', '약 먹는 방법을 종이에 적어 주세요', null],
  ['h-exam', 'hospital', EXAM_TEXT.ha, null],
  // 은행 묶음(중도실청 3차 채점: '모든 카드'에 은행이 없었다). 진동벨 카드는 은행 장소의 보여 줄 말이라 여기로 옮겼다.
  ['o-bell', 'bank', '제가 소리를 잘 못 들어요. 번호표 대신 진동벨이 있을까요?', null, true],
  ['b-call', 'bank', '번호를 부르시면 손짓도 해 주세요', '부르는 소리는 놓치기 쉬워요'],
  ['b-pin', 'bank', '비밀번호 누를 때 화면으로 알려 주세요', null],
  ['b-amount', 'bank', '금액은 숫자로 적어 보여 주세요', '숫자는 비슷하게 들려서 헷갈려요'],
  ['o-turn', 'office', '제 차례가 되면 손짓으로 알려 주세요', null],
  ['o-point', 'office', '적어야 할 곳을 손가락으로 짚어 주세요', null],
  ['o-interp', 'office', '수어 통역이나 문자 통역을 신청할 수 있나요?', null],
  ['m-turns', 'meeting', '한 사람씩 차례로 말씀해 주세요', null],
  ['m-hand', 'meeting', '말하기 전에 손을 살짝 들어 주세요', '누가 말하는지 알면 따라가기 쉬워요'],
  ['m-notes', 'meeting', '결정된 내용은 채팅이나 메모로 남겨 주세요', null],
  ['m-caption', 'meeting', '화상 회의에서는 자막을 켜 주세요', null],
  ['r-point', 'restaurant', '메뉴판을 손가락으로 가리켜서 주문할게요', null],
  ['r-number', 'restaurant', '주문 번호가 나오면 화면이나 손짓으로 알려 주세요', null],
  ['r-quiet', 'restaurant', '조용한 자리에 앉을 수 있을까요?', null],
  ['p-text', 'phone', '전화는 잘 못 들어요. 문자로 연락해 주세요', null],
  ['p-confirm', 'phone', '예약 확인은 문자로 보내 주시겠어요?', null],
  ['p-relay', 'phone', '이 번호로 대신 전화해 주실 수 있나요?', '저는 통화 소리를 알아듣기 어려워요'],
  ['p-numbers', 'phone', '숫자는 글로 적어서 보여 주세요', '숫자는 비슷하게 들려서 헷갈려요'],
];

export const STARTER_CARDS: RequestCard[] = SEED.map(([id, situation, text, note, pinned]) => ({
  id, situation, text, note, pinned: !!pinned, custom: false, uses: 0, lastUsed: null, createdAt: T0,
}));

const ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789'; // no look-alikes (0/o, 1/l/i)
export function makeToken(len = 10): string {
  const out: string[] = [];
  const rnd = new Uint32Array(len);
  crypto.getRandomValues(rnd);
  for (const r of rnd) out.push(ALPHABET[r % ALPHABET.length]);
  return out.join('');
}

const initial: CardsState = {
  cards: STARTER_CARDS,
  together: { name: '', side: null, lines: null, token: '', tokenAt: T0, updatedAt: null },
  showLight: true,
};

export const cardsStore = createStore<CardsState>('liplab.cards.v1', initial);
export const useCards = cardsStore.use;

// A local "share token" (fake until the API issues real ones). Created lazily, once.
if (!cardsStore.get().together.token) {
  cardsStore.set((s) => ({ together: { ...s.together, token: makeToken(), tokenAt: new Date().toISOString() } }));
}

// 기기가 바뀌면 기본 검사 카드도 그 기기 말로(고친 적 없는 문장만)
const AUTO_EXAM = new Set<string>(Object.values(EXAM_TEXT));
const syncExam = () => {
  const want = examText(profileStore.get().device);
  const c = cardsStore.get().cards.find((x) => x.id === 'h-exam');
  if (c && !c.custom && c.text !== want && AUTO_EXAM.has(c.text)) {
    cardsStore.set((s) => ({ cards: s.cards.map((x) => (x.id === 'h-exam' ? { ...x, text: want } : x)) }));
  }
};
syncExam();
profileStore.subscribe(syncExam);

const now = () => new Date().toISOString();
const patchCard = (id: string, patch: Partial<RequestCard>) =>
  cardsStore.set((s) => ({ cards: s.cards.map((c) => (c.id === id ? { ...c, ...patch } : c)) }));

export const cardActions = {
  togglePin: (id: string) => {
    const c = cardsStore.get().cards.find((x) => x.id === id);
    if (c) patchCard(id, { pinned: !c.pinned });
  },
  markUsed: (id: string) => {
    const c = cardsStore.get().cards.find((x) => x.id === id);
    if (c) patchCard(id, { uses: c.uses + 1, lastUsed: now() });
  },
  save: (card: Omit<RequestCard, 'id' | 'uses' | 'lastUsed' | 'createdAt' | 'custom'> & { id?: string }) => {
    const s = cardsStore.get();
    const existing = card.id ? s.cards.find((c) => c.id === card.id) : undefined;
    if (existing) {
      patchCard(existing.id, { text: card.text, note: card.note, situation: card.situation, pinned: card.pinned });
      return existing.id;
    }
    const id = `u-${makeToken(6)}`;
    const fresh: RequestCard = { ...card, id, custom: true, uses: 0, lastUsed: null, createdAt: now() };
    cardsStore.set({ cards: [fresh, ...s.cards] });
    return id;
  },
  remove: (id: string) => cardsStore.set((s) => ({ cards: s.cards.filter((c) => c.id !== id) })),
  /** Move a card one step within its situation group. */
  move: (id: string, dir: -1 | 1) =>
    cardsStore.set((s) => {
      const list = [...s.cards];
      const i = list.findIndex((c) => c.id === id);
      if (i < 0) return {};
      let j = i + dir;
      while (j >= 0 && j < list.length && list[j].situation !== list[i].situation) j += dir;
      if (j < 0 || j >= list.length) return {};
      [list[i], list[j]] = [list[j], list[i]];
      return { cards: list };
    }),
  setShowLight: (on: boolean) => cardsStore.set({ showLight: on }),
  resetStarter: () => {
    cardsStore.set((s) => ({ cards: [...s.cards.filter((c) => c.custom), ...STARTER_CARDS] }));
    syncExam();
  },
};

/* ── "나와 대화하는 법" ─────────────────────────────────────────── */

const SIDE_WORD: Record<'left' | 'right', string> = { left: '왼쪽', right: '오른쪽' };

/** Profile → plain, kind requests. Each line says where it came from so the user can trust (and edit) it. */
export function linesFromProfile(p: Profile, side: Side): TogetherLine[] {
  const L: TogetherLine[] = [];
  const add = (id: string, text: string, source: string) => L.push({ id, text, on: true, source, auto: true });
  const oneSided = p.device === 'ha-one' || p.device === 'ci-one' || p.device === 'bimodal';

  add('attention', '말을 걸기 전에 제 이름을 부르거나 살짝 손짓해 주세요', '기본');
  add('face', '얼굴을 보며 말해 주세요. 입모양이 큰 도움이 돼요', p.comm === 'sign' ? '기본' : '의사소통: 말');
  if (side === 'left' || side === 'right') add('side', `제 ${SIDE_WORD[side]} 쪽에서 말해 주세요. 그쪽이 더 잘 들려요`, `잘 들리는 쪽: ${SIDE_WORD[side]}`);
  else if (oneSided) add('side', '제가 잘 들리는 쪽에서 말해 주세요', '기기: 한쪽 착용');
  add('pace', '천천히, 또박또박 말해 주세요. 크게 소리칠 필요는 없어요', '기본');
  add('rephrase', '제가 못 알아들으면 같은 말 대신 다른 말로 바꿔 주세요', '기본');
  if (p.goals.includes('noise') || (p.selfRating !== null && p.selfRating <= 3)) add('quiet', '시끄러운 곳에서는 조용한 곳으로 옮겨서 이야기해요', p.goals.includes('noise') ? '목표: 시끄러운 곳' : '평소 듣기');
  if (p.goals.includes('meeting')) add('turns', '여럿이 이야기할 때는 한 사람씩 말해 주세요', '목표: 회의·수업');
  if (p.comm === 'sign' || p.comm === 'both') add('sign', '수어를 아시면 함께 써 주세요', '의사소통: 수어');
  if (p.comm === 'text' || p.goals.includes('phone')) add('text', '전화보다 문자가 편해요. 중요한 말은 글로 남겨 주세요', p.comm === 'text' ? '의사소통: 글' : '목표: 전화');
  add('numbers', '숫자, 날짜, 이름은 글로 한 번 더 보여 주세요', '기본');
  return L;
}

export const togetherActions = {
  set: (patch: Partial<Together>) => cardsStore.set((s) => ({ together: { ...s.together, ...patch, updatedAt: now() } })),
  setLines: (lines: TogetherLine[]) => togetherActions.set({ lines }),
  resetToProfile: () => togetherActions.set({ lines: null }),
  newToken: () => togetherActions.set({ token: makeToken(), tokenAt: now() }),
};
