// 에뮬레이터 확인용: 화면 파일(round5/web)을 서빙하고 /api 를 로컬 API 로 전달. 호스트에서만 쓰는 개발 도구.
//   node apps/app/dev/emu-proxy.mjs [webDir] [port] [apiPort]
import { createServer, request } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
const [webDir = '_tools/design-lab/round5/web', port = 8799, apiPort = 8000] = process.argv.slice(2);
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.json': 'application/json', '.png': 'image/png', '.glb': 'model/gltf-binary', '.mp3': 'audio/mpeg', '.wav': 'audio/wav' };
createServer(async (req, res) => {
  if (req.url.startsWith('/api/')) {
    // 앱 번들(다른 출처)에서 부르는 시험용 CORS
    res.setHeader('access-control-allow-origin', req.headers.origin || '*'); res.setHeader('access-control-allow-headers', 'authorization,content-type,x-csrf-token'); res.setHeader('access-control-allow-methods', 'GET,POST,PUT,PATCH,DELETE,OPTIONS');
    if (req.method === 'OPTIONS') { res.statusCode = 204; return res.end(); }
    const p = request({ host: '127.0.0.1', port: apiPort, path: req.url, method: req.method, headers: { ...req.headers, host: `127.0.0.1:${apiPort}`, origin: `http://127.0.0.1:${apiPort}` } }, (r) => { res.writeHead(r.statusCode, r.headers); r.pipe(res); });
    p.on('error', () => { res.statusCode = 502; res.end(); });
    return req.pipe(p);
  }
  // 개발용 자료(저장소 밖): 3D 얼굴 GLB 등은 DEV_MODEL_DIR 에서 내려준다. 앱 번들·저장소에는 넣지 않는다.
  if (req.url.startsWith('/dev-model/') && process.env.DEV_MODEL_DIR) {
    try { const b = await readFile(join(process.env.DEV_MODEL_DIR, normalize(decodeURIComponent(req.url.slice(11).split('?')[0])))); res.setHeader('content-type', 'model/gltf-binary'); return res.end(b); }
    catch { res.statusCode = 404; return res.end('not found'); }
  }
  let path = decodeURIComponent(req.url.split('?')[0]);
  if (path.endsWith('/')) path += 'index.html';
  try { const f = join(webDir, normalize(path)); const b = await readFile(f); res.setHeader('content-type', types[extname(f)] || 'application/octet-stream'); res.end(b); }
  catch { res.statusCode = 404; res.end('not found'); }
}).listen(+port, '0.0.0.0', () => console.log('emu-proxy on', port));
