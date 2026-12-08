import type { SessionLog } from '../state/practice';

/**
 * L6 소음: how loud the babble is, set item by item. A plain 2-down-1-up staircase (Levitt 1971; it settles where about
 * 7 in 10 sentences are caught): two first tries in a row with every keyword → the babble 1 step louder; one miss → 1
 * step quieter. 3 dB steps until the first turn, then 2 dB. Never louder than the speech (0 dB), never quieter than
 * +15 dB. The first session starts at +10 dB; later ones start 3 dB easier than where the last one ended.
 *
 * SNR is "speech minus babble" in dB: +10 = the voice is 10 dB louder than the crowd, 0 = the same loudness. It says how
 * hard this practice was, not how anyone hears.
 */
export const SNR = { start: 10, floor: 0, ceil: 15, big: 3, small: 2, down: 2, ease: 3 } as const;

export type SnrTrack = {
  level: number;
  /** first tries in a row with every keyword */
  streak: number;
  /** last move: -1 harder (babble louder), +1 easier, 0 none yet */
  dir: -1 | 0 | 1;
  /** turns so far (step goes from big to small after the first) */
  turns: number;
};

export const startTrack = (level: number = SNR.start): SnrTrack => ({ level: clamp(level), streak: 0, dir: 0, turns: 0 });

function clamp(x: number) {
  return Math.max(SNR.floor, Math.min(SNR.ceil, Math.round(x * 10) / 10));
}

/** The level after one first try (`ok` = every keyword caught). Retests don't move it. */
export function nextSnr(s: SnrTrack, ok: boolean): SnrTrack {
  const step = s.turns > 0 ? SNR.small : SNR.big;
  if (ok) {
    const streak = s.streak + 1;
    if (streak < SNR.down) return { ...s, streak };
    const level = clamp(s.level - step);
    if (level === s.level) return { ...s, streak: 0 }; // at the floor: stay
    return { level, streak: 0, dir: -1, turns: s.turns + (s.dir === 1 ? 1 : 0) };
  }
  const level = clamp(s.level + step);
  if (level === s.level) return { ...s, streak: 0 };
  return { level, streak: 0, dir: 1, turns: s.turns + (s.dir === -1 ? 1 : 0) };
}

/** One showing's level and result, oldest first. */
export type SnrStep = { snr: number; ok: boolean; retest?: boolean };

/** Where a run of first tries leaves the staircase, starting from the first one's level. */
export function replay(steps: SnrStep[]): SnrTrack | null {
  const firsts = steps.filter((s) => !s.retest);
  if (!firsts.length) return null;
  return firsts.reduce((t, s) => nextSnr({ ...t, level: s.snr }, s.ok), startTrack(firsts[0]!.snr));
}

/** A session's showings: its trials regrouped per item and moment (a sentence logs one trial per keyword). */
export function stepsOf(log: Pick<SessionLog, 'trials'>): SnrStep[] {
  const out = new Map<string, SnrStep>();
  for (const t of log.trials) {
    if (t.snr === undefined) continue;
    const key = `${t.contrast.split('.')[0]}|${t.at}|${t.retest ? 1 : 0}`;
    const s = out.get(key) ?? { snr: t.snr, ok: true, retest: t.retest };
    s.ok &&= t.correct;
    out.set(key, s);
  }
  return [...out.values()];
}

/** Today's first level: +10 the first time, else 3 dB easier than where the last noise session ended. */
export function snrStart(sessions: SessionLog[], tag = 'l6:noise'): number {
  const last = sessions.filter((s) => s.unit === tag).sort((a, b) => b.startedAt - a.startedAt)[0];
  const end = last ? replay(stepsOf(last)) : null;
  return end ? clamp(end.level + SNR.ease) : SNR.start;
}

/** '+6 dB' (a level is never below 0 here). */
export const fmtSnr = (db: number) => `${db > 0 ? '+' : ''}${Number.isInteger(db) ? db : db.toFixed(1)} dB`;
/** What a level means, in words. */
export function snrWords(db: number): string {
  if (db <= 0) return '말소리와 떠드는 소리가 같은 크기예요';
  return `말소리가 떠드는 소리보다 ${Number.isInteger(db) ? db : db.toFixed(1)} dB 커요`;
}
