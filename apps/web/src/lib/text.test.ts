import { describe, expect, it } from 'vitest';
import { keepGroups, keepUnits } from './text';

describe('keepGroups', () => {
  it('binds the middle-dot group with no-break spaces and leaves other spaces alone', () => {
    const out = keepGroups('첫소리 ㅅ · ㅈ · ㅊ 구별');
    expect(out).toBe('첫소리 ㅅ\u00a0·\u00a0ㅈ\u00a0·\u00a0ㅊ 구별');
    expect(out.split(' ')).toEqual(['첫소리', 'ㅅ\u00a0·\u00a0ㅈ\u00a0·\u00a0ㅊ', '구별']);
  });
});

describe('keepUnits', () => {
  it('binds a number to dB/Hz/ms with a no-break space', () => {
    expect(keepUnits('여기서 2 dB 쉽게, 250 Hz, 80 ms')).toBe('여기서 2\u00a0dB 쉽게, 250\u00a0Hz, 80\u00a0ms');
  });
  it('leaves words and other numbers alone', () => {
    expect(keepUnits('3 문항, dB 단위')).toBe('3 문항, dB 단위');
  });
});
