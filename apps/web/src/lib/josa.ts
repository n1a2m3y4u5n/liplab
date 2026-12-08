/**
 * Korean particle after a word: 을/를, 이/가, 은/는, 과/와. Picks by whether the last sound has a final
 * consonant. Bare jamo are read by name: consonants (시옷, 지읒…) end in a final consonant, vowels (아, 이…) don't.
 */
export function josa(word: string, withFinal: string, withoutFinal: string): string {
  const code = word.trim().slice(-1).charCodeAt(0);
  if (code >= 0xac00 && code <= 0xd7a3) return (code - 0xac00) % 28 ? withFinal : withoutFinal;
  if (code >= 0x3131 && code <= 0x314e) return withFinal; // ㄱ..ㅎ
  // digits read as Sino-Korean: 0 영, 1 일, 3 삼, 6 육, 7 칠, 8 팔 end in a final consonant; 2 이, 4 사, 5 오, 9 구 don't
  if (code >= 0x30 && code <= 0x39) return '013678'.includes(String.fromCharCode(code)) ? withFinal : withoutFinal;
  return withoutFinal; // ㅏ..ㅣ, latin
}

/** 으로/로: '로' after a vowel or ㄹ final, '으로' after any other final consonant ('산으로', '살로', '사로'). */
export function ro(word: string): string {
  const code = word.trim().slice(-1).charCodeAt(0);
  if (code >= 0xac00 && code <= 0xd7a3) {
    const fin = (code - 0xac00) % 28;
    return fin === 0 || fin === 8 ? '로' : '으로';
  }
  return '로';
}
