// P2 · 옛 듣기 단원 화면(#/practice/listen/units) — 이제 따로 그리지 않는다.
// 연습 탭에서 들어갈 길이 없던 숨은 화면이라, 같은 일(단계 고르기 · 그 단계의 소리 짝 고르기)을 연습 탭의 듣기 창으로 옮겼다.
// 옛 주소(듣기 문제 그만하기 X · 숙제 · 알림 · 즐겨찾기)로 와도 끊기지 않게 연습 탭 + 듣기 창(그 단계 펼침)으로 바꿔 보낸다.
import { stageOfUnit } from '../curriculum.js';

export const nd = true;

/** 옛 주소의 unit·pair → 새 주소(듣기 단계 화면 #/practice/stages?c=1&n=단계&p=짝, PRACT3·CURR7) */
export function unitsTarget(query) {
  const n = stageOfUnit(query?.get('unit') || '');
  const pair = query?.get('pair') || '';
  return `#/practice/stages?c=1${n ? `&n=${n}` : ''}${pair ? `&p=${encodeURIComponent(pair)}` : ''}`;
}

export function render() {
  return '<div class="n-page ncu-page"></div>';
}

export function mount(view, ctx) {
  location.replace(unitsTarget(ctx?.query));
  return undefined;
}
