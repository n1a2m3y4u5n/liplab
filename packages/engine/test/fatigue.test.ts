import { describe, expect, it } from 'vitest';
import { fatigue, nextSessionAdjust } from '../src/index.ts';
import { close, loadVectors } from './vectors.ts';

const v = loadVectors('fatigue');

describe('fatigue vectors', () => {
  it.each(v.cases as any[])('fatigue $name', (c) => {
    expect(fatigue(c.attempts, c.elapsedS, c.plannedS)).toEqual(c.expected);
  });
  it.each(v.nextSessionAdjust as any[])('nextSessionAdjust %#', (c) => {
    const got: any = nextSessionAdjust(c.history);
    for (const k of Object.keys(c.expected)) close(got[k], c.expected[k], v.tolerance, k);
  });
});
