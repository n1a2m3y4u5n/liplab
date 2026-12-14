// G6 · 스무고개 (피그마 '놀이' 페이지, 가. 얼굴 크게)
// 질문을 눌러 물어보면 얼굴이 대답한다 → 정답을 고른다. 틀리면 힌트를 하나 더 주고 다시 고른다.
// 연습 네 문제(점수는 한 번에 맞힌 수) · 랭킹전 다섯 문제(소리 없이, 물어본 수가 적을수록 위)
import { nAnswer, markAnswer, appear } from '../nd.js';
import { stageFor, logRound } from '../curriculum.js';
import { haptic } from '../motion.js';
import { TWENTY_ITEMS } from './play-gm2-data.js';
import { RANK_GAMES, getGameRankRecord, saveGameRankResult } from './play-rank-data.js';
import { clearStaleToasts, getBest, saveBest, pickSessionItems } from './play-gm2-common.js';
import {
  esc, overOpen, eul, was, textShown, nCount, marksOf, topbar, faceBlock, setBubble, playFace,
  startFrame, boardLink, pick as pickBox, wordRows, doneFrame, doneTitle, onSaveClick,
} from './nd-play2-parts.js';

export const nd = true;

const PRACTICE_LEN = 4;
const RANK_LEN = 5;
const WEEKLY_TWENTY_SET = Array.from({ length: RANK_LEN }, (_, i) => TWENTY_ITEMS[(i * 29 + 7) % TWENTY_ITEMS.length]);

const CATEGORY_QUESTIONS = {
  음식: '먹을 수 있는 음식인가요?',
  생활용품: '집에서 자주 쓰는 물건인가요?',
  교통: '이동할 때 타거나 쓰는 것인가요?',
  장소: '사람이 찾아가는 장소인가요?',
  자연: '자연 속에서 볼 수 있나요?',
  동물: '살아 움직이는 동물인가요?',
  옷: '몸에 입거나 걸치는 것인가요?',
  취미: '여가나 취미에 쓰나요?',
  도구: '무언가 만들거나 고치는 도구인가요?',
};

const FEATURE_QUESTIONS = {
  음식: ['차갑게 먹거나 시원한 편인가요?', '따뜻하게 조리해서 먹는 편인가요?'],
  생활용품: ['욕실이나 세면대 근처에서 쓰나요?', '손에 들고 매일 사용하는 물건인가요?'],
  교통: ['여러 사람이 함께 타는 대중교통인가요?', '바퀴가 달려 길이나 선로를 달리나요?'],
  장소: ['건물 안에서 볼일을 보는 곳인가요?', '야외에서 바람을 쐬는 공간인가요?'],
  자연: ['하늘이나 날씨와 관련된 것인가요?', '계절에 따라 모습이 뚜렷이 변하나요?'],
  동물: ['네 발로 걷거나 뛰어다니나요?', '물이나 하늘 가까이에서 자주 보나요?'],
  옷: ['추운 날씨에 몸을 따뜻하게 해 주나요?', '외출할 때 챙겨 입거나 신나요?'],
  취미: ['소리를 내거나 손으로 직접 만드나요?', '실내에서 차분히 즐길 수 있나요?'],
  도구: ['집안일이나 수리에 자주 쓰나요?', '측정하거나 살펴보는 데 쓰나요?'],
};

function hintToQuestion(hint) {
  const clean = String(hint || '').replace(/[.?!]$/, '').trim();
  if (/이에요$|예요$/.test(clean)) return `${clean.replace(/(이에요|예요)$/, '')}인가요?`;
  if (/있어요$/.test(clean)) return `${clean.replace(/있어요$/, '있나요')}?`;
  if (/없어요$/.test(clean)) return `${clean.replace(/없어요$/, '없나요')}?`;
  if (/해요$/.test(clean)) return `${clean.replace(/해요$/, '하나요')}?`;
  if (/돼요$/.test(clean)) return `${clean.replace(/돼요$/, '되나요')}?`;
  if (/담아요$/.test(clean)) return `${clean.replace(/담아요$/, '담나요')}?`;
  if (/비벼요$/.test(clean)) return `${clean.replace(/비벼요$/, '비비나요')}?`;
  if (/올려요$/.test(clean)) return `${clean.replace(/올려요$/, '올리나요')}?`;
  if (/써요$/.test(clean)) return `${clean.replace(/써요$/, '쓰나요')}?`;
  if (/가요$/.test(clean)) return `${clean.replace(/가요$/, '가나요')}?`;
  if (/와요$/.test(clean)) return `${clean.replace(/와요$/, '오나요')}?`;
  if (/나요$/.test(clean)) return `${clean}?`;
  if (/어요$|아요$/.test(clean)) return `${clean.replace(/(어요|아요)$/, '나요')}?`;
  if (/요$/.test(clean)) return `${clean.slice(0, -1)}나요?`;
  return `${clean}인가요?`;
}

function summarizeClue(hint) {
  const s = String(hint || '').replace(/[.?!]$/, '').trim();
  return s.length > 16 ? `${s.slice(0, 15)}…` : s;
}

function buildQuestions(item, seed) {
  const allCats = Object.keys(CATEGORY_QUESTIONS);
  const wrongCat = allCats[(allCats.indexOf(item.category) + 2 + (seed % 4)) % allCats.length];
  const featPair = FEATURE_QUESTIONS[item.category] || ['일상에서 자주 접하는 것인가요?', '손으로 직접 들고 쓰나요?'];
  const h0 = item.hints[0] || '';
  const h1 = item.hints[1] || '';
  const isWarmOrIndoor = /따뜻|뜨거|끓|굽|집|실내|부엌|욕실|겨울|가을|손/.test(`${h0} ${h1}`);
  const qs = [
    { id: 'q1', text: CATEGORY_QUESTIONS[item.category] || '우리 주변에 있는 것인가요?', yes: true, shortClue: `${item.category} 쪽`, reply: `네! ${item.category} 쪽이에요.` },
    { id: 'q2', text: CATEGORY_QUESTIONS[wrongCat] || '바다에서만 볼 수 있나요?', yes: false, shortClue: `${wrongCat} 아님`, reply: `아니요, ${wrongCat}은 아니에요.` },
    { id: 'q3', text: featPair[0], yes: !isWarmOrIndoor, shortClue: summarizeClue(h0), reply: `${!isWarmOrIndoor ? '네!' : '아니요, 오히려'} ${h0}` },
    { id: 'q4', text: featPair[1], yes: isWarmOrIndoor, shortClue: summarizeClue(h1), reply: `${isWarmOrIndoor ? '네!' : '아니요, 참고로'} ${h1}` },
  ];
  return seed % 2 === 1 ? [qs[1], qs[0], qs[2], qs[3]] : qs;
}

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

const NEXT_MS = 1500;
const RANK_NEXT_MS = 900;
const FIRST_SAY = '무엇을 생각하고 있을까요? 질문해 보세요!';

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
  let q = null; // 지금 문제 { item, questions, options, asked:Set, wrong:Map, tab, say, solved }
  let face = null; let timer = 0;

  const silent = () => rank || mute;
  const textOn = () => rank || textShown('twenty');
  const clear = () => { clearTimeout(timer); timer = 0; face?.destroy(); face = null; };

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
    idx = 0; first = []; missed = []; asks = 0; startedAt = performance.now();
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
      haptic('ok');
      draw();
      const tiles = [...root.querySelectorAll('#np2-ask .n-answer')];
      tiles.forEach((t) => { t.disabled = true; markAnswer(t, ''); });
      markAnswer(tiles[i], 'right');
      tell(`정답이에요! ${was(q.item.answer)}.`);
      timer = setTimeout(next, rank ? RANK_NEXT_MS : NEXT_MS);
    } else {
      if (!q.wrong.size) missed.push({ text: q.item.answer, note: `${eul(picked)} 골랐어요` });
      q.wrong.add(picked);
      if (rank) asks += 2;
      haptic('err');
      draw();
      tell(`힌트 하나 더! ${q.item.hints[2]}`);
    }
  };
  const next = () => {
    clearTimeout(timer);
    if (idx + 1 >= total) { done(); return; }
    idx += 1; open(); draw(); bubble();
    face.say(q.say, { play: false });
    appear(root.querySelector('#np2-ask'));
  };

  /* ── 끝 ── */
  const done = () => {
    const sec = Math.max(1, (performance.now() - startedAt) / 1000);
    clear();
    const score = first.filter(Boolean).length; const all = score === total;
    if (!rank && first.length) logRound({ k: 'twenty', s: stage, n: first.length, ok: score }); // 한 번에 맞힌 문제 수
    const balls = first.map((ok) => ({ ok, html: `<i class="np2-ball${ok ? ' is-on' : ''}"></i>` }));
    let o;
    if (rank) {
      const n = Math.max(1, asks); const saved = saveGameRankResult('twenty', n, sec);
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
    root.innerHTML = doneFrame({
      ...o, marks: balls, sayMarks: `${total}문제 가운데 ${score}개를 한 번에 맞혔어요`,
      sideTitle: missed.length ? '어려웠던 낱말' : '이번에 맞힌 낱말', side: wordRows(rows, { kind: '스무고개' }),
    });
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
  start();
  return () => { clear(); document.removeEventListener('keydown', onKey); };
}
