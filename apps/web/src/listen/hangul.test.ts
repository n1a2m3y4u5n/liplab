import { describe, expect, it } from 'vitest';
import { bandOfJamo, contrastOf, diffs, distance, jamo, soundKey, soundsSame, syllables } from './hangul';

describe('hangul', () => {
  it('splits a syllable into jamo', () => {
    expect(jamo('밥')).toEqual({ cho: 'ㅂ', jung: 'ㅏ', jong: 'ㅂ' });
    expect(jamo('차')).toEqual({ cho: 'ㅊ', jung: 'ㅏ', jong: '' });
    expect(jamo('a')).toBeNull();
  });

  it('counts Hangul syllables only', () => {
    expect(syllables('몇 분이세요?')).toEqual(['몇', '분', '이', '세', '요']);
  });

  it('finds where two words differ', () => {
    expect(diffs('딸', '달')).toEqual([{ at: 0, part: 'cho', a: 'ㄸ', b: 'ㄷ' }]);
    expect(diffs('포도', '파도')).toEqual([{ at: 0, part: 'jung', a: 'ㅗ', b: 'ㅏ' }]);
    expect(distance('밥', '방')).toBe(1);
    expect(distance('아빠', '아기')).toBe(2);
    expect(distance('밥', '바다')).toBe(Infinity);
  });

  it('knows which spellings sound the same alone', () => {
    expect(soundsSame('입', '잎')).toBe(true); // ㅍ coda → ㅂ
    expect(soundsSame('박', '밖')).toBe(true);
    expect(soundsSame('배', '베')).toBe(true); // ㅐ/ㅔ merged (07 §3.1)
    expect(soundsSame('낫', '낮')).toBe(true);
    expect(soundsSame('밥', '방')).toBe(false);
    expect(soundsSame('입', '입')).toBe(false); // the same word is not a homophone pair
    // a coda before a vowel carries over: 밭이 ≠ 밧이 when said, so no neutralising there
    expect(soundKey('밭이')).not.toBe(soundKey('밧이'));
  });

  it('names a one-sound contrast for feedback', () => {
    expect(contrastOf('딸', '달')).toMatchObject({ name: '첫소리', answer: 'ㄸ', other: 'ㄷ' });
    expect(contrastOf('밥', '방')).toMatchObject({ name: '받침', answer: 'ㅂ', other: 'ㅇ' });
    expect(contrastOf('차', '찬')).toMatchObject({ name: '받침', answer: '받침 없음', other: 'ㄴ' });
    expect(contrastOf('아빠', '아기')).toBeNull();
  });

  it('puts a sound in its frequency band', () => {
    expect(bandOfJamo('ㅅ')).toBe('high');
    expect(bandOfJamo('ㅆ')).toBe('high');
    expect(bandOfJamo('ㅁ')).toBe('low');
    expect(bandOfJamo('ㄷ')).toBe('mid');
    expect(bandOfJamo('ㅐ')).toBe('mid');
  });
});
