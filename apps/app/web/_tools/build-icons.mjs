// 아이콘 복사 도구: 저장소 node_modules의 Phosphor(MIT) 정의에서 Regular·Fill 경로를 뽑아
// ../assets/icons/*.svg 파일과 ../icons.js(인라인용 경로 표)를 만든다.
// 실행: node _tools/build-icons.mjs   (round5/web 폴더 안에서, 한 번만)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';

const here = path.dirname(fileURLToPath(import.meta.url));
const web = path.resolve(here, '..');
const repo = 'D:/work/liplab-next';
const require = createRequire(`${repo}/package.json`);
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');
const defsDir = `${repo}/node_modules/@phosphor-icons/react/dist/defs`;

// 이름(파일·코드용) → Phosphor 정의 이름
const ICONS = {
  home: 'House', ear: 'Ear', eye: 'Eye', mic: 'Microphone', chat: 'ChatCircle', cards: 'Cards',
  chart: 'ChartBar', gear: 'Gear', 'arrow-right': 'ArrowRight', 'arrow-left': 'ArrowLeft',
  'caret-left': 'CaretLeft', 'caret-right': 'CaretRight', 'caret-down': 'CaretDown', x: 'X', check: 'Check',
  play: 'Play', pause: 'Pause', replay: 'ArrowCounterClockwise', plus: 'Plus', pencil: 'PencilSimple',
  trash: 'Trash', share: 'ShareNetwork', qr: 'QrCode', printer: 'Printer', notebook: 'Notebook',
  calendar: 'CalendarBlank', bell: 'Bell', user: 'User', users: 'Users', lock: 'Lock', download: 'DownloadSimple',
  'speaker-off': 'SpeakerSlash', speaker: 'SpeakerHigh', sliders: 'SlidersHorizontal', hospital: 'Hospital',
  bank: 'Bank', info: 'Info', warning: 'Warning', question: 'Question', 'text-aa': 'TextAa', flip: 'ArrowsClockwise',
  phone: 'DeviceMobile', hand: 'Hand', timer: 'Timer', waveform: 'Waveform', clock: 'Clock', search: 'MagnifyingGlass',
  'check-circle': 'CheckCircle', 'x-circle': 'XCircle', 'list': 'ListBullets', 'face': 'Smiley', 'link': 'LinkSimple',
  'file': 'FileText', 'heart': 'Heart', 'drag': 'DotsSixVertical', 'swap': 'ArrowsLeftRight', 'chat-text': 'ChatText',
  'hearing': 'Headphones', 'storefront': 'Storefront', 'buildings': 'Buildings', 'fork': 'ForkKnife', 'car': 'Taxi',
  'briefcase': 'Briefcase', 'school': 'GraduationCap', 'sign-out': 'SignOut', 'keyboard': 'Keyboard', 'turtle': 'Turtle',
};

const outDir = path.join(web, 'assets', 'icons');
fs.mkdirSync(outDir, { recursive: true });
const table = {};
for (const [name, def] of Object.entries(ICONS)) {
  const file = path.join(defsDir, `${def}.es.js`);
  if (!fs.existsSync(file)) { console.warn('없음:', def); continue; }
  const mod = await import(pathToFileURL(file).href);
  const map = Object.values(mod).find((v) => v instanceof Map);
  if (!map) { console.warn('정의 없음:', def); continue; }
  for (const weight of ['regular', 'fill']) {
    const el = map.get(weight);
    if (!el) continue;
    const inner = renderToStaticMarkup(el);
    const key = weight === 'regular' ? name : `${name}-fill`;
    table[key] = inner;
    fs.writeFileSync(path.join(outDir, `${key}.svg`),
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256" fill="currentColor">${inner}</svg>\n`);
  }
}
const js = `// 자동 생성 파일: _tools/build-icons.mjs가 만든다. 손으로 고치지 않는다.
// 출처: Phosphor Icons 2.1 (MIT) Regular·Fill. 원본 SVG는 assets/icons/에 있다.
export const ICON_PATHS = ${JSON.stringify(table, null, 0).replace(/","/g, '",\n  "')};
`;
fs.writeFileSync(path.join(web, 'icons.js'), js);
console.log('아이콘', Object.keys(table).length, '개');
