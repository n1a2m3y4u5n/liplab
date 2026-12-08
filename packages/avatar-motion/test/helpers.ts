import { evaluate, type Params, type Track } from '../src/index.ts';

/** Evaluate `fn` on a fine grid over [t0, t1]. */
export function scan(track: Track, t0: number, t1: number, step: number, fn: (p: Params, t: number) => void): void {
  const out = {} as Params;
  for (let t = t0; t <= t1 + 1e-9; t += step) fn(evaluate(track, t, out), t);
}

export function at(track: Track, t: number): Params {
  return evaluate(track, t);
}

export function seg(track: Track, pred: (s: Track['segments'][number]) => boolean, nth = 0) {
  const s = track.segments.filter(pred)[nth];
  if (!s) throw new Error(`segment not found in ${track.text}: ${track.segments.map((x) => x.sym).join(' ')}`);
  return s;
}

export function maxOver(track: Track, t0: number, t1: number, key: keyof Params): number {
  let m = -Infinity;
  scan(track, t0, t1, 0.002, (p) => {
    m = Math.max(m, p[key]);
  });
  return m;
}

export function minOver(track: Track, t0: number, t1: number, key: keyof Params): number {
  let m = Infinity;
  scan(track, t0, t1, 0.002, (p) => {
    m = Math.min(m, p[key]);
  });
  return m;
}

export const SAMPLE_TEXTS = ['바다', '파도', '빨', '밥', '엄마', '감사합니다', '사랑해요', '우유', '유유', '아빠', '바보', '입', '밤', '팔 발 빨', '오 우', '꽃밭에 앉아', '안녕하세요, 반가워요.', '괜찮아요?'];
