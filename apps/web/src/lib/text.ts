const NBSP = '\u00a0';

/**
 * Keep a sound group on one line: '첫소리 ㅅ · ㅈ · ㅊ 구별' must never break as 'ㅅ ·' / 'ㅈ · ㅊ'
 * (it reads as two different things). Spaces around the middle dot become no-break spaces.
 */
export const keepGroups = (title: string) => title.replaceAll(' · ', `${NBSP}·${NBSP}`);
