/**
 * S3 길이와 박자: the target rhythm of a phrase, the syllable beats found in a take, and how the two compare.
 *
 * 두 계단(언어재활사 3차 채점): 첫 계단 '천천히 고르게'는 음절마다 한 박, 낱말 사이 반 박 쉼. 이것만 목표로 두면
 * 청각장애 화자에게 흔한 '음절마다 끊고 모든 음절을 같은 길이로' 버릇을 굳힐 수 있어서, 둘째 계단 '자연 리듬'은
 * 낱말 끝 음절을 조금 길게(1.3박), 문장 끝 음절을 더 길게(1.6박) 두고 낱말 사이를 따로 쉬지 않는다(끝 늘이기).
 * 기계 생성 본보기의 실제 음절 길이는 이 문장들에 아직 없어서(배포 음원 목록이 비어 있다) 이 규칙으로 그린다.
 * A take is the microphone's level (dB) over time; each syllable's vowel is
 * a local energy peak ("nucleus"). Peaks closer than a short syllable, or without a real dip between them, are one
 * syllable. This is a reference display, not a judgement of speech: two quick syllables can merge, and the screen
 * says so instead of guessing.
 */

export const TEMPI = {
  slow: { sps: 2.5, label: '천천히 고르게' },
  normal: { sps: 3.5, label: '보통' },
  natural: { sps: 3.5, label: '자연 리듬' },
} as const;
export type Tempo = keyof typeof TEMPI;
/** 화면에서 고르는 두 계단(보통 빠르기 고른 박자는 시험과 예전 기록에만 남는다) */
export const STEPS: Tempo[] = ['slow', 'natural'];

/** t: 첫 음절부터 이 음절이 시작하는 때(ms), d: 이 음절의 길이(ms, 칸의 너비) */
export type Beat = { syl: string; word: number; t: number; d: number };
export type Frame = { t: number; db: number };

const HANGUL = /[가-힣]/;

/** Hangul syllables of `text` with their word index (spaces split words; punctuation is dropped). */
export function syllables(text: string): { syl: string; word: number }[] {
  const out: { syl: string; word: number }[] = [];
  text.trim().split(/\s+/).forEach((w, word) => {
    for (const ch of w) if (HANGUL.test(ch)) out.push({ syl: ch, word });
  });
  return out;
}

export const beatMs = (tempo: Tempo) => 1000 / TEMPI[tempo].sps;

/** 자연 리듬의 끝 늘이기: 낱말 끝 음절, 문장 끝 음절 */
export const WORD_END = 1.3;
export const PHRASE_END = 1.6;

/** One beat per syllable, plus `pause` beats before each new word. 'natural': word-final lengthening, no extra pause. */
export function targetBeats(text: string, tempo: Tempo, pause = 0.5): Beat[] {
  const b = beatMs(tempo);
  const all = syllables(text);
  let at = 0;
  if (tempo === 'natural') {
    return all.map((s, i) => {
      const last = i === all.length - 1;
      const d = b * (last ? PHRASE_END : all[i + 1]!.word !== s.word ? WORD_END : 1);
      const beat = { ...s, t: Math.round(at), d: Math.round(d) };
      at += d;
      return beat;
    });
  }
  return all.map((s, i) => {
    if (i > 0) at += b + (s.word !== all[i - 1]!.word ? pause * b : 0);
    return { ...s, t: Math.round(at), d: Math.round(b) };
  });
}

/** Moving average over `win` frames each side (frames are ~16 ms apart). */
export function smooth(frames: Frame[], win = 2): Frame[] {
  return frames.map((f, i) => {
    let s = 0, n = 0;
    for (let k = Math.max(0, i - win); k <= Math.min(frames.length - 1, i + win); k++) { s += frames[k]!.db; n++; }
    return { t: f.t, db: s / n };
  });
}

function percentile(xs: number[], p: number): number {
  if (!xs.length) return -100;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.max(0, Math.floor(p * (s.length - 1))))]!;
}

export type NucleiOpts = { minGapMs?: number; dipDb?: number; aboveFloorDb?: number };

/** Times (ms) of syllable nuclei: local level peaks that stand clear of the room and of each other. */
export function findNuclei(raw: Frame[], { minGapMs = 110, dipDb = 3, aboveFloorDb = 9 }: NucleiOpts = {}): number[] {
  const f = smooth(raw);
  if (f.length < 3) return [];
  const floor = percentile(f.map((x) => x.db), 0.2);
  const gate = Math.max(floor + aboveFloorDb, -55);
  const peaks: number[] = [];
  for (let i = 1; i < f.length - 1; i++) {
    const d = f[i]!.db;
    if (d >= gate && d >= f[i - 1]!.db && d > f[i + 1]!.db) peaks.push(i);
  }
  const kept: number[] = [];
  for (const i of peaks) {
    const j = kept[kept.length - 1];
    if (j === undefined) { kept.push(i); continue; }
    let valley = Infinity;
    for (let k = j; k <= i; k++) valley = Math.min(valley, f[k]!.db);
    const lower = Math.min(f[j]!.db, f[i]!.db);
    const separate = f[i]!.t - f[j]!.t >= minGapMs && lower - valley >= dipDb;
    if (separate) kept.push(i);
    else if (f[i]!.db > f[j]!.db) kept[kept.length - 1] = i; // same syllable: keep the stronger peak
  }
  return kept.map((i) => f[i]!.t);
}

export type Verdict =
  | { kind: 'none' }
  | { kind: 'count'; found: number; expected: number }
  | { kind: 'fast' | 'slow'; pace: number }
  | { kind: 'uneven'; at: number; late: boolean; pace: number }
  | { kind: 'even'; pace: number };

export type RhythmResult = {
  verdict: Verdict;
  /** found nuclei, shifted so the first lands on the first target beat */
  aligned: number[];
  /** per-syllable offset (ms, + = late) when every syllable was found; otherwise empty */
  offsets: number[];
  /** take span / target span: 1 = same speed, 1.2 = 20% slower */
  pace: number | null;
  /** add to a take time to put it on the target's clock (aligned = found + shift) */
  shift: number;
};

/** Compare a take with the target. Offsets are measured after scaling out the overall pace, so one slow take with an
 *  even beat reads as "slow", not as every syllable "late". `tolerance` is the share of a beat that still counts. */
export function compare(target: Beat[], found: number[], tempo: Tempo, tolerance = 0.45): RhythmResult {
  if (!found.length || !target.length) return { verdict: { kind: 'none' }, aligned: [], offsets: [], pace: null, shift: 0 };
  const t0 = target[0]!.t;
  const f0 = found[0]!;
  const shift = t0 - f0;
  const aligned = found.map((t) => t + shift);
  const tSpan = target[target.length - 1]!.t - t0;
  const fSpan = found[found.length - 1]! - f0;
  const pace = target.length > 1 && found.length > 1 && tSpan > 0 ? fSpan / tSpan : null;
  if (found.length !== target.length) {
    return { verdict: { kind: 'count', found: found.length, expected: target.length }, aligned, offsets: [], pace, shift };
  }
  const p = pace ?? 1;
  const offsets = found.map((t, i) => Math.round((t - f0) / p - (target[i]!.t - t0)));
  const pct = Math.round(p * 100) / 100;
  if (p > 1.25) return { verdict: { kind: 'slow', pace: pct }, aligned, offsets, pace, shift };
  if (p < 0.8) return { verdict: { kind: 'fast', pace: pct }, aligned, offsets, pace, shift };
  const b = beatMs(tempo);
  let worst = 0;
  offsets.forEach((o, i) => { if (Math.abs(o) > Math.abs(offsets[worst]!)) worst = i; });
  if (Math.abs(offsets[worst]!) > tolerance * b) return { verdict: { kind: 'uneven', at: worst, late: offsets[worst]! > 0, pace: pct }, aligned, offsets, pace, shift };
  return { verdict: { kind: 'even', pace: pct }, aligned, offsets, pace, shift };
}

/** Plain words for a verdict: timing only, as a reference, never a judgement (banned words: copy.test.ts). */
export function verdictText(v: Verdict, target: Beat[]): { head: string; sub: string } {
  switch (v.kind) {
    case 'none':
      return { head: '말소리를 찾지 못했어요.', sub: '입에서 한 뼘쯤 떨어져 평소 크기로 말해 주세요.' };
    case 'count':
      return v.found < v.expected
        ? { head: `${v.expected}음절 중 ${v.found}개를 찾았어요.`, sub: '빠르게 이어진 소리는 하나로 잡힐 수 있어요. 칸이 켜질 때 맞춰 말해 보세요.' }
        : { head: `${v.expected}음절보다 많이 잡혔어요.`, sub: '주변 소리나 숨소리가 섞였을 수 있어요. 조용한 곳에서 한 번 더 해 볼까요?' };
    case 'slow':
      return { head: '박자 모양은 비슷하지만 조금 느렸어요.', sub: '칸이 켜지는 빠르기에 맞춰 말해 보세요.' };
    case 'fast':
      return { head: '조금 빨랐어요.', sub: '칸이 켜질 때를 기다렸다가 말해 보세요.' };
    case 'uneven':
      return { head: `‘${target[v.at]?.syl ?? ''}’에서 박자가 ${v.late ? '늦어졌어요' : '빨라졌어요'}.`, sub: '그 음절 앞에서 칸을 한 번 더 보고 말해 보세요.' };
    case 'even':
      // 성공 문구는 '고르게'가 아니라 본보기와 견준 말로(언어재활사 3차 채점). 다음 할 일은 단추 이름이 말한다
      return { head: '본보기 박자와 비슷해요.', sub: '' };
  }
}
