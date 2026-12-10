// 점검용 촬영·검증 스크립트: 390·1440 전체 + 구간별 + 기능 상호작용 + 200% 글자 확대 + 터치 44px + 온보딩 경로 + BC1~BC3 + 움직임 줄이기
import { createRequire } from 'node:module';
import path from 'node:path';
import fs from 'node:fs';
import { pathToFileURL, fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const { chromium } = require('D:/work/liplab-next/node_modules/playwright');
const here = path.dirname(fileURLToPath(import.meta.url));
const landing = path.resolve(here, '..');
const url = pathToFileURL(path.join(landing, 'index.html')).href;
const out = path.join(landing, 'shots');
fs.mkdirSync(out, { recursive: true });

for (const f of fs.readdirSync(out)) {
  if (f.endsWith('.png') || f === '_console.txt') fs.unlinkSync(path.join(out, f));
}

const sizes = [{ w: 390, h: 844, tag: 'm' }, { w: 1440, h: 900, tag: 'pc' }];
const browser = await chromium.launch({ channel: 'chrome' }).catch(() => chromium.launch());
const problems = [];

for (const s of sizes) {
  const ctx = await browser.newContext({ viewport: { width: s.w, height: s.h }, deviceScaleFactor: s.tag === 'm' ? 2 : 1 });
  const page = await ctx.newPage();
  page.on('console', m => { if (['error', 'warning'].includes(m.type())) problems.push(`[${s.tag}] console.${m.type()}: ${m.text()}`); });
  page.on('pageerror', e => problems.push(`[${s.tag}] pageerror: ${e.message}`));
  page.on('requestfailed', r => problems.push(`[${s.tag}] requestfailed: ${r.url()}`));
  page.on('response', r => { if (r.status() >= 400) problems.push(`[${s.tag}] http ${r.status()}: ${r.url()}`); });

  await page.goto(url + '?theme=bc1', { waitUntil: 'load' });
  await page.waitForTimeout(1000);

  // 1. 온보딩 링크 검증
  const badLinks = await page.evaluate(() => {
    return Array.from(document.querySelectorAll('a.btn')).map(a => a.getAttribute('href')).filter(h => h !== '../web/index.html#/onboarding/welcome');
  });
  if (badLinks.length) problems.push(`[${s.tag}] 시작하기 경로 불일치: ${badLinks.join(', ')}`);

  // 2. '조' 단추 클릭해 두 파형 비교 확인 + 첫 화면 가시성 검증
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
  await page.click('[data-wave-btn="jo"]');
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
  await page.waitForTimeout(1000);
  const wread = await page.textContent('#wread');
  if (!wread || !wread.includes('첫소리 구간이 달라요')) {
    problems.push(`[${s.tag}] 살아 있는 요소 반응 이상: ${wread}`);
  }
  const foldCheck = await page.evaluate(() => {
    const r = document.getElementById('wread').getBoundingClientRect();
    const hdr = document.querySelector('.hdr');
    const hBtn = document.querySelector('.hdr .hdr-cta');
    const hStyle = getComputedStyle(hBtn);
    return {
      wreadBottom: Math.round(r.bottom),
      vh: window.innerHeight,
      hdrShowAtTop: hdr.classList.contains('show-cta'),
      hdrOpacityAtTop: parseFloat(hStyle.opacity)
    };
  });
  if (foldCheck.wreadBottom > foldCheck.vh) {
    problems.push(`[${s.tag}] 첫 화면 파형 체험 잘림: #wread bottom ${foldCheck.wreadBottom} > ${foldCheck.vh}`);
  }
  if (foldCheck.hdrShowAtTop || foldCheck.hdrOpacityAtTop > 0.05) {
    problems.push(`[${s.tag}] 첫 화면에서 헤더 시작하기 버튼 동시 경쟁 노출`);
  }
  await page.screenshot({ path: path.join(out, `at-${s.tag}-bc1-top.png`) });

  // 3. 전체 스크롤로 등장·숫자 세기 완료
  const H = await page.evaluate(() => document.documentElement.scrollHeight);
  for (let y = 0; y < H; y += Math.round(s.h * 0.5)) {
    await page.evaluate(v => window.scrollTo({ top: v, behavior: 'instant' }), y);
    await page.waitForTimeout(140);
  }
  await page.waitForTimeout(300);

  // 4. 가로 넘침 + 터치 영역(>=44px) 점검
  const metrics = await page.evaluate(() => {
    const sw = document.documentElement.scrollWidth;
    const cw = document.documentElement.clientWidth;
    const sh = document.documentElement.scrollHeight;
    const smallTargets = [];
    document.querySelectorAll('footer a, #features button, #features a, #fit button, header a').forEach(el => {
      const r = el.getBoundingClientRect();
      if (r.width === 0 && r.height === 0) return;
      if (getComputedStyle(el).visibility === 'hidden') return;
      if (r.height < 43.5 || r.width < 43.5) {
        smallTargets.push(`${el.tagName}:${el.textContent.trim().slice(0, 12)}(${Math.round(r.width)}x${Math.round(r.height)})`);
      }
    });
    return { sw, cw, sh, smallTargets };
  });
  if (metrics.sw > metrics.cw) problems.push(`[${s.tag}] 가로 넘침 ${metrics.sw} > ${metrics.cw}`);
  if (metrics.smallTargets.length) problems.push(`[${s.tag}] 터치 영역 44px 미달: ${metrics.smallTargets.join(', ')}`);
  console.log(`[${s.tag}] scrollHeight=${metrics.sh}px`);

  // 5. 기능 4종 + 나에게 맞춤 + 뒤집기 초기화 + 헤더 스크롤 노출 검증
  const featCheck = await page.evaluate(() => {
    const getConsD = () => document.querySelector('svg[data-listen] .w-cons')?.getAttribute('d') || '';
    const listenPlayBtns = document.querySelectorAll('#feat-listen [data-listen-replay]').length;
    document.querySelector('[data-opt="cho"]').click();
    const dCho = getConsD();
    document.querySelector('[data-opt="go"]').click();
    const dGo = getConsD();
    document.querySelector('[data-opt="so"]').click();

    // 독화 기본은 입모양 안내여야 함
    const lipDefaultGuide = !document.getElementById('lip-guide-view').hidden && document.getElementById('lip-load-view').hidden;
    document.querySelector('[data-lip-word="오이"]').click();
    const lipTitle = document.getElementById('lip-word-title').textContent;
    document.querySelector('[data-lip-tab="load"]').click();
    const lipLoadOpen = !document.getElementById('lip-load-view').hidden;
    document.getElementById('lip-altbtn').click(); // 불러오기에서 대안 버튼 누르면 안내로 전환
    const lipBackToGuide = !document.getElementById('lip-guide-view').hidden;
    document.querySelector('[data-lip-word="우유"]').click();

    // 말하기
    document.getElementById('speak-next').click();
    const spPhrase = document.getElementById('speak-phrase').textContent;
    document.getElementById('speak-next').click();
    document.getElementById('speak-next').click();

    // 상황 대화와 카드: 뒤집기 → 상황 전환/탭 전환 시 초기화
    document.getElementById('demo-flip').click();
    const flippedOn = document.getElementById('demo-card').classList.contains('flipped');
    document.getElementById('demo-next').click();
    const sitSel = document.querySelector('.sit-btn.sel')?.getAttribute('data-sit-idx');
    const flippedAfterSit = document.getElementById('demo-card').classList.contains('flipped');
    document.getElementById('demo-flip').click();
    document.querySelector('[data-talk-tab="sit"]').click();
    document.querySelector('[data-talk-tab="card"]').click();
    const flippedAfterTab = document.getElementById('demo-card').classList.contains('flipped');
    document.querySelector('[data-sit-idx="0"]').click();

    // 나에게 맞춤: 클릭 시 추천 카드 변경 + idx=3 파형 숨김/입모양·카드 표시 검증
    document.querySelector('[data-fit-idx="3"]').click();
    const fitRec3 = document.getElementById('fit-rec-title').textContent;
    const fit3WavesHidden = document.getElementById('fit-rec-waves').hidden;
    const fit3VisShown = !document.getElementById('fit-rec-visual').hidden;
    document.querySelector('[data-fit-idx="1"]').click();
    const fit1WavesShown = !document.getElementById('fit-rec-waves').hidden;

    // L1 68% 고정(data-count 없음) 확인
    const l1PctText = document.querySelector('#lip-load-view .l1-pct .num')?.textContent.trim();
    const l1HasCount = document.querySelector('#lip-load-view [data-count]') !== null;

    // 말하기 미리보기 라벨 확인
    const speakTopLabel = document.querySelector('#feat-speak .top .cnt')?.textContent.trim();
    const speakRecLabel = document.querySelector('#speak-rec .rec-label')?.textContent.trim();

    return {
      listenPlayBtns, diffChoGo: dCho !== dGo,
      lipDefaultGuide, lipTitle, lipLoadOpen, lipBackToGuide,
      spPhrase, flippedOn, sitSel, flippedAfterSit, flippedAfterTab,
      fitRec3, fit3WavesHidden, fit3VisShown, fit1WavesShown,
      l1PctText, l1HasCount, speakTopLabel, speakRecLabel
    };
  });
  if (featCheck.listenPlayBtns !== 1) problems.push(`[${s.tag}] 듣기 재생 버튼 중복: ${featCheck.listenPlayBtns}개`);
  if (!featCheck.diffChoGo) problems.push(`[${s.tag}] 듣기 초/고 파형 동일`);
  if (!featCheck.lipDefaultGuide) problems.push(`[${s.tag}] 독화 기본 탭이 입모양 안내가 아님`);
  if (featCheck.lipTitle !== '오이') problems.push(`[${s.tag}] 독화 낱말 전환 실패`);
  if (!featCheck.lipLoadOpen || !featCheck.lipBackToGuide) problems.push(`[${s.tag}] 독화 불러오기/안내 전환 실패`);
  if (!featCheck.spPhrase.includes('글로 적어')) problems.push(`[${s.tag}] 말하기 다음 문장 전환 실패`);
  if (!featCheck.flippedOn || featCheck.flippedAfterSit || featCheck.flippedAfterTab) {
    problems.push(`[${s.tag}] 대화 카드 뒤집기 초기화 실패: on=${featCheck.flippedOn}, afterSit=${featCheck.flippedAfterSit}, afterTab=${featCheck.flippedAfterTab}`);
  }
  if (featCheck.sitSel !== '1') problems.push(`[${s.tag}] 대화 카드 다른 문장 보기 선택 동기화 실패: ${featCheck.sitSel}`);
  if (!featCheck.fitRec3.includes('독화')) problems.push(`[${s.tag}] #fit 추천 연동 실패: ${featCheck.fitRec3}`);
  if (!featCheck.fit3WavesHidden || !featCheck.fit3VisShown || !featCheck.fit1WavesShown) {
    problems.push(`[${s.tag}] #fit idx=3 파형 전환 실패`);
  }
  if (featCheck.l1PctText !== '68' || featCheck.l1HasCount) {
    problems.push(`[${s.tag}] L1 68% 고정 실패: text=${featCheck.l1PctText}, hasCount=${featCheck.l1HasCount}`);
  }
  if (featCheck.speakTopLabel !== '말하기 미리보기' || !featCheck.speakRecLabel) {
    problems.push(`[${s.tag}] 말하기 미리보기/녹음 라벨 누락`);
  }
  if (s.tag === 'm' && metrics.sh > 8000) {
    problems.push(`[m] 모바일 전체 높이 8000px 초과: ${metrics.sh}px`);
  }
  if (s.tag === 'pc') {
    const wideTexts = await page.evaluate(() => {
      document.querySelector('#faq details').open = true;
      const sels = ['.bridge', '.faq .ans', '#start .lead', '.sec-foot', '.foot-sample'];
      return sels.map(sel => {
        const el = document.querySelector(sel);
        return { sel, w: el ? Math.round(el.getBoundingClientRect().width) : 0 };
      }).filter(x => x.w > 640);
    });
    if (wideTexts.length) problems.push(`[pc] 한 줄 폭 640px 초과: ${wideTexts.map(x => `${x.sel}(${x.w}px)`).join(', ')}`);
  }

  // 6. 섹션별 샷
  const marks = ['#scenes', '#features', '#fit', '#doka', '#price', '#faq', '#start'];
  for (const m of marks) {
    await page.evaluate(sel => {
      const e = document.querySelector(sel);
      window.scrollTo({ top: e.getBoundingClientRect().top + window.scrollY - 68, behavior: 'instant' });
    }, m);
    await page.waitForTimeout(350);
    await page.screenshot({ path: path.join(out, `at-${s.tag}-bc1-${m.slice(1)}.png`) });
  }
  await page.evaluate(() => window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' }));
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(out, `at-${s.tag}-bc1-foot.png`) });

  for (let i = 0; i < 4; i++) {
    await page.evaluate(idx => {
      const tab = document.querySelector(`[data-feat-tab="${idx}"]`);
      if (tab) tab.click();
      const e = document.querySelectorAll('.feat-row')[idx];
      if (!e) return;
      window.scrollTo({ top: e.getBoundingClientRect().top + window.scrollY - 84, behavior: 'instant' });
    }, i);
    await page.waitForTimeout(350);
    await page.screenshot({ path: path.join(out, `feat-${s.tag}-bc1-${i}.png`) });
  }
  // 추가 검증 샷: 독화 3D 불러오기(L1 물 68% + 도카), #fit idx=3, 모바일 요금표
  await page.evaluate(() => {
    const tab = document.querySelector('[data-feat-tab="1"]');
    if (tab) tab.click();
    document.querySelector('[data-lip-tab="load"]').click();
    const e = document.querySelector('#feat-lipread .app-screen');
    window.scrollTo({ top: e.getBoundingClientRect().top + window.scrollY - 84, behavior: 'instant' });
  });
  await page.waitForTimeout(450);
  await page.screenshot({ path: path.join(out, `lip-load-${s.tag}.png`) });
  await page.evaluate(() => { document.querySelector('[data-lip-tab="guide"]').click(); });

  await page.evaluate(() => {
    document.querySelector('[data-fit-idx="3"]').click();
    const tab = document.querySelector('[data-fit-tab="1"]');
    if (tab) tab.click();
    const e = document.getElementById('fit');
    window.scrollTo({ top: e.getBoundingClientRect().top + window.scrollY - 68, behavior: 'instant' });
  });
  await page.waitForTimeout(350);
  await page.screenshot({ path: path.join(out, `fit3-${s.tag}.png`) });
  await page.evaluate(() => {
    document.querySelector('[data-fit-idx="1"]').click();
    const tab = document.querySelector('[data-fit-tab="0"]');
    if (tab) tab.click();
    const ftab = document.querySelector('[data-feat-tab="0"]');
    if (ftab) ftab.click();
  });

  if (s.tag === 'm') {
    await page.evaluate(() => {
      const e = document.getElementById('h-tbl');
      window.scrollTo({ top: e.getBoundingClientRect().top + window.scrollY - 76, behavior: 'instant' });
    });
    await page.waitForTimeout(300);
    await page.screenshot({ path: path.join(out, `price-table-m.png`) });
  }

  // 7. 전체 페이지 촬영 (모바일은 1x)
  if (s.tag === 'm') {
    const fctx = await browser.newContext({ viewport: { width: s.w, height: s.h }, deviceScaleFactor: 1 });
    const fpage = await fctx.newPage();
    await fpage.goto(url + '?theme=bc1', { waitUntil: 'load' });
    await fpage.waitForTimeout(800);
    await fpage.click('[data-wave-btn="jo"]');
    await fpage.waitForTimeout(850);
    const fH = await fpage.evaluate(() => document.documentElement.scrollHeight);
    for (let y = 0; y < fH; y += Math.round(s.h * 0.6)) {
      await fpage.evaluate(v => window.scrollTo({ top: v, behavior: 'instant' }), y);
      await fpage.waitForTimeout(90);
    }
    await fpage.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
    await fpage.waitForTimeout(200);
    await fpage.addStyleTag({ content: '.hdr{position:static!important}' });
    await fpage.screenshot({ path: path.join(out, `full-${s.tag}-bc1.png`), fullPage: true });
    await fctx.close();
  } else {
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
    await page.waitForTimeout(200);
    const tag = await page.addStyleTag({ content: '.hdr{position:static!important}' });
    await page.screenshot({ path: path.join(out, `full-${s.tag}-bc1.png`), fullPage: true });
    await tag.evaluate(el => el.remove());
  }

  // 8. BC2·BC3 테마 전환 + BC2 대비 검증 (바닥글 시안 바꾸기 클릭)
  for (const th of ['bc2', 'bc3']) {
    await page.locator(`[data-theme-btn="${th}"]`).scrollIntoViewIfNeeded();
    await page.click(`[data-theme-btn="${th}"]`);
    await page.waitForTimeout(250);
    const cur = await page.evaluate(() => ({
      attr: document.documentElement.getAttribute('data-theme'),
      saved: localStorage.getItem('liplab.theme'),
      brandText: getComputedStyle(document.documentElement).getPropertyValue('--brand-text').trim()
    }));
    if (cur.attr !== th || cur.saved !== th) problems.push(`[${s.tag}] 테마 저장 불일치: ${JSON.stringify(cur)}`);
    if (th === 'bc2' && cur.brandText.toUpperCase() !== '#18181B') {
      problems.push(`[${s.tag}] BC2 --brand-text 명도 대비 위반: ${cur.brandText}`);
    }
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
    await page.waitForTimeout(200);
    await page.screenshot({ path: path.join(out, `theme-${s.tag}-${th}-top.png`) });
    if (th === 'bc2') {
      await page.evaluate(() => {
        const ftab = document.querySelector('[data-feat-tab="3"]');
        if (ftab) ftab.click();
        const e = document.getElementById('feat-cards');
        window.scrollTo({ top: e.getBoundingClientRect().top + window.scrollY - 80, behavior: 'instant' });
      });
      await page.waitForTimeout(250);
      await page.screenshot({ path: path.join(out, `theme-${s.tag}-bc2-cards.png`) });
    }
  }
  await page.click('[data-theme-btn="bc1"]');
  await page.waitForTimeout(150);

  // 9. 시스템 글자 크기 200% 확대(root 32px) 검증 + 독화 세그먼트 넘침 + 헤더 제목 가림 + 말하기 축 검증 + 샷
  await page.evaluate(() => {
    document.documentElement.style.fontSize = '32px';
    const ftab = document.querySelector('[data-feat-tab="1"]');
    if (ftab) ftab.click();
  });
  await page.waitForTimeout(350);
  const zoomLip = await page.evaluate(() => {
    const sw = document.documentElement.scrollWidth;
    const cw = document.documentElement.clientWidth;
    const spd = document.querySelector('#feat-lipread .speed');
    const card = document.querySelector('#feat-lipread .app-screen');
    const sr = spd.getBoundingClientRect();
    const cr = card.getBoundingClientRect();
    // 앵커 스크롤 시 헤더가 제목 가리는지 검증
    const sec = document.getElementById('features');
    sec.scrollIntoView({ behavior: 'instant', block: 'start' });
    const hdrBottom = document.querySelector('.hdr').getBoundingClientRect().bottom;
    const h2Top = document.getElementById('h-feat').getBoundingClientRect().top;
    return {
      bodyPx: parseFloat(getComputedStyle(document.body).fontSize),
      sw, cw, spdRight: Math.round(sr.right), cardRight: Math.round(cr.right),
      hdrBottom: Math.round(hdrBottom), h2Top: Math.round(h2Top)
    };
  });
  if (zoomLip.bodyPx < 32) problems.push(`[${s.tag}-200%] 본문 글자 미확대: ${zoomLip.bodyPx}px`);
  if (zoomLip.sw > zoomLip.cw + 1) problems.push(`[${s.tag}-200%] 독화 200% 확대 시 가로 넘침: ${zoomLip.sw} > ${zoomLip.cw}`);
  if (zoomLip.spdRight > zoomLip.cardRight + 1) problems.push(`[${s.tag}-200%] 독화 .speed 카드 밖 넘침: ${zoomLip.spdRight} > ${zoomLip.cardRight}`);
  if (zoomLip.h2Top < zoomLip.hdrBottom) problems.push(`[${s.tag}-200%] 고정 헤더가 섹션 제목 가림: h2Top=${zoomLip.h2Top} < hdrBottom=${zoomLip.hdrBottom}`);
  await page.screenshot({ path: path.join(out, `zoom200-${s.tag}-anchor.png`) });
  await page.evaluate(() => {
    const e = document.querySelector('#feat-lipread .app-screen');
    window.scrollTo({ top: e.getBoundingClientRect().top + window.scrollY - 120, behavior: 'instant' });
  });
  await page.waitForTimeout(250);
  await page.screenshot({ path: path.join(out, `zoom200-${s.tag}-lipread.png`) });

  await page.evaluate(() => {
    const ftab = document.querySelector('[data-feat-tab="2"]');
    if (ftab) ftab.click();
  });
  await page.waitForTimeout(250);
  const zoomCheck = await page.evaluate(() => {
    const axisSpans = Array.from(document.querySelectorAll('.pitch-axis span'));
    const maxLines = Math.max(...axisSpans.map(sp => sp.getClientRects().length));
    return {
      sw: document.documentElement.scrollWidth,
      cw: document.documentElement.clientWidth,
      axisMaxLines: maxLines
    };
  });
  if (zoomCheck.sw > zoomCheck.cw + 1) problems.push(`[${s.tag}-200%] 말하기 200% 확대 시 가로 넘침: ${zoomCheck.sw} > ${zoomCheck.cw}`);
  if (zoomCheck.axisMaxLines > 1) problems.push(`[${s.tag}-200%] 말하기 세로축 라벨 줄바꿈 깨짐: ${zoomCheck.axisMaxLines}줄`);
  await page.evaluate(() => {
    const e = document.querySelector('#feat-speak .app-screen');
    window.scrollTo({ top: e.getBoundingClientRect().top + window.scrollY - 120, behavior: 'instant' });
  });
  await page.waitForTimeout(250);
  await page.screenshot({ path: path.join(out, `zoom200-${s.tag}-speak.png`) });

  await ctx.close();

  // 10. 움직임 줄이기(prefers-reduced-motion: reduce) 확인
  const rctx = await browser.newContext({ viewport: { width: s.w, height: s.h }, reducedMotion: 'reduce' });
  const rpage = await rctx.newPage();
  rpage.on('pageerror', e => problems.push(`[${s.tag}-reduce] pageerror: ${e.message}`));
  await rpage.goto(url + '?theme=bc1', { waitUntil: 'load' });
  await rpage.waitForTimeout(350);
  const hiddenCount = await rpage.evaluate(() => {
    const els = Array.from(document.querySelectorAll('h1, h2, h3, p, .feat-row, .scene'));
    return els.filter(el => parseFloat(getComputedStyle(el).opacity) < 0.9).length;
  });
  if (hiddenCount > 0) problems.push(`[${s.tag}-reduce] 움직임 줄이기에서 흐린 요소 ${hiddenCount}개`);
  await rctx.close();
}

await browser.close();
const msg = problems.length ? problems.join('\n') : 'OK: 콘솔 오류 0, 요청 실패 0, 가로 넘침 0, 터치 44px·200% 확대·첫 화면·온보딩 링크·기능 상호작용·움직임 줄이기 모두 통과';
fs.writeFileSync(path.join(out, '_console.txt'), msg);
console.log(msg);
