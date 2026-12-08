/**
 * Mock practice history — seeded, deterministic, and internally consistent:
 * calendar minutes → sessions → trials → contrast-unit EWMA/mastery → transfer → effort → review queue.
 * Phoneme series end exactly at data/mock `mastery` so the sound map and its detail agree.
 * Shapes mirror what the API will return (02-learning-design §4, §9).
 */
import type { Band } from '../components/Doka';
import { CONTRASTS, unitById, type ContrastUnit } from './curriculum';
import { PHONEMES } from './phonemes';
import { mastery, week as thisWeek } from './mock';

/* ── constants (§4.3) ─────────────────────────────────────────── */
export const ALPHA = 0.08;
export const THRESHOLD = 0.85;
export const MIN_TRIALS = 12;
export const MIN_TALKERS = 2;
export const MIN_DAYS = 2;

export type Voice = 'f1' | 'm1' | 'f2' | 'm2';
export const VOICES: Voice[] = ['f1', 'm1', 'f2', 'm2'];
export const VOICE_LABEL: Record<Voice, string> = { f1: '여성 1', m1: '남성 1', f2: '여성 2', m2: '남성 2' };

const DAY = 86_400_000;
export const TODAY = new Date(2026, 11, 9); // Wednesday
export const WEEKS = 8;
export const START = new Date(2026, 9, 19); // Monday, 7 weeks before this week's Monday
export const TODAY_IDX = Math.round((TODAY.getTime() - START.getTime()) / DAY); // 51

export const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
export const dayDate = (idx: number) => addDays(START, idx);
export const daysBetween = (a: Date, b: Date) => Math.round((b.getTime() - a.getTime()) / DAY);
const WD = ['일', '월', '화', '수', '목', '금', '토'];
export const fmtDay = (d: Date) => `${d.getMonth() + 1}월 ${d.getDate()}일`;
export const fmtDot = (d: Date) => `${d.getMonth() + 1}.${String(d.getDate()).padStart(2, '0')}`;
export const fmtWd = (d: Date) => WD[d.getDay()];
export const fmtIso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/* ── seeded PRNG ──────────────────────────────────────────────── */
function mulberry32(seed: number) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rng = mulberry32(20261209);
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const ease = (t: number) => { const x = clamp(t, 0, 1); return 1 - Math.pow(1 - x, 1.6); };

/* ── 1. practice calendar ─────────────────────────────────────── */
export type Day = { idx: number; date: Date; min: number | null };

// days practised per week: a dip in week 4 after the 11/20 mapping change (see 내 귀 노트)
const DAYS_PER_WEEK = [3, 4, 4, 3, 2, 3, 4];
const MIN_BASE = [8, 9, 10, 11, 8, 11, 12];

export const DAYS: Day[] = [];
for (let w = 0; w < WEEKS; w++) {
  const picks = new Set<number>();
  if (w < 7) {
    const order = [0, 1, 2, 3, 4, 5, 6].sort(() => rng() - 0.5);
    order.slice(0, DAYS_PER_WEEK[w]).forEach((d) => picks.add(d));
  }
  for (let d = 0; d < 7; d++) {
    const idx = w * 7 + d;
    let min: number | null;
    if (w === 7) min = thisWeek[d].min; // this week = Home's week strip
    else min = picks.has(d) ? Math.round(clamp(MIN_BASE[w] + (rng() - 0.5) * 6, 4, 15)) : 0;
    if (idx > TODAY_IDX) min = null;
    DAYS.push({ idx, date: dayDate(idx), min });
  }
}
// the week-4 story: two hard sessions in a row → the app shortened the next one to 5 min
const MAPPING_IDX = daysBetween(START, new Date(2026, 10, 20));
const afterMapping = DAYS.filter((d) => d.idx > MAPPING_IDX && (d.min ?? 0) > 0).slice(0, 3).map((d) => d.idx);
if (afterMapping[2] !== undefined) DAYS[afterMapping[2]].min = 5;

export type Week = { w: number; start: Date; days: Day[]; minutes: number; practiced: number };
export const WEEK_LIST: Week[] = Array.from({ length: WEEKS }, (_, w) => {
  const days = DAYS.slice(w * 7, w * 7 + 7);
  return {
    w, start: dayDate(w * 7), days,
    minutes: days.reduce((a, d) => a + (d.min ?? 0), 0),
    practiced: days.filter((d) => (d.min ?? 0) > 0).length,
  };
});

/* ── 2. contrast practice profiles ───────────────────────────── */
type Profile = { from: number; to: number; p0: number; p1: number; weight: number };
const PROFILE: Record<string, [number, number, number, number, number?]> = {
  'L1:가/가나': [0, 1.2, 0.76, 0.97], 'L1:가나/가나다': [0, 1.4, 0.74, 0.97], 'L1:아/아—': [0.3, 1.6, 0.78, 0.97],
  'L1:네?/네.': [0.6, 3, 0.62, 0.93], 'L1:아/우/이': [0.4, 1.8, 0.76, 0.96], 'L1:쉬/스': [1, 3.2, 0.56, 0.93],
  'L2:ㅏ/ㅣ': [1.6, 3, 0.72, 0.97], 'L2:ㅏ/ㅜ': [1.8, 3.2, 0.7, 0.96], 'L2:ㅣ/ㅜ': [2, 3.6, 0.7, 0.96],
  'L2:ㅓ/ㅗ': [2.6, 7.6, 0.55, 0.8, 1.2], 'L2:ㅐ/ㅔ': [3.2, 7.6, 0.5, 0.69], 'L2:ㅜ/ㅡ': [2.6, 4.6, 0.64, 0.95],
  'L3:ㅁ/ㅅ/ㄷ': [3.2, 6, 0.72, 0.98, 1.3], 'L3:ㄴ/ㄷ': [3.4, 6.2, 0.7, 0.97, 1.2], 'L3:ㅁ/ㄴ': [4, 7, 0.7, 0.97],
  'L3:ㅂ/ㄷ/ㄱ': [4, 7.6, 0.6, 0.79], 'L3:ㅅ/ㅈ': [5, 7.6, 0.48, 0.63, 2.6], 'L3:ㅈ/ㅊ': [5, 7.6, 0.5, 0.67, 1.6],
  'L3:ㅅ/ㅊ': [5.2, 7.6, 0.58, 0.76, 1.3], 'L3:ㅂ/ㅃ/ㅍ': [5.6, 7.6, 0.55, 0.69], 'L3:ㄴ/ㅁ/ㅇ': [5, 7.6, 0.62, 0.84, 1.2],
  'L4:손/산/선': [6.4, 7.6, 0.5, 0.6], 'L7:삼천 원/사천 원': [6, 7.6, 0.55, 0.71],
};
const keyOf = (x: ContrastUnit) => `${x.unit}:${x.set.join('/')}`;
const profiles = new Map<string, Profile>();
for (const x of CONTRASTS) {
  const p = PROFILE[keyOf(x)];
  if (p) profiles.set(x.id, { from: p[0] * 7, to: p[1] * 7, p0: p[2], p1: p[3], weight: p[4] ?? 1 });
}
/** L0 is below a band-2 starting point: the sound check confirmed it, so the engine skipped it (§3). */
export const PLACED = new Set(CONTRASTS.filter((x) => x.unit === 'L0').map((x) => x.id));

/* ── 3. sessions & trials ─────────────────────────────────────── */
export type Trial = { day: number; contrast: string; correct: boolean; voice: Voice };
export type Session = {
  idx: number; date: Date; minutes: number; items: number; firstCorrect: number;
  core: string; contrasts: string[]; effort: number | null;
  transfer: { n: number; correct: number } | null;
};

const EFFORT_BASE = [3, 3, 2, 2, 3, 3, 2, 2];
export const TRIALS: Trial[] = [];
export const SESSIONS: Session[] = [];
const errAcc = new Map<string, number>();
const seen = new Map<string, number>();

for (const d of DAYS) {
  if (!d.min) continue;
  const w = Math.floor(d.idx / 7);
  const items = Math.round(d.min * 2.5);
  const active = [...profiles.entries()].filter(([, p]) => d.idx >= p.from && d.idx <= p.to);
  const review = [...profiles.entries()].filter(([, p]) => d.idx > p.to && rng() < 0.12);
  // weighted pick of up to 3 active units; units that are behind get picked more
  const pool = active.map(([id, p]) => ({ id, p, s: (p.weight * (0.6 + rng())) / (1 + (seen.get(id) ?? 0) / 18) }));
  pool.sort((a, b) => b.s - a.s);
  const chosen = pool.slice(0, 3);
  const plan: { id: string; p: Profile; n: number }[] = [];
  const wsum = chosen.reduce((a, c) => a + c.p.weight, 0) || 1;
  let left = items - review.length * 3;
  chosen.forEach((c, i) => {
    const n = i === chosen.length - 1 ? left : Math.max(4, Math.round(((items - review.length * 3) * c.p.weight) / wsum));
    left -= n;
    plan.push({ id: c.id, p: c.p, n: Math.max(3, n) });
  });
  review.forEach(([id, p]) => plan.push({ id, p, n: 3 }));

  let correct = 0;
  let total = 0;
  for (const { id, p, n } of plan) {
    for (let k = 0; k < n; k++) {
      const t = (d.idx - p.from) / Math.max(1, p.to - p.from);
      const pr = clamp(p.p0 + (p.p1 - p.p0) * ease(t) + (rng() - 0.5) * 0.14, 0.2, 0.99);
      let acc = (errAcc.get(id) ?? rng()) + pr;
      const ok = acc >= 1;
      if (ok) acc -= 1;
      errAcc.set(id, acc);
      const count = seen.get(id) ?? 0;
      seen.set(id, count + 1);
      const talkers = t < 0.2 ? 1 : t < 0.45 ? 2 : t < 0.75 ? 3 : 4;
      TRIALS.push({ day: d.idx, contrast: id, correct: ok, voice: VOICES[(count + Math.floor(rng() * 2)) % talkers] });
      correct += ok ? 1 : 0;
      total += 1;
    }
  }
  const coreP = plan[0]?.p;
  const lastOfWeek = DAYS.slice(w * 7, w * 7 + 7).filter((x) => (x.min ?? 0) > 0 && x.idx <= TODAY_IDX).pop()?.idx === d.idx;
  const transfer = lastOfWeek && coreP
    ? { n: 3, correct: Math.round(3 * clamp(correct / total - 0.12 + (rng() - 0.5) * 0.3, 0, 1)) }
    : null;
  let effort: number | null = rng() < 0.14 ? null : clamp(Math.round(EFFORT_BASE[w] + (rng() - 0.45) * 1.6), 1, 5);
  if (d.idx === afterMapping[0]) effort = 4;
  if (d.idx === afterMapping[1]) effort = 5;
  if (d.idx === afterMapping[2]) effort = 3;
  SESSIONS.push({ idx: d.idx, date: d.date, minutes: d.min, items: total, firstCorrect: correct, core: plan[0]?.id ?? '', contrasts: plan.map((x) => x.id), effort, transfer });
}
/** the session where the app shortened practice after two hard ratings */
export const SHORTENED_AT = afterMapping[2] ?? null;
export const MAPPING_DAY = MAPPING_IDX;

/* ── 4. contrast-unit stats (bias-corrected EWMA, §4.3) ───────── */
export type ContrastState = 'mastered' | 'placed' | 'practicing' | 'new';
export type ContrastStat = {
  trials: number; correct: number; ewma: number; series: number[];
  talkers: Voice[]; days: number; masteredAt: Date | null; last: Date | null;
  recent: boolean[]; state: ContrastState;
};

export const STATS: Record<string, ContrastStat> = {};
for (const x of CONTRASTS) {
  const ts = TRIALS.filter((t) => t.contrast === x.id);
  let m = 0;
  const series: number[] = [];
  const talkers = new Set<Voice>();
  const days = new Set<number>();
  let masteredAt: Date | null = null;
  ts.forEach((t, i) => {
    m = ALPHA * (t.correct ? 1 : 0) + (1 - ALPHA) * m;
    const corrected = m / (1 - Math.pow(1 - ALPHA, i + 1));
    series.push(corrected);
    talkers.add(t.voice);
    days.add(t.day);
    if (!masteredAt && corrected >= THRESHOLD && i + 1 >= MIN_TRIALS && talkers.size >= MIN_TALKERS && days.size >= MIN_DAYS) masteredAt = dayDate(t.day);
  });
  STATS[x.id] = {
    trials: ts.length,
    correct: ts.filter((t) => t.correct).length,
    ewma: series[series.length - 1] ?? 0,
    series, talkers: VOICES.filter((v) => talkers.has(v)), days: days.size,
    masteredAt, last: ts.length ? dayDate(ts[ts.length - 1].day) : null,
    recent: ts.slice(-24).map((t) => t.correct),
    state: masteredAt ? 'mastered' : PLACED.has(x.id) ? 'placed' : ts.length ? 'practicing' : 'new',
  };
}

export const MASTERED = CONTRASTS
  .filter((x) => STATS[x.id].masteredAt)
  .sort((a, b) => STATS[b.id].masteredAt!.getTime() - STATS[a.id].masteredAt!.getTime());

export function unitProgress(unit: string) {
  const xs = CONTRASTS.filter((x) => x.unit === unit);
  const mastered = xs.filter((x) => STATS[x.id].state === 'mastered').length;
  const placed = xs.filter((x) => STATS[x.id].state === 'placed').length;
  const practicing = xs.filter((x) => STATS[x.id].state === 'practicing').length;
  return { total: xs.length, mastered, placed, practicing, bands: (['low', 'mid', 'high'] as Band[]).map((b) => xs.filter((x) => x.band === b).length) };
}

/* ── 5. phoneme history (ends at mock mastery) ───────────────── */
export type PhonemePoint = { w: number; n: number; acc: number | null };
export const PHONEME_SERIES: Record<string, PhonemePoint[]> = {};
const BAND_START: Record<Band, number> = { low: 0, mid: 2, high: 4 };
for (const p of PHONEMES) {
  const m = mastery[p.id];
  if (!m || m.trials === 0) { PHONEME_SERIES[p.id] = []; continue; }
  const firstDay = TRIALS.find((t) => CONTRASTS.find((x) => x.id === t.contrast)?.phonemes.includes(p.id))?.day;
  const band = p.hz < 900 ? 'low' : p.hz < 3500 ? 'mid' : 'high';
  const start = m.state === 'new' ? 6 : Math.min(7, firstDay !== undefined ? Math.floor(firstDay / 7) : BAND_START[band]);
  const span = Math.max(1, 8 - start);
  const weights = Array.from({ length: span }, (_, i) => 0.7 + i * 0.25 + rng() * 0.4);
  const ws = weights.reduce((a, b) => a + b, 0);
  let left = m.trials;
  const ns = weights.map((wt, i) => { const n = i === span - 1 ? left : Math.min(left, Math.max(1, Math.round((m.trials * wt) / ws))); left -= n; return n; });
  const acc0 = Math.max(0.32, m.acc - 0.22 - rng() * 0.08);
  PHONEME_SERIES[p.id] = ns.map((n, i) => ({
    w: start + i,
    n,
    acc: m.state === 'new' ? null : i === span - 1 ? m.acc : clamp(acc0 + (m.acc - acc0) * ease(i / (span - 1)) + (rng() - 0.5) * 0.07, 0.2, 0.99),
  })).filter((pt) => pt.n > 0);
}
export const phonemeTalkers = (id: string) => {
  const n = mastery[id]?.trials ?? 0;
  return VOICES.slice(0, n >= 30 ? 4 : n >= 18 ? 3 : n >= 8 ? 2 : n > 0 ? 1 : 0);
};

/** who it got mixed up with, first attempts only (counts over 8 weeks) */
export const CONFUSIONS: Record<string, { with: string; n: number }[]> = {
  s: [{ with: 'j', n: 11 }, { with: 'ch', n: 6 }],
  j: [{ with: 's', n: 9 }, { with: 'ch', n: 7 }],
  ch: [{ with: 'j', n: 3 }],
  eo: [{ with: 'o', n: 8 }],
  o: [{ with: 'eo', n: 4 }, { with: 'u', n: 2 }],
  eu: [{ with: 'u', n: 6 }],
  u: [{ with: 'eu', n: 2 }],
  p: [{ with: 'b', n: 7 }],
  b: [{ with: 'p', n: 4 }, { with: 'd', n: 3 }],
  g: [{ with: 'd', n: 5 }],
  d: [{ with: 'g', n: 4 }, { with: 'b', n: 2 }],
  r: [{ with: 'n', n: 4 }],
  ng: [{ with: 'n', n: 3 }],
  n: [{ with: 'm', n: 2 }],
  i: [{ with: 'eu', n: 2 }],
  k: [{ with: 'g', n: 2 }],
};
export const TOP_CONFUSIONS = Object.entries(CONFUSIONS)
  .flatMap(([a, xs]) => xs.map((x) => ({ a, b: x.with, n: x.n })))
  .filter((x, _, all) => !(all.find((y) => y.a === x.b && y.b === x.a && (y.n > x.n || (y.n === x.n && y.a < x.a)))))
  .sort((p, q) => q.n - p.n);

/** the contrast unit to open from a phoneme: in-progress first */
export function practiceFor(phonemeId: string): ContrastUnit | undefined {
  const xs = CONTRASTS.filter((x) => x.phonemes.includes(phonemeId));
  // the unit that pairs it with what it is most often confused with, then the weakest one in progress
  const partners = (CONFUSIONS[phonemeId] ?? []).map((c) => c.with);
  const score = (x: ContrastUnit) => {
    const hit = partners.findIndex((q) => x.phonemes.includes(q));
    return (hit < 0 ? 0 : 4 - hit) + (1 - STATS[x.id].ewma);
  };
  const live = xs.filter((x) => STATS[x.id].state === 'practicing').sort((a, b) => score(b) - score(a));
  return live[0] ?? xs.find((x) => STATS[x.id].state === 'new') ?? xs[0];
}

/* ── 6. transfer (§5, §9): trained voices/items vs unseen ─────── */
export type TransferWeek = { w: number; trainN: number; trainOk: number; tN: number; tOk: number };
export const TRANSFER: TransferWeek[] = WEEK_LIST.map((wk) => {
  const ss = SESSIONS.filter((s) => Math.floor(s.idx / 7) === wk.w);
  return {
    w: wk.w,
    trainN: ss.reduce((a, s) => a + s.items, 0),
    trainOk: ss.reduce((a, s) => a + s.firstCorrect, 0),
    tN: ss.reduce((a, s) => a + (s.transfer?.n ?? 0), 0),
    tOk: ss.reduce((a, s) => a + (s.transfer?.correct ?? 0), 0),
  };
});
/** Wilson 95% interval — small n gets an honest wide range */
export function wilson(k: number, n: number): [number, number] {
  if (!n) return [0, 1];
  const z = 1.96;
  const p = k / n;
  const den = 1 + (z * z) / n;
  const mid = (p + (z * z) / (2 * n)) / den;
  const half = (z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n))) / den;
  return [Math.max(0, mid - half), Math.min(1, mid + half)];
}

/* ── 7. review queue (FSRS-like, §4.5) ───────────────────────── */
export type ReviewCard = {
  id: string; label: string; kind: '대조' | '낱말' | '표현' | '숫자'; band: Band | null;
  stability: number; reviews: { date: Date; again: boolean }[]; due: Date; retrievability: number;
};
/** FSRS power forgetting curve: R = (1 + 19/81 · t/S)^-0.5, so R = 0.9 when t = S. */
export const recall = (elapsed: number, s: number) => Math.pow(1 + (19 / 81) * (elapsed / s), -0.5);
export const DAILY_CAP = 20;

const CARD_SEED: [string, ReviewCard['kind'], Band | null][] = [
  ['사 / 자', '대조', 'high'], ['어 / 오', '대조', 'low'], ['자 / 차', '대조', 'high'], ['간 / 감 / 강', '대조', 'low'],
  ['손', '낱말', 'high'], ['성함이 어떻게 되세요?', '표현', null], ['바 / 다 / 가', '대조', 'mid'], ['삼천 원', '숫자', 'high'],
  ['애 / 에', '대조', 'mid'], ['처음 오셨어요?', '표현', null], ['사 / 차', '대조', 'high'], ['접수', '낱말', 'high'],
  ['바 / 빠 / 파', '대조', 'mid'], ['네? / 네.', '대조', 'low'], ['우 / 으', '대조', 'low'], ['신분증 보여 주세요.', '표현', null],
  ['마 / 사 / 다', '대조', 'high'], ['산', '낱말', 'high'], ['나 / 다', '대조', 'mid'], ['사천 원', '숫자', 'high'],
  ['쉬 / 스', '대조', 'high'], ['아 / 이', '대조', 'mid'], ['열이 나세요?', '표현', null], ['마 / 나', '대조', 'low'],
  ['선', '낱말', 'high'], ['가 / 가나', '대조', 'low'], ['수납은 1층에서 하세요.', '표현', null], ['방', '낱말', 'low'],
];
const DUE_OFFSET = [0, 0, -1, 0, -2, 0, 0, -1, 0, 0, -3, 0, 1, 1, 2, 3, 3, 4, 6, 7, 9, 11, 12, 15, 18, 22, 27, 34];
export const REVIEW: ReviewCard[] = CARD_SEED.map(([label, kind, band], i) => {
  const off = DUE_OFFSET[i];
  const due = addDays(TODAY, off);
  const s = Math.max(1, Math.round(off <= 0 ? 1 + ((i * 7) % 9) : off + 2 + ((i * 5) % 11)));
  // intervals grow by ~2.4× per successful review; build them backwards from the current stability
  const g = 2.2 + ((i * 3) % 4) * 0.2;
  const ivs: number[] = [];
  for (let iv = s; iv >= 1 && ivs.length < 6; iv /= g) ivs.unshift(Math.round(iv));
  const lapse = i % 4 === 0 && ivs.length >= 3;
  if (lapse) ivs.splice(ivs.length - 2, 0, 1); // "again" → back to one day, then regrow
  const reviews: { date: Date; again: boolean }[] = [];
  let at = due;
  for (let k = ivs.length - 1; k >= 0; k--) {
    at = addDays(at, -ivs[k]);
    reviews.unshift({ date: at, again: false });
  }
  if (lapse) reviews[reviews.length - 3].again = true;
  const kept = reviews.filter((r) => r.date.getTime() >= START.getTime());
  const last = kept[kept.length - 1]?.date ?? addDays(due, -s);
  return { id: `r${i}`, label, kind, band, stability: s, reviews: kept, due, retrievability: recall(daysBetween(last, TODAY), s) };
});
export const DUE_TODAY = REVIEW.filter((c) => c.due.getTime() <= TODAY.getTime());

/* ── 8. convenience aggregates ───────────────────────────────── */
export const TOTALS = {
  minutes: DAYS.reduce((a, d) => a + (d.min ?? 0), 0),
  days: DAYS.filter((d) => (d.min ?? 0) > 0).length,
  items: SESSIONS.reduce((a, s) => a + s.items, 0),
  firstCorrect: SESSIONS.reduce((a, s) => a + s.firstCorrect, 0),
};
export const sessionLabel = (s: Session) => {
  const x = CONTRASTS.find((c) => c.id === s.core);
  return x ? `${unitById(x.unit)?.title ?? ''} ${x.set.join('·')}` : '연습';
};
