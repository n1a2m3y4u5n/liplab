// G1 · 60초 입모양 스피드 퀴즈 — 3D 얼굴 무음 발화 · 300낱말 · 콤보 보너스 시간 · 시작→진행→반응→결과→다시 하기
import { button, progress, visIllust, icon, enhance, esc } from '../components.js';
import { bubbles, waterWave, haptic, staggerIn, reducedMotion } from '../motion.js';
import { mountHead3D } from './practice-3d.js';
import { ensurePracticeCSS } from './practice-extra.js';
import { SPEED_QUIZ_ITEMS } from './play-gm1-data.js';
import {
  ensureGm1CSS, getBest, setBest, renderGameResult, bindSaveCardButtons,
} from './play-gm1-shared.js';

function shufflePool(items) {
  const arr = items.slice();
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function timerRing(sec, maxSec = 60) {
  const r = 28;
  const c = 2 * Math.PI * r;
  const pct = Math.max(0, Math.min(1, sec / maxSec));
  const off = c * (1 - pct);
  return `<div class="v4-timer-ring" style="width:66px;height:66px" aria-label="남은 시간 ${sec}초">
    <svg viewBox="0 0 70 70">
      <circle cx="35" cy="35" r="${r}" fill="none" stroke="#E6ECF5" stroke-width="6.5"/>
      <circle id="gq-ring" cx="35" cy="35" r="${r}" fill="none" stroke="var(--c-type-lips)" stroke-width="6.5" stroke-linecap="round" stroke-dasharray="${c.toFixed(1)}" stroke-dashoffset="${off.toFixed(1)}"/>
    </svg>
    <span class="v4-timer-ring__txt num" style="font-size:20px" id="gq-sec">${sec}</span>
  </div>`;
}

function lipCueHint(word) {
  const len = [...String(word || '')].length;
  return `${len}글자 낱말`;
}

function renderStart(best) {
  return `<div class="gm1-shell" data-phase="start">
    <section class="gm1-hero-box" data-type="lips" data-stagger aria-label="60초 입모양 스피드 퀴즈 안내">
      <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;justify-content:center">
        <span class="gm1-tag" data-tone="lips">소리 꺼짐 · 입모양만</span>
        <span class="gm1-tag num">낱말 ${SPEED_QUIZ_ITEMS.length}개</span>
      </div>
      <div style="width:clamp(140px,18vw,210px);height:clamp(112px,14vw,166px);display:grid;place-items:center">
        ${visIllust('intro-feat-lipread', { decorative: true })}
      </div>
      <h1 class="gm1-title">60초 입모양 스피드 퀴즈</h1>
      <p class="gm1-lead">3D 얼굴의 입모양만 보고 알맞은 낱말을 골라요.</p>
    </section>

    <section class="gm1-card" data-stagger aria-label="시작 준비">
      <div class="gm1-stat-pair">
        <div class="gm1-stat-box">
          <span class="gm1-stat-box__k">내 최고 기록</span>
          <span class="gm1-stat-box__v num">${best}문제</span>
        </div>
        <div class="gm1-stat-box">
          <span class="gm1-stat-box__k">콤보 보너스</span>
          <span class="gm1-stat-box__v">3연속 +3초</span>
        </div>
      </div>

      <div class="gm1-actions" style="margin-top:4px">
        ${button({ label: '60초 퀴즈 시작', variant: 'primary', icon: 'play-fill', id: 'gq-start', block: true })}
        ${button({ label: '놀이로 돌아가기', variant: 'secondary', href: '#/play', block: true })}
      </div>
    </section>
  </div>`;
}

function renderPlay(item, { score, combo, best, sec, camView, hintOn, isFallback }) {
  return `<div class="gm1-shell is-wide-left" data-phase="play">
    <section class="gm1-card" data-stagger aria-label="3D 입모양 무대">
      <div class="gm1-hud">
        <div class="gm1-hud__left">
          <span class="v4-combo-pill num" id="gq-combo">콤보 ${combo}</span>
          <span class="gm1-tag num" id="gq-best">최고 ${best}문제</span>
          <span class="gm1-bonus-pop num" id="gq-bonus" aria-live="polite">+3초</span>
        </div>
        ${timerRing(sec)}
      </div>

      <div class="gm1-stage-box" aria-label="실시간 3D 입모양">
        <canvas id="gq-canvas"${isFallback ? ' hidden' : ''}></canvas>
        <div class="lip-loading-state" id="gq-loading"${isFallback ? ' hidden' : ''}>
          <div class="lip-loading-bar">${progress({ value: 0.65, max: 1, size: 'tank', label: '3D 얼굴 준비 중' })}</div>
        </div>
        <div class="gm1-stage-fallback" id="gq-fallback"${isFallback ? '' : ' hidden'}>
          <div style="width:128px;height:96px">${visIllust('intro-feat-lipread', { decorative: true })}</div>
          <div class="gm1-mouth-cue" id="gq-fb-cue">${esc(lipCueHint(item.w))} · 입모양 보기</div>
        </div>
      </div>

      <div class="gm1-ctrl-bar" role="group" aria-label="입모양 보기 조작">
        <button type="button" class="gm1-ctrl-btn" id="gq-replay">
          ${icon('replay', { size: 'xs' })}<span>다시 보기</span>
        </button>
        <button type="button" class="gm1-ctrl-btn" id="gq-zoom" aria-pressed="${camView === 'mouth'}">
          ${icon('eye', { size: 'xs' })}<span>입 크게</span>
        </button>
        <button type="button" class="gm1-ctrl-btn" id="gq-hint" aria-pressed="${hintOn}">
          ${icon('text-aa', { size: 'xs' })}<span>자막 힌트</span>
        </button>
      </div>
    </section>

    <section class="gm1-card" data-stagger aria-label="보기 4개">
      <div style="display:flex;align-items:baseline;justify-content:space-between;gap:10px">
        <h1 class="gm1-title" style="font-size:clamp(20px,2vw,26px)">어떤 낱말일까요?</h1>
        <span class="gm1-result-num num" style="font-size:34px" id="gq-score">${score}</span>
      </div>

      <div class="gm1-tag" id="gq-hint-box" data-tone="brand"${hintOn ? '' : ' hidden'}>
        ${icon('info', { size: 'xs' })}<span id="gq-hint-txt">${esc(lipCueHint(item.w))}</span>
      </div>

      <div class="gm1-opts" id="gq-opts" role="group" aria-label="낱말 보기 4개">
        ${item.o.map((opt, i) => `
          <button type="button" class="gm1-opt" data-opt="${esc(opt)}" data-idx="${i}" data-ripple>
            <span>${esc(opt)}</span>
          </button>
        `).join('')}
      </div>

      <div class="gm1-soft-retry" id="gq-feedback" role="status" aria-live="polite" hidden></div>
    </section>
  </div>`;
}

export function render() {
  ensurePracticeCSS();
  ensureGm1CSS();
  const best = getBest('quiz', 14);
  return `<div class="page gm1-page"><div id="gq-slot">${renderStart(best)}</div></div>`;
}

export function mount(root, ctx) {
  const bestInit = getBest('quiz', 14);
  let phase = 'start';
  let pool = [];
  let idx = 0;
  let score = 0;
  let combo = 0;
  let maxCombo = 0;
  let sec = 60;
  let camView = 'mouth';
  let hintOn = false;
  let isFallback = ctx.query.get('no3d') === '1';
  let locked = false;
  let headCtl = null;
  let tickTimer = 0;
  let nextTimer = 0;
  let bonusTimer = 0;
  let cleanSlot = null;
  let disposed = false;
  const missedWords = [];
  const seenWords = [];

  const demoSec = Number(ctx.query.get('sec'));
  const startSec = Number.isFinite(demoSec) && demoSec >= 5 && demoSec <= 60 ? demoSec : 60;

  ctx.setFocusProgress(0, 60);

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
    clearTimeout(bonusTimer);
    bonusTimer = 0;
  };

  const paintSlot = (html) => {
    const slot = root.querySelector('#gq-slot');
    if (!slot) return;
    if (cleanSlot) { cleanSlot(); cleanSlot = null; }
    slot.innerHTML = html;
    cleanSlot = enhance(slot);
    staggerIn(slot);
  };

  const showStart = () => {
    stopTimers();
    disposeHead();
    phase = 'start';
    ctx.setFocusProgress(0, 60);
    ctx.setFocusExtra('');
    paintSlot(renderStart(getBest('quiz', bestInit)));
    root.querySelector('#gq-start')?.addEventListener('click', () => {
      haptic('select');
      startPlay();
    });
  };

  const showResult = () => {
    stopTimers();
    disposeHead();
    phase = 'result';
    ctx.setFocusProgress(60, 60);
    ctx.setFocusExtra('');
    const isNewBest = setBest('quiz', score);
    const best = getBest('quiz', bestInit);
    const hard = missedWords.length
      ? missedWords.slice(0, 3)
      : seenWords.slice(0, 3);

    paintSlot(renderGameResult({
      type: 'lips',
      tag: '60초 입모양 스피드 퀴즈',
      title: score >= 10 ? '입모양을 정말 잘 읽었어요!' : '끝까지 집중했어요!',
      scoreNum: score,
      scoreUnit: '문제',
      bestNum: best,
      bestUnit: '문제',
      isNewBest,
      extraStatLabel: '최대 연속 콤보',
      extraStatValue: `${maxCombo}연속`,
      hardWords: hard,
      hardKind: '입모양 퀴즈',
      retryId: 'gq-retry',
      retryLabel: '한 판 더 하기',
      pose: score >= 8 ? 'cheer' : 'happy',
    }));
    bindSaveCardButtons(root);
    root.querySelector('#gq-retry')?.addEventListener('click', () => {
      haptic('select');
      startPlay();
    });
  };

  const speakCurrent3D = (item) => {
    if (!item) return;
    if (headCtl) {
      headCtl.setText(item.w);
      headCtl.play(item.s || 1);
    }
    const fbCue = root.querySelector('#gq-fb-cue');
    if (fbCue) fbCue.textContent = `${lipCueHint(item.w)} · 입모양 재생 중`;
  };

  const updateTimerUI = () => {
    const r = 28;
    const circ = 2 * Math.PI * r;
    const sTxt = root.querySelector('#gq-sec');
    const ring = root.querySelector('#gq-ring');
    if (sTxt) sTxt.textContent = String(sec);
    if (ring) {
      const pct = Math.max(0, Math.min(1, sec / startSec));
      ring.setAttribute('stroke-dashoffset', String((circ * (1 - pct)).toFixed(1)));
    }
    ctx.setFocusProgress(Math.min(startSec, startSec - Math.min(startSec, sec)), startSec);
  };

  const renderQuestionOptions = () => {
    const item = pool[idx % pool.length];
    if (!seenWords.includes(item.w)) seenWords.push(item.w);
    locked = false;

    const optsWrap = root.querySelector('#gq-opts');
    const fb = root.querySelector('#gq-feedback');
    const hintTxt = root.querySelector('#gq-hint-txt');
    if (hintTxt) hintTxt.textContent = lipCueHint(item.w);
    if (fb) { fb.hidden = true; fb.innerHTML = ''; }
    if (!optsWrap) return;

    optsWrap.innerHTML = item.o.map((opt, i) => `
      <button type="button" class="gm1-opt" data-opt="${esc(opt)}" data-idx="${i}" data-ripple>
        <span>${esc(opt)}</span>
      </button>
    `).join('');

    const tiles = [...optsWrap.querySelectorAll('.gm1-opt')];
    tiles.forEach((tile) => {
      tile.addEventListener('click', () => {
        if (locked || phase !== 'play') return;
        const picked = tile.dataset.opt;
        const ok = picked === item.w;
        locked = true;

        if (ok) {
          score += 1;
          combo += 1;
          if (combo > maxCombo) maxCombo = combo;
          tile.classList.add('is-ok');
          bubbles(tile, { count: 10 });
          haptic('ok');

          const sEl = root.querySelector('#gq-score');
          const cEl = root.querySelector('#gq-combo');
          if (sEl) sEl.textContent = String(score);
          if (cEl) cEl.textContent = `콤보 ${combo}`;

          // 3연속마다 +3초 보너스
          if (combo > 0 && combo % 3 === 0) {
            sec = Math.min(startSec + 15, sec + 3);
            updateTimerUI();
            const pop = root.querySelector('#gq-bonus');
            if (pop) {
              pop.textContent = '+3초 보너스!';
              pop.classList.add('is-show');
              clearTimeout(bonusTimer);
              bonusTimer = window.setTimeout(() => pop.classList.remove('is-show'), 1100);
            }
          }

          if (fb) {
            fb.hidden = false;
            fb.className = 'gm1-soft-retry is-ok';
            fb.innerHTML = `<span>맞았어요! ‘${esc(item.w)}’</span>`;
          }

          nextTimer = window.setTimeout(() => {
            if (phase !== 'play' || disposed) return;
            idx += 1;
            renderQuestionOptions();
            speakCurrent3D(pool[idx % pool.length]);
          }, reducedMotion() ? 220 : 420);
        } else {
          // 틀린 반응: 빨간 X 금지 — 다시 볼 수 있게 안내하고 어려웠던 말에 기록
          combo = 0;
          if (!missedWords.includes(item.w)) missedWords.push(item.w);
          const cEl = root.querySelector('#gq-combo');
          if (cEl) cEl.textContent = '콤보 0';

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
              <span>입모양을 다시 볼까요? 정답은 ‘${esc(item.w)}’예요.</span>
              <span style="display:inline-flex;gap:6px;flex-shrink:0">
                <button type="button" class="gm1-soft-retry__btn" id="gq-fb-replay">다시 보기</button>
                <button type="button" class="gm1-soft-retry__btn" id="gq-fb-next">다음</button>
              </span>
            `;
            fb.querySelector('#gq-fb-replay')?.addEventListener('click', () => {
              clearTimeout(nextTimer);
              speakCurrent3D(item);
            });
            fb.querySelector('#gq-fb-next')?.addEventListener('click', () => {
              clearTimeout(nextTimer);
              idx += 1;
              renderQuestionOptions();
              speakCurrent3D(pool[idx % pool.length]);
            });
          }

          nextTimer = window.setTimeout(() => {
            if (phase !== 'play' || disposed) return;
            idx += 1;
            renderQuestionOptions();
            speakCurrent3D(pool[idx % pool.length]);
          }, 2200);
        }
      });
    });
  };

  const startPlay = () => {
    stopTimers();
    disposeHead();
    phase = 'play';
    pool = shufflePool(SPEED_QUIZ_ITEMS);
    idx = 0;
    score = 0;
    combo = 0;
    maxCombo = 0;
    sec = startSec;
    missedWords.length = 0;
    seenWords.length = 0;

    const first = pool[0];
    paintSlot(renderPlay(first, {
      score, combo, best: getBest('quiz', bestInit), sec, camView, hintOn, isFallback,
    }));
    updateTimerUI();

    const extra = ctx.setFocusExtra(`<button type="button" class="btn btn-tertiary" id="gq-finish-early" style="min-height:40px;padding:0 12px">결과 보기</button>`);
    extra?.querySelector('#gq-finish-early')?.addEventListener('click', showResult);

    const canvas = root.querySelector('#gq-canvas');
    const loading = root.querySelector('#gq-loading');
    const fallbackEl = root.querySelector('#gq-fallback');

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
            if (fallbackEl) fallbackEl.hidden = false;
          }
        },
      });
    }

    root.querySelector('#gq-replay')?.addEventListener('click', () => {
      haptic('select');
      speakCurrent3D(pool[idx % pool.length]);
    });

    const zoomBtn = root.querySelector('#gq-zoom');
    zoomBtn?.addEventListener('click', () => {
      camView = camView === 'mouth' ? 'front' : 'mouth';
      zoomBtn.setAttribute('aria-pressed', String(camView === 'mouth'));
      headCtl?.setCamera(camView);
      haptic('select');
    });

    const hintBtn = root.querySelector('#gq-hint');
    hintBtn?.addEventListener('click', () => {
      hintOn = !hintOn;
      hintBtn.setAttribute('aria-pressed', String(hintOn));
      const box = root.querySelector('#gq-hint-box');
      if (box) box.hidden = !hintOn;
      haptic('select');
    });

    renderQuestionOptions();

    tickTimer = window.setInterval(() => {
      if (phase !== 'play') return;
      sec = Math.max(0, sec - 1);
      updateTimerUI();
      if (sec === 0) showResult();
    }, 1000);
  };

  const onKey = (e) => {
    if (phase !== 'play') return;
    if (e.code === 'Space') {
      e.preventDefault();
      speakCurrent3D(pool[idx % pool.length]);
    } else if (e.key >= '1' && e.key <= '4') {
      const btn = root.querySelectorAll('#gq-opts .gm1-opt')[Number(e.key) - 1];
      btn?.click();
    }
  };
  document.addEventListener('keydown', onKey);

  if (ctx.query.get('auto') === 'play') startPlay();
  else showStart();

  return () => {
    disposed = true;
    stopTimers();
    disposeHead();
    document.removeEventListener('keydown', onKey);
    if (cleanSlot) cleanSlot();
  };
}
