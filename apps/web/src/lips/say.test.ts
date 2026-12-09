import { describe, expect, it } from 'vitest';
import { trackFor } from '../components/lips/tracks';
import { looksSame } from './visemes';
import { SAY_GUESS, SAY_MAX, SAY_PAIRS, cleanGuess, cleanSay, guessOptions, hasDropped, nextGuess, sayable } from './say';

describe('아무 말 입모양', () => {
  it('한글과 띄어쓰기만 남기고 길이를 자른다', () => {
    expect(cleanSay('  안녕하세요!! ')).toBe('안녕하세요');
    expect(cleanSay('3번 창구 ABC ㅎㅎ')).toBe('번 창구');
    expect(cleanSay('가'.repeat(40))).toHaveLength(SAY_MAX);
    expect(cleanSay('ㅋㅋㅋ')).toBe('');
  });

  it('빠진 글자가 있으면 알린다', () => {
    expect(hasDropped('안녕')).toBe(false);
    expect(hasDropped('안녕?')).toBe(true);
  });

  it('제안하는 말은 모두 입모양 트랙이 만들어진다', () => {
    for (const w of [...SAY_GUESS, ...SAY_PAIRS.flat(), '선생님 이름은 김민지예요']) {
      const tr = trackFor(cleanSay(w), 0.5);
      expect(tr.duration).toBeGreaterThan(0.2);
      expect(tr.syllables.length).toBeGreaterThan(0);
    }
  });

  it('입으로 헷갈리는 짝은 모두 입만 보고는 같아 보이는 짝이다(오이·우유는 뺐다)', () => {
    for (const [a, b] of SAY_PAIRS) expect(looksSame(a, b), `${a}·${b}`).toBe(true);
    expect(SAY_PAIRS.flat()).not.toContain('우유');
  });

  it('숫자는 읽는 대로, 기호는 빼고 말한다', () => {
    expect(sayable('3시 반에 다시 오세요.')).toBe('세시 반에 다시 오세요');
    expect(sayable('수납은 1층에서 하세요.')).toBe('수납은 일층에서 하세요');
    expect(sayable('237번 고객님, 3번 창구로 오세요.')).toBe('이백삼십칠번 고객님 삼번 창구로 오세요');
    expect(cleanGuess('성함이, 어떻게 되세요?')).toBe('성함이 어떻게 되세요');
  });

  it('맞혀 보기: 보기 셋은 정답을 넣고 음절 수가 가까운 말로, 늘 같은 차례', () => {
    for (const w of SAY_GUESS) {
      const o = guessOptions(w, { salt: 'x' });
      expect(o).toHaveLength(3);
      expect(o).toContain(w);
      expect(new Set(o).size).toBe(3);
      const n = (s: string) => (s.match(/[가-힣]/g) ?? []).length;
      for (const x of o) expect(Math.abs(n(x) - n(w))).toBeLessThanOrEqual(2);
      expect(guessOptions(w, { salt: 'x' })).toEqual(o);
    }
    // 독화 짝 복습: 그 짝 둘만
    expect(guessOptions('오', { vs: '우' }).sort()).toEqual(['오', '우']);
    // 다음 말은 방금 낸 말을 피한다
    for (let i = 0; i < 30; i++) {
      const a = nextGuess(i, null);
      expect(nextGuess(i, a)).not.toBe(a);
    }
  });
});
