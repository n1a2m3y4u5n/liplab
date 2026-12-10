import opentype from 'opentype.js';
import fs from 'node:fs';
import path from 'node:path';

function loadFont(filePath) {
  const buf = fs.readFileSync(filePath);
  return opentype.parse(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength));
}

const FONT_DIR = 'D:/work/liplab-next/node_modules/pretendard/dist/public/static';
const weights = ['Bold', 'ExtraBold', 'Black'];

function splitSubpaths(commands) {
  const subs = [];
  let cur = [];
  for (const cmd of commands) {
    if (cmd.type === 'M' && cur.length > 0) {
      subs.push(cur);
      cur = [];
    }
    cur.push(cmd);
  }
  if (cur.length > 0) subs.push(cur);
  return subs;
}

function subpathBBox(cmds) {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const c of cmds) {
    for (const [kx, ky] of [['x', 'y'], ['x1', 'y1'], ['x2', 'y2']]) {
      if (typeof c[kx] === 'number' && typeof c[ky] === 'number') {
        minX = Math.min(minX, c[kx]);
        maxX = Math.max(maxX, c[kx]);
        minY = Math.min(minY, c[ky]);
        maxY = Math.max(maxY, c[ky]);
      }
    }
  }
  return { minX: +minX.toFixed(2), minY: +minY.toFixed(2), maxX: +maxX.toFixed(2), maxY: +maxY.toFixed(2), w: +(maxX - minX).toFixed(2), h: +(maxY - minY).toFixed(2) };
}

for (const w of weights) {
  const font = loadFont(path.join(FONT_DIR, `Pretendard-${w}.otf`));
  console.log(`\n=== Pretendard-${w} (upm=${font.unitsPerEm}, asc=${font.ascender}, desc=${font.descender}) ===`);
  for (const text of ['립', '랩', 'LIPLAB', 'Liplab', 'liplab']) {
    const p = font.getPath(text, 0, 0, 100);
    const bb = p.getBoundingBox();
    const subs = splitSubpaths(p.commands);
    console.log(`  "${text}": bbox=[${bb.x1.toFixed(2)}, ${bb.y1.toFixed(2)} .. ${bb.x2.toFixed(2)}, ${bb.y2.toFixed(2)}] w=${(bb.x2-bb.x1).toFixed(2)} h=${(bb.y2-bb.y1).toFixed(2)} subpaths=${subs.length}`);
    if (text === '립' || text === '랩' || text === 'liplab') {
      subs.forEach((s, idx) => {
        console.log(`    sub[${idx}] (${s.length} cmds):`, JSON.stringify(subpathBBox(s)));
      });
    }
  }
}
