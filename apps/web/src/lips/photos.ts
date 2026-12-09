/**
 * 입 사진(실사 얼굴 렌더). 지금 있는 사진은 개발용 두상 렌더라 배포에 넣을 수 없어서, 개발 서버의 /dev-lips에서만 보인다
 * (vite.config.ts devLips). 메타휴먼 얼굴 렌더가 나오면 public/lips/<이름>.webp에 넣고 SHIPPED에 이름을 올린다.
 * 사진이 없으면 null을 돌려주고, 화면은 큰 글자 칸으로 대신한다.
 */
export type LipsKey = 'hero' | 'closed' | 'o' | 'u';

const SHIPPED = new Set<LipsKey>([]);

export function lipsPhoto(key: LipsKey): string | null {
  if (SHIPPED.has(key)) return `/lips/${key}.webp`;
  if (import.meta.env.DEV) return `/dev-lips/${key}.webp`;
  return null;
}

/** 글자 하나의 입모양 사진 이름. 입술이 닫히는 소리(ㅁ·ㅂ·ㅍ·ㅃ)와 둥근 모음(ㅗ·ㅜ)만 지금 사진이 있다. */
export function lipsKeyFor(jamo: string): LipsKey | null {
  if ('ㅁㅂㅍㅃ'.includes(jamo)) return 'closed';
  if (jamo === 'ㅗ') return 'o';
  if (jamo === 'ㅜ') return 'u';
  return null;
}
