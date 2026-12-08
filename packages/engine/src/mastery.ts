/**
 * Mastery (05-architecture 5.4): bias-corrected EWMA plus talker and retest conditions. Python: mastery.py.
 * E <- E + a(100 r - E);  estimate = E / (1 - (1 - a)^n);  a = 0.08, threshold 85, at least 8 items.
 */
export const ALPHA = 0.08;
export const THRESHOLD = 85.0;
export const MIN_N = 8;
export const MIN_TALKERS = 2;
export const RETEST_WINDOW = 5;
export const RETEST_NEED = 4;
/** Next stage is recommended (never locked) when 70 % of current-stage skills are mastered. */
export const STAGE_UNLOCK = 0.7;

const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));

export function ewmaUpdate(raw: number, n: number, success: number, alpha = ALPHA): { raw: number; n: number } {
  const s = clamp(success, 0, 1);
  return { raw: raw + alpha * (100 * s - raw), n: n + 1 };
}

export function ewmaEstimate(raw: number, n: number, alpha = ALPHA): number | null {
  if (n <= 0) return null;
  return clamp(raw / (1 - (1 - alpha) ** n), 0, 100);
}

/** Verbatim port of the old backend's `_ewma_mastery` (stores the corrected estimate, not the raw E). */
export function oldAppUpdate(prevEstimate: number | null, prevAttempts: number, success: number, alpha = ALPHA): number {
  const n = Math.max(0, Math.trunc(prevAttempts || 0));
  const s = clamp(success, -1, 1);
  let raw = (prevEstimate || 0) * (1 - (1 - alpha) ** n);
  raw += alpha * (100 * s - raw);
  return clamp(raw / (1 - (1 - alpha) ** (n + 1)), 0, 100);
}

export function isMastered(raw: number, n: number, talkers: readonly string[], retests: readonly (number | boolean)[], hinted: boolean): boolean {
  const est = ewmaEstimate(raw, n);
  if (est === null || est < THRESHOLD || n < MIN_N) return false;
  if (new Set(talkers).size < MIN_TALKERS) return false;
  if (hinted && retests.slice(-RETEST_WINDOW).filter(Boolean).length < RETEST_NEED) return false;
  return true;
}

/**
 * Hysteresis (critique r2 P1-4): checked at the end of each session that touched the sound. Once familiar, a sound
 * stays familiar through one session below the rule (`shaky`, shown as '다시 다지는 중') and drops back to practising
 * only after `DROP_AFTER` such sessions in a row. Meeting the rule again clears it. One shaky day never erases weeks.
 */
export const DROP_AFTER = 2;
export type Hold = { familiar: boolean; shaky: number };
export const HOLD_START: Hold = { familiar: false, shaky: 0 };

export function holdStep(h: Hold, masteredNow: boolean, dropAfter = DROP_AFTER): Hold {
  if (masteredNow) return { familiar: true, shaky: 0 };
  if (!h.familiar) return h;
  const shaky = h.shaky + 1;
  return shaky >= dropAfter ? { familiar: false, shaky: 0 } : { familiar: true, shaky };
}
