// 입 모양 힌트 점검(lip-hint.js): 모든 퀴즈 문항에서 힌트가 보기 중 정답만 가리키는지 센다.  node web/lip-hint.test.mjs
import assert from 'node:assert/strict';
import { lipHint, hintSeparates } from './lip-hint.js';
import { SPEED_QUIZ_ITEMS } from './screens/play-gm1-data.js';

let failed = 0;
const check = (name, fn) => { try { fn(); console.log('ok  ', name); } catch (e) { failed += 1; console.log('FAIL', name, e.message); } };

check('명세서 vs 보청기: 같은 입술 닫힘(ㅁ·ㅂ)이 아니라 구별되는 특징을 말한다', () => {
  const h = lipHint('명세서', ['명세서', '보청기', '영수증', '진단서']);
  assert.doesNotMatch(h, /^처음에 두 입술이 붙었다 떨어져요$/);
  assert.equal(hintSeparates('명세서', ['명세서', '보청기', '영수증', '진단서']), true);
});
check('보기 없으면 처음 입 모양 · 모음', () => assert.equal(lipHint('바다'), '처음에 두 입술이 붙었다 떨어져요 · 입을 크게 벌려요'));
check("'첫소리' 같은 어려운 말을 쓰지 않는다", () => assert.doesNotMatch(lipHint('우유', ['우유', '오이', '여우', '아기']), /첫소리|모음/));

// 데이터 점검: 입모양 퀴즈 전 문항
let bad = 0; const out = [];
for (const it of SPEED_QUIZ_ITEMS) {
  if (!hintSeparates(it.w, it.o)) { bad += 1; if (out.length < 12) out.push(`${it.w} [${it.o.join(',')}] → ${lipHint(it.w, it.o)}`); }
}
console.log(`점검: 입모양 퀴즈 ${SPEED_QUIZ_ITEMS.length}문항 중 힌트가 정답만 가리키지 못하는 문항 ${bad}개(입 모양이 똑같은 보기)`);
out.forEach((x) => console.log('   ', x));
check('입 모양이 똑같은 보기가 아니면 모두 구별된다(못 하는 문항은 그렇다고 말한다)', () => {
  for (const it of SPEED_QUIZ_ITEMS) { const h = lipHint(it.w, it.o); if (!hintSeparates(it.w, it.o)) assert.match(h, /같은 보기가 있어요/); }
});
// 문장 읽기 힌트(lip-sentences.hintOf): 장소·마디 수가 같은 보기가 있으면 입 모양 하나를 더해 정답만 가리킨다
globalThis.localStorage ??= { getItem: () => null, setItem() {} };
const L = await import('./lip-sentences.js');
check('문장 읽기: 힌트가 보기 둘 이상에 맞는 문제가 없다(문장마다 보기 5벌)', () => {
  const by = new Map(L.SENTENCES.map((s) => [s.text, s]));
  const hint = (text, options) => L.hintOf({ answer: text, where: by.get(text).where, words: L.wordCount(text), options });
  for (const s of L.SENTENCES) for (let seed = 0; seed < 5; seed += 1) {
    const o = L.optionsFor(s.text, undefined, seed); const h = hint(s.text, o);
    const parts = h.split(' · ');
    const fits = o.filter((x) => by.has(x) && hint(x, [x]).startsWith(parts.slice(0, 2).join(' · ')) && (parts.length < 3 || hint(x, [s.text]).includes(parts[2]) || x === s.text));
    assert.equal(fits.length, 1, `${h} :: ${fits.join(' / ')}`);
  }
});
console.log(failed ? `${failed}개 실패` : '모두 통과');
if (failed) process.exitCode = 1;
