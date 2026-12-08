/**
 * Fatigue signal and effort-based plan changes (05-architecture 5.5). Python: fatigue.py.
 * F = 2*drop + slow + replay + long;  F >= 3 -> suggest stopping (a suggestion, never forced).
 */
export const WINDOW = 6;
export const DROP = -0.2;
export const SLOW = 1.5;
export const STOP_AT = 3;

export type FatigueAttempt = { r: number; p: number; rtMs: number | null; replays: number };
export type Fatigue = { score: number; drop: boolean; slow: boolean; replay: boolean; long: boolean; suggestStop: boolean };

const sum = (xs: readonly number[]) => xs.reduce((s, x) => s + x, 0);
function median(xs: readonly number[]): number {
  const s = [...xs].sort((a, b) => a - b);
  const mid = s.length >> 1;
  return s.length % 2 ? s[mid]! : (s[mid - 1]! + s[mid]!) / 2;
}

export function fatigue(attempts: readonly FatigueAttempt[], elapsedS: number, plannedS: number): Fatigue {
  let drop = false;
  let slow = false;
  let replay = false;
  if (attempts.length >= 2 * WINDOW) {
    const first = attempts.slice(0, WINDOW);
    const last = attempts.slice(-WINDOW);
    drop = sum(last.map((a) => a.r - a.p)) / WINDOW < DROP;
    const rtFirst = first.flatMap((a) => (a.rtMs === null ? [] : [a.rtMs]));
    const rtLast = last.flatMap((a) => (a.rtMs === null ? [] : [a.rtMs]));
    if (rtFirst.length && rtLast.length) slow = median(rtLast) > SLOW * median(rtFirst);
    const repFirst = sum(first.map((a) => a.replays)) / WINDOW;
    const repLast = sum(last.map((a) => a.replays)) / WINDOW;
    replay = repLast >= 2 * Math.max(0.5, repFirst);
  }
  const long = elapsedS > plannedS;
  const score = 2 * Number(drop) + Number(slow) + Number(replay) + Number(long);
  return { score, drop, slow, replay, long, suggestStop: score >= STOP_AT };
}

export type SessionHistory = { effort: number | null; accuracy: number | null };
export type SessionAdjust = { targetP: number; lengthFactor: number; snrOffsetDb: number };

/**
 * history: effort (1-5 or null) and first-try accuracy (0-1 or null) of finished sessions, oldest first.
 * Two sessions in a row with effort >= 4 -> target P 0.85, length -30 %, staircase 2 dB easier.
 * Effort <= 2 with accuracy >= 85 % -> target P 0.75 is allowed.
 */
export function nextSessionAdjust(history: readonly SessionHistory[]): SessionAdjust {
  const lastTwo = history.slice(-2);
  if (lastTwo.length === 2 && lastTwo.every((h) => h.effort !== null && h.effort >= 4)) {
    return { targetP: 0.85, lengthFactor: 0.7, snrOffsetDb: 2.0 };
  }
  const last = history[history.length - 1];
  if (last && last.effort !== null && last.effort <= 2 && last.accuracy !== null && last.accuracy >= 0.85) {
    return { targetP: 0.75, lengthFactor: 1.0, snrOffsetDb: 0.0 };
  }
  return { targetP: 0.8, lengthFactor: 1.0, snrOffsetDb: 0.0 };
}
