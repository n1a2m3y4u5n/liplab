import { clipUrl as sourceUrl, voicesFor as sourceVoices, type ClipVoice } from '../../audio/clips';

/** 대립 묶음. 한 문제의 보기는 groups 안의 세 글자예요. */
export type SetDef = { id: string; label: string; groups: string[][] };

export const SETS: SetDef[] = [
  { id: 'sjc', label: 'ㅅ/ㅈ/ㅊ', groups: [['사', '자', '차'], ['소', '조', '초']] },
  { id: 'sss', label: 'ㅅ/ㅆ/ㅉ', groups: [['사', '싸', '짜']] },
  { id: 'bpp', label: 'ㅂ/ㅃ/ㅍ', groups: [['바', '빠', '파']] },
  { id: 'gkk', label: 'ㄱ/ㄲ/ㅋ', groups: [['가', '까', '카']] },
  { id: 'dtt', label: 'ㄷ/ㄸ/ㅌ', groups: [['다', '따', '타']] },
  { id: 'euo', label: 'ㅓ/ㅗ/ㅜ', groups: [['어', '오', '우']] },
  { id: 'ouy', label: 'ㅗ/ㅜ/ㅠ', groups: [['오', '우', '유']] },
];

export const setById = (id: string) => SETS.find((s) => s.id === id);
export const setSyllables = (s: SetDef) => s.groups.flat();
export const ALL_SYLLABLES: string[] = [...new Set(SETS.flatMap(setSyllables))];

export type Voice = ClipVoice;
export const VOICE_LABEL: Record<Voice, string> = { f1: '여1', m1: '남1', f2: '여2', m2: '남2', m3: '남3' };

export const voicesFor = (syl: string): Voice[] => sourceVoices(syl);

/** 같은 성별 음성을 먼저, 없으면 있는 것 중 하나. */
export function pickVoice(syl: string, pref: 'f' | 'm'): Voice | null {
  const have = voicesFor(syl);
  if (!have.length) return null;
  const order: Voice[] = pref === 'f' ? ['f1', 'f2', 'm1', 'm2', 'm3'] : ['m1', 'm2', 'm3', 'f1', 'f2'];
  return order.find((v) => have.includes(v)) ?? have[0];
}

/** Callers pick `v` from voicesFor(), so the clip exists; '' only if the index changed under them. */
export const clipUrl = (syl: string, v: Voice) => sourceUrl(syl, v) ?? '';

/** 화자 이름이 '남'으로 시작하면 남성 음성을 맞춰요. */
export const genderPref = (label: string): 'f' | 'm' => (label.trim().startsWith('남') ? 'm' : 'f');
