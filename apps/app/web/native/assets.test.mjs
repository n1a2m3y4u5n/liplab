// "처음 쓸 때 받기" 시험(가짜 서버·가짜 Filesystem 플러그인). 실행: node web/native/assets.test.mjs
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const { chromium } = createRequire(process.env.PW_FROM || 'D:/work/liplab-next/apps/web/package.json')('playwright');

const FACE = Buffer.alloc(3_000_000, 7);          // 3MB 가짜 GLB
const FACE2 = Buffer.alloc(3_000_000, 9);         // 새 버전
const VOICE = Buffer.alloc(20_000, 3);
const sha = (b) => createHash('sha256').update(b).digest('hex');
let faceNow = FACE, version = 1, corrupt = false, noRange = false;
const hits = [];
const manifest = () => ({ version, files: [
  { path: '/dev-model/face.glb', size: faceNow.length, sha256: sha(faceNow), kind: 'model', tier: 'low', group: 'face-low' },
  { path: '/dev-tts/aaaaaaaaaaaaaaaa.m4a', size: VOICE.length, sha256: sha(VOICE), kind: 'tts', tier: 'all', group: 'core' },
] });

const server = createServer((req, res) => {
  const path = req.url.split('?')[0];
  res.setHeader('access-control-allow-origin', '*'); res.setHeader('access-control-allow-headers', 'range'); res.setHeader('access-control-expose-headers', 'content-length,content-range');
  if (/^\/[a-z-]+\.js$/.test(path)) { res.setHeader('content-type', 'text/javascript'); return res.end(readFileSync(join(here, path.slice(1)))); }
  if (path === '/') { res.setHeader('content-type', 'text/html'); return res.end('<!doctype html><title>t</title>'); }
  if (path === '/app-assets/manifest.json') { res.setHeader('content-type', 'application/json'); return res.end(JSON.stringify(manifest())); }
  const body = path === '/dev-model/face.glb' ? faceNow : path === '/dev-tts/aaaaaaaaaaaaaaaa.m4a' ? VOICE : null;
  if (!body) { res.statusCode = 404; return res.end(); }
  const m = /bytes=(\d+)-/.exec(req.headers.range || '');
  hits.push(`${path} ${req.headers.range || '-'}`);
  let out = body, status = 200;
  if (m && !noRange) { out = body.subarray(Number(m[1])); status = 206; res.setHeader('content-range', `bytes ${m[1]}-${body.length - 1}/${body.length}`); }
  if (corrupt && path.includes('face')) { out = Buffer.from(out); out[10] = 99; }
  res.statusCode = status; res.setHeader('content-length', out.length);
  // 중간에 끊기: failAt 이 있으면 그만큼만 보내고 연결을 끊는다
  if (global.failAt && path.includes('face') && !m) { res.write(out.subarray(0, global.failAt)); global.failAt = 0; return setTimeout(() => res.destroy(), 20); }
  res.end(out);
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const origin = `http://127.0.0.1:${server.address().port}`;

const browser = await chromium.launch();
let failed = 0;
const check = (n, c, x = '') => { console.log(`${c ? 'PASS' : 'FAIL'}  ${n}${c ? '' : '  ' + x}`); if (!c) failed++; };

async function newPage({ network = 'wifi', quota } = {}) {
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.addInitScript(({ network, quota }) => {
    const files = new Map(); // 가짜 기기 저장소(파일 이름 → Uint8Array)
    window.__files = files;
    const b64 = (u8) => { let s = ''; for (const b of u8) s += String.fromCharCode(b); return btoa(s); };
    const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
    window.__ask = { calls: 0, answer: true };
    window.Capacitor = {
      isNativePlatform: () => true, getPlatform: () => 'android', convertFileSrc: (u) => u,
      Plugins: {
        Filesystem: {
          mkdir: async () => { throw new Error('exists'); },
          stat: async ({ path }) => { if (!files.has(path)) throw new Error('missing'); return { size: files.get(path).length }; },
          appendFile: async ({ path, data }) => { const add = unb64(data); const cur = files.get(path) || new Uint8Array(0); const m = new Uint8Array(cur.length + add.length); m.set(cur); m.set(add, cur.length); files.set(path, m); },
          readFile: async ({ path }) => { if (!files.has(path)) throw new Error('missing'); return { data: b64(files.get(path)) }; },
          deleteFile: async ({ path }) => { if (!files.delete(path)) throw new Error('missing'); },
          rename: async ({ from, to }) => { files.set(to, files.get(from)); files.delete(from); },
          getUri: async ({ path }) => ({ uri: `mem://${path}` }),
        },
        Network: { getStatus: async () => ({ connected: true, connectionType: network }) },
      },
    };
    if (quota) navigator.storage.estimate = async () => ({ quota, usage: 0 });
  }, { network, quota });
  await page.goto(origin + '/');
  return { page, errors };
}

const setup = (extra = '') => `
  const A = await import('/assets.js');
  const real = window.fetch.bind(window);
  const rf = (u, o) => String(u).startsWith('mem://') ? Promise.resolve(new Response(window.__files.get(String(u).slice(6)))) : real(u, o);
  const notes = { nospace: 0, failed: 0, asked: 0 };
  A.init({ origin: '${origin}', realFetch: rf, ui: { askCellular: async () => { notes.asked++; return window.__ask.answer; }, notifyNoSpace: () => notes.nospace++, notifyFailed: () => notes.failed++ } });
  ${extra}`;

// 1) 처음 쓸 때 받기 → 해시 확인 → 저장본으로 답하기, 두 번째는 서버에 안 감
{
  hits.length = 0; faceNow = FACE; version = 1;
  const { page, errors } = await newPage();
  const res = await page.evaluate(new Function(`return (async () => { ${setup()}
    const events = []; A.onAssetProgress((e) => events.push(e.percent));
    const r1 = await A.resolve('/dev-model/face.glb');
    const len1 = (await r1.arrayBuffer()).byteLength;
    const r2 = await A.resolve('/dev-model/face.glb');
    const len2 = (await r2.arrayBuffer()).byteLength;
    const none = await A.resolve('/dev-model/not-in-list.glb');
    return { status: r1.status, len1, len2, none, max: Math.max(...events), last: events.at(-1), stored: [...window.__files.keys()] };
  })()`));
  check('받기: 처음 요청에 3MB 받아 200으로 답함', res.status === 200 && res.len1 === FACE.length, JSON.stringify(res));
  check('받기: 진행률이 100까지 오르고 끝나면 비어 있음(0)', res.max === 100 && res.last === 0, JSON.stringify(res));
  check('받기: 두 번째 요청은 저장본(서버 호출 늘지 않음)', res.len2 === FACE.length && hits.filter((h) => h.includes('face')).length === 1, hits.join('|'));
  check('받기: 목록에 없는 파일은 null(서버로 그대로)', res.none === null);
  check('받기: 페이지 오류 0', errors.length === 0, errors.join('|'));
  await page.close();
}

// 2) 중간에 끊기면 이어받기(Range), 같은 파일 동시 요청은 한 번만
{
  hits.length = 0; global.failAt = 1_200_000; faceNow = FACE; version = 1;
  const { page } = await newPage();
  const res = await page.evaluate(new Function(`return (async () => { ${setup()}
    const [a, b] = await Promise.all([A.resolve('/dev-model/face.glb'), A.resolve('/dev-model/face.glb')]);
    return { sa: a.status, sb: b.status, la: (await a.arrayBuffer()).byteLength };
  })()`));
  const faceHits = hits.filter((h) => h.includes('face'));
  check('이어받기: 끊긴 뒤 Range 로 이어서 받아 성공', res.sa === 200 && res.la === FACE.length && faceHits.some((h) => /bytes=\d+-/.test(h)), JSON.stringify({ res, faceHits }));
  check('동시 요청 2건 → 서버에는 처음 한 줄 + 이어받기만(중복 없음)', faceHits.length === 2, faceHits.join('|'));
  await page.close();
}

// 3) 서버가 이어받기를 안 하면(200) 처음부터 / 해시가 깨지면 실패 안내·저장 안 함
{
  hits.length = 0; global.failAt = 900_000; noRange = true;
  let { page } = await newPage();
  let res = await page.evaluate(new Function(`return (async () => { ${setup()}
    const a = await A.resolve('/dev-model/face.glb'); return { s: a.status, l: (await a.arrayBuffer()).byteLength }; })()`));
  check('서버가 Range 를 무시해도(200) 처음부터 다시 받아 성공', res.s === 200 && res.l === FACE.length, JSON.stringify(res));
  await page.close(); noRange = false;

  corrupt = true;
  ({ page } = await newPage());
  res = await page.evaluate(new Function(`return (async () => { ${setup()}
    const a = await A.resolve('/dev-model/face.glb'); return { s: a.status, err: a.headers.get('x-asset-error'), notes, stored: [...window.__files.keys()] }; })()`));
  check('해시가 다르면 3번 재시도 후 502·hash, 알림 1회, 깨진 파일 안 남김', res.s === 502 && res.err === 'hash' && res.notes.failed === 1 && res.stored.length === 0, JSON.stringify(res));
  await page.close(); corrupt = false;
}

// 4) 데이터(와이파이 아님): 큰 파일은 묻고, 거절하면 503, 작은 음성은 묻지 않음
{
  hits.length = 0;
  const big = Buffer.alloc(9 * 1024 * 1024, 5);
  const { page } = await newPage({ network: 'cellular' });
  const res = await page.evaluate(new Function(`return (async () => { ${setup('window.__ask.answer = false;')}
    A.CELLULAR_ASK_BYTES; // 상수 존재
    const m = await A.loadManifest();
    m.files[0].size = ${big.length}; // 9MB 로 보이게(묻는 기준 8MB 초과)
    const a = await A.resolve('/dev-model/face.glb');
    const v = await A.resolve('/dev-tts/aaaaaaaaaaaaaaaa.m4a');
    return { s: a.status, err: a.headers.get('x-asset-error'), asked: notes.asked, vs: v.status }; })()`));
  check('데이터: 큰 파일은 묻고 거절하면 503(declined), 작은 음성은 묻지 않고 받음', res.s === 503 && res.err === 'declined' && res.asked === 1 && res.vs === 200, JSON.stringify(res));
  await page.close();
}

// 5) 저장 공간 부족 → 안내, 받지 않음
{
  const { page } = await newPage({ quota: 1_000_000 });
  const res = await page.evaluate(new Function(`return (async () => { ${setup()}
    const a = await A.resolve('/dev-model/face.glb'); return { s: a.status, err: a.headers.get('x-asset-error'), nospace: notes.nospace, stored: window.__files.size }; })()`));
  check('공간 부족: 502·nospace, 안내 1회, 파일 안 만듦', res.s === 502 && res.err === 'nospace' && res.nospace === 1 && res.stored === 0, JSON.stringify(res));
  await page.close();
}

// 6) 버전이 바뀌면 바뀐 파일만 새로 받고, 같은 것은 유지. 미리 받기(와이파이만)
{
  hits.length = 0; faceNow = FACE; version = 1;
  const { page } = await newPage();
  const res = await page.evaluate(new Function(`return (async () => { ${setup()}
    const p1 = await A.prefetch({ kind: 'model', tier: 'low' });
    const p2 = await A.prefetch({ kind: 'tts', group: 'core' });
    const again = await A.prefetch({ kind: 'model', tier: 'low' });
    return { p1, p2, again, stored: [...window.__files.keys()] }; })()`));
  check('미리 받기: 이 기기 단계(low) 3D와 음성 core 를 받고, 다시 불러도 건너뜀', res.p1.done === 1 && res.p2.done === 1 && res.again.done === 0, JSON.stringify(res));
  faceNow = FACE2; version = 2; // 서버에 새 얼굴이 올라옴
  hits.length = 0;
  const res2 = await page.evaluate(new Function(`return (async () => { ${setup()}
    await A.loadManifest({ force: true });
    const a = await A.resolve('/dev-model/face.glb'); const v = await A.resolve('/dev-tts/aaaaaaaaaaaaaaaa.m4a');
    return { la: (await a.arrayBuffer()).byteLength, first: new Uint8Array(await (await A.resolve('/dev-model/face.glb')).arrayBuffer())[0], lv: (await v.arrayBuffer()).byteLength }; })()`));
  const h = hits.map((x) => x.split(' ')[0]);
  check('버전 변경: 바뀐 얼굴만 다시 받고(음성은 그대로)', res2.first === 9 && h.filter((x) => x.includes('face')).length >= 1 && !h.some((x) => x.includes('/dev-tts/')), JSON.stringify({ res2, h }));
  await page.close();

  const { page: pc } = await newPage({ network: 'cellular' });
  const res3 = await pc.evaluate(new Function(`return (async () => { ${setup()} return await A.prefetch({ kind: 'model', tier: 'low' }); })()`));
  check('미리 받기는 와이파이가 아니면 하지 않음', res3.reason === 'not-wifi' && res3.done === 0, JSON.stringify(res3));
  await pc.close();
}

// 7) 기기 단계 고르기
{
  const { page } = await newPage();
  const res = await page.evaluate(new Function(`return (async () => { ${setup()}
    return { low1: A.pickTier({ memory: 2, cores: 8, gpu: 'Adreno (TM) 640' }), low2: A.pickTier({ memory: 8, cores: 8, gpu: 'Google SwiftShader' }), low3: A.pickTier({ memory: 6, cores: 4, gpu: 'Mali-G78' }),
      high: A.pickTier({ memory: 8, cores: 8, gpu: 'Adreno (TM) 750' }), mid: A.pickTier({ memory: 6, cores: 8, gpu: 'Mali-G77' }) }; })()`));
  check('기기 단계: 메모리·코어·GPU 이름으로 low/mid/high', res.low1 === 'low' && res.low2 === 'low' && res.low3 === 'low' && res.high === 'high' && res.mid === 'mid', JSON.stringify(res));
  await page.close();
}

await browser.close();
server.close();
console.log(failed ? `\n${failed}건 실패` : '\n전부 통과');
process.exit(failed ? 1 : 0);
