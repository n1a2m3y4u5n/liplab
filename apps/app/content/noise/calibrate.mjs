// 소음 대화(상황 대화 3단계)의 소음 크기 맞추기 값 재기.  node apps/app/content/noise/calibrate.mjs
// 듣기 6단계(@소음/*)를 만든 tts-ming-new/tools/gen3.py 의 SNR 정의를 그대로 쓴다:
//   말소리 '말하는 구간' RMS(20ms 창 중 가장 큰 창의 10% 넘는 창들) ÷ 소음 RMS = 10^(SNR/20)
// 상황 대화의 상대 말 합성 음성 여러 개와 소음(babble)을 브라우저(Chromium)로 풀어 RMS 를 잰다 → talk-noise.js 의 SPEECH_RMS
import fs from 'node:fs';
import crypto from 'node:crypto';
import { chromium } from 'playwright';
const ASSETS = process.env.LIPLAB_DEV_ASSETS || 'D:/work/liplab-dev-assets';
const NOISE = process.env.LIPLAB_BABBLE || 'D:/work/liplab-old/backend/data/sound/noise/babble.ogg';
const sit = JSON.parse(fs.readFileSync('apps/app/web/data/situations.json', 'utf8'));
const key = (t) => crypto.createHash('sha1').update(String(t).trim()).digest('hex').slice(0, 16);
const texts = [];
for (const p of sit.places) for (const t of p.short) if (!t.me) texts.push(t.text);
const files = texts.map((t) => `${ASSETS}/tts-ming/${key(t)}.ogg`).filter((f) => fs.existsSync(f)).slice(0, 40);
const b64 = (f) => fs.readFileSync(f).toString('base64');
const browser = await chromium.launch();
const page = await browser.newPage();
const measure = async (data) => page.evaluate(async (d) => {
  const bin = Uint8Array.from(atob(d), (c) => c.charCodeAt(0));
  const ac = new OfflineAudioContext(1, 48000, 48000);
  const buf = await ac.decodeAudioData(bin.buffer);
  const x = buf.getChannelData(0); const sr = buf.sampleRate; const w = Math.round(0.02 * sr); const n = Math.floor(x.length / w);
  const r = []; let all = 0;
  for (let i = 0; i < n; i++) { let s = 0; for (let j = 0; j < w; j++) { const v = x[i * w + j]; s += v * v; } r.push(Math.sqrt(s / w)); all += s; }
  const mx = Math.max(...r); const act = r.filter((v) => v > mx * 0.1);
  return { active: Math.sqrt(act.reduce((a, v) => a + v * v, 0) / act.length), rms: Math.sqrt(all / (n * w)), sec: x.length / sr };
}, data);
const speech = [];
for (const f of files) speech.push(await measure(b64(f)));
const noise = await measure(b64(NOISE));
await browser.close();
const med = (a) => { const s = [...a].sort((p, q) => p - q); return s[Math.floor(s.length / 2)]; };
const act = speech.map((s) => s.active);
const out = { clips: speech.length, speechActiveRms: { median: med(act), min: Math.min(...act), max: Math.max(...act) }, noise };
console.log(JSON.stringify(out, null, 2));
