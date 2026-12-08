import { describe, expect, it } from 'vitest';
import { compose, decompose, g2p, tokenize } from '../src/index.ts';

const pron = (t: string) => g2p(t).syllables.map((s) => s.pron).join('');

describe('hangul segmentation', () => {
  it('decomposes and recomposes syllables', () => {
    expect(decompose('감')).toEqual({ onset: 'ㄱ', vowel: 'ㅏ', coda: 'ㅁ' });
    expect(decompose('유')).toEqual({ onset: null, vowel: 'ㅠ', coda: null });
    expect(decompose('a')).toBeNull();
    expect(compose('ㅎ', 'ㅏ', 'ㅁ')).toBe('함');
    expect(compose(null, 'ㅜ', null)).toBe('우');
  });

  it('splits words and phrases at spaces and punctuation, ignores other characters', () => {
    const tk = tokenize('바다, 파도 ok!');
    expect(tk.map((t) => (t.kind === 'syl' ? t.syl.text : `|${t.boundary}`)).join('')).toBe('바다|comma파도');
    expect(tokenize('괜찮아요?').at(-1)).toEqual({ kind: 'boundary', boundary: 'question' });
  });

  it('reads lone jamo (ㅍ → 프, ㅏ → 아)', () => {
    expect(pron('ㅍ')).toBe('프');
    expect(pron('ㅏ')).toBe('아');
  });

  it.each([
    ['감사합니다', '감사함니다'], // nasalisation
    ['음악', '으막'], // liaison
    ['읽어', '일거'], // double coda: second moves
    ['값이', '갑씨'], // + tensification of the moved ㅅ
    ['축하', '추카'], // aspiration
    ['입학', '이팍'],
    ['놓고', '노코'], // ㅎ coda + ㄱ
    ['좋아', '조아'], // ㅎ deletion
    ['많이', '마니'],
    ['같이', '가치'], // palatalisation
    ['닫히다', '다치다'],
    ['학교', '학꾜'], // tensification
    ['국물', '궁물'],
    ['국립', '궁닙'],
    ['종로', '종노'],
    ['신라', '실라'], // lateralisation
    ['설날', '설랄'],
    ['부엌', '부억'], // neutralisation
    ['옷', '옫'],
    ['희망', '히망'], // ㅢ after a consonant
    ['져', '저'],
    ['꽃밭에', '꼳빠테'],
  ])('%s → [%s]', (w, p) => {
    expect(pron(w)).toBe(p);
  });

  it('does not carry liaison across a space', () => {
    expect(pron('옷 안')).toBe('옫안');
  });

  it('produces onset/glide/nucleus/coda phones with diphthong glides', () => {
    const g = g2p('우유');
    expect(g.phones.map((p) => `${p.sym}:${p.role}`)).toEqual(['ㅜ:nucleus', 'j:glide', 'ㅜ:nucleus']);
    expect(g2p('과').phones.map((p) => p.sym)).toEqual(['ㄱ', 'w', 'ㅏ']);
    expect(g2p('바다 파도').phones.filter((p) => p.role === 'pause')).toHaveLength(1);
  });
});
