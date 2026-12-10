// RK2 · 독화 랭킹전 경기 — 소리 꺼짐 · 60초 공정 같은 세트(40문항) · 3D 정면 기본 + 입 크게(lips 아이콘)
import { button, progress, visIllust, icon, enhance, esc } from '../components.js';
import { bubbles, waterWave, haptic, staggerIn, reducedMotion } from '../motion.js';
import { RANK_SEASON } from '../data.js';
import { mountHead3D } from './practice-3d.js';
import { ensurePracticeCSS } from './practice-extra.js';
import { RANK_WEEK_TITLE, RANK_SET_ITEMS } from './play-gm1-data.js';
import {
  ensureGm1CSS, getRankJoined, getRankBestScore, setRankLastScore, setRankHardWords,
} from './play-gm1-shared.js';

function ring(sec, maxSec = 60) {
  const r = 28;
  const c = 2 * Math.PI * r;
  const off = c * (1 - Math.max(0, Math.min(1, sec / maxSec)));
  return `<div class="v4-timer-ring" style="width:66px;height:66px" aria-label="남은 시간 ${sec}초">
    <svg viewBox="0 0 70 70">
      <circle cx="35" cy="35" r="${r}" fill="none" stroke="#E6ECF5" stroke-width="6.5"/>
      <circle id="rk-ring" cx="35" cy="35" r="${r}" fill="none" stroke="var(--c-brand)" stroke-width="6.5" stroke-linecap="round" stroke-dasharray="${c.toFixed(1)}" stroke-dashoffset="${off.toFixed(1)}"/>
    </svg>
    <span class="v4-timer-ring__txt num" style="font-size:20px" id="rk-sec">${sec}</span>
  </div>`;
}

function renderStart() {
  const best = getRankBestScore();
  const joined = getRankJoined();
  return `<div class="gm1-shell" data-phase="start">
    <section class="gm1-hero-box" data-type="listen" data-stagger aria-label="독화 랭킹전 경기 안내">
      <span class="gm1-status-note">${icon('speaker-off', { size: 'xs' })}<span>소리 꺼짐 · ${esc(RANK_SEASON.league)} 공정 경기</span></span>
      <div class="gm1-start-art" style="width:clamp(150px,19vw,230px);height:clamp(118px,15vw,180px);display:grid;place-items:center">
        ${visIllust('intro-feat-lipread', { decorative: true })}
      </div>
      <h1 class="gm1-title">${esc(RANK_WEEK_TITLE)}</h1>
      <p class="gm1-lead">모두 같은 순서의 낱말 세트로 60초 동안 입모양만 보고 풀어요.</p>
    </section>

    <section class="gm1-card" data-stagger aria-label="경기 규칙과 시작">
      <div style="display:flex;flex-direction:column;gap:14px">
        <div class="gm1-stat-pair">
          <div class="gm1-stat-box">
            <span class="gm1-stat-box__k">이번 주 최고</span>
            <span class="gm1-stat-box__v num">${best}문제</span>
          </div>
          <div class="gm1-stat-box">
            <span class="gm1-stat-box__k">랭킹 참여</span>
            <span class="gm1-stat-box__v">${joined ? '참여 중' : '내 기록만'}</span>
          </div>
        </div>
        <p class="gm1-lead">공정 경기를 위해 소리와 자막 힌트 없이 40문항 같은 세트로 진행해요.</p>
      </div>

      <div class="gm1-actions">
        ${button({ label: '60초 공정 경기 시작', variant: 'primary', icon: 'play-fill', id: 'rk-go-play', block: true })}
        ${button({ label: '리더보드 보기', variant: 'secondary', href: '#/rank/board?game=lipread', block: true })}
      </div>
    </section>
  </div>`;
}

function renderPlay(item, { idx, score, sec, camView, isFallback }) {
  return `<div class="gm1-shell is-wide-left" data-phase="play">
    <section class="gm1-card" data-stagger aria-label="소리 꺼짐 3D 얼굴 무대">
      <div class="gm1-hud" style="background:var(--c-brand-tint);padding:10px 14px;border-radius:16px">
        <div class="gm1-hud__left">
          <span class="gm1-status-note" style="color:var(--c-brand-ink)">${icon('speaker-off', { size: 'xs' })}<span>${esc(RANK_SEASON.league)} 공정 경기</span></span>
          <span class="gm1-meta-line num" data-tone="brand" id="rk-qnum">${idx + 1} / ${RANK_SET_ITEMS.length}</span>
        </div>
        ${ring(sec)}
      </div>

      <div class="gm1-stage-box" aria-label="실시간 3D 얼굴">
        <canvas id="rk-canvas"${isFallback ? ' hidden' : ''}></canvas>
        <div class="lip-loading-state" id="rk-loading"${isFallback ? ' hidden' : ''}>
          <div class="lip-loading-bar">${progress({ value: 0.65, max: 1, size: 'tank', label: '3D 얼굴 준비 중' })}</div>
        </div>
        <div class="gm1-stage-fallback" id="rk-fallback"${isFallback ? '' : ' hidden'}>
          <div style="width:128px;height:96px">${visIllust('intro-feat-lipread', { decorative: true })}</div>
          <div class="gm1-hint-bar" id="rk-fb-cue">같은 세트 ${idx + 1}번 문제 · 입모양 보기</div>
        </div>
      </div>

      <div class="gm1-ctrl-bar" role="group" aria-label="입모양 보기 조작">
        <button type="button" class="gm1-ctrl-btn" id="rk-replay">
          ${icon('replay', { size: 'xs' })}<span>다시 보기</span>
        </button>
        <button type="button" class="gm1-ctrl-btn" id="rk-zoom" aria-pressed="${camView === 'mouth'}">
          ${icon('lips', { size: 'xs' })}<span>입 크게</span>
        </button>
      </div>
    </section>

    <section class="gm1-card" data-stagger aria-label="보기 4개">
      <div style="display:flex;align-items:baseline;justify-content:space-between;gap:10px">
        <h1 class="gm1-title" style="font-size:clamp(20px,2vw,26px)">입모양만 보고 골라 보세요</h1>
        <span class="gm1-result-num num" style="font-size:34px" id="rk-score">${score}</span>
      </div>

      <div class="gm1-opts" id="rk-opts" role="group" aria-label="랭킹전 보기 4개">
        ${item.o.map((opt) => `
          <button type="button" class="gm1-opt" data-opt="${esc(opt)}" data-ripple>
            <span>${esc(opt)}</span>
          </button>
        `).join('')}
      </div>

      <div class="gm1-soft-retry" id="rk-feedback" role="status" aria-live="polite" hidden></div>
    </section>
  </div>`;
}

export function render() {
  ensurePracticeCSS();
  ensureGm1CSS();
  return `<div class="page gm1-page"><div id="rk-slot">${renderStart()}</div></div>`;
}

export function mount(root, ctx) {
  let phase = 'start';
  let idx = 0;
  let score = 0;
  let sec = 60;
  let camView = 'front';
  let isFallback = ctx.query.get('no3d') === '1';
  let locked = false;
  let pausedForReview = false;
  let headCtl = null;
  let tickTimer = 0;
  let nextTimer = 0;
  let cleanSlot = null;
  let disposed = false;
  const missedWords = [];
  const seenWords = [];

  const demoSec = Number(ctx.query.get('sec'));
  const startSec = Number.isFinite(demoSec) && demoSec >= 5 && demoSec <= 60 ? demoSec : 60;

  ctx.setFocusProgress(0, 0);

  const disposeHead = () => {
    if (headCtl) {
      try { headCtl.dispose(); } catch { /* ignore */ }
      headCtl = null;
    }
  };

  const stopTimers = () => {
    clearInterval(tickTimer);
    tickTimer = 0;
    clearTimeout(nextTimer);
    nextTimer = 0;
  };

  const paintSlot = (html) => {
    const slot = root.querySelector('#rk-slot');
    if (!slot) return;
    if (cleanSlot) { cleanSlot(); cleanSlot = null; }
    slot.innerHTML = html;
    cleanSlot = enhance(slot);
    staggerIn(slot);
  };

  const finishMatch = () => {
    stopTimers();
    disposeHead();
    setRankLastScore(score);
    const hard = missedWords.length ? missedWords.slice(0, 3) : seenWords.slice(0, 3);
    setRankHardWords(hard);
    ctx.go('#/rank/result');
  };

  const playWord3D = (item) => {
    if (!item) return;
    if (headCtl) {
      headCtl.setText(item.w);
      headCtl.play(item.s || 1);
    }
    const cue = root.querySelector('#rk-fb-cue');
    if (cue) cue.textContent = `같은 세트 ${idx + 1}번 문제 · 입모양 재생 중`;
  };

  const updateTimerUI = () => {
    const r = 28;
    const circ = 2 * Math.PI * r;
    const sTxt = root.querySelector('#rk-sec');
    const ringEl = root.querySelector('#rk-ring');
    if (sTxt) sTxt.textContent = String(sec);
    if (ringEl) {
      const pct = Math.max(0, Math.min(1, sec / startSec));
      ringEl.setAttribute('stroke-dashoffset', String((circ * (1 - pct)).toFixed(1)));
    }
    ctx.setFocusProgress(startSec - sec, startSec);
  };

  const bindQuestion = () => {
    if (idx >= RANK_SET_ITEMS.length) {
      finishMatch();
      return;
    }
    const item = RANK_SET_ITEMS[idx];
    if (!seenWords.includes(item.w)) seenWords.push(item.w);
    locked = false;
    pausedForReview = false;

    const qNum = root.querySelector('#rk-qnum');
    if (qNum) qNum.textContent = `${idx + 1} / ${RANK_SET_ITEMS.length}`;
    const fb = root.querySelector('#rk-feedback');
    if (fb) { fb.hidden = true; fb.innerHTML = ''; }

    const optsWrap = root.querySelector('#rk-opts');
    if (!optsWrap) return;
    const isLong = item.w.length >= 7 || item.k === '짧은 문장';
    optsWrap.innerHTML = item.o.map((opt) => `
      <button type="button" class="gm1-opt${isLong ? ' is-long' : ''}" data-opt="${esc(opt)}" data-ripple>
        <span>${esc(opt)}</span>
      </button>
    `).join('');

    const tiles = [...optsWrap.querySelectorAll('.gm1-opt')];
    tiles.forEach((tile) => {
      tile.addEventListener('click', () => {
        if (locked || phase !== 'play') return;
        const ok = tile.dataset.opt === item.w;
        locked = true;

        if (ok) {
          score += 1;
          tile.classList.add('is-ok');
          bubbles(tile, { count: 9 });
          haptic('ok');
          const sEl = root.querySelector('#rk-score');
          if (sEl) sEl.textContent = String(score);
          nextTimer = window.setTimeout(() => {
            if (phase !== 'play' || disposed) return;
            idx += 1;
            bindQuestion();
            if (idx < RANK_SET_ITEMS.length) playWord3D(RANK_SET_ITEMS[idx]);
          }, reducedMotion() ? 200 : 380);
        } else {
          pausedForReview = true;
          if (!missedWords.includes(item.w)) missedWords.push(item.w);
          tile.classList.add('is-soft-miss');
          waterWave(tile);
          tiles.forEach((t) => {
            if (t.dataset.opt === item.w) t.classList.add('is-hint-ans');
          });
          haptic('select');

          if (fb) {
            fb.hidden = false;
            fb.className = 'gm1-soft-retry';
            fb.innerHTML = `
              <span>정답은 ‘${esc(item.w)}’예요.</span>
              <span style="display:inline-flex;gap:8px;flex-shrink:0">
                <button type="button" class="gm1-soft-retry__btn" id="rk-fb-replay">다시 보기</button>
                <button type="button" class="gm1-soft-retry__btn" id="rk-fb-next">다음</button>
              </span>
            `;
            fb.querySelector('#rk-fb-replay')?.addEventListener('click', () => {
              clearTimeout(nextTimer);
              playWord3D(item);
            });
            fb.querySelector('#rk-fb-next')?.addEventListener('click', () => {
              clearTimeout(nextTimer);
              idx += 1;
              bindQuestion();
              if (idx < RANK_SET_ITEMS.length) playWord3D(RANK_SET_ITEMS[idx]);
            });
          }

          nextTimer = window.setTimeout(() => {
            if (phase !== 'play' || disposed) return;
            idx += 1;
            bindQuestion();
            if (idx < RANK_SET_ITEMS.length) playWord3D(RANK_SET_ITEMS[idx]);
          }, 3600);
        }
      });
    });
  };

  const startPlay = () => {
    stopTimers();
    disposeHead();
    phase = 'play';
    idx = 0;
    score = 0;
    sec = startSec;
    pausedForReview = false;
    missedWords.length = 0;
    seenWords.length = 0;

    const first = RANK_SET_ITEMS[0];
    paintSlot(renderPlay(first, { idx, score, sec, camView, isFallback }));
    updateTimerUI();

    const extra = ctx.setFocusExtra(`<button type="button" class="btn btn-tertiary" id="rk-finish-early" style="min-height:44px;padding:0 14px;font-size:15px">결과 보기</button>`);
    extra?.querySelector('#rk-finish-early')?.addEventListener('click', finishMatch);

    const canvas = root.querySelector('#rk-canvas');
    const loading = root.querySelector('#rk-loading');
    const fbEl = root.querySelector('#rk-fallback');

    if (!isFallback && canvas) {
      headCtl = mountHead3D(canvas, {
        text: first.w,
        camera: camView,
        onState(st) {
          if (disposed || phase !== 'play') return;
          if (st === 'ready') {
            if (loading) loading.hidden = true;
            headCtl?.play(first.s || 1);
          } else if (st === 'fail') {
            isFallback = true;
            if (loading) loading.hidden = true;
            if (canvas) canvas.hidden = true;
            if (fbEl) fbEl.hidden = false;
          }
        },
      });
    }

    root.querySelector('#rk-replay')?.addEventListener('click', () => {
      haptic('select');
      playWord3D(RANK_SET_ITEMS[idx]);
    });

    const zoomBtn = root.querySelector('#rk-zoom');
    zoomBtn?.addEventListener('click', () => {
      camView = camView === 'mouth' ? 'front' : 'mouth';
      zoomBtn.setAttribute('aria-pressed', String(camView === 'mouth'));
      headCtl?.setCamera(camView);
      haptic('select');
    });

    bindQuestion();

    tickTimer = window.setInterval(() => {
      if (phase !== 'play' || pausedForReview) return;
      sec = Math.max(0, sec - 1);
      updateTimerUI();
      if (sec === 0) finishMatch();
    }, 1000);
  };

  const showStart = () => {
    stopTimers();
    disposeHead();
    phase = 'start';
    ctx.setFocusProgress(0, 0);
    ctx.setFocusExtra('');
    paintSlot(renderStart());
    root.querySelector('#rk-go-play')?.addEventListener('click', () => {
      haptic('select');
      startPlay();
    });
  };

  // 사용법 팝업 대응: 랭킹 경기는 자동 시작 금지, 시작 전 화면에서 사용자가 시작 단추를 눌러 시작
  showStart();

  return () => {
    disposed = true;
    stopTimers();
    disposeHead();
    if (cleanSlot) cleanSlot();
  };
}
