/// <reference types="node" /> // vitest 5부터 node 타입을 따라 끌고 오지 않아 시험 파일에서 직접 부른다
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  buildIndex, generate, LEGACY, legacyWants, manifestKey, mergeWants, PATHS, PRACTICE_VOICES, serialize, SITUATIONS,
  situationWants, syllableCount, unitWants,
} from '../../scripts/dev-index.mjs';
import { SCENES } from '../screens/practice/scenes';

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

  it('adds syllable timing for words too, preferring the QA overlay, and carries the QA flags', () => {
    const manifest = { ...MANIFEST, f1: { ...MANIFEST.f1, 가방: clip('a6', 800, [[150, 300], [300, 600]]) } };
    const wants = unitWants({ words: { items: [{ word: '가방', alts: ['밥'] }] }, sentences: { items: [{ text: '물 좀 주세요' }] } });
    const qa = {
      a6: { syl: [[140, 290], [290, 590]] as [number, number][] },
      a1: { qa: ['text'] },
      b3: { syl: [[1, 2]] as [number, number][], qa: ['end', 'noise'] }, // wrong length: the manifest timing stays
    };
    const { index } = buildIndex(manifest, wants, () => true, qa);
    expect(index.가방!.f1).toEqual({ id: 'a6', ms: 800, syl: [[140, 290], [290, 590]] });
    expect(index.밥!.f1).toEqual({ id: 'a1', ms: 600, qa: ['text'] }); // one syllable: no timing
    expect(index['물 좀 주세요']!.m1!.syl).toHaveLength(5);
    expect(index['물 좀 주세요']!.m1!.qa).toEqual(['end', 'noise']);
    expect(index['물 좀 주세요']!.f1!.qa).toBeUndefined();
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

  it('looks a text up under the old manifest key (punctuation dropped, final ? kept) and indexes it as written', () => {
    expect(manifestKey('여기 서명해 주세요.')).toBe('여기 서명해 주세요');
    expect(manifestKey('237번 고객님, 3번 창구로 오세요.')).toBe('237번 고객님 3번 창구로 오세요');
    expect(manifestKey('30만 원 맞으세요?')).toBe('30만 원 맞으세요?');
    expect(manifestKey('물 좀 주세요')).toBe('물 좀 주세요'); // already a key: unchanged
    const manifest = { ...MANIFEST, f1: { ...MANIFEST.f1, '물 좀 주세요?': clip('a7', 1250) } };
    const { index, missing } = buildIndex(manifest, situationWants({ s: ['물 좀 주세요.', '물 좀 주세요?', '없는 말.'] }));
    expect(index['물 좀 주세요.']).toEqual({ f1: MANIFEST.f1['물 좀 주세요'], m1: MANIFEST.m1['물 좀 주세요'] });
    expect(index['물 좀 주세요?']).toEqual({ f1: { id: 'a7', ms: 1250 } }); // a question is its own key
    expect(missing).toEqual(['없는 말.']);
  });

  it('indexes every line to hear of the scenes it lists, as the scene writes it, in the practice voices', () => {
    for (const [id, texts] of Object.entries(SITUATIONS)) {
      expect(SCENES[id as keyof typeof SCENES]?.phrases.map((p) => p.text)).toEqual(texts);
    }
    for (const w of situationWants().values()) expect([...w.voices]).toEqual(PRACTICE_VOICES);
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
