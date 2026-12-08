import { describe, expect, it } from 'vitest';
import { playableUrl } from './engine';

describe('clip format fallback (Safari before 18.4 has no Ogg)', () => {
  it('keeps .ogg where the browser plays Ogg Opus', () => {
    expect(playableUrl('/dev-sound/0123456789abcdef.ogg', true)).toBe('/dev-sound/0123456789abcdef.ogg');
  });
  it('switches to the .m4a copy where it does not', () => {
    expect(playableUrl('/dev-sound/0123456789abcdef.ogg', false)).toBe('/dev-sound/0123456789abcdef.m4a');
    expect(playableUrl('/audio/x.ogg?v=2', false)).toBe('/audio/x.m4a?v=2');
  });
  it('leaves other formats alone', () => {
    expect(playableUrl('/dev-sound/noise/ssn.m4a', false)).toBe('/dev-sound/noise/ssn.m4a');
  });
});
