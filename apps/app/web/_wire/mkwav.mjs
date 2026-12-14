// 합성 음성(ogg/opus) → 가짜 마이크용 WAV (16kHz 모노). 크로미움으로 디코딩한다.
// 사용: node mkwav.mjs <입력.ogg> <출력.wav> [앞뒤 무음 초=0.6]
import { chromium } from 'playwright';
import { readFileSync, writeFileSync } from 'node:fs';

const [, , inp, out, padArg = '0.6'] = process.argv;
const pad = Number(padArg);
const b64 = readFileSync(inp).toString('base64');
const browser = await chromium.launch();
const page = await browser.newPage();
const res = await page.evaluate(async ({ b64, pad }) => {
  const bin = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
  const ctx = new AudioContext();
  const dec = await ctx.decodeAudioData(bin.buffer);
  const sr = 16000;
  const n = Math.ceil((dec.duration + pad * 2) * sr);
  const off = new OfflineAudioContext(1, n, sr);
  const src = off.createBufferSource();
  src.buffer = dec;
  src.connect(off.destination);
  src.start(pad);
  const o = await off.startRendering();
  const f = o.getChannelData(0);
  const pcm = new Int16Array(f.length);
  for (let i = 0; i < f.length; i++) pcm[i] = Math.max(-1, Math.min(1, f[i])) * 32767;
  const bytes = new Uint8Array(44 + pcm.length * 2);
  const dv = new DataView(bytes.buffer);
  const w = (p, s) => { for (let i = 0; i < s.length; i++) dv.setUint8(p + i, s.charCodeAt(i)); };
  w(0, 'RIFF'); dv.setUint32(4, 36 + pcm.length * 2, true); w(8, 'WAVE'); w(12, 'fmt ');
  dv.setUint32(16, 16, true); dv.setUint16(20, 1, true); dv.setUint16(22, 1, true);
  dv.setUint32(24, sr, true); dv.setUint32(28, sr * 2, true); dv.setUint16(32, 2, true); dv.setUint16(34, 16, true);
  w(36, 'data'); dv.setUint32(40, pcm.length * 2, true);
  new Int16Array(bytes.buffer, 44, pcm.length).set(pcm);
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(s);
}, { b64, pad });
writeFileSync(out, Buffer.from(res, 'base64'));
await browser.close();
console.log('wrote', out);
