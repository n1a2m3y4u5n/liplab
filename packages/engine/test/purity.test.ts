import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import * as engine from '../src/index.ts';
import { pyRound } from '../src/pyround.ts';

const srcDir = new URL('../src/', import.meta.url);

describe('purity', () => {
  it('src has no Node / DOM / clock / random usage', () => {
    for (const f of readdirSync(srcDir).filter((n) => n.endsWith('.ts'))) {
      const text = readFileSync(new URL(f, srcDir), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
      expect(text, f).not.toMatch(/from\s+['"]node:|require\(|\bprocess\b|(?<![.\w])window\.|(?<![.\w])document\.|globalThis|localStorage|Math\.random|Date\.now|new Date\(/);
    }
  });
  it('index exports the public API', () => {
    for (const name of ['estimateBand', 'eloUpdate', 'fatigue', 'nextState', 'ewmaUpdate', 'reviewCard', 'ranked', 'weightedSnr']) {
      expect(typeof (engine as any)[name], name).toBe('function');
    }
  });
  it('pyRound matches Python round() (half to even on exact ties)', () => {
    expect(pyRound(0.5)).toBe(0);
    expect(pyRound(1.5)).toBe(2);
    expect(pyRound(2.5)).toBe(2);
    expect(pyRound(-2.5)).toBe(-2);
    expect(pyRound(0.03125, 4)).toBe(0.0312);
    expect(pyRound(0.00015, 4)).toBe(0.0001); // binary value is just below the tie
    expect(pyRound(9.1875, 4)).toBe(9.1875);
    expect(pyRound(2.675, 2)).toBe(2.67);
  });
});
