// 작업 REAL — 배치 확인(소리 체크) 결과가 시작점·듣기 단계·오늘 카드까지 이어지는지 시나리오 4개로 확인한다.
// 사용: node web/_qa/real-flow.mjs [주소=http://127.0.0.1:4173]   (빌드본 미리보기가 떠 있어야 함)
import { createRequire } from 'node:module';
const require = createRequire('D:/work/liplab-next/package.json');
const { chromium } = require('playwright');
const BASE = process.argv[2] || 'http://127.0.0.1:4173';

const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
let fails = 0;
const ok = (cond, msg) => { if (!cond) fails += 1; console.log(cond ? '  ok  ' : '  FAIL', msg); };

async function scenario(name, { full = false, hear, words, skip = false, expect }) {
  console.log(`\n[${name}]`);
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'ko-KR' });
  await ctx.route('**/api/**', (r) => (/\/auth\/session/.test(r.request().url())
    ? r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ user: { id: 'f', displayName: '나', email: 'f@example.test', emailVerified: true }, session: { id: 's' }, csrfToken: 'x' }) })
    : r.fulfill({ status: 404, contentType: 'application/json', body: '{}' })));
  const page = await ctx.newPage();
  const errs = []; page.on('pageerror', (e) => errs.push(String(e)));
  const go = async (hash) => { await page.goto(`${BASE}/?nol=1&k=${Math.random()}#${hash}`); await page.waitForTimeout(1200); };
  const text = () => page.evaluate(() => document.body.innerText);

  await go(`/onboarding/sound-check${full ? '?full=1' : ''}`);
  if (skip) {
    await page.locator('.nf-first__top a').click(); await page.waitForTimeout(900);
  } else {
    await page.click('#o4-start'); await page.waitForTimeout(700);
    const seq = [...hear, ...words];
    for (let i = 0; i < seq.length; i++) {
      const a = seq[i];
      if (a === 'yes' || a === 'no') await page.locator(`.nf-cell[data-value="${a}"]`).first().click();
      else await page.locator(`.n-answer[data-answer="${a}"]`).first().click();
      await page.waitForTimeout(700);
    }
    await page.waitForTimeout(500);
  }
  ok(/#\/onboarding\/result/.test(await page.evaluate(() => location.hash)), '소리 체크 뒤 결과 화면으로 간다');
  const point = await page.evaluate(() => { try { return JSON.parse(localStorage.getItem('liplab.dc1.v1') || '{}').startPoint ?? null; } catch { return 'err'; } });
  ok(point === expect.point, `시작점 저장: ${point} (기대 ${expect.point})`);
  const res = await text();
  ok(expect.skipNote ? /기본 시작점이에요/.test(res) && /소리 체크 하기/.test(res) : !/기본 시작점이에요/.test(res), expect.skipNote ? '건너뛰면 기본 시작점이라고 알리고 "소리 체크 하기" 버튼이 있다' : '결과 화면에 기본값 안내가 없다');
  await go('/practice/listen/units');
  const u = await text();
  ok(u.includes(expect.stepName), `듣기 단계: 지금 단계 "${expect.stepName}" 가 열려 있다`);
  const nowStep = await page.evaluate(() => document.querySelector('.np-step[aria-pressed="true"] .np-step__name')?.textContent || '');
  ok(nowStep === expect.stepName, `듣기 단계 화면이 "${nowStep}" 에서 열림 (기대 ${expect.stepName})`);
  await go('/today');
  const t = await text();
  ok(expect.today.test(t), `오늘 카드: ${expect.today}`);
  const href = await page.evaluate(() => [...document.querySelectorAll('a')].find((a) => /오늘의 학습|5분 시작|입 모양 보기/.test(a.textContent))?.getAttribute('href') || '');
  ok(expect.href.test(href), `오늘 시작 버튼 주소 ${href} (기대 ${expect.href})`);
  ok(!errs.length, `JS 오류 없음${errs.length ? ` ${errs[0].slice(0, 80)}` : ''}`);
  await ctx.close();
}

// 짧은 체크: 소리 3개(음·(소리 없음)·스) → 낱말 3개(사·딸·손). full: 여섯 소리(소리 없음 4번째) + 짝 3 + 낱말 3.
await scenario('가벼움 — 전부 듣고 맞힘(긴 체크)', {
  full: true,
  hear: ['yes', 'yes', 'yes', 'no', 'yes', 'yes', 'yes'], words: ['사', '자', '마', '딸', '밥', '손'],
  expect: { point: 4, stepName: '실생활', today: /듣기|연습/, href: /pair=L6-0/ },
}).catch((e) => { fails += 1; console.log('  FAIL 가벼움 시나리오가 끝나지 않음', String(e).slice(0, 160)); });
await scenario('중간 — 짧은 체크, 낱말 하나 틀림', {
  hear: ['yes', 'no', 'yes'], words: ['사', '달', '손'],
  expect: { point: 3, stepName: '낱말과 숫자', today: /듣기/, href: /pair=L4-0/ },
}).catch((e) => { fails += 1; console.log('  FAIL 중간 시나리오가 끝나지 않음', String(e).slice(0, 160)); });
await scenario('고도 — 소리가 거의 안 들림', {
  hear: ['no', 'no', 'no'], words: ['사', '딸', '손'],
  expect: { point: 0, stepName: '소리 알아차리기', today: /입 모양 보기부터/, href: /lipread/ },
}).catch((e) => { fails += 1; console.log('  FAIL 고도 시나리오가 끝나지 않음', String(e).slice(0, 160)); });
await scenario('건너뛰기', {
  skip: true,
  expect: { point: null, skipNote: true, stepName: '낱말과 숫자', today: /듣기/, href: /pair=L4-0/ },
}).catch((e) => { fails += 1; console.log('  FAIL 건너뛰기 시나리오가 끝나지 않음', String(e).slice(0, 160)); });

await browser.close();
console.log(fails ? `\n${fails}개 실패` : '\n시나리오 모두 통과');
process.exit(fails ? 1 : 0);
