import type { NumberGroup, NumberItem } from './bank';
import { syllables } from './hangul';
import { shuffle } from './rand';

/**
 * L7 numbers. Each item is one or more groups (hour and minute, floor and room, the three parts of a phone number),
 * scored separately so "6시 15분" for "6시 50분" reads as the hour caught and the minute missed, and a near miss
 * (오십 heard as 십오, 세 as 네) is named as one.
 */

// ---- how a number is said -----------------------------------------------------------------------------------------

const SINO_DIGIT = ['', '일', '이', '삼', '사', '오', '육', '칠', '팔', '구'];
const DIGIT = ['공', '일', '이', '삼', '사', '오', '육', '칠', '팔', '구'];
const NATIVE_ONES = ['', '한', '두', '세', '네', '다섯', '여섯', '일곱', '여덟', '아홉'];
const NATIVE_TENS = ['', '열', '스물', '서른', '마흔', '쉰', '예순', '일흔', '여든', '아흔'];
const DAYS = ['월', '화', '수', '목', '금', '토', '일'];

/** 일, 십오, 삼백이, 만오천 (digit 1 before 십·백·천·만 is not said). */
export function sino(n: number): string {
  if (n < 0) return `지하${sino(-n)}`;
  if (n === 0) return '영';
  if (n >= 10000) {
    const man = Math.floor(n / 10000);
    const rest = n % 10000;
    return `${man === 1 ? '' : sino(man)}만${rest ? sino(rest) : ''}`;
  }
  let out = '';
  for (const [size, name] of [[1000, '천'], [100, '백'], [10, '십']] as const) {
    const d = Math.floor(n / size) % 10;
    if (d) out += `${d === 1 ? '' : SINO_DIGIT[d]}${name}`;
  }
  return out + SINO_DIGIT[n % 10];
}

/** 한, 세, 스무, 열두 (the forms used before a counter: 세 개, 열두 시, 스무 명). */
export function native(n: number): string {
  if (n === 20) return '스무';
  if (n <= 0 || n >= 100) return sino(n);
  return `${NATIVE_TENS[Math.floor(n / 10)]}${NATIVE_ONES[n % 10]}`;
}

export const digitsOf = (v: number, len = 1) => String(Math.max(0, v)).padStart(len, '0');

/** The number as it is said, compact (no spaces): the form the practice log keeps. */
export function reading(g: NumberGroup, v: number): string {
  switch (g.sys) {
    case 'native':
      return native(v);
    case 'won':
      return sino(v);
    case 'day':
      return `${DAYS[v - 1] ?? ''}요일`;
    case 'digits':
      return [...digitsOf(v, g.len)].map((d) => DIGIT[+d]).join('');
    default:
      if (g.half) return v === 30 ? '반' : v === 0 ? '정각' : sino(v);
      return sino(v);
  }
}

/** The number as the screen shows it: 15,000원 · 3개 · 6시 · 지하 1층 · 화요일 · 010. */
export function show(g: NumberGroup, v: number): string {
  switch (g.sys) {
    case 'won':
      return `${v.toLocaleString('ko-KR')}원`;
    case 'day':
      return `${DAYS[v - 1]}요일`;
    case 'digits':
      return digitsOf(v, g.len);
    default:
      if (g.half) return v === 30 ? '반' : v === 0 ? '' : `${v}${g.unit ?? ''}`;
      if (v < 0) return `지하 ${-v}${g.unit ?? ''}`;
      return `${v}${g.unit ?? ''}`;
  }
}

/** One option's full label: '6시 50분', '10시부터 12시까지', '2층 3번 방', '010-2345-6789'. */
export function label(item: Pick<NumberItem, 'groups'>, values: number[]): string {
  if (item.groups.every((g) => g.sys === 'digits')) return item.groups.map((g, i) => digitsOf(values[i], g.len)).join('-');
  return item.groups
    .map((g, i) => {
      const s = show(g, values[i]);
      return s ? `${g.before ?? ''}${s}${g.after ?? ''}` : '';
    })
    .filter(Boolean)
    .join(' ');
}

// ---- what a number is easily heard as -------------------------------------------------------------------------------

// Native counters: 세·네 and 다섯·여섯 differ in one sound; 두 시 and 열두 시 differ by a syllable that's easy to miss.
// A missed 열 turns 열일곱 into 일곱 (and back): v ↔ v + 10, where the range allows.
const NATIVE_NEAR: Record<number, number[]> = {
  1: [2, 11], 2: [12, 3, 20], 3: [4, 2, 13], 4: [3, 5, 14], 5: [6, 9, 15], 6: [5, 7, 16], 7: [8, 6, 17], 8: [7, 9, 18],
  9: [10, 5, 19], 10: [11, 12, 9], 11: [1, 10, 12], 12: [2, 10, 11], 20: [2, 12, 30],
};
// Sino digits that share a vowel or the ㄹ ending: 일·칠·팔, 이·일, 삼·사, 오·구, 육·구.
const SINO_NEAR: Record<number, number[]> = {
  0: [], 1: [7, 2, 8], 2: [1, 4], 3: [4, 2], 4: [3, 2], 5: [9, 4], 6: [9, 1], 7: [1, 8], 8: [7, 1], 9: [5, 6],
};
const DAY_NEAR: Record<number, number[]> = { 1: [7, 2], 2: [6, 3], 3: [4, 1], 4: [5, 3], 5: [4, 6], 6: [2, 7], 7: [1, 6] };

function range(g: NumberGroup): [number, number] {
  if (g.sys === 'won') return [100, 10_000_000];
  if (g.sys === 'day') return [1, 7];
  if (g.sys === 'digits') return [0, 10 ** (g.len ?? 1) - 1];
  switch (g.unit) {
    case '시': return [1, 12];
    case '분': return g.half ? [0, 30] : [1, 59];
    case '시간': return [1, 24];
    case '층': return [-9, 99];
    case '호': return [100, 9999];
    case '주': return [1, 52];
    default: return [1, 99];
  }
}

function sinoNear(v: number): number[] {
  if (v < 0) return [-v, ...sinoNear(-v).map((x) => -x)];
  if (v < 10) return [...SINO_NEAR[v], v + 10];
  if (v < 100) {
    const a = Math.floor(v / 10);
    const b = v % 10;
    const out: number[] = [];
    if (a === 1 && b) out.push(b * 10); // 십오 ↔ 오십
    if (a === 1 && !b) out.push(20, 30, 40); // 십 ↔ 이십: the first syllable lost
    if (a > 1 && !b) out.push(10 + a); // 오십 ↔ 십오, 삼십 ↔ 십삼
    if (b) out.push(...SINO_NEAR[b].map((d) => a * 10 + d));
    if (a > 1) out.push(...SINO_NEAR[a].map((d) => d * 10 + b));
    if (b) out.push(b); // the 십 not heard
    return out;
  }
  // 100+: a near digit in the last place, the 십 heard or lost (오백십육 ↔ 오백육), a near first digit
  const s = String(v);
  const out: number[] = [];
  const last = +s[s.length - 1];
  out.push(...SINO_NEAR[last].map((d) => v - last + d));
  const tens = Math.floor(v / 10) % 10;
  if (tens === 1) out.push(v - 10);
  if (tens === 0) out.push(v + 10);
  const lead = +s[0];
  const unit = 10 ** (s.length - 1);
  out.push(...SINO_NEAR[lead].filter(Boolean).map((d) => v + (d - lead) * unit));
  return out;
}

function wonNear(v: number): number[] {
  const man = Math.floor(v / 10000);
  const rest = v % 10000;
  const out: number[] = [];
  if (man === 1 && rest && rest % 1000 === 0) out.push((rest / 1000) * 10000); // 만 오천 ↔ 오만
  if (man >= 2 && man <= 9 && !rest) out.push(10000 + man * 1000); // 오만 ↔ 만 오천
  // the leading digit heard as a near one: 삼천 ↔ 사천, 이천 ↔ 천
  const s = String(v);
  const lead = +s[0];
  const unit = 10 ** (s.length - 1);
  if (lead === 1 && v === unit) out.push(v / 10, v * 10); // 만 ↔ 천 ↔ 십만
  if (!(man === 1 && rest)) out.push(...SINO_NEAR[lead].map((d) => v + (d - lead) * unit));
  out.push(v * 10);
  if (v % 10 === 0) out.push(v / 10);
  if (man === 1 && rest) out.push(rest); // 만 not heard
  return out;
}

function digitsNear(v: number, len = 1): number[] {
  const s = digitsOf(v, len);
  const out: number[] = [];
  for (let i = s.length - 1; i >= 0; i--) {
    for (const d of (SINO_NEAR[+s[i]] ?? []).slice(0, 1)) out.push(+`${s.slice(0, i)}${d}${s.slice(i + 1)}`);
  }
  return out;
}

/** Values this group is easily heard as, most likely first, within a sensible range, never the value itself. */
export function near(g: NumberGroup, v = g.value): number[] {
  let xs: number[];
  if (g.sys === 'native') xs = NATIVE_NEAR[v] ?? [v + 1, v - 1];
  else if (g.sys === 'won') xs = wonNear(v);
  else if (g.sys === 'day') xs = DAY_NEAR[v] ?? [];
  else if (g.sys === 'digits') xs = digitsNear(v, g.len);
  else if (g.half) xs = v === 30 ? [0] : [30];
  else xs = sinoNear(v);
  const [lo, hi] = range(g);
  const seen = new Set<number>([v]);
  return xs.filter((x) => {
    if (seen.has(x) || x < lo || x > hi || (g.unit === '층' && x === 0)) return false;
    seen.add(x);
    return true;
  });
}

// ---- options and scoring --------------------------------------------------------------------------------------------

export type NumberOption = { values: number[]; label: string };
export type NumberChoice = { options: NumberOption[]; answer: number };

/** The said answer plus near misses, each changing one group, taking the groups in turn so every group is tested. */
export function numberOptions(item: NumberItem, r: () => number, n = 4): NumberChoice {
  const said = item.groups.map((g) => g.value);
  const lists = item.groups.map((g) => near(g));
  const seen = new Set([label(item, said)]);
  const wrong: NumberOption[] = [];
  for (let round = 0; wrong.length < n - 1 && lists.some((l) => l.length > round); round++) {
    for (let gi = 0; gi < lists.length && wrong.length < n - 1; gi++) {
      const v = lists[gi][round];
      if (v === undefined) continue;
      const values = said.map((x, i) => (i === gi ? v : x));
      // never a range that starts where it ends ('12시부터 12시까지') or two equal days
      const g = item.groups[gi];
      if (item.groups.some((h, j) => j !== gi && h.sys === g.sys && h.unit === g.unit && values[j] === v)) continue;
      const l = label(item, values);
      if (seen.has(l)) continue;
      seen.add(l);
      wrong.push({ values, label: l });
    }
  }
  const options = shuffle([{ values: said, label: label(item, said) }, ...wrong], r);
  return { options, answer: options.findIndex((o) => o.values.every((v, i) => v === said[i])) };
}

export type GroupScore = { said: number; heard: number | null; ok: boolean; near: boolean };
export type NumberScore = { groups: GroupScore[]; hit: number; total: number; all: boolean };

/** Group by group: right, a near miss (a value it's easily heard as), or off. `null` = left blank. */
export function groupScore(item: Pick<NumberItem, 'groups'>, heard: (number | null)[]): NumberScore {
  const groups = item.groups.map((g, i) => {
    const h = heard[i] ?? null;
    const ok = h === g.value;
    return { said: g.value, heard: h, ok, near: !ok && h !== null && near(g).includes(h) };
  });
  const hit = groups.filter((x) => x.ok).length;
  return { groups, hit, total: groups.length, all: hit === groups.length };
}

const COUNT_NAME: Record<string, string> = {
  개: '개수', 줄: '줄 수', 그릇: '그릇 수', 장: '장 수', 명: '사람 수', 살: '나이', 시간: '시간', 주: '기간', 호: '호실', 층: '층', 시: '시', 분: '분',
};
/** A group's name for feedback chips: 시, 분, 층, 금액, 가는 날, 앞자리… */
export function groupName(item: Pick<NumberItem, 'groups'>, i: number): string {
  const g = item.groups[i];
  const after = g.after ?? '';
  if (g.sys === 'won') return '금액';
  if (g.sys === 'day') return after.includes('가서') ? '가는 날' : after.includes('와요') ? '오는 날' : '요일';
  if (g.sys === 'digits') return ['앞자리', '가운데', '끝자리'][i] ?? `${i + 1}번째`;
  if (g.half) return '분';
  if (after.includes('부터')) return '시작';
  if (after.includes('까지')) return '끝';
  if (g.unit === '번') return g.before?.includes('하루') ? '횟수' : after.includes('방') ? '방 번호' : '번호';
  return COUNT_NAME[g.unit ?? ''] ?? '수';
}

// ---- typing the answer ----------------------------------------------------------------------------------------------

/** How many digits a keypad slot takes. */
export function slotLength(g: NumberGroup): number {
  if (g.sys === 'won') return 7;
  if (g.sys === 'digits') return g.len ?? 4;
  return String(Math.max(Math.abs(range(g)[1]), Math.abs(g.value))).length;
}

/** Keypad text → value: '' → null (or 0 for a 반 slot, where 정각 is a real answer), '지하' flips a floor. */
export function parseEntry(g: NumberGroup, text: string, below = false): number | null {
  const digits = text.replace(/\D/g, '');
  if (!digits) return g.half ? 0 : null;
  const v = +digits;
  if (g.sys === 'digits') return digits.length === (g.len ?? digits.length) ? v : null;
  return below && g.unit === '층' ? -v : v;
}

// ---- the practice log -----------------------------------------------------------------------------------------------

const LOG = /^[가-힣]{1,4}$/;
/** A reading as it goes into the log, or '다른수' when what was typed won't fit (the log keeps up to four syllables). */
export const logReading = (g: NumberGroup, v: number | null): string => {
  if (v === null) return '빈칸';
  const s = reading(g, v);
  return LOG.test(s) ? s : '다른수';
};

/** Where `part` sits in `text`, in Hangul syllables [from, to): the slice of the clip to replay. */
export function sylRange(text: string, part: string): [number, number] | null {
  const at = text.indexOf(part);
  if (at < 0) return null;
  const from = syllables(text.slice(0, at)).length;
  return [from, from + syllables(part).length];
}
