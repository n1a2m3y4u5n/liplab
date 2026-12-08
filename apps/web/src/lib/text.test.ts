import { describe, expect, it } from 'vitest';
import { keepGroups } from './text';

describe('keepGroups', () => {
  it('binds the middle-dot group with no-break spaces and leaves other spaces alone', () => {
    const out = keepGroups('첫소리 ㅅ · ㅈ · ㅊ 구별');
    expect(out).toBe('첫소리 ㅅ\u00a0·\u00a0ㅈ\u00a0·\u00a0ㅊ 구별');
    expect(out.split(' ')).toEqual(['첫소리', 'ㅅ\u00a0·\u00a0ㅈ\u00a0·\u00a0ㅊ', '구별']);
  });
});
