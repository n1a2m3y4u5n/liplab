// T2 · 연습 첫 화면 (피그마 '연습' 페이지, 가. 그림 여섯 칸)
// 여섯 가지 연습을 그림과 이름만으로 고른다. 설명 글은 넣지 않는다.
import { nHead, esc } from '../nd.js';
import { practiceArt } from './nd-practice-art.js';
import { isExhibit } from '../exhibit.js';

export const nd = true;

const MENU = [
  { art: 'listen', name: '듣기', href: '#/practice/listen/units' },
  { art: 'lips', name: '입 모양 보기', href: '#/practice/lipread' },
  { art: 'speak', name: '말하기', href: '#/practice/speak' },
  { art: 'talk', name: '상황 대화', href: '#/practice/situation' },
  { art: 'story', name: '이야기', href: '#/story' },
  { art: 'review', name: '복습', href: '#/practice/review' },
];

export function render() {
  return `<div class="n-page np-menu">
    ${nHead({ title: '연습' })}
    <nav class="np-menu__grid" aria-label="연습 고르기">${MENU.filter((m) => !(isExhibit() && m.art === 'story')).map((m) => `<a class="np-cell" href="${m.href}"><span class="np-cell__art">${practiceArt(m.art)}</span><span class="np-cell__name">${esc(m.name)}</span></a>`).join('')}</nav>
  </div>`;
}
