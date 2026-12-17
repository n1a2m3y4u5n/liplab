// G3 · 손님 응대 (피그마 '놀이' 94:14521 시작 · 92:8494 주문받기 · 92:15532 설정 · 94:14744 끝)
// 가게 여덟 곳의 손님 말을 시끄러운 곳에서 알아듣는다. 두 명마다 소음이 커지고 말이 빨라진다. 세 번 틀리면 끝난다.
// 자막은 꺼진 채로 시작하고(답이 먼저 보이지 않게), 답을 고른 뒤에는 손님이 한 말을 글로 보여 준다.
// 가게는 고르지 않는다: 안 해 본 가게·최근에 안 한 가게·헷갈린 소리를 보고 자동으로 고르고 '다른 가게로'만 남긴다.
// 단계(?stage=1~4, docs/app/curriculum-ui.md)는 시작 소음 단계다. 없으면 추천 단계.
import { nButton, nQuit, nAnswer, markAnswer, afterAnswer, nSwitchRow, esc, appear } from '../nd.js';
import { nFacePlayer, faceSpeed } from '../nd-face.js';
import { haptic } from '../motion.js';
import { stepTo, stepBusy } from './nd-step.js';
import { SITUATION_LIST } from './play-gm1-data.js';
import { stageFor, stageTag, logRound, pickPlace, recentOf } from '../curriculum.js';
import { TOP_CONFUSED } from './dc3-extra.js';
import { getBest, setBest, preloadSpeech, createAmbientNoise } from './play-gm1-shared.js';
import {
  PERSON, NOISE_WORD, setAll, nLives, setLives, nRules, nBest, playStart, playDone, nWords, bindWords,
  fitAnswers, playFace, openPlaySettings, overOpen, isPhone, withEul,
} from './nd-play-parts.js';

import { choiceReport, orderTip } from '../round-report.js';
import { withRoundCard, bindRoundCard } from './nd-round-card.js';

export const nd = true;

const EXIT = '#/play';
const STAGE_CFG = [
  { stage: 1, rate: 0.9, noiseLv: 0, k: 0.3 },
  { stage: 2, rate: 1.0, noiseLv: 1, k: 1 },
  { stage: 3, rate: 1.12, noiseLv: 2, k: 1.25 },
  { stage: 4, rate: 1.22, noiseLv: 3, k: 1.5 },
];
const getStageCfg = (served) => STAGE_CFG[Math.min(STAGE_CFG.length - 1, Math.floor(served / 2))];
const findSit = (id) => SITUATION_LIST.find((s) => s.id === id);

/** 네 답이 같은 말로 시작하면 그 말은 위에 한 번만 적는다 */
function commonStart(opts) {
  const words = opts.map((o) => o.split(' ')); const out = [];
  for (let i = 0; i < Math.min(...words.map((w) => w.length)) - 1; i += 1) { if (words.every((w) => w[i] === words[0][i])) out.push(words[0][i]); else break; }
  return out.join(' ');
}
const rest = (text, pre) => (pre ? text.slice(pre.length + 1) : text);

/* ───────── 시작 ───────── */
const man = (cx, cy, r, top, w, fill) => `<g fill="${fill}"><circle cx="${cx}" cy="${cy}" r="${r}"/><path d="M${cx - w / 2} ${top + w / 2}A${w / 2} ${w / 2} 0 0 1 ${cx + w / 2} ${top + w / 2}V1500H${cx - w / 2}Z"/></g>`;
const queue = (cls, w, y, first, others) => `<svg class="${cls}" viewBox="0 ${y} ${w} 800">${man(...first, 'var(--n-ink)')}${others.map((o) => man(...o, 'var(--n-blue-soft)')).join('')}</svg>`;
const START_ART = `<div class="npl-order-art" aria-hidden="true"><div class="npl-order-say"><span class="npl-say__first">따뜻한${NOISE_WORD}</span><span>두 잔이요</span></div><div class="npl-queue">${queue('npl-big', 880, 640, [238, 707, 67, 797, 238], [510, 700, 890].map((x) => [x, 750, 51, 818, 180]))}${queue('npl-small npl-notphone', 834, 531, [198, 583, 52, 653, 186], [410, 558, 708].map((x) => [x, 617, 40, 671, 143]))}${queue('npl-onlyphone', 390, 295, [82, 317, 22, 346, 76], [199, 269, 339].map((x) => [x, 329, 17, 352, 61]))}</div></div>`;
/** 가게 자동 고르기: 안 해 본 가게 → 최근에 안 한 가게, 내 헷갈린 소리가 자주 나오는 가게에 점수. not: 빼고 고를 가게 */
const weak = () => [...new Set(TOP_CONFUSED.flatMap((c) => [c.a, c.b]).filter((x) => /^[ㄱ-ㅣ]$/.test(x || '')))];
function autoSit(not = []) {
  const p = pickPlace(SITUATION_LIST.map((x) => ({ id: x.id, text: x.items.map((it) => it.t).join(' ') })), { recent: recentOf('order'), weak: weak(), not });
  return findSit(p?.id) || SITUATION_LIST[0];
}
const startHtml = (sit, stage) => {
  const best = getBest(`sit_${sit.id}`, 0);
  return playStart({
    title: '손님 응대', exit: EXIT, art: START_ART, h: 372, ht: 700, cls: 'npl-order-start',
    under: `<p class="npl-stagetag n-t-body-b">${esc(stageTag('order', stage))}</p>`,
    parts: [
      `<div id="gs-best">${best > 0 ? nBest({ label: `${sit.shortName} 최고 기록`, value: `${best}명` }) : ''}</div>`,
      `<div class="npl-shopnow"><p class="n-t-body"><span id="gs-shopname" class="n-t-card">${esc(sit.shortName)}</span> 손님을 맞이해요.</p>${nButton({ label: '다른 가게로', kind: 'white', icon: 'again', id: 'gs-reroll' })}</div>`,
      `<div class="npl-go">${nRules([{ text: '손님이 늘수록 주변이 시끄러워져요', pc: true }, '소리는 편한 크기로 맞춰요', '세 번 틀리면 끝나요'])}<div class="npl-acts">${nButton({ label: `${sit.shortName}에서 시작`, kind: 'main', id: 'gs-start' })}</div></div>`,
    ],
  });
};

/* ───────── 주문받기 ───────── */
const HUM_L = [0.42, 0.95, 0.36, 0.45, 0.58, 0.66, 0.3, 0.8, 0.5]; const HUM_R = [0.72, 0.89, 0.34, 0.4, 0.3, 0.42, 0.95, 0.36, 0.45];
const hum = (side, list) => `<span class="npl-hum is-${side}" aria-hidden="true">${list.map((v) => `<i style="--v:${v}"></i>`).join('')}</span>`;
const crowd = () => `<span class="npl-crowd" aria-hidden="true">${`<span>${PERSON}</span>`.repeat(10)}</span>`;
const playHtml = () => `<div class="n-focus npl npl-play npl-order" data-phase="play" tabindex="-1">
  <section class="n-stage" aria-label="손님 보기">
    <div class="n-topbar">${nQuit({ href: EXIT })}<span class="npl-small">${nLives(3)}</span><span class="npl-big npl-noise-lv n-t-body-b" data-noise></span></div>
    <h1 class="n-stage__q n-t-title npl-q">무엇을 주문했나요?</h1>
    <div class="npl-clock npl-small"><span class="npl-clock__sec" data-served-n>0명</span>${crowd()}</div>
    ${nFacePlayer({ id: 'gs-face' })}
  </section>
  <section class="n-choose">
    <div class="npl-order__hud npl-big"><strong class="npl-dist" data-served>0명 맞이했어요</strong>${nLives(3)}${crowd()}</div>
    <p class="npl-prefix" id="gs-pre" hidden></p>
    <div class="n-answers npl-answers" id="gs-opts" role="group" aria-label="답 고르기"></div>
  </section>
  <p class="sr-only" id="gs-say" role="status"></p>
</div>`;

const peopleRow = ({ served, best, prev }) => {
  const total = Math.max(served, best); if (!total) return '';
  return `<div class="npl-people${prev ? ' has-prev' : ''}${total > 12 ? ' is-many' : ''}" role="img" aria-label="이번 ${served}명${best > served ? `, 최고 ${best}명` : ''}">${Array.from({ length: total }, (_, i) => `${prev && i === prev ? '<b></b>' : ''}<span${i < served ? ' class="is-on"' : ''}>${PERSON}</span>`).join('')}</div>`;
};

const firstSit = (ctx) => findSit(ctx?.query?.get('shop') || ctx?.query?.get('sit') || '') || autoSit();
let firstShop = null;
export const render = (ctx) => { firstShop = firstSit(ctx); return `<div id="gs-slot">${startHtml(firstShop, stageFor(ctx, 'order'))}</div>`; };

export function mount(root, ctx) {
  const slot = root.querySelector('#gs-slot');
  let sit = firstShop || firstSit(ctx);
  const stage = stageFor(ctx, 'order');
  const base = (stage - 1) * 2; // 시작 소음 단계: 두 명마다 한 단계 오르는 규칙에서 그만큼 앞에서 시작
  const cfg = () => getStageCfg(served + base);
  let phase = 'start'; let pool = []; let idx = 0; let served = 0; let lives = 3;
  let captionOn = false; let locked = false; let inSettings = false; let face = null; let timer = 0; let pre = '';
  let missed = []; let hold = () => {}; let lastOk = true; let step = () => {};
  let trials = []; // 판 끝 분석(RESULT4): 손님마다 { answer, picked, options, correct, group: 소음 n단계 }
  const noise = createAmbientNoise();
  const $ = (s) => slot.querySelector(s);
  const item = () => pool[idx % pool.length];
  const tiles = () => [...slot.querySelectorAll('#gs-opts .n-answer')];

  const buildOrderPool = (s) => {
    const out = [];
    for (const b of [1, 2, 3, 4].map((x) => ((x - 1 + stage - 1) % 4) + 1)) { // 시작 단계의 손님부터
      const part = s.items.filter((it) => it.b === b);
      for (let i = part.length - 1; i > 0; i -= 1) { const j = Math.floor(Math.random() * (i + 1)); [part[i], part[j]] = [part[j], part[i]]; }
      out.push(...part);
    }
    return out.length ? out : s.items.slice();
  };
  const clear = () => { hold(); clearTimeout(timer); timer = 0; noise.setLevel(0); face?.destroy(); face = null; };

  const showStart = () => {
    clear(); phase = 'start';
    slot.innerHTML = startHtml(sit, stage);
    window.scrollTo(0, 0); appear(slot.firstElementChild);
  };
  const showResult = () => {
    clear(); phase = 'result';
    const prev = getBest(`sit_${sit.id}`, 0); const isNew = served > 0 && setBest(`sit_${sit.id}`, served);
    if (served > 0) setBest('situation', served);
    if (served + missed.length > 0) logRound({ k: 'order', s: stage, n: served + missed.length, ok: served, x: sit.id });
    const rows = missed.slice(0, 3).map((m) => ({ text: m.t, note: `${withEul(m.picked)} 골랐어요`, say: [m.t] }));
    const rep = choiceReport(trials, { classes: false, groupTitle: '어디서부터 어려웠나', groupTip: orderTip, single: true }); // 손님 말은 서로 다른 문장이라 글자 자리 대비가 뜻이 없다(소음 단계로만)
    slot.innerHTML = withRoundCard(playDone({
      title: isNew ? '새 최고 기록이에요!' : served ? '차분히 맞이했어요!' : '천천히 감을 잡았어요',
      under: `<p class="npl-done__under n-t-body-b">소음 ${cfg().stage}단계까지 갔어요</p>`,
      big: served ? `${served}명` : '', unit: served ? '맞이했어요' : '',
      best: prev ? `${sit.shortName} ${isNew ? '지난 ' : ''}최고 기록 ${prev}명` : '', bestShort: prev && isNew ? `지난 최고 ${prev}명` : '',
      art: peopleRow({ served, best: prev, prev: isNew ? prev : 0 }),
      sideTitle: rows.length ? '어려웠던 말' : '',
      side: rows.length ? nWords(rows, { kind: sit.shortName, cls: 'is-lines' }) : '',
      actions: [{ label: '한 판 더 하기', id: 'gs-retry' }, { label: '나가기', href: EXIT }], cls: 'npl-order-done',
    }), rep, { place: 'side' });
    window.scrollTo(0, 0); appear(slot.firstElementChild);
  };

  const paintCaption = () => { const c = $('.npl-cap'); if (c) { c.textContent = item().t; c.hidden = !(captionOn || locked); } };
  const paintHud = () => {
    const st = cfg(); const on = served ? ((served - 1) % 10) + 1 : 0;
    setAll(slot, '[data-served]', `${served}명 맞이했어요`); setAll(slot, '[data-served-n]', `${served}명`); setAll(slot, '[data-noise]', `소음 ${st.stage}단계`);
    slot.querySelectorAll('.npl-crowd').forEach((c) => [...c.children].forEach((x, i) => x.classList.toggle('is-on', i < on)));
    slot.querySelectorAll('.npl-hum').forEach((h) => h.style.setProperty('--k', st.k));
    setLives(slot, lives);
  };
  const fit = () => {
    const box = $('#gs-opts'); if (!box) return;
    fitAnswers(box, isPhone() ? (pre ? ['card', 'body-b'] : ['body-b']) : ['title', 'card', 'body-b']);
  };
  const showCustomer = () => {
    const it = item(); const st = cfg(); locked = false;
    pre = commonStart(it.o);
    const p = $('#gs-pre'); p.hidden = !pre; p.textContent = pre;
    const box = $('#gs-opts'); box.classList.toggle('is-rows', !pre);
    box.innerHTML = it.o.map((o) => nAnswer({ label: rest(o, pre), value: o, size: 'card' })).join('');
    fit(); paintHud(); paintCaption();
    $('#gs-say').textContent = '';
    noise.setLevel(st.noiseLv);
  };
  const next = () => {
    clearTimeout(timer); hold();
    if (phase !== 'play') return;
    if (stepBusy()) return;
    // 손님 사이 전환 화면(nd-step.js): 정해진 수가 없어 번호만. 마지막(목숨이 다함)은 '결과'
    const last = lives <= 0;
    face?.stop?.();
    step = stepTo({
      n: idx + 2, last,
      swap: () => { if (phase !== 'play') return; if (last) { showResult(); return; } idx += 1; showCustomer(); face.setText(item().t); },
      done: () => { if (!last && phase === 'play') face.play(); },
    });
  };
  /** 정답을 보여 준 뒤: 맞으면 1.6초 뒤 저절로, 틀리면 '다음 문제'를 누를 때까지(nd.js afterAnswer) */
  const wait = () => { hold(); hold = afterAnswer({ ok: lastOk, host: slot.querySelector('.n-choose'), next }); };
  const judge = (el) => {
    if (!el || locked || phase !== 'play') return;
    const it = item(); const picked = el.dataset.answer; const ok = picked === it.ans;
    locked = true;
    tiles().forEach((t) => { t.disabled = true; });
    markAnswer(el, ok ? 'right' : 'wrong'); haptic(ok ? 'ok' : 'err');
    trials.push({ answer: rest(it.ans, pre), picked: rest(picked, pre), options: it.o.map((o) => rest(o, pre)), correct: ok, group: `소음 ${cfg().stage}단계` });
    if (ok) served += 1;
    else { lives -= 1; missed.push({ t: it.t, picked: rest(picked, pre) }); markAnswer(tiles().find((t) => t.dataset.answer === it.ans), 'reveal'); }
    paintHud(); paintCaption();
    $('#gs-say').textContent = ok ? `맞았어요. ${it.t}` : `틀렸어요. ${it.t}. 다음 문제 단추를 누르면 넘어가요`;
    lastOk = ok; wait();
  };

  const startPlay = () => {
    clear(); phase = 'play';
    pool = buildOrderPool(sit); preloadSpeech(pool.slice(0, 6).map((it) => it.t));
    idx = 0; served = 0; lives = 3; missed = []; locked = false; inSettings = false; trials = [];
    slot.innerHTML = playHtml();
    window.scrollTo(0, 0);
    slot.firstElementChild.focus({ preventScroll: true });
    $('.n-facebox').insertAdjacentHTML('beforeend', `${hum('l', HUM_L)}${hum('r', HUM_R)}<p class="npl-cap" hidden></p>`);
    showCustomer();
    face = playFace($('#gs-face'), { text: () => item().t, rate: () => cfg().rate * Number(faceSpeed()), sound: true, speaker: 'ming_f_adult' });
  };

  const onClick = (e) => {
    if (e.target.closest('#gs-start, #gs-retry')) { haptic('select'); startPlay(); return; }
    if (e.target.closest('#gs-reroll')) { sit = autoSit([sit.id]); haptic('select'); paintShop(); $('#gs-reroll')?.focus({ preventScroll: true }); return; }
    const gear = e.target.closest('.n-gear');
    if (gear) {
      const o = openPlaySettings(gear, {
        timed: false, extra: nSwitchRow({ id: 'gs-cap-on', label: '자막 보기', on: captionOn }), onCam: (v) => face?.setCamera(v),
        onOpen: () => { inSettings = true; if (locked) { clearTimeout(timer); hold(); } },
        onClose: () => { if (!inSettings) return; inSettings = false; if (locked && phase === 'play') wait(); },
      });
      o?.win.querySelector('#gs-cap-on')?.addEventListener('n-switch', (ev) => { captionOn = ev.detail.on; paintCaption(); });
      return;
    }
    judge(e.target.closest('#gs-opts .n-answer'));
  };
  const paintShop = () => {
    $('#gs-shopname').textContent = sit.shortName;
    const best = getBest(`sit_${sit.id}`, 0);
    $('#gs-best').innerHTML = best > 0 ? nBest({ label: `${sit.shortName} 최고 기록`, value: `${best}명` }) : '';
    $('#gs-start span').textContent = `${sit.shortName}에서 시작`;
  };
  const onKey = (e) => {
    if (phase !== 'play' || overOpen()) return;
    if (e.code === 'Space' && !e.target.closest?.('button, a')) { e.preventDefault(); face?.play(); }
    else if (/^[1-4]$/.test(e.key)) judge(tiles()[Number(e.key) - 1]);
    else if (e.key === 'Enter' && locked) { e.preventDefault(); next(); }
  };
  slot.addEventListener('click', onClick);
  document.addEventListener('keydown', onKey);
  window.addEventListener('resize', fit);
  const unbind = bindWords(slot);
  const offCard = bindRoundCard(slot); // 끝 화면 다시 듣기(RESULT4)

  if (ctx.query.get('auto') === 'play') startPlay();

  return () => {
    phase = 'gone'; step(); clear(); noise.stop(); unbind(); offCard();
    document.removeEventListener('keydown', onKey); window.removeEventListener('resize', fit);
  };
}
