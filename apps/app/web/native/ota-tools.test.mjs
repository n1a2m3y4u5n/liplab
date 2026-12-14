// 서버 쪽 도구(deploy/home/ota_tools.py)가 만든 latest.json 을 앱 쪽 검사(ota.js)가 받아들이는지: 파이썬 서명 ↔ 자바스크립트 검증.
//   node web/native/ota-tools.test.mjs   (파이썬 + cryptography 필요: 환경변수 LIPLAB_PY 로 지정, 없으면 건너뜀)
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, existsSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { verifyLatest } from './ota.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const TOOL = resolve(HERE, '../../../../deploy/home/ota_tools.py');
const PY = process.env.LIPLAB_PY || 'D:/work/liplab-next/apps/api/.venv/Scripts/python.exe';
if (!existsSync(PY)) { console.log('파이썬을 못 찾아 건너뜀(LIPLAB_PY 로 지정)'); process.exit(0); }
const run = (...a) => execFileSync(PY, ['-I', TOOL, ...a], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();

let failed = 0;
const check = async (name, fn) => { try { await fn(); console.log('ok  ', name); } catch (e) { failed += 1; console.log('FAIL', name, e.message); } };

const tmp = mkdtempSync(join(tmpdir(), 'ota-'));
const dir = join(tmp, 'app-update'); const sec = join(tmp, 'secrets'); mkdirSync(dir);
const zip = (name, body) => { const f = join(tmp, name); writeFileSync(f, body); return f; };
const latest = () => JSON.parse(readFileSync(join(dir, 'latest.json'), 'utf8'));

const pub = run('keygen', '--secrets', sec);
await check('공개키만 출력되고 개인키는 출력되지 않는다', () => { assert.ok(/^[A-Za-z0-9+/=]{80,}$/.test(pub)); assert.ok(!pub.includes('PRIVATE')); });
await check('키는 한 번만 만든다(다시 실행해도 같은 공개키)', () => assert.equal(run('keygen', '--secrets', sec), pub));

for (const v of ['v1', 'v2', 'v3', 'v4']) run('publish', '--dir', dir, '--secrets', sec, '--zip', zip(`${v}.zip`, `bundle ${v}`), '--version', v, '--min-native', '3');
await check('게시한 latest.json 을 앱 검사가 통과시킨다(파이썬 서명 ↔ 웹 암호)', async () => {
  const p = await verifyLatest(latest(), pub);
  assert.equal(p.version, 'v4'); assert.equal(p.minNative, 3);
  assert.equal(p.sha256, createHash('sha256').update('bundle v4').digest('hex'));
  assert.equal(p.size, 'bundle v4'.length); assert.ok(p.url.startsWith('https://liplab.app/app-update/bundles/v4'));
});
await check('다른 키의 공개키로는 거부', async () => { const other = run('keygen', '--secrets', join(tmp, 'other')); assert.equal(await verifyLatest(latest(), other), null); });
await check('이전 묶음 3개만 보관(오래된 v1 삭제)', () => { assert.deepEqual(readdirSync(join(dir, 'bundles')).sort(), ['v2.zip', 'v3.zip', 'v4.zip']); });
await check('되돌리기: v4 → v3 → v2, 앱 검사 통과', async () => {
  run('rollback', '--dir', dir, '--secrets', sec); assert.equal((await verifyLatest(latest(), pub)).version, 'v3');
  run('rollback', '--dir', dir, '--secrets', sec); assert.equal((await verifyLatest(latest(), pub)).version, 'v2');
});
await check('가장 오래된 묶음에서 더 되돌릴 수 없고, 지정해서 앞으로 갈 수 있다', async () => {
  assert.throws(() => run('rollback', '--dir', dir, '--secrets', sec));
  run('rollback', '--dir', dir, '--secrets', sec, '--to', 'v4'); assert.equal((await verifyLatest(latest(), pub)).version, 'v4');
});
await check('이름에 경로 문자가 있으면 거부', () => assert.throws(() => run('publish', '--dir', dir, '--secrets', sec, '--zip', zip('x.zip', 'x'), '--version', '../evil')));

rmSync(tmp, { recursive: true, force: true });
if (failed) { console.log(`${failed}개 실패`); process.exit(1); }
console.log('모두 통과');
