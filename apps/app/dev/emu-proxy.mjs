// 에뮬레이터 확인용: 화면 파일(round5/web)을 서빙하고 /api 를 로컬 API 로 전달. 호스트에서만 쓰는 개발 도구.
//   node apps/app/dev/emu-proxy.mjs [webDir] [port] [apiPort]
import { createServer, request } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
const [webDir = '_tools/design-lab/round5/web', port = 8799, apiPort = 8000] = process.argv.slice(2);
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.json': 'application/json', '.png': 'image/png', '.glb': 'model/gltf-binary', '.mp3': 'audio/mpeg', '.wav': 'audio/wav' };
createServer(async (req, res) => {
  // 앱 번들(다른 출처)에서 부르는 시험용 CORS(전체)
  res.setHeader('access-control-allow-origin', req.headers.origin || '*'); res.setHeader('access-control-allow-headers', 'authorization,content-type,x-csrf-token,range'); res.setHeader('access-control-allow-methods', 'GET,POST,PUT,PATCH,DELETE,OPTIONS'); res.setHeader('access-control-expose-headers', 'content-length,content-range');
  if (req.method === 'OPTIONS') { res.statusCode = 204; return res.end(); }
  if (req.url.startsWith('/api/')) {
    // 앱 번들(다른 출처)에서 부르는 시험용 CORS
    res.setHeader('access-control-allow-origin', req.headers.origin || '*'); res.setHeader('access-control-allow-headers', 'authorization,content-type,x-csrf-token'); res.setHeader('access-control-allow-methods', 'GET,POST,PUT,PATCH,DELETE,OPTIONS');
    if (req.method === 'OPTIONS') { res.statusCode = 204; return res.end(); }
    const p = request({ host: '127.0.0.1', port: apiPort, path: req.url, method: req.method, headers: { ...req.headers, host: `127.0.0.1:${apiPort}`, origin: `http://127.0.0.1:${apiPort}` } }, (r) => { res.writeHead(r.statusCode, r.headers); r.pipe(res); });
    p.on('error', () => { res.statusCode = 502; res.end(); });
    return req.pipe(p);
  }
  // 개발용 자료(저장소 밖): DEV_MODEL_DIR(3D 얼굴 GLB)·DEV_TTS_DIR(합성 음성)·MANIFEST_FILE(/app-assets/manifest.json). 이어받기(Range) 지원.
  const send = async (file, type) => {
    try {
      const b = await readFile(file); res.setHeader('content-type', type); res.setHeader('accept-ranges', 'bytes');
      const m = /bytes=(\d+)-/.exec(req.headers.range || '');
      if (m) { const st = Number(m[1]); res.statusCode = 206; res.setHeader('content-range', `bytes ${st}-${b.length - 1}/${b.length}`); return res.end(b.subarray(st)); }
      res.setHeader('content-length', b.length);
      if (process.env.THROTTLE_MS) { for (let i = 0; i < b.length; i += 65536) { res.write(b.subarray(i, i + 65536)); await new Promise((r) => setTimeout(r, Number(process.env.THROTTLE_MS))); } return res.end(); } // 느린 회선 흉내
      return res.end(b);
    } catch { res.statusCode = 404; return res.end('not found'); }
  };
  const u = decodeURIComponent(req.url.split('?')[0]);
  if (u === '/app-assets/manifest.json' && process.env.MANIFEST_FILE) return send(process.env.MANIFEST_FILE, 'application/json');
  if (u.startsWith('/dev-model/') && process.env.DEV_MODEL_DIR) return send(join(process.env.DEV_MODEL_DIR, normalize(u.slice(11))), 'model/gltf-binary');
  if (u.startsWith('/dev-tts/') && process.env.DEV_TTS_DIR) return send(join(process.env.DEV_TTS_DIR, normalize(u.slice(9))), u.endsWith('.m4a') ? 'audio/mp4' : 'audio/ogg');
  let path = decodeURIComponent(req.url.split('?')[0]);
  if (path.endsWith('/')) path += 'index.html';
  try { const f = join(webDir, normalize(path)); const b = await readFile(f); res.setHeader('content-type', types[extname(f)] || 'application/octet-stream'); res.end(b); }
  catch { res.statusCode = 404; res.end('not found'); }
}).listen(+port, '0.0.0.0', () => console.log('emu-proxy on', port));
