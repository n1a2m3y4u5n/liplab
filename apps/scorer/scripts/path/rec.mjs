import { createRequire } from 'module'; const { chromium } = createRequire('D:/work/liplab-next/apps/web/package.json')('playwright');
import fs from 'fs'; import http from 'http';
const [, , wav, out] = process.argv;
const srv = http.createServer((q, r) => { r.setHeader('content-type', 'text/html'); r.end(fs.readFileSync(new URL('./page.html', import.meta.url))); }).listen(8765);
const V = { app: { channelCount: 1, echoCancellation: true, noiseSuppression: true }, noagc: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: false },
  raw: { channelCount: 1, echoCancellation: false, noiseSuppression: false, autoGainControl: false }, nsonly: { channelCount: 1, echoCancellation: false, noiseSuppression: true, autoGainControl: false } };
const res = {};
for (const [k, c] of Object.entries(V)) for (const codec of ['opus', 'pcm']) {
  const b = await chromium.launch({ args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', `--use-file-for-fake-audio-capture=${wav}`, '--autoplay-policy=no-user-gesture-required'] });
  const p = await (await b.newContext({ permissions: ['microphone'] })).newPage();
  await p.goto('http://localhost:8765/'); await p.waitForFunction(() => window.ready);
  res[`${k}_${codec}`] = await p.evaluate(([c, codec]) => window.run(c, 3600, codec), [c, codec]);
  await b.close(); console.log(k, codec, JSON.stringify(res[`${k}_${codec}`].settings));
}
fs.writeFileSync(out, JSON.stringify(res)); srv.close();
