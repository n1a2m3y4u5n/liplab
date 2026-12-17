// G5 · 길 찾기 (피그마 '놀이' 페이지, PC는 지도 크게 · 휴대폰은 얼굴 크게)
// 얼굴이 들려주는 안내 두 마디를 듣고 지도의 흰 건물을 바로 누른다 → 정답까지 가는 길이 그려진다.
// 연습 다섯 곳 · 랭킹전 이번 주 여덟 곳(소리 없이, 찾은 수가 같으면 빠른 쪽이 위)
import { nAnswer, markAnswer, afterAnswer, appear } from '../nd.js';
import { stageFor, logRound } from '../curriculum.js';
import { getAutoplayEnabled } from '../components.js';
import { haptic } from '../motion.js';
import { stepTo, stepBusy } from './nd-step.js';
import { isGateOpen, whenGateClear } from '../loading.js';
import { WAYFINDING_ITEMS } from './play-gm2-data.js';
import { getGameRankRecord, saveGameRankResult } from './play-rank-data.js';
import { clearStaleToasts, getBest, saveBest, pickSessionItems } from './play-gm2-common.js';
import {
  esc, overOpen, eul, textShown, nCount, nPin, marksOf, topbar, faceBlock, setBubble, playFace,
  startFrame, boardLink, pick, wordRows, doneFrame, doneTitle, onSaveClick, fitLine,
} from './nd-play2-parts.js';

import { choiceReport, routeTip } from '../round-report.js';
import { withRoundCard, bindRoundCard } from './nd-round-card.js';

export const nd = true;
/** 안내 방향(판 끝 분석 묶음). buildMapOptions 와 같은 낱말로 가른다 */
const dirOf = (cue) => (/오른쪽|우회전/.test(cue) ? '오른쪽 안내' : /왼쪽|좌회전/.test(cue) ? '왼쪽 안내' : /직진|건너|올라/.test(cue) ? '곧장 가는 안내' : '그 밖의 안내');

const PRACTICE_LEN = 5;
const RANK_LEN = 8;
const WEEKLY_ROUTE_SET = Array.from({ length: RANK_LEN }, (_, i) => WAYFINDING_ITEMS[(i * 5 + 1) % WAYFINDING_ITEMS.length]);

/* ───────── 지도 ─────────
   네 모퉁이(0 왼쪽 위, 1 오른쪽 위, 2 왼쪽 아래, 3 오른쪽 아래)에 흰 건물이 하나씩 있다. 안내에 나오는 것만 더 그린다.
   자리는 [x, y, 너비, 높이]. m: 휴대폰·태블릿 390×256, d: PC 880×700(위 200은 제목 자리) */
function buildMapOptions(item, seed) {
  const cue = item.steps.join(' ');
  let target = (seed + item.destination.length) % 4;
  if (/오른쪽|우회전/.test(cue)) target = seed % 2 === 0 ? 1 : 3;
  else if (/왼쪽|좌회전/.test(cue)) target = seed % 2 === 0 ? 0 : 2;
  else if (/직진|건너|올라/.test(cue)) target = seed % 2 === 0 ? 0 : 1;
  const rest = item.distractors.slice(0, 3); const opts = new Array(4); let d = 0;
  opts[target] = item.destination;
  for (let i = 0; i < 4; i += 1) if (!opts[i]) { opts[i] = rest[d] || '동네 가게'; d += 1; }
  return { opts, target };
}
const LANDMARKS = ['빵집', '분수대', '우체통', '은행', '꽃집', '매점', '편의점', '약국', '생선 가게', '채소 매대', '문구점', '놀이터', '부동산', '수납 창구', '화장실', '시계탑', '번호표 기계', '연못', '매표소', '접수대', '초등학교', '지하 보도', '엘리베이터', '에스컬레이터', '계단', '유리문', '현관', '버스 정류장', '안내 데스크', '출구'];
function landmarks(item, opts) {
  const all = item.steps.join(' ');
  const find = (s) => LANDMARKS.find((l) => s.includes(l) && !opts.some((o) => o.includes(l) || l.includes(o)));
  const sign = /파란 (간판|안내판)/.test(all) ? 'blue' : /물음표 간판/.test(all) ? 'ask' : '';
  return { cross: /횡단보도|신호등/.test(all), sign, name: sign ? '' : find(item.steps[1]) || find(item.steps[0]) || '' };
}
const BASE = [
  { m: [20, 24, 126, 68], d: [56, 32, 296, 120], bg: [[56, 176, 140, 112], [212, 176, 140, 112]] },
  { m: [244, 24, 126, 68], d: [528, 32, 296, 120], bg: [[528, 176, 140, 112], [684, 176, 140, 112]] },
  { m: [20, 168, 126, 68], d: [56, 456, 296, 120], bg: [[56, 600, 140, 140], [212, 600, 140, 140]] },
  { m: [244, 168, 126, 68], d: [528, 456, 296, 120], bg: [[528, 600, 140, 140], [684, 600, 140, 140]], bgm: [206, 168, 28, 68] },
];
/* 왼쪽 아래는 이름이 짧으면 세로로 큰 건물 */
const TALL = { m: [20, 168, 126, 68], d: [56, 456, 200, 188], bg: [[272, 456, 80, 188]] };
/* '파란 간판 옆 큰 건물' */
const BIG = [
  { m: [8, 8, 112, 96], d: [56, 32, 224, 256], sm: [128, 62, 22, 35], sd: [296, 200, 56, 88] },
  { m: [232, 8, 138, 96], d: [600, 32, 224, 256], sm: [202, 62, 22, 35], sd: [528, 200, 56, 88] },
  { m: [8, 152, 112, 92], d: [56, 456, 224, 220], sm: [128, 206, 22, 35], sd: [296, 556, 56, 88] },
  { m: [232, 152, 138, 92], d: [600, 456, 224, 220], sm: [202, 206, 22, 35], sd: [528, 556, 56, 88] },
];
/* 안내에 나온 가게 이름표(휴대폰·태블릿)와, 그만큼 비켜난 건물 */
const NAMED = [
  { m: [20, 42, 126, 62], tag: [20, 8, 126, 28] }, { m: [244, 42, 126, 62], tag: [244, 8, 126, 28] },
  { m: [20, 156, 126, 62], tag: [20, 224, 126, 28] }, { m: [244, 156, 126, 62], tag: [244, 224, 126, 28] },
];
const pct = (v, t) => +((v / t) * 100).toFixed(3);
const pos = (m, d) => `${m ? `--mx:${pct(m[0], 390)};--my:${pct(m[1], 256)};--mw:${pct(m[2], 390)};--mh:${pct(m[3], 256)};` : ''}${d ? `--dx:${pct(d[0], 880)};--dy:${pct(d[1], 700)};--dw:${pct(d[2], 880)};--dh:${pct(d[3], 700)};` : ''}`;
const part = (cls, m, d, inner = '') => `<span class="np2-m ${cls}${m ? '' : ' is-pc'}${d ? '' : ' is-mobile'}" style="${pos(m, d)}">${inner}</span>`;
const BARS = (n) => Array.from({ length: n }, () => '<i></i>').join('');

function plots(item, opts, target) {
  const lm = landmarks(item, opts);
  const list = opts.map((name, i) => {
    if (i === target && lm.sign) return { ...BIG[i], bg: [], sign: lm.sign };
    if (i === target && lm.name) return { ...BASE[i], m: NAMED[i].m, tag: NAMED[i].tag, tagAt: i % 2 ? 0 : 1, name: lm.name, bgm: null };
    return i === 2 && [...name].length <= 4 ? { ...TALL } : { ...BASE[i] };
  });
  return { list, cross: lm.cross };
}
function mapHtml(item, opts, target) {
  const { list, cross } = plots(item, opts, target);
  const blocks = [[-40, 0, 424, 320], [496, 0, 424, 320], [-40, 424, 424, 320], [496, 424, 424, 320]];
  return `${blocks.map((b) => part('np2-block', null, b)).join('')}
    ${part('np2-road', [156, -10, 40, 280], null)}${part('np2-road', [-10, 112, 410, 36], null)}
    ${list.map((p) => `${p.bgm ? part('np2-bg', p.bgm, null) : ''}${p.bg.map((b, k) => part('np2-bg', k === p.tagAt ? p.tag : null, b, p.name && k === p.tagAt ? `<b class="n-t-body-b">${esc(p.name)}</b>` : '')).join('')}`).join('')}
    ${cross ? part('np2-cross', [158, 155, 36, 17], [395, 440, 90, 48], BARS(6)) : ''}
    ${list.map((p) => (p.sign ? part('np2-sign', p.sm, p.sd, `<i></i><b class="n-t-sub-b">${p.sign === 'ask' ? '?' : ''}</b>`) : '')).join('')}
    <div class="np2-way" data-np2-way></div>
    ${opts.map((name, i) => nAnswer({ label: name, size: 'title', attrs: { 'data-i': i, style: pos(list[i].m, list[i].d) } }).replace('class="n-answer"', 'class="n-answer np2-m np2-bldg"')).join('')}
    ${part('np2-from', [164, 188, 24, 28], [417, 557, 46, 55], '<svg viewBox="0 0 46.2 55" aria-hidden="true"><path fill="currentColor" d="M23.1 0L46.2 55L23.1 42.9L0 55Z"/></svg>')}
    ${part('np2-from__t n-t-body-b', [146, 215, 60, 27], [400, 620, 80, 27], '출발')}`;
}
/** 출발한 곳에서 정답 건물까지. 위쪽 건물은 옆에서, 아래쪽 건물은 네거리를 돌아 위에서 들어간다 */
function wayHtml(item, opts, target) {
  const p = plots(item, opts, target).list[target];
  const make = (b, sign, o) => { // b: 건물, o: 길 치수
    const left = target % 2 === 0; const side = left ? -1 : 1; const r = o.r;
    if (target < 2) {
      const y = sign ? b[1] + b[3] * (o.pc ? 0.344 : 0.375) : b[1] + b[3] / 2; const x = (left ? b[0] + b[2] : b[0]) - side * o.gap;
      return { d: `M${o.cx} ${o.sy}V${y + r}Q${o.cx} ${y} ${o.cx + side * r} ${y}H${x}`, x, y, a: left ? 180 : 0 };
    }
    const x = b[0] + b[2] / 2; const y = b[1] - o.gap;
    return { d: `M${o.cx} ${o.sy}V${o.cy + r}Q${o.cx} ${o.cy} ${o.cx + side * r} ${o.cy}H${x - side * r}Q${x} ${o.cy} ${x} ${o.cy + r}V${y}`, x, y, a: 90 };
  };
  const draw = (w, W, H, cls) => `<svg class="${cls}" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true"><path d="${w.d}"/></svg><span class="np2-tip ${cls}" style="left:${pct(w.x, W)}%;top:${pct(w.y, H)}%;--a:${w.a}deg"><svg viewBox="0 0 30 48" aria-hidden="true"><path d="M6 42L24 24L6 6"/></svg></span>`;
  return draw(make(p.m, p.sign, { cx: 176, cy: 130, sy: 184, r: 8, gap: 9 }), 390, 256, 'is-mobile')
    + draw(make(p.d, p.sign, { cx: 440, cy: 372, sy: 548, r: 28, gap: 16, pc: true }), 880, 700, 'is-pc');
}

/* 시작 그림: 건물 여섯 채와 그 사이로 난 길 */
const blocksArt = (xs, ys, w, h, r) => ys.map((y, j) => xs.map((x, i) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="var(${j === 0 && i === 2 ? '--n-blue-soft' : '--n-line'})"/>`).join('')).join('');
const START_ART = `<svg class="np2-only-strip" viewBox="0 0 350 184" preserveAspectRatio="xMidYMax meet" aria-hidden="true">${blocksArt([0, 124.67, 249.33], [0, 104], 100.67, 80, 10)}<g transform="translate(108.67 22.4)" fill="none" stroke="var(--n-ink)" stroke-width="8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 152V81.6C4 75 9.4 69.6 16 69.6H116.7C123.3 69.6 128.7 64.2 128.7 57.6V29.6C128.7 23 134 17.6 140.7 17.6H196M182.4 31.2L196 17.6L182.4 4"/></g><circle cx="112.67" cy="173.4" r="10.4" fill="var(--n-ink)"/></svg>
<svg class="np2-only-wide" viewBox="0 0 768 628" preserveAspectRatio="xMidYMax meet" aria-hidden="true">${blocksArt([0, 274.5, 549], [0, 342], 219, 286, 22)}<g transform="translate(237 99)" fill="none" stroke="var(--n-ink)" stroke-width="20" stroke-linecap="round" stroke-linejoin="round"><path d="M10 505V243C10 227.6 22.6 215 38 215H256.7C272 215 284.7 202.4 284.7 187V72C284.7 56.6 297.3 44 312.7 44H432.9M398.9 78L432.9 44L398.9 10"/></g><circle cx="247" cy="602" r="26" fill="var(--n-ink)"/></svg>`;

export function render() { return '<div id="np2-route"></div>'; }

export function mount(view, ctx) {
  clearStaleToasts();
  const root = view.querySelector('#np2-route');
  const rank = ctx.query.get('mode') === 'rank';
  // 단계(docs/app/curriculum-ui.md): 1 조용한 길 · 2 카페 소음 · 3 지하철 소음 · 4 마스크 쓴 안내 = 문항 band. 랭킹전은 그대로
  const stage = stageFor(ctx, 'route');
  const POOL = WAYFINDING_ITEMS.filter((x) => x.band === stage);
  const total = rank ? RANK_LEN : PRACTICE_LEN;
  let how = ctx.query.get('sound') === '0' ? 'lips' : 'caption'; // caption 소리와 글 | lips 입 모양만(소리 없음)
  let show = true; let offset = 0; let items = []; let idx = 0; let oks = []; let missed = []; let now = null; let judged = false;
  let trials = []; // 판 끝 분석(RESULT4): 문제마다 { answer: 가야 할 곳, picked, options, correct, group: 안내 방향 }
  let startedAt = 0; let sec = 0; let face = null; let timer = 0; let tick = 0;

  const silent = () => rank || how === 'lips';
  let hold = () => {}; let step = () => {};
  const clear = () => { hold(); step(); clearTimeout(timer); clearInterval(tick); timer = 0; tick = 0; face?.destroy(); face = null; };
  const score = () => oks.filter(Boolean).length;
  const note = () => `${idx + 1}/${total} · ${Math.floor(sec)}초`;

  /* ── 시작 ── */
  const start = () => {
    clear();
    const rec = getGameRankRecord('route');
    root.innerHTML = startFrame({
      title: rank ? '길 찾기 랭킹전' : '길 찾기', art: START_ART,
      record: rank
        ? { label: '이번 주 최고 기록', value: rec.hasPlayed && rec.bestScore !== null ? `${rec.bestScore}곳` : '아직이에요' }
        : { label: '내 최고 기록', value: `${getBest('route', 0)}곳` },
      groups: rank ? [] : [{ label: '안내 방법', html: pick({ id: 'np2-how', label: '안내 방법', options: [{ value: 'caption', label: '소리와 글' }, { value: 'lips', label: '입 모양만' }], value: how }) }],
      facts: rank
        ? [{ text: '소리 없이 여덟 곳을 찾아요' }, { text: '찾은 수가 같으면 빠른 쪽이 앞서요' }]
        : [{ text: '안내를 듣고 건물을 찾아요' }, { text: '모두 다섯 곳이에요' }],
      start: { label: rank ? '랭킹전 시작' : '길 찾기 시작', id: 'np2-start' },
      links: rank ? boardLink('route') : '',
    });
  };

  /* ── 놀이 ── */
  const begin = () => {
    clear();
    items = rank ? WEEKLY_ROUTE_SET.slice() : pickSessionItems(POOL.length ? POOL : WAYFINDING_ITEMS, PRACTICE_LEN, offset);
    idx = 0; oks = []; missed = []; judged = false; startedAt = performance.now(); sec = 0; trials = [];
    show = rank || (how === 'caption' && textShown('route'));
    root.innerHTML = `<div class="n-focus np2 np2-route" data-phase="play">
      <section class="n-stage np2-route__face" aria-label="안내 보고 듣기">
        ${topbar('<div data-np2-count="top"></div>')}
        <div data-np2-count="side"></div>
        ${faceBlock({ id: 'np2-face', playLabel: '안내 다시 보기', under: '<div class="np2-guide" data-np2-guide></div>' })}
      </section>
      <section class="np2-map" aria-label="지도">
        <div class="np2-map__head">${topbar()}<h1 class="n-t-title">어느 건물로 갈까요?</h1></div>
        <div class="np2-map__in" id="np2-map" role="group" aria-label="건물 고르기"></div>
      </section>
      <p class="sr-only" id="np2-say" role="status"></p>
    </div>`;
    face = playFace(root.querySelector('#np2-face'), {
      game: how === 'lips' ? 'route-lips' : 'route', text: () => items[idx].steps.join(' '), sound: () => !silent(),
      textLabel: rank ? '' : '안내 글 보기', textOn: () => show, onText: (on) => { show = on; guide(); },
    });
    draw();
    const t0 = startedAt; whenGateClear().then(() => { if (startedAt === t0) startedAt = performance.now(); }); // 얼굴 로딩 화면이 걷힌 때부터 잰다
    if (rank) tick = setInterval(() => { if (stepBusy() || isGateOpen()) return; sec = (performance.now() - startedAt) / 1000; root.querySelectorAll('[data-np2-note]').forEach((el) => { el.textContent = note(); }); }, 250);
  };
  const guide = () => {
    const [a, b] = items[idx].steps; const on = show || judged;
    setBubble(root, on ? `<span>${esc(a)}</span><span>${esc(b)}</span>` : '');
    const g = root.querySelector('[data-np2-guide]');
    g.innerHTML = `<p class="n-t-card">${esc(a)}</p><p class="n-t-card">${esc(b)}</p>`; g.classList.toggle('is-off', !on);
  };
  const count = () => {
    const o = { n: score(), unit: '곳', say: '찾았어요', pin: true, marks: marksOf(oks, total, false), note: rank ? note() : '' };
    root.querySelector('[data-np2-count="top"]').outerHTML = nCount(o).replace('<div ', '<div data-np2-count="top" ');
    root.querySelector('[data-np2-count="side"]').outerHTML = nCount(o, true).replace('<div ', '<div data-np2-count="side" ');
  };
  const fit = () => fitLine(root.querySelector('#np2-map'), '.np2-bldg .n-answer__text', matchMedia('(max-width: 599.98px)').matches ? ['body-b'] : ['title', 'card', 'body-b']);
  const draw = () => {
    const it = items[idx];
    now = buildMapOptions(it, rank ? idx + 7 : idx + offset);
    root.querySelector('#np2-say').textContent = '';
    const box = root.querySelector('#np2-map');
    box.innerHTML = mapHtml(it, now.opts, now.target);
    count(); guide(); fit();
    if (idx) appear(box);
  };
  const judge = (el) => {
    if (judged || !el) return;
    judged = true;
    const it = items[idx]; const i = Number(el.dataset.i); const ok = i === now.target;
    oks.push(ok);
    trials.push({ answer: now.opts[now.target], picked: now.opts[i], options: [...now.opts], correct: ok, group: dirOf(it.steps.join(' ')) });
    if (!ok) missed.push({ text: it.steps[1], note: `${eul(now.opts[i])} 골랐어요`, long: true, say: [...it.steps] });
    const tiles = [...root.querySelectorAll('#np2-map .np2-bldg')];
    tiles.forEach((t) => { t.disabled = true; });
    markAnswer(el, ok ? 'right' : 'wrong');
    if (!ok) markAnswer(tiles[now.target], 'reveal');
    const way = root.querySelector('[data-np2-way]'); way.innerHTML = wayHtml(it, now.opts, now.target); appear(way, { y: 0, ms: 320 });
    haptic(ok ? 'ok' : 'err');
    root.querySelector('#np2-say').textContent = ok ? `맞았어요. ${it.destination}` : `틀렸어요. 정답은 ${it.destination}`;
    count(); guide();
    if (rank) timer = setTimeout(next, ok ? 650 : 850); // 랭킹전은 빠르게
    else hold = afterAnswer({ ok, host: root.querySelector('.n-choose'), next }); // 맞으면 1.6초, 틀리면 '다음 문제'까지 멈춤
  };
  const next = () => {
    clearTimeout(timer); hold();
    if (stepBusy()) return;
    // 문제 사이 전환 화면(nd-step.js). 덮는 동안 걸린 시간은 랭킹전 시간에 넣지 않는다
    const last = idx + 1 >= total; const t = performance.now();
    face?.stop();
    step = stepTo({
      n: idx + 2, total, last,
      swap: () => { if (last) { startedAt += performance.now() - t; done(); return; } idx += 1; judged = false; face?.say(null, { play: false }); draw(); },
      done: () => { if (last) return; startedAt += performance.now() - t; if (getAutoplayEnabled()) face?.play(); },
    });
  };

  /* ── 끝 ── */
  const done = () => {
    const used = Math.max(1, (performance.now() - startedAt) / 1000);
    clear();
    const n = score(); const all = n === total;
    if (!rank && oks.length) logRound({ k: 'route', s: stage, n: oks.length, ok: n });
    let o;
    if (rank) {
      const saved = saveGameRankResult('route', n, used, { items: items.map((x) => x.id) });
      o = { title: saved.isNewBest ? '새 최고 기록이에요!' : '끝까지 잘 찾아갔어요!', best: `내 최고 기록 ${saved.bestScore}곳`, links: `<div class="np2-done__link">${boardLink('route')}</div>` };
    } else {
      const old = getBest('route', 0); const { best, isNew } = saveBest('route', n);
      const line = isNew && old > 0 && !all;
      o = { title: doneTitle({ all, isNew, plain: '끝까지 잘 찾아갔어요!' }), best: line ? `지난 최고 기록 ${old}곳` : best ? `내 최고 기록 ${best}곳` : '', prev: line ? old : 0 };
    }
    const rows = missed.length ? missed.slice(0, rank ? 3 : total) : items.slice(0, 3).map((x) => ({ text: x.steps[1], long: true }));
    const rep = choiceReport(trials, { classes: false, groupTitle: '어느 방향 안내가 어려웠나', groupTip: routeTip }); // 건물 이름끼리의 소리 대비는 방향을 잘못 알아들은 것이라 계열로 세지 않는다
    root.innerHTML = withRoundCard(doneFrame({
      ...o, cls: 'np2-route', act: rep?.act || null, bestAt: 'big', big: `${n}곳`, unit: '찾았어요', sayMarks: `${total}곳 가운데 ${n}곳을 찾았어요`,
      marks: oks.map((ok) => ({ ok, html: nPin(ok ? 'found' : 'lost') })),
      sideTitle: missed.length ? '어려웠던 안내' : '이번에 맞힌 안내', side: wordRows(rows, { kind: '길 찾기' }),
    }), rep, { place: 'side' });
  };

  const onClick = (e) => {
    if (onSaveClick(e)) return;
    const t = e.target.closest('button'); if (!t) return;
    if (t.id === 'np2-start') { haptic('select'); begin(); window.scrollTo(0, 0); }
    else if (t.id === 'np2-again') { haptic('select'); if (!rank) offset = (offset + PRACTICE_LEN) % (POOL.length || WAYFINDING_ITEMS.length); begin(); window.scrollTo(0, 0); }
    else if (t.dataset.answer) judge(t);
  };
  const onPick = (e) => { if (e.target.id === 'np2-how') how = e.detail.value; };
  const onKey = (e) => {
    if (!face || overOpen()) return;
    if (e.code === 'Space' && !e.target.closest?.('button, a')) { e.preventDefault(); face.play(); }
    else if (/^[1-4]$/.test(e.key)) judge(root.querySelector(`#np2-map [data-i="${Number(e.key) - 1}"]`));
    else if (e.key === 'Enter' && judged) { e.preventDefault(); next(); }
  };
  const onSize = () => { if (face) fit(); };
  root.addEventListener('click', onClick);
  root.addEventListener('n-pick', onPick);
  document.addEventListener('keydown', onKey);
  window.addEventListener('resize', onSize);
  const offCard = bindRoundCard(root); // 끝 화면 다시 듣기(RESULT4)
  start();
  return () => { clear(); offCard(); document.removeEventListener('keydown', onKey); window.removeEventListener('resize', onSize); };
}
