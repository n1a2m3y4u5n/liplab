/**
 * Access band (0-4) and band start points. `estimateBand` mirrors `estimateBand` in apps/web/src/state/profile.ts
 * (test/bands.test.ts asserts both agree on every vector). Python: bands.py.
 */
export type Band = 0 | 1 | 2 | 3 | 4;

/** The slice of the web Profile that band estimation reads. */
export type BandProfile = {
  comm: string | null;
  selfRating: number | null;
  check: { detected: number | null; discrimination: number | null; words: number | null };
};

export function estimateBand(p: BandProfile): Band {
  const c = p.check;
  if ((p.comm === 'sign' || p.comm === 'text') && (c.detected === null || c.detected <= 2)) return 0;
  const prior = (p.selfRating ? Math.max(1, Math.min(4, p.selfRating - 1)) : 2) as Band;
  if (c.detected === null) return prior;
  let fromCheck: Band;
  if (c.detected <= 2) fromCheck = 0;
  else if ((c.discrimination ?? 0) < 0.6) fromCheck = 1;
  else if ((c.words ?? 0) < 0.5) fromCheck = 2;
  else if ((c.words ?? 0) < 0.8) fromCheck = 3;
  else fromCheck = 4;
  return Math.min(fromCheck, prior) as Band;
}

export type BandStart = {
  profile: 'A' | 'B' | 'C' | 'D';
  task: 'ax' | 'identify';
  stage: 'detect' | 'discriminate' | 'identify';
  optional: boolean;
  axLevel: number;
  choices: number;
  /** "locked" | "after_mastery" (unlocked once a quiet skill is mastered) | "on" */
  noise: 'locked' | 'after_mastery' | 'on';
  snrStartDb: number | null;
  theta: number;
  minutes: number;
};

export const BAND_START: Readonly<Record<Band, Readonly<BandStart>>> = {
  0: { profile: 'D', task: 'ax', stage: 'detect', optional: true, axLevel: 1, choices: 2, noise: 'locked', snrStartDb: null, theta: -2.0, minutes: 3 },
  1: { profile: 'C', task: 'ax', stage: 'discriminate', optional: false, axLevel: 1, choices: 2, noise: 'locked', snrStartDb: null, theta: -1.0, minutes: 5 },
  2: { profile: 'B', task: 'identify', stage: 'discriminate', optional: false, axLevel: 3, choices: 3, noise: 'after_mastery', snrStartDb: 15.0, theta: 0.0, minutes: 8 },
  3: { profile: 'A', task: 'identify', stage: 'identify', optional: false, axLevel: 4, choices: 4, noise: 'after_mastery', snrStartDb: 10.0, theta: 0.5, minutes: 10 },
  4: { profile: 'A', task: 'identify', stage: 'identify', optional: false, axLevel: 4, choices: 4, noise: 'on', snrStartDb: 10.0, theta: 0.5, minutes: 10 },
};
export const DEFAULT_BAND: Band = 2;

export function bandStart(band: number | null | undefined): BandStart {
  const b = (band === null || band === undefined ? DEFAULT_BAND : Math.max(0, Math.min(4, Math.trunc(band)))) as Band;
  return { ...BAND_START[b] };
}
