// 말하기 '모음 만들기' 계산 시험: node web/speak-vowel.test.mjs
// 합성 모음(성대 펄스 → 공명 3개)으로 LPC 포먼트가 맞게 나오는지, '아'로 맞춘 뒤 모음 판정이 맞는지 본다.
// 실제 사람 목소리 시험(립랩 합성 음성 아·이·우·어·으)은 보고서(BUILDA-report.md)에 결과를 남겼다.
import assert from 'node:assert/strict';
import { formantsOf, scaleFromA, norm, nearest, inTarget, toMap, planOf, holdStep, median, VOWELS, BASE_SET, ALL_SET, NEAR, HOLD_MS } from './speak-vowel.js';

let n = 0; const t = (name, fn) => { fn(); n += 1; console.log(`ok ${n} ${name}`); };

/** 합성 모음: f0 펄스를 2차 공명기 F1·F2·F3 에 차례로 지나게 한다 */
function synth({ f1, f2, f3 = 2800, f0 = 120, sr = 48000, len = 2048, amp = 0.2 }) {
  let x = new Float64Array(len + 4000);
  const period = Math.round(sr / f0);
  for (let i = 0; i < x.length; i += period) x[i] = 1;
  for (const [f, bw] of [[f1, 80], [f2, 110], [f3, 160]]) {
    const r = Math.exp((-Math.PI * bw) / sr); const c = 2 * r * Math.cos((2 * Math.PI * f) / sr); const d = -r * r;
    const y = new Float64Array(x.length);
    for (let i = 0; i < x.length; i += 1) y[i] = (1 - c - d) * x[i] + c * (y[i - 1] || 0) + d * (y[i - 2] || 0);
    x = y;
  }
  const out = x.slice(4000, 4000 + len); let m = 0; for (const v of out) m = Math.max(m, Math.abs(v));
  return Float32Array.from(out, (v) => (v / m) * amp);
}
const near = (got, want, tol) => Math.abs(got - want) / want <= tol;

t('합성 모음의 F1 20%·F2 15% 안으로 찾는다(남성 높이 120Hz)', () => {
  for (const [v, ref] of Object.entries(VOWELS)) {
    const r = formantsOf(synth(ref), 48000);
    assert.ok(r, `${v} 못 찾음`);
    assert.ok(near(r.f1, ref.f1, 0.2) && near(r.f2, ref.f2, 0.15), `${v}: ${r.f1.toFixed(0)}/${r.f2.toFixed(0)} ≠ ${ref.f1}/${ref.f2}`);
  }
});
t('44.1kHz 마이크도 같다', () => {
  const r = formantsOf(synth({ ...VOWELS['ㅣ'], sr: 44100 }), 44100);
  assert.ok(r && near(r.f2, VOWELS['ㅣ'].f2, 0.15));
});
t('조용하거나 잡음이면 목소리로 보지 않는다', () => {
  assert.equal(formantsOf(new Float32Array(2048), 48000), null);
  let s = 7; const noise = Float32Array.from({ length: 2048 }, () => { s = (s * 16807) % 2147483647; return (s / 2147483647 - 0.5) * 0.3; });
  assert.equal(formantsOf(noise, 48000), null);
});
t("여성·아이 목소리: '아'로 맞추면 다른 모음도 제자리로 온다", () => {
  for (const scale of [1.2, 1.35]) { // 여성 약 1.2배, 아이 약 1.35배 높은 포먼트
    const f0 = scale > 1.3 ? 260 : 210;
    const say = (v) => formantsOf(synth({ f1: VOWELS[v].f1 * scale, f2: VOWELS[v].f2 * scale, f3: 2800 * scale, f0 }), 48000);
    const a = say('ㅏ'); const k = scaleFromA(a.f1, a.f2);
    // 여성(1.2배)은 다섯 모음 모두, 높은 아이 목소리(1.35배·260Hz)는 ㅏ·ㅣ·ㅜ 만 장담한다(LPC 는 높은 목소리에서 약하다: 보고서의 약한 점)
    const set = scale > 1.3 ? BASE_SET : ALL_SET;
    for (const v of set) {
      const r = say(v); assert.ok(r, `${scale} ${v} 못 찾음`);
      assert.equal(nearest(norm(r, k), set).v, v, `${scale}배 ${v}`);
    }
  }
});
t('맞추기 전에는 아이 목소리 ㅓ 가 다른 칸으로 간다(맞추기가 필요한 까닭)', () => {
  const r = formantsOf(synth({ f1: VOWELS['ㅓ'].f1 * 1.35, f2: VOWELS['ㅓ'].f2 * 1.35, f0: 260 }), 48000);
  assert.notEqual(nearest(r, ALL_SET).v, 'ㅓ');
});
t('목표 칸: 가장 가까운 모음이 목표이고 거리가 NEAR 안', () => {
  assert.ok(inTarget(VOWELS['ㅏ'], 'ㅏ', BASE_SET));
  assert.ok(!inTarget(VOWELS['ㅏ'], 'ㅣ', BASE_SET));
  assert.ok(!inTarget({ f1: 1200, f2: 3000 }, 'ㅏ', BASE_SET), '아주 먼 점은 칸 밖');
  assert.ok(NEAR > 0 && NEAR < 0.5);
});
t('지도: ㅣ 는 왼쪽 위, ㅏ 는 아래, ㅜ 는 오른쪽 위', () => {
  const i = toMap(VOWELS['ㅣ']); const a = toMap(VOWELS['ㅏ']); const u = toMap(VOWELS['ㅜ']);
  assert.ok(i.x < a.x && a.x < u.x);
  assert.ok(i.y < a.y && u.y < a.y);
  for (const v of ALL_SET) { const p = toMap(VOWELS[v]); assert.ok(p.x > 0.02 && p.x < 0.98 && p.y > 0.02 && p.y < 0.98, `${v} 지도 안`); }
});
t('판 순서: 처음엔 ㅏ·ㅣ·ㅜ 6개, 다음엔 ㅓ·ㅡ 까지 5개', () => {
  assert.deepEqual(planOf(false).set, BASE_SET); assert.equal(planOf(false).items.length, 6);
  assert.deepEqual(planOf(true).set, ALL_SET); assert.equal(planOf(true).items.length, 5);
});
t('머문 시간: 목소리일 때만 세고, 칸 밖이면 천천히 줄어든다', () => {
  let h = 0;
  for (let i = 0; i < 30; i += 1) h = holdStep(h, { inside: true, voiced: true }, 20);
  assert.equal(h, 600);
  h = holdStep(h, { inside: false, voiced: true }, 100); assert.equal(h, 550);
  h = holdStep(h, { inside: true, voiced: false }, 100); assert.equal(h, 550);
  assert.ok(HOLD_MS >= 500);
  assert.equal(median([5, 1, 9]), 5);
});
console.log(`\n${n}개 통과`);
