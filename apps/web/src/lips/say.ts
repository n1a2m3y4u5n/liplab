import { native, sino } from '../listen/numbers';
import { hash, rng, shuffle } from '../listen/rand';

/**
 * 아무 말 입모양(결정 0020): 사용자가 적은 말을 3D 얼굴(또는 입술 선화)이 소리 없이 말한다. 엔진은 한글 음절만
 * 입모양으로 바꾸므로 한글과 띄어쓰기만 남기고, 너무 길면 자른다. 최근에 본 말은 이 기기에만 남긴다.
 */
export const SAY_MAX = 20;

/** 한글 음절과 띄어쓰기만 남긴다(자모만 쓴 글자·숫자·영문·문장부호는 뺀다) */
export function cleanSay(s: string): string {
  return s.replace(/[^가-힣\s]/g, '').replace(/\s+/g, ' ').trim().slice(0, SAY_MAX).trim();
}

/** 적은 말에 입모양으로 바꿀 수 없는 글자가 섞였는지(입력칸 아래 알림용) */
export function hasDropped(s: string): boolean {
  return /[^가-힣\s]/.test(s);
}

/**
 * 얼굴이 말할 수 있는 꼴: 숫자는 읽는 대로 한글로 바꾸고(시·개·명·살 앞은 고유어, 나머지는 한자어:
 * 3시 → 세시, 1층 → 일층, 30분 → 삼십분), 물음표·쉼표 같은 기호는 뺀다. 상황 대화 문장과 복습이 같이 쓴다.
 */
export function sayable(text: string): string {
  return text
    .replace(/\d+(?=\s*(시|개|명|살)(?!간))/g, (d) => native(Number(d)))
    .replace(/\d+/g, (d) => sino(Number(d)))
    .replace(/[^가-힣\s]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/** 다른 화면(복습)에서 주소로 넘겨받은 맞혀 볼 말: 한글과 띄어쓰기만, 상황 대화 문장 길이까지 */
export const cleanGuess = (s: string | null): string => (s ?? '').replace(/[^가-힣\s]/g, '').replace(/\s+/g, ' ').trim().slice(0, 40).trim();

/**
 * 입으로 헷갈리는 짝: 입만 보고는 같아 보이는 짝만 둔다(언어재활사 검토 2026-12-09: '오이·우유'는 둘째 음절
 * ㅣ(펴짐)와 ㅠ(둥긂)가 입으로 분명히 달라서 '모자·보자'로 바꿨다). 첫 짝은 학습 탭 도구 타일이 쓴다.
 */
export const SAY_PAIRS: [string, string][] = [
  ['물', '불'],
  ['밥', '팝'],
  ['달', '탈'],
  ['모자', '보자'],
];

/** 밖에서 자주 듣는 말: 미리 입모양을 봐 두면 그 자리에서 덜 놓친다 */
export const SAY_OUT = ['성함이 어떻게 되세요', '번호표 뽑으셨어요', '카드 꽂아 주세요', '포장해 가세요', '잠시만 기다려 주세요'];

/**
 * 맞혀 보기에서 얼굴이 말할 말: 창구·병원·가게에서 상대가 하는 말. 보기는 이 안에서 음절 수가 비슷한 것으로 고른다
 * (음절 수가 아니라 입모양으로 고르게, 학습과학 검토 2026-12-09).
 */
export const SAY_GUESS = [
  ...SAY_OUT,
  '처음 오셨어요',
  '신분증 보여 주세요',
  '영수증 드릴까요',
  '봉투 필요하세요',
  '어디가 불편하세요',
  '몇 분이세요',
  '주문하시겠어요',
  '이쪽으로 오세요',
  '여기 서명해 주세요',
  '앉아서 기다려 주세요',
];

const sylCount = (s: string) => (s.match(/[가-힣]/g) ?? []).length;

/**
 * 맞혀 보기의 보기: `vs`가 있으면 그 짝 둘(독화 짝 복습), 없으면 정답과 음절 수가 가장 가까운 말 둘을 `pool`에서 더한
 * 셋. 같은 `salt`면 늘 같은 보기·같은 차례(다시 열어도 흔들리지 않는다).
 */
export function guessOptions(answer: string, opts: { vs?: string; pool?: readonly string[]; salt?: string } = {}): string[] {
  const r = rng(hash(`${answer}|${opts.salt ?? ''}`));
  if (opts.vs) return shuffle([answer, opts.vs], r);
  const n = sylCount(answer);
  const others = [...new Set(opts.pool ?? SAY_GUESS)]
    .filter((x) => x !== answer)
    .map((x) => ({ x, d: Math.abs(sylCount(x) - n), k: r() }))
    .sort((a, b) => a.d - b.d || a.k - b.k)
    .slice(0, 2)
    .map((o) => o.x);
  return shuffle([answer, ...others], r);
}

/** 맞혀 보기에서 다음에 낼 말: 방금 낸 말은 피한다 */
export function nextGuess(round: number, last: string | null, pool: readonly string[] = SAY_GUESS): string {
  const order = shuffle(pool, rng(hash(`guess|${Math.floor(round / pool.length)}`)));
  const pick = order[round % order.length]!;
  return pick === last ? order[(round + 1) % order.length]! : pick;
}

const KEY = 'liplab.say.recent';

export function recentSays(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string').slice(0, 6) : [];
  } catch {
    return [];
  }
}

export function rememberSay(word: string): void {
  try {
    const next = [word, ...recentSays().filter((w) => w !== word)].slice(0, 6);
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    /* 저장이 막힌 브라우저: 최근 목록 없이 쓴다 */
  }
}
