import { describe, expect, it } from 'vitest';
import { lipsKeyFor } from './photos';

describe('lipsKeyFor', () => {
  it('입술이 닫히는 소리는 한 장', () => {
    for (const j of ['ㅁ', 'ㅂ', 'ㅍ', 'ㅃ']) expect(lipsKeyFor(j)).toBe('closed');
  });
  it('단모음은 제 모양, 이중모음은 끝 모음 모양', () => {
    expect(lipsKeyFor('ㅏ')).toBe('a');
    expect(lipsKeyFor('ㅑ')).toBe('a');
    expect(lipsKeyFor('ㅗ')).toBe('o');
    expect(lipsKeyFor('ㅠ')).toBe('u');
    expect(lipsKeyFor('ㅡ')).toBe('eu');
    expect(lipsKeyFor('ㅐ')).toBe('e');
  });
  it('혀와 이로 만드는 자음은 사진이 없다', () => {
    for (const j of ['ㅅ', 'ㄹ', 'ㄱ', 'ㅎ']) expect(lipsKeyFor(j)).toBeNull();
  });
});
