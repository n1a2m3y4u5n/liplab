/**
 * Review: FSRS grade from the outcome (05-architecture 5.7) and an FSRS-6 scheduler that reproduces py-fsrs
 * (`fsrs.Scheduler`, default parameters, desired retention 0.9, max interval 60 d, fuzzing off, learning steps
 * 1 m / 10 m, relearning 10 m). Python: review.py (grade) + modules/review/service.py (SCHEDULER).
 *
 * Times are epoch milliseconds (UTC). The scheduler never reads the clock; the caller passes `now`.
 */
import { pyRound } from './pyround.ts';

export const AGAIN = 1;
export const HARD = 2;
export const GOOD = 3;
export const EASY = 4;
export type Rating = 1 | 2 | 3 | 4;

export function grade(correct: boolean, replays: number, rtMs: number | null, medianRtMs: number | null): Rating {
  if (!correct) return AGAIN;
  if (replays >= 2) return HARD;
  if (rtMs !== null && medianRtMs && rtMs > 2 * medianRtMs) return HARD;
  return GOOD;
}

// ---- FSRS-6 ------------------------------------------------------------------------------------------------------
export const State = { Learning: 1, Review: 2, Relearning: 3 } as const;
export type CardState = (typeof State)[keyof typeof State];

export type Card = {
  state: CardState;
  /** learning / relearning step; null in the Review state */
  step: number | null;
  stability: number | null;
  difficulty: number | null;
  /** epoch ms */
  due: number;
  /** epoch ms */
  lastReview: number | null;
};

export const FSRS_DEFAULT_DECAY = 0.1542;
export const DEFAULT_PARAMETERS: readonly number[] = [
  0.212, 1.2931, 2.3065, 8.2956, 6.4133, 0.8334, 3.0194, 0.001, 1.8722, 0.1666, 0.796, 1.4835, 0.0614, 0.2629, 1.6483,
  0.6014, 1.8729, 0.5425, 0.0912, 0.0658, FSRS_DEFAULT_DECAY,
];

const MINUTE = 60_000;
const DAY = 86_400_000;
const STABILITY_MIN = 0.001;
const MIN_DIFFICULTY = 1.0;
const MAX_DIFFICULTY = 10.0;

export type SchedulerConfig = {
  parameters: readonly number[];
  desiredRetention: number;
  learningStepsMs: readonly number[];
  relearningStepsMs: readonly number[];
  maximumIntervalDays: number;
};

/** The app's scheduler (same as `SCHEDULER` in apps/api modules/review/service.py). */
export const DEFAULT_SCHEDULER: SchedulerConfig = {
  parameters: DEFAULT_PARAMETERS,
  desiredRetention: 0.9,
  learningStepsMs: [1 * MINUTE, 10 * MINUTE],
  relearningStepsMs: [10 * MINUTE],
  maximumIntervalDays: 60,
};

export function newCard(now: number): Card {
  return { state: State.Learning, step: 0, stability: null, difficulty: null, due: now, lastReview: null };
}

const clampD = (d: number) => Math.min(Math.max(d, MIN_DIFFICULTY), MAX_DIFFICULTY);
const clampS = (s: number) => Math.max(s, STABILITY_MIN);
const decayOf = (cfg: SchedulerConfig) => -cfg.parameters[20]!;
const factorOf = (cfg: SchedulerConfig) => 0.9 ** (1 / decayOf(cfg)) - 1;

/** Probability of recall at `now` (elapsed whole days, like py-fsrs). */
export function retrievability(card: Card, now: number, cfg: SchedulerConfig = DEFAULT_SCHEDULER): number {
  if (card.lastReview === null || card.stability === null) return 0;
  const elapsedDays = Math.max(0, Math.floor((now - card.lastReview) / DAY));
  return (1 + (factorOf(cfg) * elapsedDays) / card.stability) ** decayOf(cfg);
}

function initialStability(w: readonly number[], rating: Rating): number {
  return clampS(w[rating - 1]!);
}

function initialDifficulty(w: readonly number[], rating: Rating, clamp: boolean): number {
  const d = w[4]! - Math.E ** (w[5]! * (rating - 1)) + 1;
  return clamp ? clampD(d) : d;
}

/** Whole days to the next review: py-fsrs rounds half to even, then clamps to [1, maximum]. */
export function nextInterval(stability: number, cfg: SchedulerConfig = DEFAULT_SCHEDULER): number {
  const raw = (stability / factorOf(cfg)) * (cfg.desiredRetention ** (1 / decayOf(cfg)) - 1);
  return Math.min(Math.max(pyRound(raw, 0), 1), cfg.maximumIntervalDays);
}

function shortTermStability(w: readonly number[], stability: number, rating: Rating): number {
  let inc = Math.E ** (w[17]! * (rating - 3 + w[18]!)) * stability ** -w[19]!;
  if (rating !== AGAIN) inc = Math.max(inc, 1.0);
  return clampS(stability * inc);
}

function nextDifficulty(w: readonly number[], difficulty: number, rating: Rating): number {
  const arg1 = initialDifficulty(w, EASY, false);
  const delta = -(w[6]! * (rating - 3));
  const arg2 = difficulty + ((10.0 - difficulty) * delta) / 9.0;
  return clampD(w[7]! * arg1 + (1 - w[7]!) * arg2);
}

function nextStability(w: readonly number[], d: number, s: number, r: number, rating: Rating): number {
  let next: number;
  if (rating === AGAIN) {
    const longTerm = w[11]! * d ** -w[12]! * ((s + 1) ** w[13]! - 1) * Math.E ** ((1 - r) * w[14]!);
    const shortTerm = s / Math.E ** (w[17]! * w[18]!);
    next = Math.min(longTerm, shortTerm);
  } else {
    const hardPenalty = rating === HARD ? w[15]! : 1;
    const easyBonus = rating === EASY ? w[16]! : 1;
    next = s * (1 + Math.E ** w[8]! * (11 - d) * s ** -w[9]! * (Math.E ** ((1 - r) * w[10]!) - 1) * hardPenalty * easyBonus);
  }
  return clampS(next);
}

/** Learning-step delay for Hard: stays on the step; step 0 uses 1.5x (one step) or the mean of the first two. */
function hardDelay(steps: readonly number[], step: number): number {
  if (step === 0 && steps.length === 1) return steps[0]! * 1.5;
  if (step === 0 && steps.length >= 2) return (steps[0]! + steps[1]!) / 2.0;
  return steps[step]!;
}

/**
 * Review a card once. Returns a new card (the input is not mutated). Port of `Scheduler.review_card` without
 * fuzzing. `rating`: 1 Again, 2 Hard, 3 Good, 4 Easy (the app only produces 1-3).
 */
export function reviewCard(card: Card, rating: Rating, now: number, cfg: SchedulerConfig = DEFAULT_SCHEDULER): Card {
  const w = cfg.parameters;
  const c: Card = { ...card };
  const daysSince = c.lastReview === null ? null : Math.floor((now - c.lastReview) / DAY);
  const same_day = daysSince !== null && daysSince < 1;
  const recall = () => retrievability(c, now, cfg);
  const days = (s: number) => nextInterval(s, cfg) * DAY;
  let interval: number;

  const stepped = (steps: readonly number[]): number => {
    // shared by Learning (learning steps) and Relearning (relearning steps)
    if (steps.length === 0 || (c.step! >= steps.length && rating !== AGAIN)) {
      c.state = State.Review;
      c.step = null;
      return days(c.stability!);
    }
    switch (rating) {
      case AGAIN:
        c.step = 0;
        return steps[0]!;
      case HARD:
        return hardDelay(steps, c.step!);
      case GOOD:
        if (c.step! + 1 === steps.length) {
          c.state = State.Review;
          c.step = null;
          return days(c.stability!);
        }
        c.step = c.step! + 1;
        return steps[c.step]!;
      default:
        c.state = State.Review;
        c.step = null;
        return days(c.stability!);
    }
  };

  switch (card.state) {
    case State.Learning:
      if (c.stability === null || c.difficulty === null) {
        c.stability = initialStability(w, rating);
        c.difficulty = initialDifficulty(w, rating, true);
      } else if (same_day) {
        c.stability = shortTermStability(w, c.stability, rating);
        c.difficulty = nextDifficulty(w, c.difficulty, rating);
      } else {
        c.stability = nextStability(w, c.difficulty, c.stability, recall(), rating);
        c.difficulty = nextDifficulty(w, c.difficulty, rating);
      }
      interval = stepped(cfg.learningStepsMs);
      break;
    case State.Review:
      c.stability = same_day ? shortTermStability(w, c.stability!, rating) : nextStability(w, c.difficulty!, c.stability!, recall(), rating);
      c.difficulty = nextDifficulty(w, c.difficulty!, rating);
      if (rating === AGAIN) {
        if (cfg.relearningStepsMs.length === 0) {
          interval = days(c.stability);
        } else {
          c.state = State.Relearning;
          c.step = 0;
          interval = cfg.relearningStepsMs[0]!;
        }
      } else {
        interval = days(c.stability);
      }
      break;
    case State.Relearning:
      if (same_day) {
        c.stability = shortTermStability(w, c.stability!, rating);
      } else {
        c.stability = nextStability(w, c.difficulty!, c.stability!, recall(), rating);
      }
      c.difficulty = nextDifficulty(w, c.difficulty!, rating);
      interval = stepped(cfg.relearningStepsMs);
      break;
    default:
      throw new Error(`Unknown card state: ${String(card.state)}`);
  }

  c.due = now + interval;
  c.lastReview = now;
  return c;
}
