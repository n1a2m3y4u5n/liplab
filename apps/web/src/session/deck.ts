import { hasClip, voicesFor, type ClipVoice as Voice } from '../audio/clips';
import { coreChooser, LEARNER_DEFAULT, type CoreTune, type ItemPrior } from '../listen/learner';
import type { SessionLog } from '../state/practice';
import { LADDER, type Plan, type PlanItem, type Segment } from './plan';

/** Deck building lives apart from the plan so the clip index only loads with the session screen. */
export { clipUrl, voicesFor } from '../audio/clips';

/** mulberry32 — the same day and history give the same deck, so a reload doesn't reshuffle mid-practice. */
function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * `model`: choose the core items with the learner model (listen/learner) instead of at random (default
 * `LEARNER_DEFAULT.core`); `prior`: the model's per-item hook; `tune`: the simulator's ablations only.
 */
export type DeckOpts = { model?: boolean; prior?: ItemPrior; tune?: Partial<CoreTune> };

/**
 * What the history implies for the day (step, due review pairs, noise) already lives in `plan`. With the learner model
 * on, the history also decides which of the step's items the core plays (near the target band, no long hard runs).
 */
export function buildDeck(plan: Plan, history: SessionLog[], seed: number, o: DeckOpts = {}): PlanItem[] {
  const r = rng(seed);
  const pick = <T,>(xs: readonly T[]) => xs[Math.floor(r() * xs.length)]!;
  const step = plan.step;
  const model = (o.model ?? LEARNER_DEFAULT.core) ? coreChooser({ sets: step.sets, ladder: LADDER, history, familiar: plan.familiar, snr: plan.noise?.start, prior: o.prior, tune: o.tune }) : null;
  // warm-up and close use the easiest material: the previous step, or this step's two-option sets
  const easySets = plan.stepIndex > 0 ? LADDER[plan.stepIndex - 1]!.sets : step.sets.filter((s) => s.length === 2);
  const easy = easySets.length ? easySets : step.sets;
  // due FSRS pairs (plan.reviewPairs), most urgent first; only pairs both of whose syllables were recorded
  const reviewSets = plan.reviewPairs.filter(([a, b]) => hasClip(a) && hasClip(b)).slice(0, 4).map((p) => [...p]);
  const voiceUse = new Map<Voice, number>();

  const out: PlanItem[] = [];
  let last = '';
  const push = (seg: Segment, sets: string[][], contrast: string) => {
    const chosen = seg === 'core' && model ? model.next(last, r) : null;
    const set = chosen?.set ?? pick(sets);
    let answer = chosen?.answer ?? pick(set);
    if (answer === last && set.length > 1) answer = set[(set.indexOf(answer) + 1) % set.length]!;
    last = answer;
    // rotate talkers so mastery sees at least two voices; only voices that recorded this syllable
    const vs = voicesFor(answer);
    const voice = [...vs].sort((a, b) => (voiceUse.get(a) ?? 0) - (voiceUse.get(b) ?? 0))[0] ?? 'f1';
    voiceUse.set(voice, (voiceUse.get(voice) ?? 0) + 1);
    const options = [...set].sort(() => r() - 0.5);
    out.push({ key: `t${out.length}`, answer, options, voice, seg, contrast, noisy: !!plan.noise && (seg === 'core' || seg === 'review'), ...(chosen?.p !== undefined ? { p: chosen.p } : {}) });
  };

  for (let i = 0; i < plan.counts.warm; i++) push('warm', easy, step.focus);
  // review items are spread through the core so the mix stays varied
  const core: Segment[] = [...Array(plan.counts.core).fill('core'), ...Array(plan.counts.review).fill('review')];
  for (let i = core.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [core[i], core[j]] = [core[j]!, core[i]!];
  }
  for (const seg of core) {
    if (seg === 'review' && reviewSets.length) push('review', reviewSets, step.focus);
    else push('core', step.sets, step.focus);
  }
  for (let i = 0; i < plan.counts.close; i++) push('close', easy, step.focus);
  return out;
}

/** Stable per-day seed that changes after each finished session. */
export const deckSeed = (now: number, sessions: SessionLog[]) => {
  const d = new Date(now);
  return d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate() + sessions.length * 7919;
};
