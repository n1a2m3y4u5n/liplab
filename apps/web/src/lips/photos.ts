/**
 * 입 사진(실사 얼굴 렌더). 지금 있는 사진은 개발용 두상 렌더라 배포에 넣을 수 없어서, 개발 서버의 /dev-lips에서만 보인다
 * (vite.config.ts devLips). 메타휴먼 얼굴 렌더가 나오면 public/lips/<이름>.webp에 넣고 SHIPPED에 이름을 올린다.
 * 사진이 없으면 null을 돌려주고, 화면은 큰 글자 칸으로 대신한다.
 */
/** scripts/render-lips.mjs의 POSES와 같은 이름. */
export type LipsKey = 'hero' | 'closed' | 'a' | 'eo' | 'o' | 'u' | 'eu' | 'i' | 'e';

const SHIPPED = new Set<LipsKey>([]);

export function lipsPhoto(key: LipsKey): string | null {
  if (SHIPPED.has(key)) return `/lips/${key}.webp`;
  if (import.meta.env.DEV) return `/dev-lips/${key}.webp`;
  return null;
}

const VOWEL: Record<string, LipsKey> = { ㅏ: 'a', ㅑ: 'a', ㅓ: 'eo', ㅕ: 'eo', ㅗ: 'o', ㅛ: 'o', ㅜ: 'u', ㅠ: 'u', ㅡ: 'eu', ㅣ: 'i', ㅔ: 'e', ㅐ: 'e', ㅖ: 'e', ㅒ: 'e' };

/**
 * 글자 하나의 입모양 사진 이름. 입술이 닫히는 소리(ㅁ·ㅂ·ㅍ·ㅃ)와 단모음(ㅑ·ㅕ·ㅛ·ㅠ는 끝 모음 모양)만 사진이 있다.
 * 입술 모양이 다른 자음(ㅅ·ㄹ 등)은 혀와 이가 만드는 소리라 사진 한 장으로 보이지 않아서 넣지 않는다.
 */
export function lipsKeyFor(jamo: string): LipsKey | null {
  if ('ㅁㅂㅍㅃ'.includes(jamo)) return 'closed';
  return VOWEL[jamo] ?? null;
}
