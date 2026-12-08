import { describe, expect, it } from 'vitest';
import { SENTENCES } from './bank';
import { findKey, keyScore, logWord, segments, sentenceOptions, swapKey, tokens } from './keywords';
import { rng } from './rand';

const byId = (id: string) => SENTENCES.find((x) => x.id === id)!;

describe('L5 keywords', () => {
  it('finds a keyword by whole words and by its start, in syllables', () => {
    expect(findKey('따뜻한 물 한 잔 주세요', '물')).toEqual({ tok: [1, 2], syl: [3, 4] });
    expect(findKey('어디가 아프세요?', '어디')).toEqual({ tok: [0, 1], syl: [0, 3] });
    expect(findKey('몇 분이세요?', '몇 분')).toEqual({ tok: [0, 2], syl: [0, 5] });
    // '세' the number, not the 세 inside 드세요
    expect(findKey('약은 하루 세 번 드세요', '세')).toEqual({ tok: [2, 3], syl: [4, 5] });
    expect(findKey('밥 먹어요', '국')).toBeNull();
  });

  it('swaps one keyword and keeps what follows it', () => {
    expect(swapKey('따뜻한 물 한 잔 주세요', '따뜻한', '차가운')).toBe('차가운 물 한 잔 주세요');
    expect(swapKey('선풍기 좀 꺼 줄래요?', '꺼', '켜')).toBe('선풍기 좀 켜 줄래요?');
  });

  it('scores keyword by keyword', () => {
    expect(keyScore(['따뜻한', '물'], ['차가운', '물'])).toEqual({
      slots: [{ word: '따뜻한', heard: '차가운', ok: false }, { word: '물', heard: '물', ok: true }], hit: 1, total: 2, all: false,
    });
    expect(keyScore(['세'], ['세']).all).toBe(true);
  });

  it('builds sentence options that test every keyword', () => {
    const c = sentenceOptions(byId('s-01'), rng(3));
    expect(c.options).toHaveLength(4);
    expect(c.options[c.answer]!.text).toBe('따뜻한 물 한 잔 주세요');
    for (let k = 0; k < 2; k++) expect(new Set(c.options.map((o) => o.heard[k])).size).toBeGreaterThan(1);
    expect(new Set(c.options.map((o) => o.text)).size).toBe(4);
  });

  it('uses the replies for questions, exactly one of which fits', () => {
    const c = sentenceOptions(byId('q-01'), rng(1));
    expect(c.options.map((o) => o.text).sort()).toEqual(['머리가 아파요', '서울역까지 가요', '어제부터 아팠어요'].sort());
    expect(c.options[c.answer]!.text).toBe('머리가 아파요');
    const wrong = c.options.find((o) => o.text === '어제부터 아팠어요')!;
    expect(keyScore(c.options[c.answer]!.heard, wrong.heard)).toMatchObject({ hit: 1, total: 2 });
  });

  it('marks keywords for display without underlining spaces', () => {
    expect(segments('따뜻한 물 한 잔 주세요', ['따뜻한', '물'])).toEqual([
      { text: '따뜻한', key: 0 }, { text: ' ', key: null }, { text: '물', key: 1 }, { text: ' 한 잔 주세요', key: null },
    ]);
    expect(segments('약은 하루 세 번 드세요', ['세'])).toEqual([{ text: '약은 하루 ', key: null }, { text: '세', key: 0 }, { text: ' 번 드세요', key: null }]);
  });

  describe('the bank', () => {
    it('every keyword is in its text, and phrase/sentence keywords are whole words', () => {
      for (const s of SENTENCES) {
        for (const k of s.keys) {
          const span = findKey(s.text, k.word);
          expect(span, `${s.id} ${k.word}`).not.toBeNull();
          if (s.step !== 'question') {
            const toks = tokens(s.text).map((t) => t.replace(/[?.!,]/g, ''));
            expect(toks.slice(span!.tok[0], span!.tok[1]).join(' '), s.id).toBe(k.word);
          }
        }
      }
    });

    it('every option set has 2–4 distinct texts with the said one in it, and every keyword varies', () => {
      for (const s of SENTENCES) {
        for (const seed of [1, 2, 3]) {
          const c = sentenceOptions(s, rng(seed));
          expect(c.options.length, s.id).toBeGreaterThanOrEqual(2);
          expect(c.options.length, s.id).toBeLessThanOrEqual(4);
          expect(c.answer, s.id).toBeGreaterThanOrEqual(0);
          expect(new Set(c.options.map((o) => o.text)).size, s.id).toBe(c.options.length);
          s.keys.forEach((_, k) => expect(new Set(c.options.map((o) => o.heard[k])).size, `${s.id} key ${k}`).toBeGreaterThan(1));
          if (s.step === 'question') expect(c.options.filter((o) => o.heard.join() === s.keys.map((k) => k.word).join()), s.id).toHaveLength(1);
        }
      }
    });

    it('every keyword and alternative fits the practice log', () => {
      for (const s of SENTENCES) {
        const words = [...s.keys.flatMap((k) => [k.word, ...k.alt]), ...(s.replies ?? []).flatMap((r) => r.says)];
        for (const w of words) expect(logWord(w), `${s.id} ${w}`).not.toBeNull();
        for (const r of s.replies ?? []) for (const [k, w] of r.says.entries()) expect([s.keys[k]!.word, ...s.keys[k]!.alt], `${s.id} ${w}`).toContain(w);
      }
    });
  });
});
