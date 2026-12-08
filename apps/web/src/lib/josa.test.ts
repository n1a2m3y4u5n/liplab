import { describe, expect, it } from 'vitest';
import { josa, ro } from './josa';

describe('josa', () => {
  it('follows the final consonant of a syllable', () => {
    expect(josa('밥', '을', '를')).toBe('을');
    expect(josa('사과', '을', '를')).toBe('를');
  });
  it('reads bare consonants by name and bare vowels as vowels', () => {
    expect(josa('ㅅ', '이', '가')).toBe('이');
    expect(josa('ㅏ', '이', '가')).toBe('가');
  });
  it('reads digits the Sino-Korean way (1 일, 2 이, 3 삼, 10 십)', () => {
    expect(['0', '1', '2', '3', '4', '5', '6', '7', '8', '9'].map((d) => josa(`자리 ${d}`, '이', '가')).join('')).toBe('이이가이가가이이이가');
    expect(josa('10', '은', '는')).toBe('은');
  });
  it('picks 으로/로', () => {
    expect(ro('산')).toBe('으로');
    expect(ro('살')).toBe('로');
    expect(ro('사')).toBe('로');
  });
});
