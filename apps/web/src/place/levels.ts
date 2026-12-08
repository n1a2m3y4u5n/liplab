import { josa } from '../lib/josa';

/**
 * 자리 고르기: compare the background noise of two or three seats with the phone's microphone.
 *
 * What a phone can and cannot say. Its microphone is not calibrated, so an absolute level ("68 dB") would be off by
 * up to ±10 dB from phone to phone and is never shown. The same phone held the same way in two seats, with automatic
 * gain control off, gives a difference that is good to a few dB, and the difference is what decides a seat.
 *
 * Only the speech band (250–4000 Hz) counts: noise outside it (a fridge hum, a high whine) masks speech much less.
 * Levels are energy means (Leq) of short frames; L10 − L90 says whether the noise is steady (a fan) or jumpy
 * (voices, dishes), which is reported as a description, not a score.
 */

export const SPEECH_BAND: readonly [number, number] = [250, 4000];
export const TAKE_MS = 5000;

/** Power in [lo, hi] Hz, in dB of an arbitrary reference, from AnalyserNode.getFloatFrequencyData (dB per bin). */
export function bandDb(spec: Float32Array, sampleRate: number, [lo, hi]: readonly [number, number] = SPEECH_BAND): number {
  const binHz = sampleRate / (2 * spec.length);
  const a = Math.max(1, Math.ceil(lo / binHz));
  const b = Math.min(spec.length - 1, Math.floor(hi / binHz));
  let p = 0;
  for (let i = a; i <= b; i++) {
    const v = spec[i]!;
    if (Number.isFinite(v)) p += 10 ** (v / 10);
  }
  return 10 * Math.log10(p + 1e-20);
}

const pct = (sorted: number[], q: number) => sorted[Math.min(sorted.length - 1, Math.max(0, Math.round(q * (sorted.length - 1))))]!;

export type Take = { leq: number; l10: number; l90: number; n: number };

/** One seat's take from its frame levels: energy mean, and the levels exceeded 10% / 90% of the time. */
export function summarize(dbs: number[]): Take | null {
  const xs = dbs.filter(Number.isFinite);
  if (xs.length < 10) return null;
  const leq = 10 * Math.log10(xs.reduce((s, d) => s + 10 ** (d / 10), 0) / xs.length);
  const sorted = [...xs].sort((a, b) => a - b);
  return { leq, l10: pct(sorted, 0.9), l90: pct(sorted, 0.1), n: xs.length };
}

/** Steady (hum, fan, traffic) vs jumpy (voices, dishes, music with beats). */
export const isJumpy = (t: Take) => t.l10 - t.l90 >= 10;

/**
 * How much louder a seat is than the quietest one, in words a person can use. Loudness roughly doubles every 10 dB
 * (Stevens), so the difference is also given as how loud it sounds compared with the quiet seat.
 */
export function louder(diffDb: number): { db: number; sounds: number; words: string } {
  const d = Math.max(0, diffDb);
  const sounds = 2 ** (d / 10);
  const words = d < 3 ? '거의 같아요' : d < 6 ? '조금 더 시끄러워요' : d < 10 ? '확실히 더 시끄러워요' : '두 배 넘게 시끄럽게 들려요';
  return { db: Math.round(d), sounds, words };
}

export type Spot = { id: number; name: string; take: Take };

/** Seats ordered from the quietest, each with its difference from the quietest. */
export function rank(spots: Spot[]): (Spot & { diff: number })[] {
  if (!spots.length) return [];
  const min = Math.min(...spots.map((s) => s.take.leq));
  return [...spots].sort((a, b) => a.take.leq - b.take.leq).map((s) => ({ ...s, diff: s.take.leq - min }));
}

/** The headline for a comparison: which seat, by how much, and what that means for listening. */
export function verdict(spots: Spot[]): { head: string; sub: string } | null {
  const r = rank(spots);
  if (r.length < 2) return null;
  const best = r[0]!, next = r[1]!;
  const l = louder(next.diff);
  if (l.db < 3) {
    return { head: '자리끼리 소음이 거의 같아요.', sub: '소음보다 빛과 얼굴이 잘 보이는 자리를 기준으로 골라도 돼요.' };
  }
  const share = Math.round((1 / l.sounds) * 10) * 10;
  return {
    head: `${best.name}${josa(best.name, '이', '가')} 가장 조용해요.`,
    sub: `${next.name}보다 약 ${l.db}dB 낮아요. 귀에는 ${share}% 정도 크기로 들려요.`,
  };
}
