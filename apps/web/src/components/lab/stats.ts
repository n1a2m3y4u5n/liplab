export const CHANCE = 1 / 3;
export const MIN_N = 8;

export type Acc = { k: number; n: number; p: number; lo: number; hi: number };

export function wilson(k: number, n: number, z = 1.96): Acc {
  if (!n) return { k, n, p: NaN, lo: 0, hi: 1 };
  const p = k / n;
  const d = 1 + (z * z) / n;
  const c = (p + (z * z) / (2 * n)) / d;
  const h = (z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n))) / d;
  return { k, n, p, lo: Math.max(0, c - h), hi: Math.min(1, c + h) };
}

export type Verdict = 'human' | 'synth' | 'lack';

export function verdictOf(a: Acc, b: Acc): Verdict {
  if (a.n < MIN_N || b.n < MIN_N) return 'lack';
  const gap = a.p < b.p - 0.1;
  const chanceA = a.lo <= CHANCE && a.hi >= CHANCE;
  const chanceB = b.lo <= CHANCE && b.hi >= CHANCE;
  return gap || (chanceA && !chanceB) ? 'human' : 'synth';
}

export const VERDICT_LABEL: Record<Verdict, string> = { human: '사람 녹음 필요', synth: '합성 가능', lack: '자료 부족' };

/** 시드 고정 난수 (mulberry32). */
export function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hashSeed(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

/** 시드 셔플 뒤, 같은 글자가 연달아 나오지 않게 고쳐요. */
export function shuffleNoRepeat<T extends { syllable: string }>(items: T[], seed: number): T[] {
  const rand = rng(seed);
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  const bad = (i: number) => i > 0 && a[i].syllable === a[i - 1].syllable;
  const okAt = (i: number) => !(i > 0 && a[i].syllable === a[i - 1].syllable) && !(i < a.length - 1 && a[i].syllable === a[i + 1].syllable);
  for (let i = 1; i < a.length; i++) {
    if (!bad(i)) continue;
    for (let d = 1; d < a.length; d++) {
      const j = (i + d) % a.length;
      [a[i], a[j]] = [a[j], a[i]];
      if (okAt(i) && okAt(j)) break;
      [a[i], a[j]] = [a[j], a[i]];
    }
  }
  return a;
}
