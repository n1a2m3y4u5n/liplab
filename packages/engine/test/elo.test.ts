import { describe, expect, it } from 'vitest';
import { B_K, THETA_K, b0, eloUpdate, guessRate, kFactor, predict, stepWeight, theta0 } from '../src/index.ts';
import { close, loadVectors } from './vectors.ts';

const v = loadVectors('elo');
const tol: number = v.tolerance;

describe('elo vectors', () => {
  it.each(v.predict as any[])('predict %#', (c) => close(predict(c.theta, c.b, c.c), c.expected, tol));
  it.each(v.kFactor as any[])('kFactor %#', (c) => close(kFactor(c.n, c.params === 'theta' ? THETA_K : B_K), c.expected, tol));
  it.each(v.guessRate as any[])('guessRate %#', (c) => close(guessRate(c.task, c.options), c.expected, tol));
  it.each(v.stepWeight as any[])('stepWeight %#', (c) => close(stepWeight(c.step), c.expected, tol));
  it.each(v.theta0 as any[])('theta0 %#', (c) => close(theta0(c.bandTheta, c.sameTaskThetas), c.expected, tol));
  it.each(v.b0 as any[])('b0 %#', (c) => close(b0(c.difficulty), c.expected, tol));
  it.each(v.sequences as any[])('sequence $name', (c) => {
    let { theta, n, b, m } = c.start;
    expect(c.events.length).toBe(c.expected.length);
    c.events.forEach((e: any, i: number) => {
      const u = eloUpdate(theta, n, b, m, e.r, e.w, c.c, c.updateB);
      const x = c.expected[i];
      close(u.p, x.p, tol, `p[${i}]`);
      close(u.theta, x.theta, tol, `theta[${i}]`);
      close(u.b, x.b, tol, `b[${i}]`);
      expect(u.n, `n[${i}]`).toBe(x.n);
      expect(u.m, `m[${i}]`).toBe(x.m);
      ({ theta, n, b, m } = u);
    });
  });
});
