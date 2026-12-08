import { describe, expect, it } from 'vitest';
import pitchJson from '../data/listen/pitch.json';
import devClips from '../data/devClips.json';
import { REAL, SENTENCES, SHAPES, SOUNDS, STEPS, WORDS, itemsFor, textOf } from './bank';
import { buildDeck, itemVoices, playable, SYNTH_VOICE } from './deck';
import { syllables } from './hangul';
import { PICK, pickOptions } from './pick';
import { rng } from './rand';
import { LONG_MIN } from './shapes';

const LOG = /^[가-힣]{1,4}$/;
const none = () => [];
const all = () => ['f1', 'm1', 'f2', 'm2'] as ('f1' | 'm1' | 'f2' | 'm2')[];

describe('pick options (L0, L1)', () => {
  it('every option key fits the practice log (1–4 Hangul syllables) and has a label', () => {
    for (const [key, o] of Object.entries(PICK)) {
      expect(key, key).toMatch(LOG);
      expect(o.key).toBe(key);
      expect(o.label.length).toBeGreaterThan(0);
    }
    for (const it of [...SOUNDS, ...SHAPES]) {
      expect(PICK[it.answer], it.id).toBeDefined();
      for (const k of [...it.pool, ...(it.always ?? []), ...(it.near ?? [])]) expect(PICK[k], `${it.id} ${k}`).toBeDefined();
    }
  });

  it('shows the answer, the always-keys last, a near neighbour first among distractors, and `show` options', () => {
    for (const it of [...SOUNDS, ...SHAPES]) {
      for (let seed = 1; seed < 6; seed++) {
        const c = pickOptions(it, rng(seed));
        expect(c.options[c.answer], it.id).toBe(it.answer);
        expect(c.options.length, it.id).toBe(Math.min(it.show, new Set([...it.pool, ...(it.always ?? [])]).size));
        expect(new Set(c.options).size).toBe(c.options.length);
        expect(c.options.length).toBeGreaterThanOrEqual(2);
        expect(c.options.length).toBeLessThanOrEqual(4);
        for (const [k, a] of (it.always ?? []).entries()) expect(c.options[c.options.length - (it.always!.length - k)]).toBe(a);
        if (it.ordered) expect(c.options).toEqual(it.pool.filter((k) => c.options.includes(k)));
        const near = (it.near ?? []).filter((k) => k !== it.answer);
        if (near.length) expect(c.options.some((k) => near.includes(k)), it.id).toBe(true);
      }
    }
  });
});

describe('L0 생활 소리 bank', () => {
  it('has the three steps with 12 / 16 / 12 items, all made on the device', () => {
    expect(STEPS.L0.map((s) => s.id)).toEqual(['detect', 'identify', 'count']);
    expect([itemsFor('L0', 'detect').length, itemsFor('L0', 'identify').length, itemsFor('L0', 'count').length]).toEqual([12, 16, 12]);
    for (const it of SOUNDS) expect(it.src.kind, it.id).toBe('synth');
  });

  it('plays with no recordings at all (a release build), in the synth marker voice', () => {
    for (const s of STEPS.L0) {
      expect(playable('L0', s.id, none).length, s.id).toBe(itemsFor('L0', s.id).length);
      const deck = buildDeck({ unit: 'L0', step: s.id, seed: 3, voicesOf: none });
      expect(deck).toHaveLength(10);
      for (const c of deck) expect(c.voice).toBe(SYNTH_VOICE);
    }
  });

  it('balances the deck over answers: 있음·없음 has quiet windows, 무슨 소리 has every sound', () => {
    const detect = buildDeck({ unit: 'L0', step: 'detect', seed: 8, voicesOf: none });
    expect(detect.filter((c) => c.item.kind === 'pick' && c.item.answer === '없음')).toHaveLength(4);
    const identify = buildDeck({ unit: 'L0', step: 'identify', seed: 8, voicesOf: none });
    expect(new Set(identify.map((c) => (c.item.kind === 'pick' ? c.item.answer : ''))).size).toBe(8);
  });

  it('무슨 소리 offers a sound of the same family next to the answer', () => {
    const it = itemsFor('L0', 'identify').find((x) => x.id === 'i-doorbell1')!;
    if (it.kind !== 'pick') throw new Error('pick');
    expect(it.near).toEqual(['전화벨', '레인지']);
    expect(it.show).toBe(3);
  });
});

describe('L1 말소리의 모양 bank', () => {
  it('음절 수: every L4 word, answered by its syllable count', () => {
    const syl = itemsFor('L1', 'syllables');
    expect(syl).toHaveLength(WORDS.length);
    for (const it of syl) {
      if (it.kind !== 'pick') throw new Error('pick');
      expect(it.answer).toBe(['한음절', '두음절', '세음절'][syllables(textOf(it)!).length - 1]);
    }
  });

  it('길이: one-syllable words against sentences of 9+ syllables, nothing in between', () => {
    const len = itemsFor('L1', 'length');
    for (const it of len) {
      if (it.kind !== 'pick') throw new Error('pick');
      const n = syllables(textOf(it)!).length;
      expect(it.answer === '짧은말' ? n === 1 : n >= LONG_MIN, `${it.id} ${n}`).toBe(true);
    }
    expect(len.filter((x) => x.kind === 'pick' && x.answer === '짧은말').length).toBe(WORDS.filter((w) => syllables(w.word).length === 1).length);
    expect(len.filter((x) => x.kind === 'pick' && x.answer === '긴말').length).toBe(SENTENCES.filter((s) => s.step !== 'question' && syllables(s.text).length >= LONG_MIN).length);
  });

  it('높낮이: each pair is the same words as a question and an answer, and both are in the dev clip index', () => {
    const pitch = itemsFor('L1', 'pitch');
    expect(pitch).toHaveLength(pitchJson.items.length * 2);
    for (const p of pitchJson.items) {
      expect(p.q).toBe(`${p.s}?`);
      expect(Object.keys((devClips as Record<string, object>)[p.q] ?? {}).length, p.q).toBeGreaterThan(0);
      expect(Object.keys((devClips as Record<string, object>)[p.s] ?? {}).length, p.s).toBeGreaterThan(0);
    }
    for (const it of pitch) {
      if (it.kind !== 'pick' || it.src.kind !== 'clip') throw new Error('clip pick');
      expect(it.answer).toBe(it.src.text.endsWith('?') ? '질문' : '대답');
      expect(it.pair).toBe(it.src.text.endsWith('?') ? it.src.text.slice(0, -1) : `${it.src.text}?`);
    }
  });

  it('높낮이 leaves out the voices a pair skips', () => {
    const it = itemsFor('L1', 'pitch').find((x) => x.id === 'p-01s')!;
    expect(itemVoices(it, all)).toEqual(['f1', 'f2', 'm2']);
  });

  it('Ling-6: six sounds in two voices and two quiet windows; 없음 is always on offer', () => {
    const ling = itemsFor('L1', 'ling');
    expect(ling).toHaveLength(14);
    expect(new Set(ling.map((x) => (x.kind === 'pick' ? x.answer : '')))).toEqual(new Set(['아', '이', '우', '음', '쉬', '스', '없음']));
    for (const it of ling) if (it.kind === 'pick') expect(it.always).toEqual(['없음']);
  });

  it('in a release build (no clips) only Ling-6 can play', () => {
    expect(STEPS.L1.map((s) => [s.id, playable('L1', s.id, none).length > 0])).toEqual([['syllables', false], ['length', false], ['pitch', false], ['ling', true]]);
  });
});

describe('L6 실생활 bank', () => {
  it('reuses the L5 phrases and sentences, under ids of its own per condition', () => {
    const base = SENTENCES.filter((s) => s.step !== 'question');
    expect(itemsFor('L6', 'noise')).toHaveLength(base.length);
    expect(itemsFor('L6', 'phone')).toHaveLength(base.length);
    expect(itemsFor('L6', 'pa').length).toBeGreaterThanOrEqual(10);
    const ids = REAL.map((x) => x.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) expect(SENTENCES.some((s) => s.id === id)).toBe(false);
    for (const it of itemsFor('L6', 'pa')) expect(['교통', '병원', '가게', '은행']).toContain(it.topic);
  });

  it('waits for recordings like L5 (no clips → nothing to play)', () => {
    for (const s of STEPS.L6) expect(playable('L6', s.id, none)).toHaveLength(0);
  });
});
