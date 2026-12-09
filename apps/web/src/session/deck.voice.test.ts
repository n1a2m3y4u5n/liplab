import { describe, expect, it } from 'vitest';
import type { SessionLog, TrialLog } from '../state/practice';
import { todayPlan } from './plan';
import { buildDeck, deckSeed, preferred, retestVoice, voiceFits, voicesFor } from './deck';

const NOW = new Date(2026, 11, 9, 10).getTime();
const trial = (o: Partial<TrialLog>): TrialLog => ({
  at: 1, contrast: 'ㅅ·ㅈ·ㅊ', options: ['소', '조', '초'], answer: '조', picked: '조', correct: true, retest: false, hinted: false, ms: 900, voice: 'f1', ...o,
});
const log = (trials: TrialLog[], i = 0): SessionLog => ({ id: `s${i}`, unit: 's-j-ch', title: 't', focus: 'ㅅ·ㅈ·ㅊ', startedAt: i, endedAt: i + 1, trials, effort: null });

/** 인공와우 사용자 3차 채점 4번: 목소리 번갈아·여성·남성은 덱을 만들 때 정한다 */
describe('voice preference in the deck', () => {
  const sessions = [log([trial({ answer: '조', picked: '소', correct: false })])];
  const seed = deckSeed(NOW, sessions);
  for (const band of [3, 4] as const) {
    const plan = todayPlan({ band, minutes: 10 }, sessions, NOW);
    const mix = buildDeck(plan, sessions, seed);
    it(`band ${band}: 번갈아 is the old deck, unchanged`, () => {
      expect(buildDeck(plan, sessions, seed, { voice: 'mix' })).toEqual(mix);
    });
    for (const pref of ['f', 'm'] as const) {
      const deck = buildDeck(plan, sessions, seed, { voice: pref });
      it(`band ${band}, ${pref}: same items, options and order as 번갈아 (the seed is left alone), only voices move`, () => {
        const strip = (d: typeof mix) => d.map(({ voice: _v, ...rest }) => rest);
        expect(strip(deck)).toEqual(strip(mix));
      });
      it(`band ${band}, ${pref}: every item is in that gender when the syllable has it, else a voice it does have`, () => {
        for (const d of deck) {
          const vs = voicesFor(d.answer);
          expect(vs).toContain(d.voice);
          if (vs.some((v) => voiceFits(v, pref))) expect(voiceFits(d.voice, pref), `${d.answer} ${d.voice}`).toBe(true);
        }
      });
    }
  }

  it('preferred falls back to every voice when the gender has none', () => {
    expect(preferred(['f1', 'm1', 'f2'], 'f')).toEqual(['f1', 'f2']);
    expect(preferred(['m1', 'm2'], 'f')).toEqual(['m1', 'm2']);
    expect(preferred(['f1', 'm1'], 'mix')).toEqual(['f1', 'm1']);
  });
});

describe('retestVoice (소리만 다시 듣기)', () => {
  // 사: f1 m1 f2 m2 m3 / 조: f1 m1 / 우: f1 only (dev clip index)
  it('keeps the proposed other voice when it fits the preference', () => {
    expect(retestVoice('사', 'mix', 'm1', 'f1')).toBe('m1');
    expect(retestVoice('사', 'f', 'f2', 'f1')).toBe('f2');
  });
  it('stays in the chosen gender: another voice of it first, the same voice when it is the only one', () => {
    expect(retestVoice('사', 'f', 'm1', 'f1')).toBe('f2');
    expect(retestVoice('조', 'f', 'm1', 'f1')).toBe('f1');
  });
  it('goes to another gender only when the chosen one has no recording', () => {
    const vs = voicesFor('우');
    if (vs.some((v) => v.startsWith('m'))) return; // index changed: nothing to check
    expect(retestVoice('우', 'm', 'f1', 'f1')).toBe('f1');
  });
  it('never repeats the voice heard first when the old voice was overridden', () => {
    expect(retestVoice('사', 'mix', 'm1', 'm1')).not.toBe('m1');
  });
});
