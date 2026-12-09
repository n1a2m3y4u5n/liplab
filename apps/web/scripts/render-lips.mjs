// 입모양 사진(2D)을 3D 두상에서 렌더한다. 같은 얼굴, 같은 입모양 엔진, 같은 조명으로 찍어 앱의 입 사진으로 쓴다(결정 0014).
//
//   node scripts/render-lips.mjs --base http://127.0.0.1:5173 --head mh --out D:/work/liplab-dev-assets/lips-mh [--only o,u] [--size 900]
//
// - 개발 서버의 /lab/avatar?head=<cc|mh>를 GPU(ANGLE d3d11)로 열고, 입 확대 카메라에서 음절마다 정해진 순간에 멈춰 캔버스를 찍는다.
// - 시각은 입모양 엔진의 음절 시간표(트랙)에서 고른다: 모음은 핵 40% 지점(가장 또렷한 곳), 입술 닫힘은 첫소리 한가운데.
// - PNG를 찍은 뒤 파이썬(PIL)으로 정사각형에 가까운 4:3으로 자르고 webp(품질 84)로 바꾼다.
// - 개발용 대역 두상(cc) 렌더는 배포에 넣지 않는다. 메타휴먼(mh) 실사 렌더가 나오면 public/lips/에 넣고 src/lips/photos.ts의 SHIPPED에 올린다.
import { execFileSync } from 'node:child_process';
import { mkdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';

const arg = (name, fb) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : fb;
};
const base = arg('base', 'http://127.0.0.1:5173');
const head = arg('head', 'cc');
const out = arg('out', `D:/work/liplab-dev-assets/lips-${head}`);
const only = arg('only', '')?.split(',').filter(Boolean);
const size = Number(arg('size', '900'));

/**
 * 사진 이름 → 말할 글자와 멈출 순간. at: 'vowel'(핵 40%), 'onset'(첫소리 60%), 'lead'(핵 시작 직전, 살짝 벌어진 입).
 * 키는 src/lips/photos.ts의 LipsKey와 같다.
 */
export const POSES = [
  { key: 'hero', text: '아', at: 'lead' },
  { key: 'closed', text: '마', at: 'onset' },
  { key: 'a', text: '아', at: 'vowel' },
  { key: 'eo', text: '어', at: 'vowel' },
  { key: 'o', text: '오', at: 'vowel' },
  { key: 'u', text: '우', at: 'vowel' },
  { key: 'eu', text: '으', at: 'vowel' },
  { key: 'i', text: '이', at: 'vowel' },
  { key: 'e', text: '에', at: 'vowel' },
];

const poses = only?.length ? POSES.filter((p) => only.includes(p.key)) : POSES;
mkdirSync(out, { recursive: true });
const tmp = join(out, '_png');
mkdirSync(tmp, { recursive: true });

const browser = await chromium.launch({ args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });
const page = await (await browser.newContext({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 2 })).newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));

for (const pose of poses) {
  await page.goto(`${base}/lab/avatar?head=${head}&cam=mouth&text=${encodeURIComponent(pose.text)}`, { waitUntil: 'networkidle' });
  // 두상 파일(최대 15MB)과 셰이더 준비를 기다린다: 재생기 훅과 캔버스가 생기고 첫 그림이 나올 때까지
  await page.waitForFunction(() => !!window.__avatarPlayer && !!window.__avatarRoot, null, { timeout: 60_000 });
  await page.waitForTimeout(1500);
  const t = await page.evaluate((at) => {
    const pl = window.__avatarPlayer;
    const s = pl.track.syllables[0];
    pl.pause();
    const t =
      at === 'onset' ? s.start + 0.6 * (s.nucleus[0] - s.start) : at === 'lead' ? s.nucleus[0] - 0.02 : s.nucleus[0] + 0.4 * (s.nucleus[1] - s.nucleus[0]);
    pl.seek(Math.max(0, t));
    return t;
  }, pose.at);
  await page.waitForTimeout(900); // 카메라가 입 확대로 옮겨 가고 한 장 그릴 시간
  const png = join(tmp, `${pose.key}.png`);
  await page.locator('canvas').first().screenshot({ path: png });
  console.log(`${pose.key}: '${pose.text}' ${t.toFixed(3)}s`);
}
await browser.close();
if (errors.length) console.log('페이지 오류:', errors.slice(0, 3).join(' | '));

// PNG → 4:3 가운데 자르기 → 긴 변 size px webp
const py = `
import sys, os
from PIL import Image
src, dst, size = sys.argv[1], sys.argv[2], int(sys.argv[3])
for f in sorted(os.listdir(src)):
    if not f.endswith('.png'): continue
    im = Image.open(os.path.join(src, f)).convert('RGB')
    w, h = im.size
    th = int(w * 3 / 4)
    if th < h:
        top = (h - th) // 2
        im = im.crop((0, top, w, top + th))
    im.thumbnail((size, size), Image.LANCZOS)
    im.save(os.path.join(dst, f[:-4] + '.webp'), 'WEBP', quality=84, method=6)
    print(f[:-4] + '.webp', im.size)
`;
process.stdout.write(execFileSync('python', ['-I', '-c', py, tmp, out, String(size)], { encoding: 'utf8' }));
rmSync(tmp, { recursive: true, force: true });
console.log('끝:', out);
