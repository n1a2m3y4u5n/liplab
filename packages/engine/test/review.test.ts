import { describe, expect, it } from 'vitest';
import { DEFAULT_SCHEDULER, grade, newCard, reviewCard } from '../src/index.ts';
import { close, loadVectors } from './vectors.ts';

const v = loadVectors('review');
const tol: number = v.tolerance;

describe('review vectors', () => {
  it('scheduler config matches the header', () => {
    expect({
      desiredRetention: DEFAULT_SCHEDULER.desiredRetention,
      maximumIntervalDays: DEFAULT_SCHEDULER.maximumIntervalDays,
      fuzzing: false,
    }).toEqual(v.scheduler);
  });
  it.each(v.grade as any[])('grade %#', (c) => expect(grade(c.correct, c.replays, c.rtMs, c.medianRtMs)).toBe(c.expected));
  it.each(v.fsrsSequences as any[])('fsrs $name', (c) => {
    let card = newCard(Date.parse(c.events[0].at));
    c.events.forEach((e: any, i: number) => {
      const at = Date.parse(e.at);
      card = reviewCard(card, e.rating, at);
      const x = c.expected[i];
      const label = `event ${i}`;
      expect(card.state, label).toBe(x.state);
      expect(card.step, label).toBe(x.step);
      close(card.stability, x.stability, tol, `${label} stability`);
      close(card.difficulty, x.difficulty, tol, `${label} difficulty`);
      expect(card.due, `${label} due`).toBe(Date.parse(x.due));
      expect(card.lastReview).toBe(at);
    });
  });
  it('does not mutate its input', () => {
    const c0 = newCard(0);
    const snapshot = JSON.stringify(c0);
    reviewCard(c0, 3, 1000);
    expect(JSON.stringify(c0)).toBe(snapshot);
  });
});
