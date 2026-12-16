// RECFIX(12-16) 확인 사진: 시험 계정 하나로 로그인한 뒤 연습 기록을 몇 개 심고 기록 탭·인사 화면을 찍는다.
// 사용: node recfix-shots.mjs <주소(예: http://localhost:5291)> <사진 폴더> <상태 폴더> [이름 앞붙이]
// 상태 폴더에는 qa-live-account.mjs 가 만든 state.json 이 있어야 한다. 비밀번호는 출력하지 않는다.
import { chromium } from 'playwright';
import fs from 'node:fs';
const [,, base, out, dir, pre = 'recfix'] = process.argv;
fs.mkdirSync(out, { recursive: true });
const STUB = () => { const S = window.SpeechRecognition || window.webkitSpeechRecognition; if (S) S.available = async () => 'unavailable'; };

/** 지난 며칠의 연습 기록(듣기·독화·말하기)을 만든다. days = 며칠 전 목록 */
const SEED = (days) => {
  const DAY = 86400000; const n = new Date(); const d0 = new Date(n.getFullYear(), n.getMonth(), n.getDate()).getTime();
  const W = [['사과', '자과'], ['공', '콩'], ['불', '풀'], ['밤', '맘'], ['소', '조'], ['달', '탈']];
  const raw = { v: 1, events: [], sessions: [], efforts: [], attempts: [] };
  let k = 0;
  const put = (t, kind, where, cnt, okEvery) => {
    const sid = `qa-${t}`; let ok = 0;
    for (let i = 0; i < cnt; i += 1) {
      const tt = t + i * 20000; const w = W[(k += 1) % W.length]; const good = kind === 'speak' || i % okEvery !== 0; if (good) ok += 1;
      raw.events.push({ t: tt, kind, item: w[0], ok: good, jamo: ['ㅅ', 'ㅈ'], ...(good ? {} : { chosen: w[1], pair: ['ㅅ', 'ㅈ'] }) });
      raw.attempts.push({ v: 1, id: `qa-${tt}`, t: tt, kind, where, itemId: w[0], shown: kind === 'speak' ? `${w[0]} 주세요` : w[0], answer: w[0], picked: good ? w[0] : w[1], ok: good, session: sid });
    }
    raw.sessions.push({ t: t + cnt * 20000, kind, count: cnt, wrong: cnt - ok, minutes: Math.max(1, Math.round(cnt / 3)), id: sid });
  };
  for (const back of days) {
    const base0 = d0 - back * DAY + (back === 0 ? Math.min(Date.now() - d0 - 600000, 10 * 3600000) : 19 * 3600000);
    put(base0, 'listen', '소리 구별', 8 + (back % 3) * 2, 3);
    if (back % 2 === 0) put(base0 + 300000, 'lips', '독화', 6, 4);
    if (back % 3 === 0) put(base0 + 450000, 'speak', '말하기', 4, 1);
  }
  localStorage.setItem('liplab.r5.learn.v1', JSON.stringify(raw));
};

const b = await chromium.launch({ args: ['--mute-audio'] });
const errs = [];
async function page(w, h) {
  const ctx = await b.newContext({ viewport: { width: w, height: h }, locale: 'ko-KR', storageState: `${dir}/state.json`, deviceScaleFactor: 1 });
  await ctx.addInitScript(STUB);
  const p = await ctx.newPage();
  p.on('pageerror', (e) => errs.push(`${w}: ${e.message}`));
  return { ctx, p };
}
const sizes = [[1440, 900], [820, 1180], [390, 844]];
for (const [label, days] of [['many', [0, 1, 2, 4, 5, 7, 9, 12, 15, 16, 20]], ['few', [0, 1]]]) {
  for (const [w, h] of sizes) {
    const { ctx, p } = await page(w, h);
    await p.goto(`${base}/#/today`, { waitUntil: 'load' }); await p.waitForTimeout(1500);
    await p.evaluate(SEED, days);
    await p.goto(`${base}/#/records`, { waitUntil: 'load' }); await p.reload({ waitUntil: 'load' }); await p.waitForTimeout(2500);
    const hash = await p.evaluate(() => location.hash);
    await p.screenshot({ path: `${out}/${pre}-records-${label}-${w}.png`, fullPage: true });
    const info = await p.evaluate(() => {
      const top = document.querySelector('.nr-cal__top'); const day = document.querySelector('.nr-day__head h2');
      const bars = [...document.querySelectorAll('.nr-wk')].map((x) => Math.round(x.querySelector('i')?.getBoundingClientRect().height || 0));
      const box = document.querySelector('.nr-t__bars')?.getBoundingClientRect();
      return { calTop: top?.innerText.replace(/\s+/g, ' '), day: day?.innerText, bars, barsBox: box && [Math.round(box.width), Math.round(box.height)], over: document.documentElement.scrollWidth - innerWidth };
    });
    console.log(label, w, hash, JSON.stringify(info));
    await p.goto(`${base}/#/records/trends`, { waitUntil: 'load' }); await p.waitForTimeout(1500);
    await p.screenshot({ path: `${out}/${pre}-trends-${label}-${w}.png`, fullPage: true });
    console.log('주간 추이 그래프 폭', w, JSON.stringify(await p.evaluate(() => { const a = document.querySelector('.nr-chart__svg')?.getBoundingClientRect(); const c = document.querySelector('.nr-r2__chart')?.getBoundingClientRect(); return a && c && [Math.round(a.width), Math.round(c.width)]; })));
    await ctx.close();
  }
}
// 탭을 눌러 기록으로 들어간 직후(60ms) 사진: 움직임이 없으면 다 그려진 모습이어야 한다
{
  const { ctx, p } = await page(390, 844);
  await p.goto(`${base}/#/today`, { waitUntil: 'load' }); await p.waitForTimeout(2500);
  await p.locator('a[href="#/records"]:visible').first().click(); await p.waitForTimeout(60);
  await p.screenshot({ path: `${out}/${pre}-records-enter-60ms-390.png` });
  const anim = await p.evaluate(() => document.getAnimations().filter((a) => a.effect?.target?.closest?.('.nr-home') || String(a.effect?.pseudoElement || '').includes('view-transition')).length);
  console.log('진입 직후 기록 탭 안 움직임 수', anim);
  await ctx.close();
}
// 로그인 인사 화면: 손이 없고 도카 통통·파도는 그대로
for (const [w, h] of [[1440, 900], [390, 844]]) {
  const { ctx, p } = await page(w, h);
  await p.goto(`${base}/#/auth/done?next=%2Ftoday`, { waitUntil: 'load' }); await p.waitForTimeout(1600);
  await p.screenshot({ path: `${out}/${pre}-hello-${w}.png` });
  const r = await p.evaluate(() => ({ hand: document.querySelectorAll('.nf-hand').length, greet: document.querySelectorAll('.nf-greet').length, hello: document.querySelector('.nf-done__hello')?.innerText }));
  console.log('인사', w, JSON.stringify(r));
  await ctx.close();
}
console.log('페이지 오류', errs.length ? errs : 0);
await b.close();
