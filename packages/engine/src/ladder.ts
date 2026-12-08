/**
 * Hint-ladder state machine (05-architecture 5.3). Python: ladder.py.
 * SOUND -> (miss) SOUND_TEXT -> SOUND_LIPS -> SLOW_LIPS -> REVEAL -> RETEST -> DONE
 */
export type Step = 'SOUND' | 'SOUND_TEXT' | 'SOUND_LIPS' | 'SLOW_LIPS' | 'REVEAL' | 'RETEST' | 'DONE';
export const ESCALATION: readonly Step[] = ['SOUND', 'SOUND_TEXT', 'SOUND_LIPS', 'SLOW_LIPS', 'REVEAL'];
const LIPS_STEPS: ReadonlySet<Step> = new Set<Step>(['SOUND_LIPS', 'SLOW_LIPS']);
/** Retest after 2 other items (spec: 2-4 later). */
export const RETEST_GAP = 2;

export type HintPolicy = { lips: boolean; revealOnly: boolean };
export type ItemState = { step: Step; replays: number; credit: number | null; hinted: boolean; usedLips: boolean };
export type LadderEvent = { t: 'ANSWER' | 'ASK_HINT' | 'REPLAY'; correct?: boolean };

export const initialItemState = (): ItemState => ({ step: 'SOUND', replays: 0, credit: null, hinted: false, usedLips: false });

export function nextState(s: ItemState, e: LadderEvent, pol: HintPolicy, sameViseme = false): ItemState {
  if (e.t === 'REPLAY') return { ...s, replays: s.replays + 1 };
  const miss = e.t === 'ASK_HINT' || !e.correct;
  switch (s.step) {
    case 'SOUND':
      return miss ? escalate(s, pol, sameViseme) : done(s, 1.0);
    case 'SOUND_TEXT':
    case 'SOUND_LIPS':
    case 'SLOW_LIPS':
      return miss ? escalate(s, pol, sameViseme) : toRetest(s);
    case 'REVEAL':
      return toRetest(s); // after the A/B comparison the learner confirms
    case 'RETEST':
      return done(s, miss ? 0.0 : 0.5);
    default:
      return s; // DONE
  }
}

export function escalate(s: ItemState, pol: HintPolicy, sameViseme = false): ItemState {
  let nxt: Step = 'REVEAL';
  if (!pol.revealOnly) {
    for (const cand of ESCALATION.slice(ESCALATION.indexOf(s.step) + 1)) {
      if (LIPS_STEPS.has(cand) && (!pol.lips || sameViseme)) continue;
      nxt = cand;
      break;
    }
  }
  return { ...s, step: nxt, hinted: true, usedLips: s.usedLips || LIPS_STEPS.has(nxt) };
}

export const toRetest = (s: ItemState): ItemState => ({ ...s, step: 'RETEST' });
export const done = (s: ItemState, credit: number): ItemState => ({ ...s, step: 'DONE', credit });

export type HintMode = 'auto' | 'button' | 'reveal_only';

/** Fade hints (5.3): EWMA < 60 auto-advance on a miss, 60-85 a "help" button, mastered -> REVEAL only. */
export function hintMode(ewmaEstimate: number | null, mastered: boolean): HintMode {
  if (mastered) return 'reveal_only';
  if (ewmaEstimate === null || ewmaEstimate < 60) return 'auto';
  return 'button';
}

export type PolicyResult = { policy: HintPolicy; mode: HintMode; autoOpenText: boolean; lips: boolean };

/** Bands 0-3 get lip hints (band 4 relies on text); bands 0-1 open SOUND_TEXT automatically. */
export function policyFor(band: number, lipsSetting: boolean | null | undefined, ewmaEstimate: number | null, mastered: boolean): PolicyResult {
  const lips = band <= 3 && lipsSetting !== false;
  const mode = hintMode(ewmaEstimate, mastered);
  return { policy: { lips, revealOnly: mode === 'reveal_only' }, mode, autoOpenText: band <= 1, lips };
}
