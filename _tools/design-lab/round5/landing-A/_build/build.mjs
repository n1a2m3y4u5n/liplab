// LP-A 빌드: index.src.html 의 표식을 실제 마크업으로 바꿔 index.html 을 쓴다.
//   <!--svg:이름|클래스-->  → round5/illust/이름.svg 를 꾸밈 그림(aria-hidden)으로 끼운다
//   <!--edge-->             → 섹션 위쪽 물결 가장자리
//   <!--fedge-->            → 기능 무대 색 층 위쪽 물결
// 실행: node _build/build.mjs  (landing-A 폴더 밖은 읽기만 한다)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const illust = path.resolve(root, '..', 'illust');

function wave(periods, w, h, amp) {
  const step = w / periods, mid = h * 0.5;
  let d = `M0 ${mid}`;
  for (let i = 0; i < periods; i++) {
    const x0 = i * step;
    d += ` C${(x0 + step * 0.25).toFixed(1)} ${(mid - amp).toFixed(1)} ${(x0 + step * 0.25).toFixed(1)} ${(mid - amp).toFixed(1)} ${(x0 + step * 0.5).toFixed(1)} ${mid}`;
    d += ` S${(x0 + step * 0.75).toFixed(1)} ${(mid + amp).toFixed(1)} ${(x0 + step).toFixed(1)} ${mid}`;
  }
  return d + ` V${h} H0Z`;
}
const EDGE = `<div class="edge" aria-hidden="true"><svg viewBox="0 0 2400 120" preserveAspectRatio="none"><path d="${wave(6, 2400, 120, 46)}"/></svg></div>`;
const FEDGE = `<svg class="fedge" viewBox="0 0 2400 120" preserveAspectRatio="none" aria-hidden="true"><path d="${wave(5, 2400, 120, 50)}"/></svg>`;

function svg(name, cls) {
  let s = fs.readFileSync(path.join(illust, `${name}.svg`), 'utf8');
  s = s.replace(/<title[^>]*>.*?<\/title>/s, '')
       .replace(/^<svg[^>]*>/, tag => tag.replace(/\s(width|height)="\d+"/g, ''))
       .replace(/\srole="img"/, '')
       .replace(/\saria-labelledby="[^"]*"/, '')
       .replace('<svg ', `<svg class="${cls}" aria-hidden="true" focusable="false" `);
  return s.trim();
}

let html = fs.readFileSync(path.join(root, 'index.src.html'), 'utf8');
html = html.replace(/<!-- LP-A 「소리가 터진다」 · 원본 파일[^>]*-->\n/, '<!-- LP-A 「소리가 터진다」 · 이 파일은 _build/build.mjs 가 index.src.html 에서 만든다. 고칠 때는 원본을 고친다. -->\n');
html = html.replace(/<!--svg:([a-z0-9-]+)\|([a-z0-9 -]+)-->/g, (_, n, c) => svg(n, c));
html = html.replace(/<!--edge-->/g, EDGE).replace(/<!--fedge-->/g, FEDGE);
fs.writeFileSync(path.join(root, 'index.html'), html);
console.log('index.html', html.length, 'bytes');
