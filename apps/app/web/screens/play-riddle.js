// G8 · 수수께끼·속담 (피그마 '놀이' 페이지, 나. 얼굴 크게)
// 얼굴이 들려주는 말을 듣고 답 셋 가운데 하나를 고른다. 속담은 빈 곳에 들어갈 뒷말을 고르면 채워진다.
// 연습 여섯 문제(점수는 맞힌 수) · 랭킹전 이번 주 같은 스무 문제 90초(소리 없이 입 모양과 글)
import { nAnswer, markAnswer, afterAnswer, appear } from '../nd.js';
import { stageFor, logRound } from '../curriculum.js';
import { getAutoplayEnabled } from '../components.js';
import { haptic } from '../motion.js';
import { stepTo, stepBusy } from './nd-step.js';
import { isGateOpen, whenGateClear } from '../loading.js';
import { RIDDLE_ITEMS } from './play-gm2-data.js';
import { RANK_GAMES, getGameRankRecord, saveGameRankResult } from './play-rank-data.js';
import { clearStaleToasts, getBest, saveBest, pickSessionItems } from './play-gm2-common.js';
import {
  esc, overOpen, textShown, nCount, marksOf, topbar, faceBlock, setBubble, playFace,
  startFrame, boardLink, pick, wordRows, doneFrame, doneTitle, onSaveClick, fitLine,
} from './nd-play2-parts.js';

import { riddleReport } from '../round-report.js';
import { withRoundCard, bindRoundCard } from './nd-round-card.js';

export const nd = true;

const PRACTICE_LEN = 6;
const RANK_LEN = 20;
const RANK_SEC = 90;

// 이번 주 같은 20문항 고정 세트 (수수께끼 10 + 속담 10 교차)
const WEEKLY_RIDDLE_SET = (() => {
  const riddles = RIDDLE_ITEMS.filter((x) => x.subType === '수수께끼');
  const proverbs = RIDDLE_ITEMS.filter((x) => x.subType === '속담 잇기');
  const out = [];
  for (let i = 0; i < 10; i += 1) {
    out.push(riddles[(i * 5 + 1) % riddles.length]);
    out.push(proverbs[(i * 5 + 2) % proverbs.length]);
  }
  return out;
})();

const isProverb = (item) => item.subType === '속담 잇기';
/** 속담은 앞말만, 수수께끼는 질문 그대로 */
const front = (item) => (isProverb(item) ? item.prompt.replace(/\s*다음\s*말은\??\s*$/, '').trim() : item.prompt);
const answerOf = (item) => item.options[item.answerIndex];

/* 시작 그림: "발 없는 말이 (빈 곳) 간다" */
const START_ART = '<svg class="np2-proverb" viewBox="0 0 768 349" aria-hidden="true"><path d="M0 6.7H21.3V24.5H50.7V6.7H71.8V72.1H0V6.7ZM21.3 40.5V55.5H50.7V40.5H21.3ZM91.9 0.3H113.3V76.2H91.9V0.3ZM104.8 28.9H133.0V46.5H104.8V28.9ZM14.6 81.8H113.3V122.7H36.1V140.3H14.8V107.4H92.2V98.3H14.6V81.8ZM14.8 132.1H117.7V148.9H14.8V132.1Z" fill="var(--n-ink)"/><path d="M190.8 87.8H210.8V102.5H225.7V87.8H245.4V148.2H190.8V87.8ZM210.8 118.0V132.1H225.7V118.0H210.8ZM268.6 86.5H284.8V97.7C284.8 105.0 283.8 112.1 281.7 119.0C279.7 125.8 276.3 131.8 271.7 137.1C267.2 142.5 261.2 146.6 253.8 149.5L243.3 133.5C249.3 131.1 254.2 127.9 257.8 124.2C261.6 120.3 264.3 116.1 266.1 111.6C267.8 106.9 268.6 102.3 268.6 97.7V86.5ZM273.5 86.5H290.0V97.7C290.0 102.8 290.8 107.8 292.4 112.5C294.1 117.2 296.8 121.3 300.5 125.0C304.2 128.6 309.1 131.5 315.2 133.5L304.5 149.5C297.0 146.8 290.9 142.9 286.4 137.7C281.9 132.6 278.6 126.6 276.6 119.8C274.5 112.9 273.5 105.5 273.5 97.7V86.5ZM250.1 32.3H287.5V49.5H250.1V32.3ZM215.7 5.8C223.2 5.8 229.9 7.3 235.8 10.3C241.9 13.3 246.6 17.4 250.1 22.7C253.5 28.0 255.2 34.1 255.2 41.0C255.2 47.9 253.5 54.0 250.1 59.4C246.6 64.7 241.9 68.8 235.8 71.8C229.9 74.8 223.2 76.3 215.7 76.3C208.2 76.3 201.5 74.8 195.5 71.8C189.5 68.8 184.9 64.7 181.4 59.4C178.0 54.0 176.2 47.9 176.2 41.0C176.2 34.1 178.0 28.0 181.4 22.7C184.9 17.4 189.5 13.3 195.5 10.3C201.5 7.3 208.2 5.8 215.7 5.8ZM215.7 23.4C212.0 23.4 208.7 24.1 205.8 25.5C203.0 26.9 200.8 28.9 199.2 31.6C197.6 34.2 196.8 37.3 196.8 41.0C196.8 44.6 197.6 47.8 199.2 50.5C200.8 53.2 203.0 55.2 205.8 56.6C208.7 58.0 212.0 58.7 215.7 58.7C219.3 58.7 222.6 58.0 225.3 56.6C228.3 55.2 230.5 53.2 232.1 50.5C233.7 47.8 234.6 44.6 234.6 41.0C234.6 37.3 233.7 34.2 232.1 31.6C230.5 28.9 228.3 26.9 225.3 25.5C222.6 24.1 219.3 23.4 215.7 23.4ZM278.0 0.3H299.6V79.4H278.0V0.3Z" fill="var(--n-ink)"/><path d="M336.5 40.5H440.2V57.6H336.5V40.5ZM319.8 73.1H455.2V90.2H319.8V73.1ZM336.5 5.4H357.9V49.1H336.5V5.4ZM335.2 129.3H441.0V146.6H335.2V129.3ZM335.2 102.0H356.7V134.0H335.2V102.0Z" fill="var(--n-ink)"/><path d="M594.7 0.3H616.1V74.9H594.7V0.3ZM607.6 28.9H635.8V46.3H607.6V28.9ZM502.7 7.2H574.1V69.4H502.7V7.2ZM553.0 23.9H523.9V52.4H553.0V23.9ZM517.4 80.7H616.1V121.7H538.9V139.7H517.6V106.2H595.0V97.3H517.4V80.7ZM517.6 131.4H620.5V148.2H517.6V131.4Z" fill="var(--n-ink)"/><path d="M746.5 0H768V150.0H746.5V0ZM687.4 10.4C695.0 10.4 701.8 12.7 707.7 17.1C713.6 21.4 718.3 27.6 721.6 35.6C725.0 43.6 726.8 53.0 726.8 63.9C726.8 74.9 725.0 84.4 721.6 92.5C718.3 100.5 713.6 106.7 707.7 111.1C701.8 115.4 695.0 117.5 687.4 117.5C679.8 117.5 673.1 115.4 667.2 111.1C661.2 106.7 656.6 100.5 653.1 92.5C649.8 84.4 648.1 74.9 648.1 63.9C648.1 53.0 649.8 43.6 653.1 35.6C656.6 27.6 661.2 21.4 667.2 17.1C673.1 12.7 679.8 10.4 687.4 10.4ZM687.4 30.0C683.7 30.0 680.5 31.3 677.7 33.9C674.9 36.5 672.7 40.3 671.0 45.3C669.5 50.3 668.8 56.5 668.8 63.9C668.8 71.2 669.5 77.5 671.0 82.6C672.7 87.7 674.9 91.5 677.7 94.1C680.5 96.7 683.7 98.0 687.4 98.0C691.1 98.0 694.4 96.7 697.2 94.1C700.0 91.5 702.2 87.7 703.7 82.6C705.3 77.5 706.1 71.2 706.1 63.9C706.1 56.5 705.3 50.3 703.7 45.3C702.2 40.3 700.0 36.5 697.2 33.9C694.4 31.3 691.1 30.0 687.4 30.0Z" fill="var(--n-ink)"/><path d="M579.8 198.3H601.4V305.3H579.8V198.3ZM595.5 240.0H621.3V257.6H595.5V240.0ZM538.3 209.5H561.1C561.1 223.1 558.4 235.2 553.0 245.8C547.6 256.5 539.7 265.6 529.4 273.1C519.2 280.7 506.6 286.6 491.6 290.9L482.7 273.9C494.9 270.5 505.1 266.1 513.2 260.7C521.5 255.3 527.8 249.2 532.0 242.3C536.2 235.4 538.3 228.0 538.3 220.0V209.5ZM489.2 209.5H549.7V226.6H489.2V209.5ZM504.8 328.0H606.6V345.3H504.8V328.0ZM504.8 294.4H526.3V335.8H504.8V294.4Z" fill="var(--n-ink)"/><path d="M724.7 198.0H746.3V348.1H724.7V198.0ZM741.6 253.4H767.9V271.2H741.6V253.4ZM634.9 294.4H647.5C656.0 294.4 663.9 294.3 671.4 294.1C678.8 293.8 686.0 293.3 693.0 292.7C700.0 291.9 707.2 290.9 714.5 289.6L716.6 307.4C709.0 308.7 701.6 309.7 694.3 310.4C687.1 311.2 679.7 311.7 672.0 311.9C664.4 312.1 656.2 312.2 647.5 312.2H634.9V294.4ZM634.9 211.9H704.6V229.2H656.3V302.8H634.9V211.9Z" fill="var(--n-ink)"/><path d="M0 220.0C0 207.9 9.8 198.0 22 198.0H428.7C440.9 198.0 450.7 207.9 450.7 220.0V326.1C450.7 338.2 440.9 348.1 428.7 348.1H22C9.8 348.1 0 338.2 0 326.1V220.0Z" fill="var(--n-blue-soft)"/></svg>';

export function render() { return '<div id="np2-riddle"></div>'; }

export function mount(view, ctx) {
  clearStaleToasts();
  const root = view.querySelector('#np2-riddle');
  const rank = ctx.query.get('mode') === 'rank';
  // 단계(docs/app/curriculum-ui.md): 문항 band 1~4. 랭킹전은 그대로
  const stage = stageFor(ctx, 'riddle');
  const demo = Number(ctx.query.get('sec'));
  const startSec = Number.isFinite(demo) && demo >= 5 && demo <= 90 ? demo : RANK_SEC;
  const total = rank ? RANK_LEN : PRACTICE_LEN;
  let filter = 'all'; let mute = ctx.query.get('sound') === '0';
  let offset = 0; let items = []; let idx = 0; let oks = []; let missed = [];
  let trials = []; let textAll = true; // 판 끝 분석(RESULT4): 문제마다 한 번 고른 것, 문제 글을 늘 켜고 했나
  let judged = false; let sec = startSec; let startedAt = 0;
  let face = null; let timer = 0; let tick = 0;

  const pool = () => { const xs = (filter === 'all' ? RIDDLE_ITEMS : RIDDLE_ITEMS.filter((x) => x.subType === filter)); const inStage = xs.filter((x) => x.band === stage); return inStage.length ? inStage : xs; };
  const silent = () => rank || mute;
  const textOn = () => rank || judged || textShown('riddle');
  let hold = () => {}; let step = () => {};
  const clear = () => { hold(); step(); clearTimeout(timer); clearInterval(tick); timer = 0; tick = 0; face?.destroy(); face = null; };
  const score = () => oks.filter(Boolean).length;
  const speech = () => {
    const it = items[idx];
    return isProverb(it) && !silent() ? `${front(it)}. 뒤에 이어질 말은 무엇일까요?` : front(it);
  };

  /* ── 시작 ── */
  const start = () => {
    clear();
    const rec = getGameRankRecord('riddle');
    root.innerHTML = startFrame({
      cls: 'np2-riddle', title: rank ? '수수께끼·속담 랭킹전' : '수수께끼·속담', art: START_ART,
      record: rank
        ? { label: '이번 주 최고 기록', value: rec.hasPlayed && rec.bestScore !== null ? `${rec.bestScore}개` : '아직이에요' }
        : { label: '내 최고 기록', value: `${getBest('riddle', 0)}개` },
      groups: rank ? [] : [
        { label: '문제 종류', html: pick({ id: 'np2-kind', label: '문제 종류', options: [{ value: 'all', label: '모두' }, { value: '수수께끼', label: '수수께끼' }, { value: '속담 잇기', label: '속담' }], value: filter }) },
        { label: '푸는 방법', html: pick({ id: 'np2-sound', label: '푸는 방법', options: [{ value: '1', label: '소리 듣기' }, { value: '0', label: '소리 끄기' }], value: mute ? '0' : '1' }) },
      ],
      facts: rank
        ? [{ text: '소리 없이 입 모양과 글로 풀어요' }, { text: `스무 문제를 ${startSec}초 안에 풀어요` }]
        : [{ text: '듣고 알맞은 말을 골라요' }, { text: '모두 여섯 문제예요', pc: true }],
      start: { label: rank ? '랭킹전 시작' : '문제 풀기 시작', id: 'np2-start' },
      links: rank ? boardLink('riddle') : '',
    });
  };

  /* ── 놀이 ── */
  const begin = () => {
    clear();
    items = rank ? WEEKLY_RIDDLE_SET.slice() : pickSessionItems(pool(), PRACTICE_LEN, offset);
    idx = 0; oks = []; missed = []; judged = false; trials = []; textAll = true; sec = startSec; startedAt = performance.now();
    root.innerHTML = `<div class="n-focus np2 np2-riddle" data-phase="play">
      <section class="n-stage" aria-label="문제 보고 듣기">
        ${topbar('<div data-np2-count="top"></div>')}
        <h1 class="n-stage__q n-t-title is-pc" id="np2-q"></h1>
        ${faceBlock({ id: 'np2-face', playLabel: '문제 다시 보기' })}
      </section>
      <section class="n-choose"><div data-np2-count="side"></div><div class="n-answers" id="np2-opts" role="group" aria-label="답 고르기"></div>
        ${rank ? '<div class="n-btns np2-rankbtns"><button type="button" class="n-btn" id="np2-finish"><span>결과 보기</span></button><button type="button" class="n-btn" id="np2-skip"><span>다음 문제</span></button></div>' : ''}</section>
      <p class="sr-only" id="np2-say" role="status"></p>
    </div>`;
    face = playFace(root.querySelector('#np2-face'), {
      game: 'riddle', text: speech, sound: () => !silent(), textLabel: rank ? '' : '문제 글 보기', onText: () => bubble(),
    });
    draw();
    const t0 = startedAt; whenGateClear().then(() => { if (startedAt === t0) startedAt = performance.now(); }); // 얼굴 로딩 화면이 걷힌 때부터 잰다
    if (rank) tick = setInterval(() => { if (stepBusy() || isGateOpen()) return; sec = Math.max(0, sec - 1); root.querySelectorAll('[data-np2-note]').forEach((el) => { el.textContent = note(); }); if (!sec) done(); }, 1000);
  };
  const note = () => `${idx + 1}/${total} · ${sec}초`;
  const bubble = () => {
    const it = items[idx];
    if (!textOn()) { setBubble(root, ''); return; }
    setBubble(root, isProverb(it)
      ? `${esc(front(it))} ${judged ? `<span class="np2-filled">${esc(answerOf(it))}</span>` : '<span class="np2-blank" role="img" aria-label="빈 곳"></span>'}`
      : esc(front(it)));
  };
  const count = () => {
    const o = { n: score(), marks: judged && !oks[oks.length - 1] ? marksOf(oks.slice(0, -1), total) : marksOf(oks, total, !judged), note: rank ? note() : '' };
    root.querySelector('[data-np2-count="top"]').outerHTML = nCount(o).replace('<div ', '<div data-np2-count="top" ');
    root.querySelector('[data-np2-count="side"]').outerHTML = nCount(o, true).replace('<div ', '<div data-np2-count="side" ');
    root.querySelectorAll('.np2-dots').forEach((el) => el.classList.add('is-six'));
  };
  const draw = () => {
    const it = items[idx];
    root.querySelector('#np2-q').textContent = isProverb(it) ? '뒤에 올 말은?' : '무엇일까요?';
    root.querySelector('#np2-say').textContent = '';
    count(); bubble();
    const box = root.querySelector('#np2-opts');
    box.innerHTML = it.options.map((o, i) => nAnswer({ label: o, attrs: { 'data-i': i } })).join('');
    fitLine(box);
    if (idx) appear(box);
  };
  const judge = (el) => {
    if (judged || !el) return;
    judged = true;
    const it = items[idx]; const i = Number(el.dataset.i); const ok = i === it.answerIndex;
    oks.push(ok);
    trials.push({ kind: it.subType, answer: answerOf(it), picked: it.options[i], ok, ...(isProverb(it) ? { front: front(it) } : {}) }); if (!rank && !textShown('riddle')) textAll = false; // 판 끝 분석(RESULT4)
    if (!ok) missed.push({ text: isProverb(it) ? `${front(it)} ${answerOf(it)}` : answerOf(it), show: isProverb(it) ? [front(it), answerOf(it)] : answerOf(it), note: `${it.options[i]} 고름`, say: isProverb(it) ? [`${front(it)} ${answerOf(it)}`] : [answerOf(it), it.options[i]] });
    const tiles = [...root.querySelectorAll('#np2-opts .n-answer')];
    tiles.forEach((t) => { t.disabled = true; });
    markAnswer(el, ok ? 'right' : 'wrong');
    if (!ok) markAnswer(tiles[it.answerIndex], 'reveal');
    haptic(ok ? 'ok' : 'err');
    root.querySelector('#np2-say').textContent = ok ? '맞았어요' : `틀렸어요. 정답은 ${answerOf(it)}`;
    count(); bubble();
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
    const used = Math.min(startSec, Math.max(1, (performance.now() - startedAt) / 1000));
    clear();
    const n = score(); const all = !rank && n === total;
    if (!rank && oks.length) logRound({ k: 'riddle', s: stage, n: oks.length, ok: n });
    let o;
    if (rank) {
      const saved = saveGameRankResult('riddle', n, used, { items: items.map((x) => x.id), server: startSec === RANK_SEC });
      o = { title: saved.isNewBest ? '새 최고 기록이에요!' : '랭킹전을 마쳤어요!', best: `내 최고 기록 ${RANK_GAMES.riddle.formatScore(saved.bestScore).replace('문제', '개')}`, links: `<div class="np2-done__link">${boardLink('riddle')}</div>` };
    } else {
      const old = getBest('riddle', 0); const { best, isNew } = saveBest('riddle', n);
      const line = isNew && old > 0 && !all;
      o = { title: doneTitle({ all, isNew, plain: n ? `${total}문제 중 ${n}개 맞혔어요` : '이번엔 맞힌 문제가 없어요' }), best: line ? `지난 최고 기록 ${old}개` : best ? `내 최고 기록 ${best}개` : '', prev: line ? old : 0 };
    }
    const marks = Array.from({ length: total }, (_, i) => { const ok = !!oks[i]; const w = items[i] ? answerOf(items[i]) : ''; return { ok, html: `<i class="np2-tile${ok ? ' is-on' : ''}">${w && !rank ? `<span class="np2-mk">${esc(w)}</span>` : ''}</i>` }; });
    const rows = missed.length
      ? missed.slice(0, rank ? 3 : 4) // 분석 카드가 오른쪽 열 위에 들어가 4줄까지(단추가 첫 화면 안에, RESULT4)
      : items.slice(0, 3).map((it) => ({ text: isProverb(it) ? `${front(it)} ${answerOf(it)}` : answerOf(it), show: isProverb(it) ? [front(it), answerOf(it)] : answerOf(it) }));
    root.innerHTML = withRoundCard(doneFrame({
      ...o, cls: `np2-riddle${rank ? ' is-rank' : ''}`, big: `${n}개`, unit: '한 번에 맞혔어요', marks, sayMarks: `${total}문제 가운데 ${n}개를 한 번에 맞혔어요`,
      sideTitle: missed.length ? '어려웠던 말' : '이번에 맞힌 말', side: wordRows(rows, { kind: '수수께끼·속담' }),
    }), riddleReport(trials, { textOn: textAll }), { place: 'side' });
  };

  const onClick = (e) => {
    if (onSaveClick(e)) return;
    const t = e.target.closest('button'); if (!t) return;
    if (t.id === 'np2-start') { haptic('select'); begin(); window.scrollTo(0, 0); }
    else if (t.id === 'np2-again') { haptic('select'); if (!rank) offset = (offset + PRACTICE_LEN) % Math.max(1, pool().length); begin(); window.scrollTo(0, 0); }
    else if (t.id === 'np2-finish') done();
    else if (t.id === 'np2-skip') { if (!judged) { oks.push(false); const it = items[idx]; trials.push({ kind: it.subType, answer: answerOf(it), picked: '', ok: false, ...(isProverb(it) ? { front: front(it) } : {}) }); next(); } }
    else if (t.dataset.answer) judge(t);
  };
  const onPick = (e) => {
    if (e.target.id === 'np2-sound') mute = e.detail.value === '0';
    else if (e.target.id === 'np2-kind') { filter = e.detail.value; offset = 0; }
  };
  const onKey = (e) => {
    if (!face || overOpen()) return;
    if (e.code === 'Space' && !e.target.closest?.('button, a')) { e.preventDefault(); face.play(); }
    else if (/^[1-3]$/.test(e.key)) judge(root.querySelector(`#np2-opts [data-i="${Number(e.key) - 1}"]`));
    else if (e.key === 'Enter' && judged) { e.preventDefault(); next(); }
  };
  const onSize = () => fitLine(root.querySelector('#np2-opts'));
  root.addEventListener('click', onClick);
  root.addEventListener('n-pick', onPick);
  document.addEventListener('keydown', onKey);
  window.addEventListener('resize', onSize);
  const offCard = bindRoundCard(root); // 끝 화면 다시 듣기(RESULT4)
  start();
  return () => { clear(); offCard(); document.removeEventListener('keydown', onKey); window.removeEventListener('resize', onSize); };
}
