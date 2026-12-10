// 측정용 정적 서버: round5/web 폴더(루트 /)와 /dev-model(GLB). THROTTLE=1이면 20Mbps·지연 40ms 근사.
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path';
const ROOT = path.resolve(process.env.ROOT || 'D:/work/liplab-next/_tools/design-lab/round5/web');
const MODEL = path.resolve('D:/work/liplab-dev-assets/mh-glb');
const PORT = +(process.env.PORT || 5391);
const THROTTLE = process.env.THROTTLE === '1';
const MIME = { '.html':'text/html;charset=utf-8','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.png':'image/png','.woff2':'font/woff2','.json':'application/json','.glb':'model/gltf-binary' };
const BPS = 20e6 / 8;
http.createServer((req, res) => {
  let u = decodeURIComponent(req.url.split('?')[0]); if (u.endsWith('/')) u += 'index.html';
  if (process.env.BEFORE === '1' && u === '/screens/practice-3d.js') u = '/_perf/practice-3d.before.js';
  const f = u.startsWith('/dev-model/') ? path.join(MODEL, u.slice(11)) : path.join(ROOT, u);
  if (!f.startsWith(u.startsWith('/dev-model/') ? MODEL : ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.statusCode = 404; return res.end(); }
  const st = fs.statSync(f); const ext = path.extname(f);
  const h = { 'Content-Type': MIME[ext] || 'application/octet-stream', 'Content-Length': st.size, 'Cache-Control': (ext === '.glb' || u.includes('/lib/three/')) ? 'max-age=3600' : 'no-cache' };
  res.writeHead(200, h);
  const send = () => {
    if (!THROTTLE || st.size < 50000) return fs.createReadStream(f).pipe(res);
    const s = fs.createReadStream(f, { highWaterMark: 64 * 1024 });
    s.on('data', (c) => { s.pause(); res.write(c); setTimeout(() => s.resume(), c.length / BPS * 1000); });
    s.on('end', () => res.end());
  };
  setTimeout(send, THROTTLE ? 40 : 0);
}).listen(PORT, '127.0.0.1', () => console.log('up', PORT));
