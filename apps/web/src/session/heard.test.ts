import { describe, expect, it } from 'vitest';
import { activeRms } from '../audio/mix';
import { BABBLE } from '../listen/rooms';
import type { SessionLog, Voice } from '../state/practice';
import { BED, babbleTalkers, bedFrom, heardOf, inCrowd, joinTalk, phoneLine, roomFor, roomNote, type WithHeard } from './heard';
import { soundPrefs, sessionPrefs } from './prefs';

const SR = 16_000;
const db = (a: number, b: number) => 20 * Math.log10(a / b);
/** a voiced syllable-like burst: 120 Hz harmonics plus a 6 kHz hiss, 0.35 s */
function syllable(seed: number, len = 0.35): Float32Array {
  const n = Math.round(len * SR);
  const x = new Float32Array(n);
  let s = seed;
  for (let i = 0; i < n; i++) {
    s = (s * 1103515245 + 12345) & 0x7fffffff;
    const t = i / SR;
    const env = Math.sin((Math.PI * i) / n);
    x[i] = env * (0.2 * Math.sin(2 * Math.PI * 120 * t) + 0.1 * Math.sin(2 * Math.PI * 240 * t) + 0.05 * Math.sin(2 * Math.PI * 900 * t) + 0.02 * ((s / 0x7fffffff) * 2 - 1));
  }
  return x;
}
const tone = (hz: number, sec: number, amp = 0.2) => Float32Array.from({ length: Math.round(sec * SR) }, (_, i) => amp * Math.sin((2 * Math.PI * hz * i) / SR));
/** amplitude of one frequency in `x` (Goertzel) */
function power(x: Float32Array, hz: number): number {
  const w = (2 * Math.PI * hz) / SR;
  const c = 2 * Math.cos(w);
  let s1 = 0, s2 = 0;
  for (let i = 0; i < x.length; i++) {
    const s0 = x[i]! + c * s1 - s2;
    s2 = s1;
    s1 = s0;
  }
  return Math.sqrt(Math.max(1e-18, s1 * s1 + s2 * s2 - c * s1 * s2)) / x.length;
}

describe('roomFor: what an item actually plays with', () => {
  it('자동 is the plan: ‘쉬’ only on noisy items of a noise step', () => {
    expect(roomFor('auto', true, true)).toBe('ssn');
    expect(roomFor('auto', true, false)).toBe('quiet');
    expect(roomFor('auto', false, false)).toBe('quiet');
  });
  it('조용 is the old 잡음 끄기', () => {
    expect(roomFor('quiet', true, true)).toBe('quiet');
  });
  it('웅성거림 replaces ‘쉬’ on noisy items only; 전화 changes every item', () => {
    expect(roomFor('babble', true, true)).toBe('babble');
    expect(roomFor('babble', true, false)).toBe('quiet');
    expect(roomFor('babble', false, false)).toBe('quiet');
    for (const [p, n] of [[true, true], [true, false], [false, false]] as const) expect(roomFor('phone', p, n)).toBe('phone');
  });
  it('says in one line when the choice does not apply as is', () => {
    expect(roomNote('babble', false, false)).toBe('웅성거림은 잡음 속 연습에서만 깔려요');
    expect(roomNote('babble', true, false)).toBe('웅성거림은 본 연습·복습 문항에 깔려요');
    expect(roomNote('babble', true, true)).toBeNull();
    expect(roomNote('phone', false, false)).toBe('모든 문항을 전화 음질로 들어요');
    expect(roomNote('phone', true, true)).toMatch(/잡음 크기는 그대로/);
    expect(roomNote('quiet', true, true)).toMatch(/잡음 크기는 그대로/);
    expect(roomNote('quiet', false, false)).toBeNull();
    expect(roomNote('auto', true, true)).toBeNull();
    for (const n of [roomNote('phone', true, true), roomNote('quiet', true, true), roomNote('babble', true, false)]) expect(n!.length).toBeLessThanOrEqual(26);
  });
});

describe('babble bed from the deck’s own recordings', () => {
  const deck = [
    { answer: '사', options: ['사', '자', '차'] },
    { answer: '소', options: ['소', '조', '초'] },
    { answer: '시', options: ['시', '지', '치'] },
    { answer: '아', options: ['아', '이'] },
  ];
  const all = (): Voice[] => ['f1', 'm1', 'f2', 'm2', 'm3'];
  it('leaves out the item’s own options and its voice, and needs three other voices', () => {
    const talk = babbleTalkers(deck, { options: ['사', '자', '차'], voice: 'f1' }, all, 7)!;
    expect(talk).not.toBeNull();
    expect(talk).toHaveLength(BED.streams);
    const flat = talk.flat();
    expect(flat.every((t) => !['사', '자', '차'].includes(t.text))).toBe(true);
    expect(flat.every((t) => t.voice !== 'f1')).toBe(true);
    expect(new Set(flat.map((t) => t.voice)).size).toBeGreaterThanOrEqual(BED.minVoices);
    expect(talk.every((line) => new Set(line.map((t) => t.voice)).size === 1 && line.length >= BED.minSyllables)).toBe(true);
  });
  it('is null (back to ‘쉬’) when too few voices recorded the other syllables', () => {
    const two = (t: string): Voice[] => (t === '사' || t === '자' || t === '차' ? all() : ['f1', 'm1']);
    expect(babbleTalkers(deck, { options: ['사', '자', '차'], voice: 'f2' }, two, 7)).toBeNull();
    expect(babbleTalkers([{ answer: '사', options: ['사', '자'] }], { options: ['사', '자'], voice: 'f1' }, all, 7)).toBeNull();
  });
  it('builds a loop of the babble length from three or more talkers, else null', () => {
    const lines = [0, 1, 2, 3].map((k) => [syllable(k + 1), syllable(k + 11), syllable(k + 21)]);
    const bed = bedFrom(lines, SR, 3)!;
    expect(bed).toHaveLength(Math.round(BABBLE.seconds * SR));
    expect(Math.sqrt(bed.reduce((a, v) => a + v * v, 0) / bed.length)).toBeCloseTo(0.1, 2);
    expect(bedFrom(lines.slice(0, 2), SR, 3)).toBeNull();
  });
  it('joins one talker’s syllables with short pauses', () => {
    const parts = [syllable(1), syllable(2)];
    const x = joinTalk(parts, SR, () => 0.5);
    expect(x.length).toBe(parts[0]!.length + parts[1]!.length + 2 * Math.round(0.11 * SR));
  });
});

describe('sound changes keep the clip’s own loudness', () => {
  const x = syllable(5, 0.5);
  it('전화: about the same speech level, the 6 kHz band gone', () => {
    const out = phoneLine(x, SR);
    expect(Math.abs(db(activeRms(out, SR), activeRms(x, SR)))).toBeLessThan(1.5);
    // one clip with a 1 kHz and a 6 kHz tone of the same size: through the phone line the 6 kHz one all but goes
    const a = tone(1000, 0.5);
    const b = tone(6000, 0.5);
    const both = phoneLine(a.map((v, i) => v + b[i]!), SR).subarray(1600);
    expect(db(power(both, 6000), power(both, 1000))).toBeLessThan(-20);
  });
  it('웅성거림: speech back at the clip level, crowd the asked dB under it', () => {
    const bed = bedFrom([0, 1, 2, 3].map((k) => [syllable(k + 1), syllable(k + 11), syllable(k + 21)]), SR, 3)!;
    const m = inCrowd(x, bed, SR, 10, 1);
    const lead = Math.floor(BABBLE.lead * SR);
    // the lead-in is crowd alone (after its 80 ms ramp): about 10 dB under the clip's active level
    const crowd = m.out.subarray(Math.floor(0.1 * SR), lead);
    const rms = Math.sqrt(crowd.reduce((a, v) => a + v * v, 0) / crowd.length);
    expect(db(rms, activeRms(x, SR))).toBeGreaterThan(-12);
    expect(db(rms, activeRms(x, SR))).toBeLessThan(-8);
    expect(m.floor.length).toBe(m.env.length);
  });
});

describe('device-only record of babble and phone answers', () => {
  it('reads only well-formed tags', () => {
    const s = { id: 'a', unit: 's-j-ch', title: 't', focus: 'f', startedAt: 0, endedAt: 1, trials: [], effort: null, heard: [{ at: 5, room: 'babble', snr: 8 }, { at: 6, room: 'phone' }, { at: 'x', room: 'phone' }, { at: 7, room: 'ssn' }] } as unknown as WithHeard;
    expect(heardOf(s)).toEqual([{ at: 5, room: 'babble', snr: 8 }, { at: 6, room: 'phone' }]);
    expect(heardOf({ ...s, heard: undefined } as SessionLog)).toEqual([]);
  });
});

describe('sound defaults (sessionPrefs, same storage key)', () => {
  it('fills the new fields for an old saved value and reads junk as the default', () => {
    expect(sessionPrefs.get()).toMatchObject({ numberKeys: true, voice: 'mix', noise: 'auto', rate: 1, routeBefore: null });
    expect(soundPrefs({ numberKeys: false } as never)).toEqual({ voice: 'mix', noise: 'auto', rate: 1 });
    expect(soundPrefs({ numberKeys: true, voice: 'x', noise: 'loud', rate: 3, routeBefore: null } as never)).toEqual({ voice: 'mix', noise: 'auto', rate: 1 });
    expect(soundPrefs({ numberKeys: true, voice: 'f', noise: 'babble', rate: 1.2, routeBefore: null })).toEqual({ voice: 'f', noise: 'babble', rate: 1.2 });
  });
});
