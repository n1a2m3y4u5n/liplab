import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  buildIndex, generate, LEGACY, legacyWants, mergeWants, PATHS, PRACTICE_VOICES, serialize, syllableCount, unitWants,
} from '../../scripts/dev-index.mjs';

/** A tiny manifest: two voices per text, m3 everywhere, one text with timing that doesn't match its syllables. */
const clip = (id: string, ms: number, syl?: [number, number][]) => ({ id, ms, ...(syl ? { syl } : {}) });
const MANIFEST = {
  f1: { 밥: clip('a1', 600), 방: clip('a2', 610), '물 좀 주세요': clip('a3', 1200, [[0, 100], [100, 200], [200, 300], [300, 400], [400, 500]]), 사: clip('a4', 640), 잘못: clip('a5', 900, [[0, 1]]) },
  m1: { 밥: clip('b1', 650), '물 좀 주세요': clip('b3', 1300, [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5]]), 사: clip('b4', 700) },
  f2: {},
  m2: {},
  m3: { 밥: clip('c1', 640), 사: clip('c4', 660) },
};

describe('dev clip index generator', () => {
  it('indexes unit texts in practice voices only (never the check voice m3)', () => {
    const wants = unitWants({ words: { items: [{ word: '밥', alts: ['방'] }] }, sentences: { items: [] }, numbers: { items: [] } });
    const { index, missing } = buildIndex(MANIFEST, wants);
    expect(Object.keys(index.밥!)).toEqual(['f1', 'm1']);
    expect(index.방).toEqual({ f1: { id: 'a2', ms: 610 } });
    expect(missing).toEqual([]);
    expect(PRACTICE_VOICES).not.toContain('m3');
  });

  it('adds syllable timing for sentences, and only when it lines up with the text', () => {
    const wants = unitWants({ sentences: { items: [{ text: '물 좀 주세요' }, { text: '잘못' }] } });
    const { index } = buildIndex(MANIFEST, wants);
    expect(index['물 좀 주세요']!.f1!.syl).toHaveLength(5);
    expect(syllableCount('물 좀 주세요')).toBe(5);
    expect(index.잘못).toEqual({ f1: { id: 'a5', ms: 900 } }); // 1 timing for 2 syllables: dropped
  });

  it('keeps legacy entries exactly, adding unit voices next to them', () => {
    const legacy = legacyWants([[['사'], ['f1', 'm3']]]);
    const units = unitWants({ words: { items: [{ word: '사', alts: [] }] } });
    const { index } = buildIndex(MANIFEST, mergeWants(legacy, units));
    expect(index.사).toEqual({ f1: { id: 'a4', ms: 640 }, m1: { id: 'b4', ms: 700 }, m3: { id: 'c4', ms: 660 } });
    expect(Object.keys(index.사!)).toEqual(['f1', 'm1', 'm3']); // canonical voice order
  });

  it('reports unit texts with no clip and skips clips missing on disk', () => {
    const wants = unitWants({ numbers: { items: [{ text: '공일공 이삼사오' }] }, words: { items: [{ word: '밥', alts: [] }] } });
    const { index, missing } = buildIndex(MANIFEST, wants, (id) => id !== 'b1');
    expect(missing).toEqual(['공일공 이삼사오']);
    expect(Object.keys(index.밥!)).toEqual(['f1']);
  });

  it('writes one text per line, as valid JSON', () => {
    const text = serialize({ 밥: { f1: { id: 'a1', ms: 600 } }, 방: { f1: { id: 'a2', ms: 610 } } });
    expect(text.split('\n')).toEqual(['{', '"밥":{"f1":{"id":"a1","ms":600}},', '"방":{"f1":{"id":"a2","ms":610}}', '}', '']);
    expect(JSON.parse(text)).toEqual({ 밥: { f1: { id: 'a1', ms: 600 } }, 방: { f1: { id: 'a2', ms: 610 } } });
  });

  it('declares the 78 legacy texts', () => {
    expect(new Set(LEGACY.flatMap(([t]) => t)).size).toBe(78);
  });

  // The committed index must be what the generator makes from the manifest (skipped on machines without it).
  it.skipIf(!existsSync(join(PATHS.sound, 'manifest.json')))('devClips.json is up to date with the manifest', () => {
    const out = generate();
    expect(out).not.toBeNull();
    expect(readFileSync(PATHS.out, 'utf8')).toBe(out!.text);
    expect(out!.missing.length).toBeLessThanOrEqual(4); // the phone-number and room items wait for recordings
  });
});
