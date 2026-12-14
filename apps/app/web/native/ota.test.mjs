// 화면 묶음 업데이트(ota.js)의 서명 검사·받을지 판단 시험.  node web/native/ota.test.mjs
import assert from 'node:assert/strict';
import { generateKeyPairSync, sign } from 'node:crypto';
import { verifyLatest, decide, bundleDate, afterRollback, BIG_BYTES } from './ota.js';

let failed = 0;
const check = async (name, fn) => { try { await fn(); console.log('ok  ', name); } catch (e) { failed += 1; console.log('FAIL', name, e.message); } };

const mk = () => generateKeyPairSync('ec', { namedCurve: 'P-256' });
const spki = (k) => k.publicKey.export({ type: 'spki', format: 'der' }).toString('base64');
const latestOf = (k, payload) => { const data = Buffer.from(JSON.stringify(payload)); return { payload: data.toString('base64'), sig: sign('sha256', data, { key: k.privateKey, dsaEncoding: 'ieee-p1363' }).toString('base64') }; };
const P = { v: 1, version: '2026.12.14.1530-abc1234', url: 'https://liplab.app/app-update/bundles/a.zip', sha256: 'a'.repeat(64), size: 900000, minNative: 1 };
const ctx = (o = {}) => ({ current: '2026.12.13.0900-old', nativeBuild: 1, failed: [], base: 'https://liplab.app/app-update', allowHttp: false, wifi: true, ...o });

const K = mk(); const OTHER = mk();
await check('올바른 서명은 통과하고 내용을 돌려준다', async () => assert.equal((await verifyLatest(latestOf(K, P), spki(K)))?.version, P.version));
await check('다른 키로 서명한 묶음은 거부', async () => assert.equal(await verifyLatest(latestOf(OTHER, P), spki(K)), null));
await check('내용을 바꾸면(주소·sha256 바꿔치기) 거부', async () => {
  const l = latestOf(K, P); const evil = { ...l, payload: Buffer.from(JSON.stringify({ ...P, url: 'https://evil.example/x.zip' })).toString('base64') };
  assert.equal(await verifyLatest(evil, spki(K)), null);
});
await check('서명이 없거나 깨졌거나 공개키가 없으면 거부(오류를 던지지 않음)', async () => {
  assert.equal(await verifyLatest({ payload: 'x' }, spki(K)), null);
  assert.equal(await verifyLatest({ payload: '@@@', sig: '###' }, spki(K)), null);
  assert.equal(await verifyLatest(latestOf(K, P), ''), null);
  assert.equal(await verifyLatest(null, spki(K)), null);
});
await check('형식 번호(v)가 다르면 거부', async () => assert.equal(await verifyLatest(latestOf(K, { ...P, v: 2 }), spki(K)), null));

await check('새 묶음이면 받는다', () => assert.deepEqual(decide(P, ctx()), { action: 'download', reason: '' }));
await check('지금 묶음과 같으면 건너뜀', () => assert.equal(decide(P, ctx({ current: P.version })).reason, 'latest'));
await check('예전에 되돌아온(실패한) 묶음은 다시 안 받음', () => assert.equal(decide(P, ctx({ failed: [P.version] })).reason, 'failed-before'));
await check('https 가 아니면 거부, 시험용 localhost 만 http 허용', () => {
  const h = { ...P, url: 'http://liplab.app/app-update/bundles/a.zip' };
  assert.equal(decide(h, ctx()).reason, 'not-https');
  const l = { ...P, url: 'http://localhost:8800/app-update/bundles/a.zip' };
  assert.equal(decide(l, ctx({ base: 'http://localhost:8800/app-update' })).reason, 'not-https');
  assert.equal(decide(l, ctx({ base: 'http://localhost:8800/app-update', allowHttp: true })).action, 'download');
});
await check('우리 서버가 아닌 주소의 묶음은 거부', () => assert.equal(decide({ ...P, url: 'https://cdn.evil.example/a.zip' }, ctx()).reason, 'other-origin'));
await check('최소 네이티브보다 낮은 앱에는 안 내림(새 앱이 필요)', () => {
  assert.equal(decide({ ...P, minNative: 5 }, ctx({ nativeBuild: 4 })).action, 'need-apk');
  assert.equal(decide({ ...P, minNative: 5 }, ctx({ nativeBuild: 5 })).action, 'download');
});
await check('와이파이가 아니면 1MB 넘는 묶음은 다음에, 작으면 받음', () => {
  assert.equal(decide({ ...P, size: BIG_BYTES + 1 }, ctx({ wifi: false })).action, 'defer');
  assert.equal(decide({ ...P, size: BIG_BYTES }, ctx({ wifi: false })).action, 'download');
  assert.equal(decide({ ...P, size: BIG_BYTES * 5 }, ctx({ wifi: true })).action, 'download');
});
await check('sha256 모양이 틀리면 거부', () => assert.equal(decide({ ...P, sha256: 'zz' }, ctx()).reason, 'shape'));
await check('묶음 날짜 표시', () => { assert.equal(bundleDate('2026.12.14.1530-abc1234'), '12월 14일'); assert.equal(bundleDate('dev'), ''); });

await check('되돌아온 묶음은 한 번 더 시도하고, 두 번째에 포기(영구 실패 아님)', () => {
  let st = { failed: [], rb: {} };
  st = afterRollback(st, 'v9'); assert.deepEqual(st.failed, []); assert.equal(decide(P, ctx({ failed: st.failed })).action, 'download');
  st = afterRollback(st, 'v9'); assert.deepEqual(st.failed, ['v9']);
  assert.deepEqual(afterRollback({ failed: ['v9'], rb: { v9: 2 } }, 'v10').failed, ['v9']);
});

if (failed) { console.log(`${failed}개 실패`); process.exit(1); }
console.log('모두 통과');
