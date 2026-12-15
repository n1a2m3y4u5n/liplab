import { describe, expect, it } from 'vitest';
import { bandStart, estimateBand } from '../src/index.ts';
import { loadVectors } from './vectors.ts';

const v = loadVectors('bands');

describe('bands vectors', () => {
  it.each(v.cases as any[])('estimateBand $name', (c) => expect(estimateBand(c.profile)).toBe(c.expected));
  it.each(Object.entries(v.bandStart) as [string, any][])('bandStart %s', (band, expected) => {
    expect(bandStart(Number(band))).toEqual(expected);
  });
  it('bandStart defaults and clamps', () => {
    expect(bandStart(null)).toEqual(v.bandStart['2']);
    expect(bandStart(9)).toEqual(v.bandStart['4']);
    expect(bandStart(-3)).toEqual(v.bandStart['0']);
  });
});

describe('bands: parity with apps/web profile.ts', () => {
  it('estimateBand agrees with the web implementation on every vector', async () => {
    // Variable specifier on purpose: the web file is read at test time only, never type-checked as part of this package.
    const spec = '../../../apps/web/src/state/profile.ts';
    const web = (await import(/* @vite-ignore */ new URL(spec, import.meta.url).href)) as { estimateBand: (p: unknown) => number };
    expect(typeof web.estimateBand).toBe('function');
    for (const c of v.cases as any[]) {
      expect(web.estimateBand(c.profile), c.name).toBe(c.expected);
      expect(estimateBand(c.profile), c.name).toBe(web.estimateBand(c.profile));
    }
  });
});
