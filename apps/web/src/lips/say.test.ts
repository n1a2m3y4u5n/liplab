import { describe, expect, it } from 'vitest';
import { trackFor } from '../components/lips/tracks';
import { SAY_MAX, SAY_OUT, SAY_PAIRS, cleanSay, hasDropped } from './say';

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
    for (const w of [...SAY_OUT, ...SAY_PAIRS.flat(), '선생님 이름은 김민지예요']) {
      const tr = trackFor(cleanSay(w), 0.5);
      expect(tr.duration).toBeGreaterThan(0.2);
      expect(tr.syllables.length).toBeGreaterThan(0);
    }
  });
});
