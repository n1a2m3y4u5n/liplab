// G6 · 스무고개 (피그마 '놀이' 페이지, 가. 얼굴 크게)
// 질문을 눌러 물어보면 얼굴이 대답한다 → 정답을 고른다. 틀리면 힌트를 하나 더 주고 다시 고른다.
// 연습 네 문제(점수는 한 번에 맞힌 수) · 랭킹전 다섯 문제(소리 없이, 물어본 수가 적을수록 위)
import { nAnswer, markAnswer, appear } from '../nd.js';
import { stageFor, logRound } from '../curriculum.js';
import { haptic } from '../motion.js';
import { stepTo, stepBusy } from './nd-step.js';
import { whenGateClear } from '../loading.js';
import { TWENTY_ITEMS } from './play-gm2-data.js';
import { buildQuestions, FIRST_SAY } from './play-twenty-core.js';
import { RANK_GAMES, getGameRankRecord, saveGameRankResult } from './play-rank-data.js';
import { clearStaleToasts, getBest, saveBest, pickSessionItems } from './play-gm2-common.js';
import {
  esc, overOpen, was, textShown, nCount, marksOf, topbar, faceBlock, setBubble, playFace,
  startFrame, boardLink, pick as pickBox, wordRows, doneFrame, doneTitle, onSaveClick,
} from './nd-play2-parts.js';

import { twentyReport } from '../round-report.js';
import { withRoundCard, bindRoundCard } from './nd-round-card.js';

export const nd = true;

const PRACTICE_LEN = 4;
const RANK_LEN = 5;
const WEEKLY_TWENTY_SET = Array.from({ length: RANK_LEN }, (_, i) => TWENTY_ITEMS[(i * 29 + 7) % TWENTY_ITEMS.length]);

function buildAnswerOptions(item, seed) {
  const sameCat = TWENTY_ITEMS.filter((x) => x.category === item.category && x.answer !== item.answer);
  const other = TWENTY_ITEMS.filter((x) => x.category !== item.category && x.answer !== item.answer);
  const pool = [...sameCat, ...other];
  const distractors = [];
  for (let i = 0; distractors.length < 3 && i < pool.length; i++) {
    const pick = pool[(seed * 7 + i * 5) % pool.length];
    if (!distractors.includes(pick.answer)) distractors.push(pick.answer);
  }
  const all = [item.answer, ...distractors];
  const rot = (seed + item.answer.length) % 4;
  return all.map((_, i) => all[(i + rot) % 4]);
}

const NEXT_MS = 1600; // 맞힌 정답을 보여 주는 시간(틀리면 이 놀이는 넘어가지 않고 힌트를 더 준다)
const RANK_NEXT_MS = 900;

/* 시작 그림: 스무 개의 물음. 휴대폰·태블릿은 일곱 칸 세 줄, PC는 다섯 칸 네 줄. 마지막 자리는 물음표 */
function dots({ cols, rows, dx, dy, r, w, h, f, cls }) {
  let s = '';
  for (let i = 0; i < cols * rows; i += 1) {
    const x = r + (i % cols) * dx; const y = r + Math.floor(i / cols) * dy;
    s += i === cols * rows - 1
      ? `<text x="${x}" y="${y}" dy=".36em" text-anchor="middle" font-size="${f}" font-weight="700" fill="var(--n-ink)">?</text>`
      : `<circle cx="${x}" cy="${y}" r="${r}" fill="var(${i < 7 ? '--n-ink' : '--n-blue-soft'})"/>`;
  }
  return `<svg class="${cls}" viewBox="0 0 ${w} ${h}" preserveAspectRatio="xMidYMax meet" aria-hidden="true">${s}</svg>`;
}
const START_ART = dots({ cols: 7, rows: 3, dx: 106.5, dy: 128, r: 41.5, w: 722, h: 339, f: 72, cls: 'np2-only-strip' })
  + dots({ cols: 5, rows: 4, dx: 162, dy: 169, r: 60, w: 768, h: 627, f: 88, cls: 'np2-only-wide' });

export function render() { return '<div id="np2-twenty"></div>'; }

export function mount(view, ctx) {
  clearStaleToasts();
  const root = view.querySelector('#np2-twenty');
  const rank = ctx.query.get('mode') === 'rank';
  // 단계(docs/app/curriculum-ui.md): 문항 band 1~4. 랭킹전은 그대로
  const stage = stageFor(ctx, 'twenty');
  const POOL = TWENTY_ITEMS.filter((x) => x.band === stage);
  const total = rank ? RANK_LEN : PRACTICE_LEN;
  let mute = ctx.query.get('sound') === '0';
  let offset = 0;
  let items = []; let idx = 0; let first = []; let missed = []; let asks = 0; let startedAt = 0;
  let log = []; // 판 끝 분석(RESULT4): 문제마다 { answer, tries, picks, asked, clues }
  let q = null; // 지금 문제 { item, questions, options, asked:Set, wrong:Map, tab, say, solved }
  let face = null; let timer = 0; let step = () => {};

  const silent = () => rank || mute;
  const textOn = () => rank || textShown('twenty');
  const clear = () => { step(); clearTimeout(timer); timer = 0; face?.destroy(); face = null; };

  /* ── 시작 ── */
  const start = () => {
    clear();
    const rec = getGameRankRecord('twenty');
    root.innerHTML = startFrame({
      title: rank ? '스무고개 랭킹전' : '스무고개', art: START_ART,
      record: rank
        ? { label: '이번 주 최고 기록', value: rec.hasPlayed && rec.bestScore !== null ? `${rec.bestScore}번` : '아직이에요' }
        : { label: '내 최고 기록', value: `${getBest('twenty', 0)}개` },
      groups: rank ? [] : [{ label: '대답 방법', html: pickBox({ id: 'np2-sound', label: '대답 방법', options: [{ value: '1', label: '소리 듣기' }, { value: '0', label: '소리 끄기' }], value: mute ? '0' : '1' }) }],
      facts: rank
        ? [{ text: '소리 없이 입 모양과 글로 물어봐요' }, { text: '적게 물을수록 순위가 올라요' }]
        : [{ text: '질문하고 답을 좁혀 가요' }, { text: '모두 네 문제예요' }],
      start: { label: rank ? '랭킹전 시작' : '스무고개 시작', id: 'np2-start' },
      links: rank ? boardLink('twenty') : '',
    });
  };

  /* ── 놀이 ── */
  const open = () => {
    const seed = rank ? idx + 11 : idx + offset; const item = items[idx];
    q = { item, questions: buildQuestions(item, seed), options: buildAnswerOptions(item, seed), asked: new Set(), wrong: new Set(), tab: 'ask', say: FIRST_SAY, solved: false };
  };
  const begin = () => {
    clear();
    items = rank ? WEEKLY_TWENTY_SET.slice() : pickSessionItems(POOL.length ? POOL : TWENTY_ITEMS, PRACTICE_LEN, offset);
    idx = 0; first = []; missed = []; asks = 0; startedAt = performance.now(); log = [];
    open();
    root.innerHTML = `<div class="n-focus np2 np2-twenty" data-phase="play">
      <section class="n-stage" aria-label="대답하는 얼굴">
        ${topbar('<div data-np2-count="top"></div>')}
        <h1 class="n-stage__q n-t-title is-pc">무엇일까요?</h1>
        ${faceBlock({ id: 'np2-face', bubble: textOn() ? esc(q.say) : '', playLabel: '대답 다시 보기' })}
      </section>
      <section class="n-choose"><div data-np2-count="side"></div><div class="np2-ask" id="np2-ask"></div></section>
    </div>`;
    face = playFace(root.querySelector('#np2-face'), {
      game: 'twenty', text: () => q.say, sound: () => !silent(),
      textLabel: rank ? '' : '대답 글 보기', onText: () => bubble(),
    });
    draw();
    const t0 = startedAt; whenGateClear().then(() => { if (startedAt === t0) startedAt = performance.now(); }); // 얼굴 로딩 화면이 걷힌 때부터 잰다
  };
  const bubble = () => setBubble(root, textOn() ? esc(q.say) : '');
  const tell = (say) => { q.say = say; bubble(); face.say(say); };
  const count = () => {
    const o = { n: first.length, say: '맞혔어요', marks: marksOf(first.map(() => true), total, !q.solved) };
    root.querySelector('[data-np2-count="top"]').outerHTML = nCount(o).replace('<div ', '<div data-np2-count="top" ');
    root.querySelector('[data-np2-count="side"]').outerHTML = nCount(o, true).replace('<div ', '<div data-np2-count="side" ');
  };
  const draw = (focusAt) => {
    count();
    const box = root.querySelector('#np2-ask');
    const asked = (x) => q.asked.has(x.id);
    const used = rank ? ` · 지금까지 ${asks}번` : '';
    box.innerHTML = q.tab === 'ask'
      ? `<h2 class="np2-ask__h n-t-card${rank ? ' is-on n-num' : ''}">물어보기${used}</h2>
        <div class="np2-qs" role="group" aria-label="물어보기">${q.questions.map((x, i) => `<button type="button" class="np2-q${asked(x) ? ' is-asked' : ''}${asked(x) && q.questions[i + 1] && asked(q.questions[i + 1]) ? ' has-line' : ''}" data-q="${x.id}" data-i="${i}"${asked(x) ? ` aria-label="${esc(x.text)} ${x.yes ? '네' : '아니요'}. 대답 다시 보기"` : ''}><span>${esc(x.text)}</span>${asked(x) ? `<span class="np2-q__a">${x.yes ? '네' : '아니요'}</span>` : ''}</button>`).join('')}</div>
        <button type="button" class="n-btn is-block np2-toggle" data-tab="guess"><span>정답 고르기</span></button>`
      : `<h2 class="np2-ask__h n-t-card${rank ? ' is-on n-num' : ''}">정답 고르기${used}</h2>
        <div class="n-answers" role="group" aria-label="정답 고르기">${q.options.map((o, i) => nAnswer({ label: o, attrs: { 'data-i': i } })).join('')}</div>
        <div class="np2-log" aria-label="물어본 것">${q.questions.filter(asked).map((x) => `<p class="n-t-body-b"><span>${esc(x.text)}</span><span>${x.yes ? '네' : '아니요'}</span></p>`).join('')}</div>
        <button type="button" class="n-btn is-block np2-toggle${q.solved ? ' is-gone' : ''}" data-tab="ask"><span>더 물어보기</span></button>`;
    if (q.tab === 'guess') box.querySelectorAll('.n-answer').forEach((el) => { if (q.wrong.has(el.dataset.answer)) { markAnswer(el, 'wrong'); el.disabled = true; } });
    if (focusAt) box.querySelector(focusAt)?.focus({ preventScroll: true });
  };
  const ask = (el) => {
    const x = q.questions.find((y) => y.id === el.dataset.q); if (!x || q.solved) return;
    if (!q.asked.has(x.id)) { q.asked.add(x.id); asks += 1; }
    haptic('select');
    draw(`[data-q="${x.id}"]`);
    tell(x.reply);
  };
  const guess = (el) => {
    if (q.solved || el.disabled) return;
    const picked = el.dataset.answer; const i = el.dataset.i;
    if (picked === q.item.answer) {
      q.solved = true; first.push(!q.wrong.size);
      log.push({ answer: q.item.answer, tries: q.wrong.size + 1, picks: [...q.wrong], asked: [...q.asked], clues: q.questions.map((x) => ({ id: x.id, text: x.text, yes: x.yes, reply: x.reply })) });
      haptic('ok');
      draw();
      const tiles = [...root.querySelectorAll('#np2-ask .n-answer')];
      tiles.forEach((t) => { t.disabled = true; markAnswer(t, ''); });
      markAnswer(tiles[i], 'right');
      tell(`정답이에요! ${was(q.item.answer)}.`);
      timer = setTimeout(next, rank ? RANK_NEXT_MS : NEXT_MS);
    } else {
      if (!q.wrong.size) missed.push({ text: q.item.answer, note: `${picked} 고름`, say: [q.item.answer, picked] });
      q.wrong.add(picked);
      if (rank) asks += 2;
      haptic('err');
      draw();
      tell(`힌트 하나 더! ${q.item.hints[2]}`);
    }
  };
  const next = () => {
    clearTimeout(timer);
    if (stepBusy()) return;
    const last = idx + 1 >= total;
    face?.stop();
    // 문제 사이 전환 화면(nd-step.js): 덮인 동안 다음 문제를 그린다
    step = stepTo({
      n: idx + 2, total, last,
      swap: () => { if (last) { done(); return; } idx += 1; open(); draw(); bubble(); face?.say(q.say, { play: false }); },
      done: () => { if (!last) appear(root.querySelector('#np2-ask')); },
    });
  };

  /* ── 끝 ── */
  const done = () => {
    const sec = Math.max(1, (performance.now() - startedAt) / 1000);
    clear();
    const score = first.filter(Boolean).length; const all = score === total;
    if (!rank && first.length) logRound({ k: 'twenty', s: stage, n: first.length, ok: score }); // 한 번에 맞힌 문제 수
    const balls = first.map((ok, i) => ({ ok, html: `<i class="np2-ball${ok ? ' is-on' : ''}">${log[i]?.answer ? `<span class="np2-mk">${esc(log[i].answer)}</span>` : ''}</i>` }));
    let o;
    if (rank) {
      const n = Math.max(1, asks); const saved = saveGameRankResult('twenty', n, sec, { items: items.map((x) => x.id) });
      o = { title: saved.isNewBest ? '새 최고 기록이에요!' : '다섯 문제를 모두 맞혔어요!', big: `${n}번`, unit: '물어봤어요', best: `내 최고 기록 ${RANK_GAMES.twenty.formatScore(saved.bestScore).replace('회', '번')}`, links: `<div class="np2-done__link">${boardLink('twenty')}</div>` };
    } else {
      const old = getBest('twenty', 0); const { best, isNew } = saveBest('twenty', score);
      const line = isNew && old > 0 && !all;
      o = {
        title: doneTitle({ all, isNew, plain: '네 문제를 모두 풀었어요!' }), big: `${score}개`, unit: '한 번에 맞혔어요',
        best: line ? `지난 최고 기록 ${old}개` : best ? `내 최고 기록 ${best}개` : '', prev: line ? old : 0,
      };
    }
    const rows = missed.length ? missed : items.map((x) => ({ text: x.answer }));
    root.innerHTML = withRoundCard(doneFrame({
      ...o, marks: balls, sayMarks: `${total}문제 가운데 ${score}개를 한 번에 맞혔어요`,
      sideTitle: missed.length ? '어려웠던 낱말' : '이번에 맞힌 낱말', side: wordRows(rows, { kind: '스무고개' }),
    }), twentyReport(log), { place: 'side' });
    root.querySelector('.np2-marks').style.setProperty('--np2-n', total);
  };

  const onClick = (e) => {
    if (onSaveClick(e)) return;
    const t = e.target.closest('button'); if (!t) return;
    if (t.id === 'np2-start') { haptic('select'); begin(); window.scrollTo(0, 0); }
    else if (t.id === 'np2-again') { haptic('select'); if (!rank) offset = (offset + PRACTICE_LEN) % (POOL.length || TWENTY_ITEMS.length); begin(); window.scrollTo(0, 0); }
    else if (t.dataset.tab && q && !q.solved) { haptic('select'); q.tab = t.dataset.tab; draw('.np2-toggle'); appear(root.querySelector('#np2-ask')); }
    else if (t.dataset.q) ask(t);
    else if (t.dataset.answer) guess(t);
  };
  const onPick = (e) => { if (e.target.id === 'np2-sound') mute = e.detail.value === '0'; };
  const onKey = (e) => {
    if (!face || overOpen()) return;
    if (e.code === 'Space' && !e.target.closest?.('button, a')) { e.preventDefault(); face.play(); }
    else if (/^[1-4]$/.test(e.key)) root.querySelector(`#np2-ask [data-i="${Number(e.key) - 1}"]`)?.click();
  };
  root.addEventListener('click', onClick);
  root.addEventListener('n-pick', onPick);
  document.addEventListener('keydown', onKey);
  const offCard = bindRoundCard(root); // 끝 화면 다시 듣기(RESULT4)
  start();
  return () => { clear(); offCard(); document.removeEventListener('keydown', onKey); };
}
