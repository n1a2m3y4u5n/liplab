// G7 · 소리 숨은그림 (피그마 '놀이' 페이지, 나. 그림 가득)
// 들리는 소리(또는 글, 입 모양)가 나는 물건을 장면 그림에서 바로 누른다. 장면 스무 개, 장면마다 네 가지.
// 점수는 한 번에 찾은 수. 틀리면 자리를 알려 주지 않고 다시 찾는다.
// 그림은 nd-hidden-art.js(피그마에서 내보낸 것)를 화면을 열 때 따로 불러온다.
import { nButton, nIcon, nRound, nGear, nTime, setNTime, nPick, openPanel, nResult, wavePath, appear } from '../nd.js';
import { SPEEDS } from '../nd-listen.js';
import { faceSpeed } from '../nd-face.js';
import { setSavedSpeed, getAutoplayEnabled } from '../components.js';
import { getKnownDuration } from '../tts-play.js';
import { haptic } from '../motion.js';
import { stepTo, stepBusy } from './nd-step.js';
import { HIDDEN_SCENES } from './play-gm2-data.js';
import { stageFor, logRound } from '../curriculum.js';
import { clearStaleToasts, getBest, saveBest, speakKo, stopSpeak, playSceneSound } from './play-gm2-common.js';
import {
  esc, overOpen, nCount, marksOf, topbar, faceBlock, setBubble, playFace,
  startFrame, pick, wordRows, doneFrame, doneTitle, onSaveClick,
} from './nd-play2-parts.js';

import { hiddenReport } from '../round-report.js';
import { withRoundCard, bindRoundCard } from './nd-round-card.js';

export const nd = true;

const RIGHT_MS = 1600;
const WRONG_MS = 2600;
const MODES = [{ value: 'sound', label: '소리' }, { value: 'caption', label: '글' }, { value: 'lips', label: '입모양' }];
const SIZE = { p: [1440, 640], t: [834, 846], m: [390, 560] };
const isPc = () => matchMedia('(min-width: 1024px) and (orientation: landscape), (min-width: 1367px)').matches;
const isPhone = () => matchMedia('(max-width: 599.98px)').matches;
let ART = null; let START = null;
const loadArt = async () => { if (!ART) { const m = await import('./nd-hidden-art.js'); ART = m.HIDDEN_ART; START = m.HIDDEN_START; } };

/* ───────── 장면 그림 ─────────
   그림은 아래쪽 가운데에 붙는다. 화면이 그림보다 넓거나 높으면 가장자리 한 줄을 늘려 바닥과 벽을 잇는다. */
const MIRROR = [4, 17]; // 나무가 가장자리에 걸친 장면. 늘이면 띠가 되어서 거울처럼 이어 붙인다
/** 물건(검은 것)을 뺀 배경만 */
function backdrop(inner) {
  const box = document.createElement('div'); box.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg">${inner}</svg>`;
  const top = box.querySelector('svg > g'); [...top.children].forEach((g) => { if (g.outerHTML.includes('currentColor')) g.remove(); });
  return top.outerHTML;
}
function sceneSvg(inner, w, h, { over = '', mirror = false } = {}) {
  const sides = mirror
    ? `<defs><g id="np2-bg">${backdrop(inner)}</g></defs><use href="#np2-bg" transform="translate(1 0) scale(-1 1)"/><use href="#np2-bg" transform="translate(${2 * w - 1} 0) scale(-1 1)"/>`
    : `<svg x="-1600" y="0" width="1601" height="${h}" viewBox="0 0 2 ${h}" preserveAspectRatio="none"><use href="#np2-sc"/></svg>
  <svg x="${w - 1}" y="0" width="1601" height="${h}" viewBox="${w - 2} 0 2 ${h}" preserveAspectRatio="none"><use href="#np2-sc"/></svg>`;
  return `<svg viewBox="0 0 ${w} ${h}" fill="none" aria-hidden="true">${sides}<g id="np2-sc">${inner}</g>
  <svg x="0" y="-1200" width="${w}" height="1201" viewBox="0 0 ${w} 2" preserveAspectRatio="none"><use href="#np2-sc"/></svg>${over}</svg>`;
}
/** 그림에서 물건 하나만 떼어 낸다 */
function objectSvg(art, k, cls = '') {
  const box = document.createElement('div'); box.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg">${art.s}</svg>`;
  const g = box.querySelector(`[data-t="${k}"]`);
  return `<svg class="np2-obj${cls ? ` ${cls}` : ''}" viewBox="${art.b[k].join(' ')}" preserveAspectRatio="xMidYMax meet" fill="none" aria-hidden="true">${g ? g.outerHTML : ''}</svg>`;
}
/** 보이는 칸(cw×ch)에 그림을 맞춘다. y0·y1: 꼭 보여야 하는 위·아래, top: 위에 비워 둘 높이 */
const fitScene = (cw, ch, w, { y0, y1, top = 0 }) => { const s = Math.min(cw / w, (ch - top) / (y1 - y0)); return { s, left: (cw - w * s) / 2, top: ch - y1 * s }; };
/** 찾은 물건의 이름표 자리 [가운데 x, 위 y] */
const pillAt = (art, k) => art.n[k] ?? [art.b[k][0] + art.b[k][2] / 2, art.b[k][1] + art.b[k][3] + 10];
const put = (el, w, h, f) => Object.assign(el.style, { width: `${w * f.s}px`, height: `${h * f.s}px`, left: `${f.left}px`, top: `${f.top}px` });

/** 소리 물결. 음절마다 크기가 다른 둥근 물결 한 묶음. 보기용 모양이고 실제 소리의 크기는 아니다 */
function waveLine(cue, n = 480) {
  const c = [...cue]; const out = [];
  for (let i = 0; i <= n; i += 1) {
    const u = (i / n) * c.length; const k = Math.min(c.length - 1, Math.floor(u)); const x = u - k; const code = c[k].charCodeAt(0);
    out.push([i / n, c[k] === ' ' ? 0 : (0.4 + ((code * 7919) % 100) / 170) * Math.sin(Math.PI * Math.min(1, x)) ** 0.8 * Math.sin(x * Math.PI * 2 * (2 + (code % 2)))]);
  }
  return out;
}
const wave = (cue) => `<svg class="np2-wave" viewBox="0 0 400 48" preserveAspectRatio="none" role="img" aria-label="소리 물결"><path d="${wavePath(waveLine(cue), 400, 48, 2)}"/></svg>`;
const hintBtn = (cls = '') => nButton({ label: '힌트 보기', cls: `np2-hint${cls ? ` ${cls}` : ''}`, attrs: { 'data-np2-hint': true } });

export function render() { return '<div id="np2-hidden"></div>'; }

export function mount(view, ctx) {
  clearStaleToasts();
  const root = view.querySelector('#np2-hidden');
  const q = Number(ctx.query.get('scene'));
  // 단계(docs/app/curriculum-ui.md): 1 쉬운 장면 · 2 어려운 장면 = 장면 band. 장면 넘기기도 그 단계 장면 안에서
  const stage = stageFor(ctx, 'hidden');
  const inStage = HIDDEN_SCENES.map((s, i) => (s.band === stage ? i : -1)).filter((i) => i >= 0);
  const list = inStage.length ? inStage : HIDDEN_SCENES.map((_, i) => i);
  const stepScene = (d) => { const at = Math.max(0, list.indexOf(sceneIdx)); return list[(at + d + list.length) % list.length]; };
  let sceneIdx = q >= 1 && q <= HIDDEN_SCENES.length ? q - 1 : list[0];
  let mode = ctx.query.get('sound') === '0' ? 'caption' : 'sound'; // sound 소리 | caption 글 | lips 입모양
  let phase = 'start'; let step = 0; let oks = []; let missed = []; let missedNow = false;
  let tries = []; // 판 끝 분석(RESULT4): 찾을 것마다 { label, cue, tries: 찾을 때까지 누른 수, picks: [먼저 고른 물건] }
  let state = 'find'; let picked = -1; let hint = false; // find | right | wrong
  let face = null; let stopVoice = null; let playing = false; let timer = 0; let ro = null; let shown = ''; let gone = false; let stepOff = () => {};

  const scene = () => HIDDEN_SCENES[sceneIdx];
  const target = () => scene().targets[step];
  const words = () => { const [a, ...b] = target().cue.split(' '); return { head: a, rest: b.join(' ') }; };
  /** 어느 크기 그림을 쓸지. PC에서도 시작 화면과 입 모양 화면은 태블릿 그림을 쓴다 */
  const variant = () => (isPhone() ? 'm' : isPc() && mode !== 'lips' && phase === 'play' ? 'p' : 't');
  const halt = () => { stopVoice?.(); stopVoice = null; stopSpeak(); playing = false; root.querySelector('[data-np2-sound]')?.classList.remove('is-playing'); };
  const clear = () => { stepOff(); clearTimeout(timer); timer = 0; halt(); face?.destroy(); face = null; ro?.disconnect(); ro = null; };
  const watch = (el, fn) => { ro?.disconnect(); ro = new ResizeObserver(() => fn()); ro.observe(el); };

  /* ── 시작 ── */
  const start = () => {
    clear(); phase = 'start';
    root.innerHTML = startFrame({
      cls: 'np2-hidden', title: '소리 숨은그림', art: '<div class="np2-scene" data-scene></div>',
      record: { label: '내 최고 기록', value: `${getBest('hidden', 0)}개` },
      groups: [
        { label: '장면', pcLabel: true, html: `<div class="np2-step"><button type="button" class="np2-step__b" data-step="-1" aria-label="앞 장면">${nIcon('back')}</button><strong class="n-t-card" id="np2-scene-name" aria-live="polite"></strong><button type="button" class="np2-step__b is-next" data-step="1" aria-label="다음 장면">${nIcon('back')}</button></div>` },
        { label: '찾는 방법', html: pick({ id: 'np2-mode', label: '찾는 방법', options: MODES, value: mode }) },
      ],
      facts: [{ text: '소리를 듣고 물건을 찾아요' }, { text: '모두 네 가지예요', pc: true }],
      start: { label: '소리 찾기 시작', id: 'np2-start' },
    });
    shown = ''; startScene();
    watch(root.querySelector('.n-stage'), startScene);
  };
  const startScene = () => {
    root.querySelector('#np2-scene-name').textContent = scene().title;
    if (!ART) return;
    const stage = root.querySelector('.n-stage'); const el = root.querySelector('[data-scene]');
    const size = isPhone() ? 'm' : isPc() ? 'p' : 't'; const cw = stage.clientWidth; const ch = stage.clientHeight;
    const key = `${sceneIdx}${size}`; let f; let w; let h; let inner; let arc = '';
    if (!sceneIdx) {
      const a = START[size]; [w, h] = a.size; inner = a.s;
      f = fitScene(cw, ch, w, { y0: { m: 170, t: 170, p: 216 }[size], y1: h, top: { m: 112, t: 160, p: 168 }[size] });
    } else {
      const v = variant(); const a = ART[sceneIdx + 1][v]; [w, h] = SIZE[v];
      const low = Math.max(...a.b.map((b) => b[1] + b[3]));
      f = fitScene(cw, ch, w, { y0: v === 'm' ? 118 : 130, y1: Math.min(h, low + { m: 18, t: 36, p: 90 }[size]), top: { m: 124, t: 188, p: 176 }[size] });
      // 첫 물건에서 소리가 난다는 표시. 왼쪽이 좁으면 오른쪽에 뒤집어 둔다
      const [x, y, bw] = a.b[0]; const z = (size === 'm' ? 33 : 62) / f.s; const left = x * f.s + f.left > (size === 'm' ? 40 : 76); const gap = 4 / f.s;
      inner = a.s; arc = `<g stroke="var(--n-point)" stroke-width="10" stroke-linecap="round" transform="translate(${left ? x - z + gap : x + bw + z - gap} ${y}) scale(${(left ? 1 : -1) * z / 64} ${z / 64})"><path d="M29 59C29 42.4 42.4 29 59 29M5 59C5 29.2 29.2 5 59 5"/></g>`;
    }
    const fresh = shown !== key;
    if (fresh || sceneIdx) el.innerHTML = sceneSvg(inner, w, h, { over: arc, mirror: MIRROR.includes(sceneIdx + 1) });
    put(el, w, h, f);
    if (fresh && shown) appear(el, { y: 0 });
    shown = key;
  };

  /* ── 놀이 ── */
  const begin = async () => {
    await loadArt(); if (gone) return;
    clear(); phase = 'play'; step = 0; oks = []; missed = []; missedNow = false; tries = []; state = 'find'; picked = -1; hint = false;
    frame(); if (getAutoplayEnabled()) play();
  };
  /** 찾는 방법이 바뀌면 틀부터 다시 그린다 */
  const frame = () => {
    face?.destroy(); face = null; halt(); shown = '';
    const lips = mode === 'lips'; const top = '<div data-np2-count="top"></div>';
    const pic = `<section class="np2-pic" aria-label="${esc(scene().title)} 그림"><div class="np2-pic__head">${topbar(lips ? '' : top)}<h1 class="n-stage__q n-t-title is-pc">어디서 나는 소리일까요?</h1></div>
      <div class="np2-scene" data-scene role="group" aria-label="물건 고르기"></div>${lips ? '' : '<p class="np2-say" data-np2-bubble role="status" hidden></p>'}</section>`;
    const mid = mode === 'sound'
      ? `<div class="np2-play">${nTime({ now: '0:01', total: '0:01', p: 1 })}<div class="n-playrow">${nRound({ label: '소리 다시 듣기', attrs: { 'data-np2-sound': true } })}${nGear({ label: '듣기 설정' })}</div></div>`
      : '<p class="np2-head n-t-practice" data-np2-word></p>';
    root.innerHTML = lips
      ? `<div class="n-focus np2 np2-hidden is-lips" data-phase="play">
          <section class="n-stage np2-look" aria-label="독화">${topbar(top)}<div data-np2-count="side"></div>${faceBlock({ id: 'np2-face', playLabel: '입 모양 다시 보기', left: hintBtn('is-row') })}${hintBtn('is-low')}</section>${pic}`
      : `<div class="n-focus np2 np2-hidden is-${mode}" data-phase="play">${pic}
          <section class="np2-ctl" aria-label="소리 듣기"><div data-np2-count="side"></div><div class="np2-ctl__mid"><div data-np2-wave></div>${mid}</div><div class="np2-ctl__end">${mode === 'caption' ? nGear({ label: '듣기 설정' }) : ''}${hintBtn()}</div></section>`;
    root.firstElementChild.insertAdjacentHTML('beforeend', '<p class="sr-only" id="np2-live" role="status"></p>');
    if (lips) face = playFace(root.querySelector('#np2-face'), { text: () => target().cue, sound: () => false, ownGear: true, autoplay: false });
    draw(); watch(root.querySelector('.np2-pic'), place);
  };
  const rate = () => 0.94 * (Number(faceSpeed()) || 1);
  const seconds = () => Math.max(1, (getKnownDuration(target().cue) || target().cue.length * 0.2) / rate());
  const rest = () => { const t = root.querySelector('.np2-ctl .n-time'); if (t) setNTime(t, { now: seconds(), total: seconds(), p: 1 }); };
  const play = () => {
    if (mode === 'caption') return;
    if (mode === 'lips') { face?.play(); return; }
    halt(); playing = true;
    const b = root.querySelector('[data-np2-sound]'); const t = root.querySelector('.np2-ctl .n-time'); const sec = seconds(); const c = target();
    b.classList.add('is-playing'); b.setAttribute('aria-label', '멈추기');
    const end = () => { if (!playing) return; playing = false; stopVoice = null; b.classList.remove('is-playing'); b.setAttribute('aria-label', '소리 다시 듣기'); rest(); };
    playSceneSound(c.label, c.cue, { subtitleOnly: false });
    stopVoice = speakKo(c.cue, { rate: rate(), silentAudio: false, onFrame: (f) => { if (playing && f?.progress < 1) setNTime(t, { now: Math.floor(sec * f.progress), total: sec, p: f.progress }); }, onEnd: end });
  };

  /** 그림 위에 뜨는 한 마디. 글로 찾을 때는 첫 낱말이 이미 크게 보여서 나머지만 쓴다 */
  const line = () => {
    const { head, rest: more } = words(); const text = mode === 'caption';
    if (state === 'right') return `${text ? '' : `${head} `}${target().label} 소리예요.`;
    if (state === 'wrong') return text ? `${more}를 찾아보세요.` : `${head} 소리를 찾아보세요.`;
    if (hint) return text ? `${more}예요.` : `${head} 소리예요.`;
    return '';
  };
  const count = () => {
    const o = { n: oks.length, say: '찾았어요', marks: marksOf(oks.map(() => true), 4, state !== 'right') };
    root.querySelector('[data-np2-count="top"]').outerHTML = nCount(o).replace('<div ', '<div data-np2-count="top" ');
    root.querySelector('[data-np2-count="side"]').outerHTML = nCount(o, true).replace('<div ', '<div data-np2-count="side" ');
  };
  /** 글과 단추. 그림은 place 가 맡는다 */
  const draw = () => {
    count(); setBubble(root, esc(line()));
    const w = root.querySelector('[data-np2-wave]'); if (w) w.innerHTML = wave(target().cue);
    const h = root.querySelector('[data-np2-word]'); if (h) h.textContent = words().head;
    root.querySelectorAll('[data-np2-hint]').forEach((b) => b.classList.toggle('is-gone', state !== 'find' || hint));
    if (!playing) rest();
    place();
  };
  const place = () => {
    const box = root.querySelector('.np2-pic'); const el = box?.querySelector('[data-scene]'); if (!el || !ART) return;
    const v = variant(); const a = ART[sceneIdx + 1][v]; const [w, h] = SIZE[v]; const cw = box.clientWidth; const ch = box.clientHeight;
    if (!cw || !ch) return;
    const list = scene().targets; const key = `${sceneIdx}${v}`;
    if (shown !== key) {
      const order = [...a.s.matchAll(/data-t="(\d)"/g)].map((m) => Number(m[1])); // 그림에서 앞에 있는 것이 위로 온다
      el.innerHTML = `${sceneSvg(a.s, w, h, { mirror: MIRROR.includes(sceneIdx + 1) })}${order.map((k) => { const b = a.b[k]; return `<button type="button" class="np2-hit" data-k="${k}" aria-label="${esc(list[k].label)}" style="--x:${(b[0] + b[2] / 2) / w * 100}%;--y:${(b[1] + b[3] / 2) / h * 100}%;--w:${b[2] / w * 100}%;--h:${b[3] / h * 100}%"></button>`; }).join('')}<div data-np2-tags></div>`;
      shown = key;
    }
    let fit = { y0: v === 'p' ? 0 : 40, y1: h };
    if (mode === 'lips' && isPc()) fit = { y0: sceneIdx ? Math.min(130, ...a.b.map((b) => b[1] - 22)) : 168, y1: h, top: 172 };
    else if (mode === 'lips') { // 위의 빈 벽을 잘라 물건 넷과 이름표가 모두 보이게
      const low = Math.max(a.b[3][1] + a.b[3][3] + 8, ...[0, 1, 2].map((k) => pillAt(a, k)[1] + 34));
      fit = { y0: Math.min(...a.b.map((b) => b[1])) - 14, y1: Math.min(h, low + 12) };
    }
    const f = fitScene(cw, ch, w, fit); put(el, w, h, f);
    // 이름표는 물건 바로 아래. 말풍선이 뜨는 자리나 다른 이름표와 겹치면 옆으로 조금, 그래도 안 되면 물건 위, 그다음은 물건 한가운데로 옮긴다
    const say = box.querySelector('.np2-say'); const zw = isPc() ? 150 : isPhone() ? 120 : 145; const used = [];
    if (say) used.push([cw / 2 - zw, ch - (isPhone() ? 66 : 92), cw / 2 + zw, ch]);
    let html = oks.map((_, k) => {
      const [bx, by, bw, bh] = a.b[k].map((n) => n * f.s); const [px, py] = pillAt(a, k); const half = list[k].label.length * 8 + 12; const mid = bx + bw / 2;
      const low = Math.min(py * f.s, fit.y1 * f.s - 40); const cx = cw / 2 - f.left; const aside = px * f.s < cx ? Math.min(px * f.s, cx - zw - half - 2) : Math.max(px * f.s, cx + zw + half + 2);
      const spots = [[px * f.s, low], ...(say && Math.abs(aside - mid) <= bw / 2 ? [[aside, low]] : []), [mid, by - 42], [mid, by + bh / 2 - 17]].map(([x, y]) => [Math.max(half + 6 - f.left, Math.min(x, cw - f.left - half - 6)), y]);
      const rect = ([x, y]) => [x - half + f.left, y + f.top, x + half + f.left, y + f.top + 34];
      const spot = spots.find((p) => { const r = rect(p); return r[1] > 0 && used.every((u) => r[0] > u[2] || r[2] < u[0] || r[1] > u[3] || r[3] < u[1]); }) ?? spots.at(-1);
      used.push(rect(spot));
      return state === 'right' && k === picked ? '' : `<span class="np2-tag n-t-sub-b" style="left:${spot[0]}px;top:${spot[1]}px">${esc(list[k].label)}</span>`;
    }).join('');
    let card = null;
    if (picked >= 0 && state !== 'find') { // 고른 물건만 칸 위로 올리고 바로 아래에 맞음·틀림을 적는다
      const [x, y, bw, bh] = a.b[picked].map((n) => n * f.s); const padT = v === 'm' ? 12 : 18;
      const padX = Math.max(v === 'm' ? 14 : 24, (116 - bw) / 2); const W = bw + padX * 2; const H = bh + padT + 40;
      const cx = Math.max(8 - f.left, Math.min(x - padX, cw - f.left - W - 8)); const cy = Math.max(8 - f.top, Math.min(y - padT, ch - f.top - H - 8));
      html += `<div class="np2-picked is-${state}" style="left:${cx}px;top:${cy}px;width:${W}px;height:${H}px;padding-top:${padT - 3}px">${objectSvg(a, picked).replace('class="np2-obj"', `class="np2-obj" style="width:${bw}px;height:${bh}px"`)}${nResult(state)}</div>`;
      card = { l: cx + f.left, t: cy + f.top, w: W, h: H };
    }
    el.querySelector('[data-np2-tags]').innerHTML = html;
    if (say) dodge(say, card, cw, ch);
    el.querySelectorAll('.np2-hit').forEach((b) => { b.disabled = state === 'right' || Number(b.dataset.k) < oks.length; });
  };
  /** 말풍선이 고른 칸을 가리면 옆으로 비키고, 자리가 없으면 칸 위로 올라간다 */
  const dodge = (say, card, cw, ch) => {
    say.style.left = ''; say.style.bottom = '';
    if (!card || say.hidden) return;
    const w = say.offsetWidth; const top = say.offsetTop; const gap = 8; const edge = isPhone() ? 8 : 20; const l = (cw - w) / 2;
    if (card.t + card.h + gap < top || card.l > l + w + gap || card.l + card.w < l - gap) return;
    if (card.l + card.w + gap + w + edge <= cw) say.style.left = `${card.l + card.w + gap + w / 2}px`;
    else if (card.l - gap - w >= edge) say.style.left = `${card.l - gap - w / 2}px`;
    else say.style.bottom = `${ch - card.t + gap}px`;
  };
  const judge = (k) => {
    if (phase !== 'play' || state === 'right' || !(k >= oks.length && k < 4)) return;
    clearTimeout(timer); picked = k;
    const c = target(); const live = root.querySelector('#np2-live');
    const rec = tries[step] || (tries[step] = { label: c.label, cue: c.cue, tries: 0, picks: [] }); rec.tries += 1;
    if (k !== step) rec.picks.push(scene().targets[k].label);
    if (k === step) {
      state = 'right'; oks.push(!missedNow);
      if (missedNow) missed.push(c);
      haptic('ok'); live.textContent = `맞았어요. ${c.label}`; draw(); timer = setTimeout(next, RIGHT_MS);
    } else {
      state = 'wrong'; missedNow = true; haptic('err'); live.textContent = `${scene().targets[k].label}, 틀렸어요`; draw();
      timer = setTimeout(() => { state = 'find'; picked = -1; hint = false; draw(); }, WRONG_MS);
    }
  };
  const next = () => {
    clearTimeout(timer);
    if (stepBusy()) return;
    halt();
    // 찾을 것 사이 전환 화면(nd-step.js, '2 / 4'): 덮인 동안 다음 것을 그리고, 걷힐 때 소리를 낸다
    const last = step >= 3;
    stepOff = stepTo({
      n: step + 2, total: 4, last,
      swap: () => { if (last) { done(); return; } step += 1; state = 'find'; picked = -1; hint = false; missedNow = false; face?.say(null, { play: false }); draw(); },
      done: () => { if (!last && getAutoplayEnabled()) play(); },
    });
  };

  /* ── 끝 ── */
  const done = () => {
    clear(); phase = 'done';
    const n = oks.filter(Boolean).length; const all = n === 4; const old = getBest('hidden', 0);
    if (oks.length) logRound({ k: 'hidden', s: HIDDEN_SCENES[sceneIdx].band || stage, n: oks.length, ok: n }); const { best, isNew } = saveBest('hidden', n);
    const bar = isNew && old > 0 && !all; const a = ART[sceneIdx + 1].p;
    root.innerHTML = withRoundCard(doneFrame({
      cls: 'np2-hidden', title: doneTitle({ all, isNew, plain: '소리를 모두 찾았어요!' }), big: `${n}개`, unit: '한 번에 찾았어요',
      best: bar ? `지난 최고 기록 ${old}개` : best ? `내 최고 기록 ${best}개` : '', prev: bar ? old : 0, sayMarks: `네 가지 가운데 ${n}개를 한 번에 찾았어요`,
      marks: oks.map((ok, k) => ({ ok, html: objectSvg(a, k, ok ? 'is-on' : '') })),
      sideTitle: missed.length ? '어려웠던 소리' : '이번에 찾은 소리',
      side: wordRows((missed.length ? missed : scene().targets).map((t) => ({ text: t.label, note: t.cue, ...(missed.length ? { say: [t.cue] } : {}) })), { kind: '소리 숨은그림' }),
    }), hiddenReport(tries), { place: 'side' });
  };

  const openSettings = (gear) => {
    if (gear.getAttribute('aria-expanded') === 'true') return;
    const o = openPanel({
      title: '듣기 설정', anchor: gear, width: 320,
      body: `${mode === 'caption' ? '' : `<div class="n-win__group"><span class="n-win__label">빠르기</span>${nPick({ id: 'np2-speed', options: SPEEDS.slice(0, 2), value: faceSpeed(), label: '빠르기' })}</div>`}
        <div class="n-win__group"><span class="n-win__label">찾는 방법</span>${nPick({ id: 'np2-how', options: MODES, value: mode, label: '찾는 방법' })}</div>`,
    });
    o.win.querySelector('#np2-speed')?.addEventListener('n-pick', (e) => { setSavedSpeed(e.detail.value); rest(); });
    o.win.querySelector('#np2-how').addEventListener('n-pick', (e) => {
      mode = e.detail.value; o.close();
      if (state === 'wrong') { clearTimeout(timer); state = 'find'; picked = -1; }
      frame(); root.querySelector('.n-gear')?.focus();
    });
  };

  const onClick = (e) => {
    if (onSaveClick(e)) return;
    const t = e.target.closest('button'); if (!t) return;
    if (t.dataset.step) { sceneIdx = stepScene(Number(t.dataset.step)); haptic('select'); startScene(); }
    else if (t.id === 'np2-start') { haptic('select'); begin(); window.scrollTo(0, 0); }
    else if (t.id === 'np2-again') { haptic('select'); sceneIdx = stepScene(1); begin(); window.scrollTo(0, 0); }
    else if (t.dataset.k) judge(Number(t.dataset.k));
    else if (t.hasAttribute('data-np2-hint')) { hint = true; draw(); }
    else if (t.hasAttribute('data-np2-sound')) { if (playing) { halt(); t.setAttribute('aria-label', '소리 다시 듣기'); rest(); } else play(); }
    else if (t.classList.contains('n-gear')) openSettings(t);
  };
  const onPick = (e) => { if (e.target.id === 'np2-mode') mode = e.detail.value; };
  const onKey = (e) => {
    if (phase !== 'play' || overOpen()) return;
    if (e.code === 'Space' && !e.target.closest?.('button, a')) { e.preventDefault(); play(); }
    else if (/^[1-4]$/.test(e.key)) judge(Number(e.key) - 1);
    else if (e.key === 'Enter' && state === 'right') { e.preventDefault(); next(); }
  };
  root.addEventListener('click', onClick);
  root.addEventListener('n-pick', onPick);
  document.addEventListener('keydown', onKey);
  const offCard = bindRoundCard(root); // 끝 화면 다시 듣기(RESULT4)
  start();
  loadArt().then(() => { if (!gone && phase === 'start') startScene(); });
  return () => { gone = true; clear(); offCard(); document.removeEventListener('keydown', onKey); };
}
