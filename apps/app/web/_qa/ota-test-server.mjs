// 작업 OTA 에뮬레이터 시험용 작은 서버: <dir>/app-update/ 아래 latest.json·bundles/*.zip 을 내준다(CORS 열림). deploy/serve.py 의 같은 경로를 흉내 낸다.
//   node web/_qa/ota-test-server.mjs D:/work/_ota_emu 8800     (adb reverse tcp:8800 tcp:8800 으로 에뮬레이터가 localhost:8800 으로 부른다)
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { join, normalize } from 'node:path';
const [root = '.', port = 8800] = process.argv.slice(2);
createServer(async (req, res) => {
  res.setHeader('access-control-allow-origin', '*'); res.setHeader('cache-control', 'no-cache');
  const u = decodeURIComponent((req.url || '').split('?')[0]);
  console.log(new Date().toISOString().slice(11, 19), req.method, u);
  if (req.method === 'OPTIONS') { res.statusCode = 204; return res.end(); }
  if (!/^\/app-update\/(latest\.json|bundles\/[0-9A-Za-z._-]+\.zip)$/.test(u)) { res.statusCode = 404; return res.end('not found'); }
  try { const b = await readFile(join(root, normalize(u))); res.setHeader('content-type', u.endsWith('.zip') ? 'application/zip' : 'application/json'); res.setHeader('content-length', b.length); res.end(b); }
  catch { res.statusCode = 404; res.end('not found'); }
}).listen(+port, '127.0.0.1', () => console.log('ota test server on', port));
