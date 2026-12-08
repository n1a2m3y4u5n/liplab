const NBSP = '\u00a0';

/**
 * Keep a sound group on one line: '첫소리 ㅅ · ㅈ · ㅊ 구별' must never break as 'ㅅ ·' / 'ㅈ · ㅊ'
 * (it reads as two different things). Spaces around the middle dot become no-break spaces.
 */
export const keepGroups = (title: string) => title.replaceAll(' · ', `${NBSP}·${NBSP}`);

/** A number stays on the same line as its unit: '+15 dB', '250 Hz', '80 ms'. */
export const keepUnits = (text: string) => text.replace(/(\d)[ \u00a0]+(dB|Hz|kHz|ms)\b/g, `$1${NBSP}$2`);
