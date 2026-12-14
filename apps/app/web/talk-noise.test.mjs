// 시끄러운 곳 대화 소음 규칙(talk-noise.js) 확인.  node web/talk-noise.test.mjs
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
const store = new Map();
globalThis.localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
const N = await import('./talk-noise.js');
let failed = 0;
const check = (name, fn) => { try { store.clear(); fn(); console.log('ok  ', name); } catch (e) { failed += 1; console.log('FAIL', name, e.message); } };

check('소음 크기 단계는 듣기 6단계(@소음/*/10·5·0)와 같은 SNR', () => {
  assert.deepEqual(N.LEVELS.map((l) => l.snr), [10, 5, 0]);
  assert.deepEqual(N.LEVELS.map((l) => l.label), ['약하게', '보통', '세게']);
});
check('SNR 정의: 소음 RMS × 소리 크기 = 말소리 RMS / 10^(SNR/20)', () => {
  const noiseRms = 0.0707;
  for (const snr of [10, 5, 0]) {
    const g = N.gainFor(snr, noiseRms);
    const got = 20 * Math.log10(N.SPEECH_RMS / (noiseRms * g));
    assert.ok(Math.abs(got - snr) < 1e-9, `${snr} → ${got}`);
  }
  assert.equal(N.gainFor(5, 0), 0);
});
check('장소마다 소음 바탕: 지하철은 차 소리 섞음, 나머지는 웅성거림', () => {
  assert.deepEqual(N.placeNoise('transit'), { bed: 'transit', name: '지하철 소음' });
  assert.deepEqual(N.placeNoise('cafe'), { bed: 'crowd', name: '카페 소음' });
  assert.equal(N.placeNoise('없는곳').name, '사람 많은 곳 소음');
  for (const m of Object.values(N.MIX)) assert.ok(Math.abs(Math.hypot(m.babble, m.rumble) - 1) < 0.01); // 섞어도 RMS 1(SNR 그대로)
});
check('소음 원음은 합성 음성과 같은 이름 규칙(/dev-tts/<sha1 16>)', () => {
  assert.equal(crypto.createHash('sha1').update(N.NOISE_TEXT).digest('hex').slice(0, 16), 'c6951c9696882991');
});
check('마지막 소음 크기 기억, 모르는 값은 약하게', () => {
  assert.equal(N.readLevel(), 'low');
  N.saveLevel('high'); assert.equal(N.readLevel(), 'high');
  store.set('liplab.talk.noise', '??'); assert.equal(N.readLevel(), 'low');
});
check('소리 장치가 없으면 fail 로 알리고 멈추지 않는다', async () => {
  const seen = [];
  const nz = N.createTalkNoise({ onState: (s) => seen.push(s) });
  await nz.level(5);
  assert.deepEqual(seen, ['fail']); nz.destroy();
});
await new Promise((r) => setTimeout(r, 20));
if (failed) { console.log(`${failed}개 실패`); process.exit(1); }
console.log('talk-noise: 모두 통과');
