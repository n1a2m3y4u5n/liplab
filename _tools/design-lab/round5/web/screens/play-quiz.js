// G1 · 60초 입모양 스피드 퀴즈 — 3D 얼굴 + 큰 보기 4개 + 남은 시간 고리 + 콤보 + 내 최고 기록만
import { optionGrid, progress, icon, esc } from '../components.js';
import { haptic, staggerIn } from '../motion.js';
import { mountHead3D } from './practice-3d.js';
import { ensurePracticeCSS } from './practice-extra.js';

const QUIZ_POOL = [
  { word: '우유', opts: ['우유', '오이', '여우', '아기'] },
  { word: '바다', opts: ['바다', '마차', '파도', '사과'] },
  { word: '포도', opts: ['포도', '보도', '파도', '모자'] },
  { word: '오이', opts: ['오이', '우유', '아이', '여우'] },
  { word: '사과', opts: ['사과', '자두', '차표', '바나나'] },
];

function timerRing(sec) {
  const r = 30;
  const c = 2 * Math.PI * r;
  const off = c * (1 - sec / 60);
  return `<div class="v4-timer-ring" aria-label="남은 시간 ${sec}초">
    <svg viewBox="0 0 74 74">
      <circle cx="37" cy="37" r="${r}" fill="none" stroke="#E6ECF5" stroke-width="7"/>
      <circle id="gq-ring" cx="37" cy="37" r="${r}" fill="none" stroke="var(--c-type-lips)" stroke-width="7" stroke-linecap="round" stroke-dasharray="${c.toFixed(1)}" stroke-dashoffset="${off.toFixed(1)}"/>
    </svg>
    <span class="v4-timer-ring__txt num" id="gq-sec">${sec}</span>
  </div>`;
}

export function render() {
  ensurePracticeCSS();
  const q = QUIZ_POOL[0];
  return `<div class="page lip-page">
    <div class="lip-body">
      <section class="lip-stage-col" data-stagger aria-label="3D 입모양 무대">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;width:100%">
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
            <span class="v4-combo-pill num" id="gq-combo">콤보 0</span>
            <span class="t-meta num" id="gq-best">내 최고 14문제</span>
          </div>
          ${timerRing(60)}
        </div>
        <div class="lip-canvas-wrap" aria-label="실시간 3D 얼굴">
          <canvas class="lip-canvas" id="gq-canvas"></canvas>
          <div class="lip-loading-state" id="gq-loading">
            <div class="lip-loading-bar">${progress({ value: 0.65, max: 1, size: 'tank', label: '3D 얼굴 준비 중' })}</div>
          </div>
        </div>
      </section>

      <section class="lip-answer-col" data-stagger aria-label="보기 4개">
        <div style="display:flex;align-items:baseline;justify-content:space-between">
          <h1 class="listen-q" style="text-align:left">입모양 스피드 퀴즈</h1>
          <span class="v4-big-num num" style="font-size:32px" id="gq-score">0</span>
        </div>
        <div id="gq-opts">${optionGrid(q.opts, { numbered: true, label: '입모양 보기' })}</div>
      </section>
    </div>
  </div>`;
}

export function mount(root, ctx) {
  let idx = 0;
  let score = 0;
  let combo = 0;
  let sec = 60;
  let best = Number(localStorage.getItem('liplab.best.quiz') || '14');
  let headCtl = null;
  let disposed = false;

  ctx.setFocusProgress(1, 60);
  const bestEl = root.querySelector('#gq-best');
  if (bestEl) bestEl.textContent = `내 최고 ${best}문제`;

  const canvas = root.querySelector('#gq-canvas');
  const loading = root.querySelector('#gq-loading');
  mountHead3D(canvas, {
    camera: 'mouth',
    onReady(ctl) {
      if (disposed) { ctl.dispose(); return; }
      headCtl = ctl;
      if (loading) loading.hidden = true;
      ctl.playText(QUIZ_POOL[0].word, { speed: 1 });
    },
    onFallback() { if (loading) loading.hidden = true; },
  });

  const renderOpts = () => {
    const q = QUIZ_POOL[idx % QUIZ_POOL.length];
    const wrap = root.querySelector('#gq-opts');
    if (!wrap) return;
    wrap.innerHTML = optionGrid(q.opts, { numbered: true, label: '입모양 보기' });
    wrap.querySelectorAll('.opt').forEach((tile) => {
      tile.addEventListener('click', () => {
        const ok = tile.dataset.opt === q.word;
        if (ok) {
          score += 1;
          combo += 1;
          if (score > best) {
            best = score;
            localStorage.setItem('liplab.best.quiz', String(best));
            if (bestEl) bestEl.textContent = `내 최고 ${best}문제`;
          }
          haptic('ok');
        } else {
          combo = 0;
          haptic('select');
        }
        const sEl = root.querySelector('#gq-score');
        const cEl = root.querySelector('#gq-combo');
        if (sEl) sEl.textContent = String(score);
        if (cEl) cEl.textContent = `콤보 ${combo}`;
        idx += 1;
        renderOpts();
        headCtl?.playText(QUIZ_POOL[idx % QUIZ_POOL.length].word, { speed: 1 });
      });
    });
  };
  renderOpts();

  const r = 30;
  const circ = 2 * Math.PI * r;
  const tick = setInterval(() => {
    sec = Math.max(0, sec - 1);
    const sTxt = root.querySelector('#gq-sec');
    const ring = root.querySelector('#gq-ring');
    if (sTxt) sTxt.textContent = String(sec);
    if (ring) ring.setAttribute('stroke-dashoffset', String((circ * (1 - sec / 60)).toFixed(1)));
    ctx.setFocusProgress(60 - sec, 60);
    if (sec === 0) clearInterval(tick);
  }, 1000);

  staggerIn(root);
  return () => {
    disposed = true;
    clearInterval(tick);
    if (headCtl) { try { headCtl.dispose(); } catch { /* ignore */ } }
  };
}
