// AI 코치 국외 이전 동의(coach-consent.js) 확인.  node web/coach-consent.test.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const store = new Map();
globalThis.localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k), clear: () => store.clear() };
const C = await import('./coach-consent.js');
let failed = 0;
const check = (name, fn) => { try { store.clear(); fn(); console.log('ok  ', name); } catch (e) { failed += 1; console.log('FAIL', name, e.message); } };

check('서버와 같은 이름·판(consents kind coach_transfer, 처리방침 4판)', () => {
  const models = readFileSync(new URL('../../api/src/liplab_api/modules/privacy/models.py', import.meta.url), 'utf8');
  assert.match(models, /ACCOUNT_CONSENTS = \("terms", "privacy", "coach_transfer"\)/);
  const svc = readFileSync(new URL('../../api/src/liplab_api/modules/auth/service.py', import.meta.url), 'utf8');
  assert.ok(svc.includes(`TERMS_VERSION = "${C.CONSENT_VERSION}"`));
  assert.equal(C.CONSENT_KIND, 'coach_transfer');
});
check('기기 기록은 계정별: 다른 계정·모름은 null', () => {
  assert.equal(C.readLocal('a'), null);
  C.writeLocal('a', true); assert.equal(C.readLocal('a'), true); assert.equal(C.readLocal('b'), null); assert.equal(C.readLocal(''), null);
  C.writeLocal('a', false); assert.equal(C.readLocal('a'), false);
  store.set(C.LOCAL_KEY, '{망가짐'); assert.equal(C.readLocal('a'), null);
});
check('서버 목록에서 가장 최근 줄(철회하면 false)', () => {
  assert.equal(C.grantedIn([]), false); assert.equal(C.grantedIn(null), false);
  assert.equal(C.grantedIn([{ kind: 'terms', granted: true }, { kind: 'coach_transfer', granted: true, learnerId: null }]), true);
  assert.equal(C.grantedIn([{ kind: 'coach_transfer', granted: false, learnerId: null }]), false);
});
check('카드 글: Anthropic(미국)·30일·학습 안 씀·안 쓰면 안 보냄, 금지 표현 없음', () => {
  const all = C.CONSENT_LINES.map((l) => l.text).join(' ');
  for (const w of ['Anthropic(미국)', '30일', '학습에 쓰지 않아요', '쓰지 않으면 아무것도 보내지 않아요', '설정 > 개인정보 동의']) assert.ok(all.includes(w), w);
  assert.ok(!/치료|청력 개선/.test(all));
});

if (failed) { console.log(`\n${failed}개 실패`); process.exit(1); }
console.log('\n모두 통과');
