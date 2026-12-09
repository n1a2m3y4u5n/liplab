import { afterEach, describe, expect, it, vi } from 'vitest';
import devClips from '../data/devClips.json';
import { STEPS, textOf, UNIT_IDS } from '../listen/bank';
import { buildDeck, PRACTICE_VOICES } from '../listen/deck';

type Ref = { id: string; ms: number; syl?: [number, number][]; qa?: string[] };
type Index = Record<string, Partial<Record<string, Ref>>>;

const syl = (n: number): [number, number][] => Array.from({ length: n }, (_, i) => [150 + i * 100, 250 + i * 100]);
const FIXTURE: Index = {
  '물 좀 주세요': { f1: { id: 'a', ms: 1000, syl: syl(5) }, m1: { id: 'b', ms: 1000, syl: syl(5), qa: ['end'] } },
  밥: { f1: { id: 'c', ms: 600, qa: ['text'] } },
  감자: { m1: { id: 'd', ms: 700, syl: syl(2) }, f2: { id: 'e', ms: 700 } },
};

/** clips.ts over a given dev index (it reads the JSON at import). */
async function clipsWith(index: Index) {
  vi.resetModules();
  vi.doMock('../data/devClips.json', () => ({ default: index }));
  return import('./clips');
}

afterEach(() => {
  vi.doUnmock('../data/devClips.json');
  vi.resetModules();
});

describe('clips flagged by the read-back QA are never played', () => {
  it('leaves them out of voicesFor, hasClip, clipRef, clipUrl and clipUrlFor', async () => {
    const c = await clipsWith(FIXTURE);
    expect(c.voicesFor('물 좀 주세요')).toEqual(['f1']);
    expect(c.voicesFor('감자')).toEqual(['m1', 'f2']);
    expect(c.hasClip('밥')).toBe(false);
    expect(c.clipRef('물 좀 주세요', 'm1')).toBeNull();
    expect(c.clipRef('물 좀 주세요', 'f1')).toMatchObject({ id: 'a', url: '/dev-sound/a.ogg' });
    expect(c.clipRef('물 좀 주세요', 'f1')!.syl).toHaveLength(5);
    expect(c.clipUrl('물 좀 주세요', 'm1')).toBe('/dev-sound/a.ogg'); // falls back to a playable voice
    expect(c.clipUrl('밥', 'f1')).toBeNull();
    expect(c.clipUrlFor('물 좀 주세요', ['m1'])).toBeNull(); // no cross-voice fallback for a check
    expect(c.clipUrlFor('물 좀 주세요', ['m1', 'f1'])).toBe('/dev-sound/a.ogg');
  });

  it('keeps the reasons for review, and says there is no audio when nothing is playable', async () => {
    const c = await clipsWith(FIXTURE);
    expect(c.clipQa('물 좀 주세요', 'm1')).toEqual(['end']);
    expect(c.clipQa('물 좀 주세요', 'f1')).toBeNull();
    expect(c.playable(FIXTURE['밥']!.f1)).toBe(false);
    expect(c.audioAvailable()).toBe(true);
    expect((await clipsWith({ 밥: FIXTURE['밥']! })).audioAvailable()).toBe(false);
  });
});

describe('the committed dev index (devClips.json + the QA overlay)', () => {
  const index = devClips as unknown as Index;
  const refs = Object.entries(index).flatMap(([text, vs]) => Object.entries(vs).map(([voice, ref]) => ({ text, voice, ref: ref! })));
  const hangul = (t: string) => (t.match(/[가-힣]/g) ?? []).length;

  it('offers no flagged clip through any lookup', async () => {
    const c = await import('./clips');
    const flagged = refs.filter((r) => r.ref.qa?.length);
    expect(flagged.length).toBeGreaterThan(0);
    for (const { text, voice } of flagged) {
      const v = voice as Parameters<typeof c.clipRef>[1];
      expect(c.voicesFor(text), `${text} ${voice}`).not.toContain(voice);
      expect(c.clipRef(text, v)).toBeNull();
      expect(c.clipUrlFor(text, [v])).toBeNull();
    }
  });

  it('has syllable timing that fits the text and the clip for every playable clip of 2+ syllables', () => {
    // A text with digits ('30만 원 맞으세요?', 상황 대화) is spoken with more syllables than it writes ('삼십만'), so a
    // timing per written syllable would cut the number out of a replay: those clips carry no `syl` at all.
    const digits = refs.filter((r) => /\d/.test(r.text));
    for (const { text, voice, ref } of digits) expect(ref.syl, `${text} ${voice}`).toBeUndefined();
    const multi = refs.filter((r) => hangul(r.text) > 1 && !r.ref.qa?.length && !/\d/.test(r.text));
    expect(multi.length).toBeGreaterThan(700);
    for (const { text, voice, ref } of multi) {
      const s = ref.syl;
      expect(s, `${text} ${voice}`).toBeDefined();
      expect(s!.length, text).toBe(hangul(text));
      s!.forEach(([a, b], i) => {
        expect(a, text).toBeGreaterThanOrEqual(0);
        expect(b, text).toBeGreaterThan(a);
        expect(b, text).toBeLessThanOrEqual(ref.ms);
        if (i > 0) expect(a, text).toBeGreaterThanOrEqual(s![i - 1]![0]);
      });
    }
  });

  it('builds listening decks without a flagged clip, in every unit and step', async () => {
    const c = await import('./clips');
    const voicesOf = (t: string) => c.voicesFor(t).filter((v) => PRACTICE_VOICES.includes(v));
    for (const unit of UNIT_IDS) {
      for (const step of STEPS[unit]) {
        for (const seed of [1, 2, 3]) {
          for (const card of buildDeck({ unit, step: step.id, seed, voicesOf, size: 99 })) {
            const text = textOf(card.item);
            if (text && index[text]) expect(c.clipQa(text, card.voice), `${unit}/${step.id} ${text} ${card.voice}`).toBeNull();
          }
        }
      }
    }
  });
});
