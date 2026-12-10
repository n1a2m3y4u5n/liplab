// RK2 · 독화 랭킹전 경기 화면 — 큰 3D 얼굴 + 소리 꺼짐 표시 + 60초 고리 + 보기 4개
import { optionGrid, progress, icon } from '../components.js';
import { haptic, staggerIn } from '../motion.js';
import { mountHead3D } from './practice-3d.js';
import { ensurePracticeCSS } from './practice-extra.js';

const MATCH_ITEMS = [
  { word: '포도', opts: ['포도', '보도', '파도', '모자'] },
  { word: '우유', opts: ['우유', '오이', '여우', '아기'] },
  { word: '바다', opts: ['바다', '마차', '파도', '사과'] },
  { word: '오이', opts: ['오이', '우유', '아이', '여우'] },
  { word: '모자', opts: ['모자', '보라', '포도', '소라'] },
];

function ring(sec) {
  const r = 30;
  const c = 2 * Math.PI * r;
  return `<div class="v4-timer-ring" aria-label="남은 시간 ${sec}초">
    <svg viewBox="0 0 74 74">
      <circle cx="37" cy="37" r="${r}" fill="none" stroke="#E6ECF5" stroke-width="7"/>
      <circle id="rk-ring" cx="37" cy="37" r="${r}" fill="none" stroke="var(--c-brand)" stroke-width="7" stroke-linecap="round" stroke-dasharray="${c.toFixed(1)}" stroke-dashoffset="0"/>
    </svg>
    <span class="v4-timer-ring__txt num" id="rk-sec">${sec}</span>
  </div>`;
}

export function render() {
  ensurePracticeCSS();
  return `<div class="page lip-page">
    <div class="lip-body">
      <section class="lip-stage-col" data-stagger aria-label="소리 꺼짐 3D 얼굴 경기 무대">
        <div style="display:flex;align-items:center;justify-content:space-between;width:100%;gap:10px">
          <span class="v4-mute-badge">${icon('speaker-off', { size: 'xs' })}<span>소리 꺼짐 · 입모양만</span></span>
          ${ring(60)}
        </div>
        <div class="lip-canvas-wrap" aria-label="실시간 3D 얼굴">
          <canvas class="lip-canvas" id="rk-canvas"></canvas>
          <div class="lip-loading-state" id="rk-loading">
            <div class="lip-loading-bar">${progress({ value: 0.65, max: 1, size: 'tank', label: '3D 얼굴 준비 중' })}</div>
          </div>
        </div>
      </section>

      <section class="lip-answer-col" data-stagger aria-label="보기 4개">
        <div style="display:flex;align-items:baseline;justify-content:space-between">
          <h1 class="listen-q" style="text-align:left">입모양만 보고 골라 보세요</h1>
          <span class="v4-big-num num" style="font-size:32px" id="rk-score">0</span>
        </div>
        <div id="rk-opts">${optionGrid(MATCH_ITEMS[0].opts, { numbered: true, label: '랭킹전 보기' })}</div>
      </section>
    </div>
  </div>`;
}

export function mount(root, ctx) {
  let idx = 0;
  let score = 0;
  let sec = 60;
  let headCtl = null;
  let disposed = false;

  ctx.setFocusProgress(1, 60);
  const canvas = root.querySelector('#rk-canvas');
  const loading = root.querySelector('#rk-loading');
  mountHead3D(canvas, {
    camera: 'mouth',
    onReady(ctl) {
      if (disposed) { ctl.dispose(); return; }
      headCtl = ctl;
      if (loading) loading.hidden = true;
      ctl.playText(MATCH_ITEMS[0].word, { speed: 1 });
    },
    onFallback() { if (loading) loading.hidden = true; },
  });

  const paintOpts = () => {
    const item = MATCH_ITEMS[idx % MATCH_ITEMS.length];
    const wrap = root.querySelector('#rk-opts');
    if (!wrap) return;
    wrap.innerHTML = optionGrid(item.opts, { numbered: true, label: '랭킹전 보기' });
    wrap.querySelectorAll('.opt').forEach((tile) => {
      tile.addEventListener('click', () => {
        if (tile.dataset.opt === item.word) {
          score += 1;
          haptic('ok');
        } else {
          haptic('select');
        }
        const sEl = root.querySelector('#rk-score');
        if (sEl) sEl.textContent = String(score);
        idx += 1;
        if (idx >= 5) {
          localStorage.setItem('liplab.rank.last', String(Math.max(score, 15)));
          ctx.go('#/rank/result');
          return;
        }
        paintOpts();
        headCtl?.playText(MATCH_ITEMS[idx % MATCH_ITEMS.length].word, { speed: 1 });
      });
    });
  };
  paintOpts();

  const r = 30;
  const circ = 2 * Math.PI * r;
  const tick = setInterval(() => {
    sec = Math.max(0, sec - 1);
    const sTxt = root.querySelector('#rk-sec');
    const ringEl = root.querySelector('#rk-ring');
    if (sTxt) sTxt.textContent = String(sec);
    if (ringEl) ringEl.setAttribute('stroke-dashoffset', String((circ * (1 - sec / 60)).toFixed(1)));
    ctx.setFocusProgress(60 - sec, 60);
    if (sec === 0) {
      clearInterval(tick);
      localStorage.setItem('liplab.rank.last', String(score));
      ctx.go('#/rank/result');
    }
  }, 1000);

  staggerIn(root);
  return () => {
    disposed = true;
    clearInterval(tick);
    if (headCtl) { try { headCtl.dispose(); } catch { /* ignore */ } }
  };
}
