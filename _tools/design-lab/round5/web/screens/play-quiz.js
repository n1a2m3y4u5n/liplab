// G1 · 60초 입모양 스피드 퀴즈 — 연습용 캐주얼 퀴즈(300낱말·콤보 +3초·0.75배·힌트). 랭킹은 독화 랭킹전(#/rank) 하나로 합침(12-10 FX5)
import { button, progress, visIllust, icon, enhance, esc } from '../components.js';
import { bubbles, waterWave, haptic, staggerIn, reducedMotion } from '../motion.js';
import { mountHead3D } from './practice-3d.js';
import { ensurePracticeCSS } from './practice-extra.js';
import { SPEED_QUIZ_ITEMS } from './play-gm1-data.js';
import {
  ensureGm1CSS, getLipShapeHint, getBest, setBest, renderGameResult,
  bindSaveCardButtons,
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

function renderStart(best) {
  return `<div class="gm1-shell" data-phase="start">
    <section class="gm1-hero-box" data-type="lips" data-stagger aria-label="60초 입모양 스피드 퀴즈 안내">
      <span class="gm1-meta-line" data-tone="lips">${icon('speaker-off', { size: 'xs' })}<span>소리 꺼짐 · 낱말 ${SPEED_QUIZ_ITEMS.length}개</span></span>
      <div class="gm1-start-art" style="width:clamp(150px,19vw,230px);height:clamp(118px,15vw,180px);display:grid;place-items:center">
        ${visIllust('intro-feat-lipread', { decorative: true })}
      </div>
      <h1 class="gm1-title">60초 입모양 스피드 퀴즈</h1>
      <p class="gm1-lead">3D 얼굴의 입모양만 보고 알맞은 낱말을 골라요.</p>
    </section>

    <section class="gm1-card" data-stagger aria-label="연습 시작">
      <div class="gm1-stat-pair">
        <div class="gm1-stat-box">
          <span class="gm1-stat-box__k">내 연습 최고</span>
          <span class="gm1-stat-box__v num" style="font-size:19px">${best}문제</span>
        </div>
        <div class="gm1-stat-box">
          <span class="gm1-stat-box__k">연속 보너스</span>
          <span class="gm1-stat-box__v" style="font-size:19px">3연속 +3초</span>
        </div>
      </div>

      <div class="gm1-actions">
        ${button({ label: '60초 연습 시작', variant: 'primary', icon: 'play-fill', id: 'gq-start', block: true })}
        <div class="gm1-actions-sub">
          ${button({ label: '독화 랭킹전 도전', variant: 'secondary', icon: 'chart', href: '#/rank', block: true })}
          ${button({ label: '놀이로 돌아가기', variant: 'secondary', href: '#/play', block: true })}
        </div>
      </div>
    </section>
  </div>`;
}

function renderPlay(item, { idx, score, combo, best, sec, camView, slowOn, hintOn, isFallback }) {
  return `<div class="gm1-shell is-wide-left" data-phase="play">
    <section class="gm1-card" data-stagger aria-label="3D 입모양 무대">
      <div class="gm1-hud">
        <div class="gm1-hud__left">
          <span class="gm1-meta-line num" id="gq-combo"><strong>콤보 ${combo}</strong></span>
          <span class="gm1-meta-line num" id="gq-best">최고 ${best}문제</span>
          <span class="gm1-bonus-pop num" id="gq-bonus" aria-live="polite">+3초</span>
        </div>
        ${timerRing(sec)}
      </div>

      <div class="gm1-stage-box" aria-label="실시간 3D 얼굴">
        <canvas id="gq-canvas"${isFallback ? ' hidden' : ''}></canvas>
        <div class="lip-loading-state" id="gq-loading"${isFallback ? ' hidden' : ''}>
          <div class="lip-loading-bar">${progress({ value: 0.65, max: 1, size: 'tank', label: '3D 얼굴 준비 중' })}</div>
        </div>
        <div class="gm1-stage-fallback" id="gq-fallback"${isFallback ? '' : ' hidden'}>
          <div style="width:128px;height:96px">${visIllust('intro-feat-lipread', { decorative: true })}</div>
          <div class="gm1-hint-bar" id="gq-fb-cue">${esc(getLipShapeHint(item.w))}</div>
        </div>
      </div>

      <div class="gm1-ctrl-bar" role="group" aria-label="입모양 보기 조작">
        <button type="button" class="gm1-ctrl-btn" id="gq-replay">
          ${icon('replay', { size: 'xs' })}<span>다시 보기</span>
        </button>
        <button type="button" class="gm1-ctrl-btn" id="gq-slow" aria-pressed="${slowOn}">
          ${icon('clock', { size: 'xs' })}<span>0.75배</span>
        </button>
        <button type="button" class="gm1-ctrl-btn" id="gq-zoom" aria-pressed="${camView === 'mouth'}">
          ${icon('lips', { size: 'xs' })}<span>입 크게</span>
        </button>
      </div>
    </section>

    <section class="gm1-card" data-stagger aria-label="보기 4개">
      <div style="display:flex;align-items:center;justify-content:space-between;gap:10px">
        <h1 class="gm1-title" style="font-size:clamp(20px,2vw,26px)">어떤 낱말일까요?</h1>
        <div style="display:flex;align-items:center;gap:10px">
          <button type="button" class="gm1-lb-chip-btn" id="gq-hint" aria-pressed="${hintOn}" style="min-height:44px;padding:0 12px">
            ${icon('info', { size: 'xs' })}<span>힌트</span>
          </button>
          <span class="gm1-result-num num" style="font-size:34px" id="gq-score">${score}</span>
        </div>
      </div>

      <div class="gm1-hint-bar" id="gq-hint-box"${hintOn ? '' : ' hidden'}>
        <span id="gq-hint-txt">${esc(getLipShapeHint(item.w))}</span>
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

export function render(ctx) {
  ensurePracticeCSS();
  ensureGm1CSS();
  return `<div class="page gm1-page"><div id="gq-slot">${renderStart(getBest('quiz', 0))}</div></div>`;
}

export function mount(root, ctx) {
  let phase = 'start';
  let pool = [];
  let idx = 0;
  let score = 0;
  let combo = 0;
  let maxCombo = 0;
  let sec = 60;
  let startedAt = 0;
  let camView = 'front';
  let slowOn = false;
  let hintOn = false;
  let isFallback = ctx.query.get('no3d') === '1';
  let locked = false;
  let pausedForReview = false;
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
    ctx.setFocusProgress(0, 0);
    ctx.setFocusExtra('');
    paintSlot(renderStart(getBest('quiz', 0)));

    root.querySelector('#gq-start')?.addEventListener('click', () => {
      haptic('select');
      startPlay();
    });
  };

  const showResult = () => {
    stopTimers();
    disposeHead();
    phase = 'result';
    ctx.setFocusProgress(0, 0);
    ctx.setFocusExtra('');
    const elapsedSec = Math.min(startSec, Math.max(0.5, (performance.now() - startedAt) / 1000));
    const hard = missedWords.length ? missedWords.slice(0, 3) : seenWords.slice(0, 3);

    const isNewBest = score > 0 && setBest('quiz', score);
    const best = getBest('quiz', 0);
    paintSlot(renderGameResult({
      type: 'lips',
      tag: '60초 입모양 스피드 퀴즈',
      title: score >= 10 ? '입모양을 정말 잘 읽었어요!' : score > 0 ? '끝까지 집중했어요!' : '천천히 감을 잡았어요',
      scoreNum: score,
      scoreUnit: '문제',
      bestNum: best,
      bestUnit: '문제',
      isNewBest,
      extraStatLabel: '가장 길게 맞힌 수',
      extraStatValue: `${maxCombo}연속`,
      hardWords: hard,
      hardKind: '입모양 퀴즈',
      retryId: 'gq-retry',
      retryLabel: '한 판 더 하기',
      secondaryHtml: button({ label: '독화 랭킹전 도전', variant: 'secondary', icon: 'chart', href: '#/rank', block: true }),
      pose: score >= 8 ? 'cheer' : score > 0 ? 'happy' : 'rest',
    }));

    bindSaveCardButtons(root);
    root.querySelector('#gq-retry')?.addEventListener('click', () => {
      haptic('select');
      startPlay();
    });
  };

  const speakCurrent3D = (item) => {
    if (!item) return;
    const rate = slowOn ? 0.75 : (item.s || 1);
    if (headCtl) {
      headCtl.setText(item.w);
      headCtl.play(rate);
    }
    const fbCue = root.querySelector('#gq-fb-cue');
    if (fbCue) fbCue.textContent = getLipShapeHint(item.w);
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

  const advanceQuestion = () => {
    idx += 1;
    renderQuestionOptions();
    speakCurrent3D(pool[idx % pool.length]);
  };

  const renderQuestionOptions = () => {
    const item = pool[idx % pool.length];
    if (!seenWords.includes(item.w)) seenWords.push(item.w);
    locked = false;
    pausedForReview = false;

    const qNum = root.querySelector('#gq-qnum');
    if (qNum) qNum.textContent = `${idx + 1} / ${pool.length}`;
    const optsWrap = root.querySelector('#gq-opts');
    const fb = root.querySelector('#gq-feedback');
    const hintTxt = root.querySelector('#gq-hint-txt');
    if (hintTxt) hintTxt.textContent = getLipShapeHint(item.w);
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
          if (cEl) cEl.innerHTML = `<strong>콤보 ${combo}</strong>`;

          if (combo > 0 && combo % 3 === 0) {
            sec = Math.min(startSec + 15, sec + 3);
            updateTimerUI();
            const pop = root.querySelector('#gq-bonus');
            if (pop) {
              pop.textContent = '+3초 보너스!';
              pop.classList.add('is-show');
              clearTimeout(bonusTimer);
              bonusTimer = window.setTimeout(() => pop.classList.remove('is-show'), 1200);
            }
          }

          if (fb) {
            fb.hidden = false;
            fb.className = 'gm1-soft-retry is-ok';
            fb.innerHTML = `<span>맞았어요! ‘${esc(item.w)}’</span>`;
          }

          nextTimer = window.setTimeout(() => {
            if (phase !== 'play' || disposed) return;
            advanceQuestion();
          }, reducedMotion() ? 220 : 400);
        } else {
          combo = 0;
          pausedForReview = true;
          if (!missedWords.includes(item.w)) missedWords.push(item.w);
          const cEl = root.querySelector('#gq-combo');
          if (cEl) cEl.innerHTML = '<strong>콤보 0</strong>';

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
                <button type="button" class="gm1-soft-retry__btn" id="gq-fb-replay">천천히 다시 보기</button>
                <button type="button" class="gm1-soft-retry__btn" id="gq-fb-next">다음</button>
              </span>
            `;
            fb.querySelector('#gq-fb-replay')?.addEventListener('click', () => {
              clearTimeout(nextTimer);
              headCtl?.setText(item.w);
              headCtl?.play(0.75);
            });
            fb.querySelector('#gq-fb-next')?.addEventListener('click', () => {
              clearTimeout(nextTimer);
              advanceQuestion();
            });
          }

          nextTimer = window.setTimeout(() => {
            if (phase !== 'play' || disposed) return;
            advanceQuestion();
          }, 3600);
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
    startedAt = performance.now();
    pausedForReview = false;
    missedWords.length = 0;
    seenWords.length = 0;

    const first = pool[0];
    paintSlot(renderPlay(first, {
      idx, score, combo, best: getBest('quiz', 0), sec, camView, slowOn, hintOn, isFallback,
    }));
    updateTimerUI();

    const extra = ctx.setFocusExtra(`<button type="button" class="btn btn-tertiary" id="gq-finish-early" style="min-height:44px;padding:0 14px;font-size:15px">결과 보기</button>`);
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
            headCtl?.play(slowOn ? 0.75 : (first.s || 1));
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

    const slowBtn = root.querySelector('#gq-slow');
    slowBtn?.addEventListener('click', () => {
      slowOn = !slowOn;
      slowBtn.setAttribute('aria-pressed', String(slowOn));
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
      if (phase !== 'play' || pausedForReview) return;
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

  // 사용법 팝업 대응: 시작 전 화면에서 사용자가 시작 단추를 눌러야 시작
  showStart();

  return () => {
    disposed = true;
    stopTimers();
    disposeHead();
    document.removeEventListener('keydown', onKey);
    if (cleanSlot) cleanSlot();
  };
}
