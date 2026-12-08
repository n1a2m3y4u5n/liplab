/**
 * DEV-ONLY sample data for the /design board (screens/DesignBoard.tsx). Never import this from a learner-facing
 * screen: nothing a learner sees may show an invented number, name or date. Every real screen reads the stores.
 */
import type { PhonemeMastery } from '../state/practice';

/** A typical sloping high-frequency loss (aided thresholds, dB HL), to draw the map's audibility line. */
export const SAMPLE_AUDIOGRAM = [
  { hz: 250, db: 25 },
  { hz: 500, db: 30 },
  { hz: 1000, db: 38 },
  { hz: 2000, db: 50 },
  { hz: 4000, db: 62 },
  { hz: 8000, db: 70 },
];

/** One of each map state, spread over the bands, so the board shows every dot style. */
export const SAMPLE_MASTERY: Record<string, PhonemeMastery> = {
  u: { state: 'familiar', acc: 0.94, trials: 48 },
  eu: { state: 'practicing', acc: 0.71, trials: 22 },
  m: { state: 'familiar', acc: 0.92, trials: 40 },
  n: { state: 'familiar', acc: 0.9, trials: 36 },
  ng: { state: 'practicing', acc: 0.78, trials: 18 },
  o: { state: 'familiar', acc: 0.88, trials: 44, shaky: true },
  eo: { state: 'practicing', acc: 0.69, trials: 30 },
  a: { state: 'familiar', acc: 0.97, trials: 52 },
  r: { state: 'practicing', acc: 0.74, trials: 20 },
  b: { state: 'practicing', acc: 0.8, trials: 26 },
  p: { state: 'practicing', acc: 0.66, trials: 24 },
  g: { state: 'practicing', acc: 0.7, trials: 18 },
  i: { state: 'familiar', acc: 0.9, trials: 38 },
  d: { state: 'practicing', acc: 0.72, trials: 16 },
  j: { state: 'practicing', acc: 0.61, trials: 28 },
  s: { state: 'practicing', acc: 0.58, trials: 30 },
};
