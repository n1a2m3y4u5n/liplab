/**
 * 아무 말 입모양(결정 0020): 사용자가 적은 말을 3D 얼굴(또는 입술 선화)이 소리 없이 말한다. 엔진은 한글 음절만
 * 입모양으로 바꾸므로 한글과 띄어쓰기만 남기고, 너무 길면 자른다. 최근에 본 말은 이 기기에만 남긴다.
 */
export const SAY_MAX = 20;

/** 한글 음절과 띄어쓰기만 남긴다(자모만 쓴 글자·숫자·영문·문장부호는 뺀다) */
export function cleanSay(s: string): string {
  return s.replace(/[^가-힣\s]/g, '').replace(/\s+/g, ' ').trim().slice(0, SAY_MAX).trim();
}

/** 적은 말에 입모양으로 바꿀 수 없는 글자가 섞였는지(입력칸 아래 알림용) */
export function hasDropped(s: string): boolean {
  return /[^가-힣\s]/.test(s);
}

/** 입으로 헷갈리기 쉬운 짝(같아 보이는 것과 달라 보이는 것을 섞어 둔다) */
export const SAY_PAIRS: [string, string][] = [
  ['물', '불'],
  ['밥', '팝'],
  ['달', '탈'],
  ['오이', '우유'],
];

/** 밖에서 자주 듣는 말: 미리 입모양을 봐 두면 그 자리에서 덜 놓친다 */
export const SAY_OUT = ['성함이 어떻게 되세요', '번호표 뽑으셨어요', '카드 꽂아 주세요', '포장해 가세요', '잠시만 기다려 주세요'];

const KEY = 'liplab.say.recent';

export function recentSays(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string').slice(0, 6) : [];
  } catch {
    return [];
  }
}

export function rememberSay(word: string): void {
  try {
    const next = [word, ...recentSays().filter((w) => w !== word)].slice(0, 6);
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    /* 저장이 막힌 브라우저: 최근 목록 없이 쓴다 */
  }
}
