/* ==========================================================================
   립랩 BC2 「소리가 색이 된다」 바닐라 JS + Web Animations API 모션 엔진 (검수 반영판)
   - 한 파형 최대 2톤(활성 소리 색 1색 + 중립 1색), Speechify 방식 지금 나오는 구간만 색
   - 외부 라이브러리 없음, prefers-reduced-motion 완전 준수
   ========================================================================== */
(function () {
  'use strict';

  const EASE_OUT = 'cubic-bezier(0.22, 1, 0.36, 1)';
  const EASE_SPRING = 'cubic-bezier(0.22, 1.28, 0.36, 1)';
  const prefersReduced = () =>
    window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* 1. 주 단추 0.96배 스프링 누름 (Web Animations API) */
  function bindSpringButtons() {
    document.querySelectorAll('.btn-primary, .btn-pc-primary, .play-circle').forEach((btn) => {
      if (btn.disabled) return;
      btn.addEventListener('click', () => {
        if (prefersReduced() || btn.disabled) return;
        btn.animate(
          [
            { transform: 'scale(1)' },
            { transform: 'scale(0.96)', offset: 0.35 },
            { transform: 'scale(1.015)', offset: 0.78 },
            { transform: 'scale(1)' },
          ],
          { duration: 240, easing: EASE_OUT }
        );
      });
    });
  }

  /* 2. 카드·덩어리 순차 등장 (45ms 간격, 240ms) */
  function runStaggerEntrance() {
    const items = document.querySelectorAll('[data-stagger]');
    if (!items.length || prefersReduced()) return;
    items.forEach((el, idx) => {
      el.animate(
        [
          { opacity: 0, transform: 'translateY(10px)' },
          { opacity: 1, transform: 'translateY(0)' },
        ],
        {
          duration: 240,
          delay: idx * 45,
          easing: EASE_OUT,
          fill: 'backwards',
        }
      );
    });
  }

  /* 3. 파형 왼쪽→오른쪽 그려지기 (680ms) */
  function runWaveDraw() {
    const svgs = document.querySelectorAll('[data-wave-draw]');
    if (!svgs.length || prefersReduced()) return;
    svgs.forEach((svg, i) => {
      svg.animate(
        [
          { clipPath: 'inset(0 100% 0 0)', opacity: 0.35 },
          { clipPath: 'inset(0 0 0 0)', opacity: 1 },
        ],
        {
          duration: 680,
          delay: 90 + i * 100,
          easing: EASE_OUT,
          fill: 'both',
        }
      );
    });
  }

  /* 4. 숫자 세기 (560ms 이내) */
  function runCountUps() {
    const nodes = document.querySelectorAll('[data-count-to]');
    if (!nodes.length) return;
    nodes.forEach((el) => {
      const target = Number(el.getAttribute('data-count-to'));
      const suffix = el.getAttribute('data-count-suffix') || '';
      const prefix = el.getAttribute('data-count-prefix') || '';
      if (prefersReduced() || !Number.isFinite(target)) {
        el.textContent = prefix + target + suffix;
        return;
      }
      const duration = 560;
      const start = performance.now();
      function step(now) {
        const t = Math.min(1, (now - start) / duration);
        const eased = 1 - Math.pow(1 - t, 3);
        el.textContent = prefix + Math.round(target * eased) + suffix;
        if (t < 1) requestAnimationFrame(step);
      }
      requestAnimationFrame(step);
    });
  }

  /* 5. 이번 주 기록 원 차례로 채우기 */
  function runWeekFill() {
    const marks = document.querySelectorAll('.day-mark.done');
    if (!marks.length || prefersReduced()) return;
    marks.forEach((m, idx) => {
      m.animate(
        [
          { transform: 'scale(0.65)', opacity: 0.25 },
          { transform: 'scale(1.1)', opacity: 1, offset: 0.68 },
          { transform: 'scale(1)', opacity: 1 },
        ],
        {
          duration: 260,
          delay: 220 + idx * 100,
          easing: EASE_OUT,
          fill: 'backwards',
        }
      );
    });
  }

  /* 6. 오늘(모바일·PC) 단일 강조 파형 재생 표시 (최대 2톤: 강조 1색 + 중립 1색) */
  function setupTodayWavePlayback() {
    const pairs = document.querySelectorAll('[data-playable-wave]');
    if (!pairs.length) return;

    pairs.forEach((pair) => {
      const syl = pair.querySelector('.syllable-big, .syllable-pc');
      const cursorLine = pair.querySelector('[data-cursor-line]');
      const cursorDot = pair.querySelector('[data-cursor-dot]');
      const activeRect = pair.querySelector('[data-clip-active]');
      const restRect = pair.querySelector('[data-clip-rest]');
      if (!cursorLine || !activeRect || !restRect) return;

      const restX = Number(pair.getAttribute('data-rest-x'));
      const maxX = Number(pair.getAttribute('data-max-x'));
      const accentText = pair.getAttribute('data-accent-text') || '#0069A8';
      let rafId = null;

      function setPos(x, playing) {
        const clamped = Math.max(4, Math.min(maxX, x));
        activeRect.setAttribute('width', String(clamped));
        restRect.setAttribute('x', String(clamped));
        restRect.setAttribute('width', String(Math.max(0, maxX - clamped)));
        cursorLine.setAttribute('x1', String(clamped));
        cursorLine.setAttribute('x2', String(clamped));
        if (cursorDot) cursorDot.setAttribute('cx', String(clamped));
        if (syl) {
          syl.style.color = playing ? accentText : '';
          syl.style.transform = playing ? 'scale(1.06)' : '';
        }
      }

      function playSweep(toX, durationMs) {
        if (rafId) cancelAnimationFrame(rafId);
        if (prefersReduced()) {
          setPos(toX, false);
          return;
        }
        const start = performance.now();
        function frame(now) {
          const t = Math.min(1, (now - start) / durationMs);
          const eased = 1 - Math.pow(1 - t, 2.2);
          setPos(4 + (toX - 4) * eased, t < 1);
          if (t < 1) {
            rafId = requestAnimationFrame(frame);
          } else {
            setPos(toX, false);
            rafId = null;
          }
        }
        rafId = requestAnimationFrame(frame);
      }

      pair.style.cursor = 'pointer';
      pair.setAttribute('title', '눌러서 소리 색 재생 보기');
      pair.addEventListener('click', () => playSweep(maxX - 4, 820));
      pair._bc2PlayInitial = () => playSweep(restX, 700);
    });
  }

  /* 7. 듣기 문제(listen.html) Speechify 방식: 지금 나오는 구간만 1색 강조 + 답 피드백 */
  function setupListenPage() {
    const waveSvg = document.getElementById('listenWaveSvg');
    if (!waveSvg) return;

    const activeRect = document.getElementById('clipActiveRect');
    const activeEnv = document.getElementById('activeWaveEnv');
    const activeLine = document.getElementById('activeWaveLine');
    const cursorLine = document.getElementById('listenCursorLine');
    const cursorDot = document.getElementById('listenCursorDot');
    const labelHigh = document.getElementById('labelHigh');
    const labelMid = document.getElementById('labelMid');
    const barFill = document.getElementById('waveBarFill');
    const timeCur = document.getElementById('timeCur');
    const playBtn = document.getElementById('btnPlayAudio');
    const replayAudioBtn = document.getElementById('btnReplayAudio');
    const checkBtn = document.getElementById('btnCheckAnswer');
    const feedbackBanner = document.getElementById('answerFeedback');
    const tiles = Array.from(document.querySelectorAll('.opt-tile'));
    const speedBtns = Array.from(document.querySelectorAll('.speed-opt'));

    const SPLIT_X = 142;
    const MIN_X = 6;
    const MAX_X = 312;
    const REST_RATIO = 0.66;
    let isSlow = false;
    let playRaf = null;
    let selectedTile = document.querySelector('.opt-tile.selected') || tiles[0];

    const CHECK_SVG =
      '<svg width="14" height="14" viewBox="0 0 256 256" fill="currentColor"><path d="M229.66,77.66l-128,128a8,8,0,0,1-11.32,0l-56-56a8,8,0,0,1,11.32-11.32L96,188.69,218.34,66.34a8,8,0,0,1,11.32,11.32Z"/></svg>';
    const WRONG_SVG =
      '<svg width="14" height="14" viewBox="0 0 256 256" fill="currentColor"><path d="M205.66,194.34a8,8,0,0,1-11.32,11.32L128,139.31,61.66,205.66a8,8,0,0,1-11.32-11.32L116.69,128,50.34,61.66A8,8,0,0,1,61.66,50.34L128,116.69l66.34-66.35a8,8,0,0,1,11.32,11.32L139.31,128Z"/></svg>';

    /* 한 시점에 오직 현재 재생 구간 1색 + 나머지 중립 회색 (최대 2톤) */
    function renderProgress(ratio) {
      const r = Math.max(0, Math.min(1, ratio));
      const x = MIN_X + (MAX_X - MIN_X) * r;

      cursorLine.setAttribute('x1', String(x));
      cursorLine.setAttribute('x2', String(x));
      cursorDot.setAttribute('cx', String(x));

      if (r === 0) {
        activeRect.setAttribute('x', '0');
        activeRect.setAttribute('width', '0');
        cursorDot.setAttribute('fill', '#0084D1');
        barFill.style.width = '0%';
        barFill.style.background = '#0084D1';
        labelHigh.setAttribute('fill', '#0069A8');
        labelHigh.setAttribute('font-weight', '700');
        labelMid.setAttribute('fill', '#52525C');
        labelMid.setAttribute('font-weight', '600');
      } else if (x <= SPLIT_X) {
        /* 첫소리 구간(높은 소리 #0084D1)만 색으로 켜짐 */
        activeRect.setAttribute('x', String(MIN_X));
        activeRect.setAttribute('width', String(Math.max(0, x - MIN_X)));
        activeEnv.setAttribute('fill', 'rgba(0, 132, 209, 0.16)');
        activeLine.setAttribute('stroke', '#0084D1');
        cursorDot.setAttribute('fill', '#0084D1');
        barFill.style.width = (r * 100).toFixed(1) + '%';
        barFill.style.background = '#0084D1';
        labelHigh.setAttribute('fill', '#0069A8');
        labelHigh.setAttribute('font-weight', '700');
        labelMid.setAttribute('fill', '#52525C');
        labelMid.setAttribute('font-weight', '600');
      } else {
        /* 모음 구간(중간 소리 #BB4D00, 4.82:1 AA)만 색으로 켜짐 */
        activeRect.setAttribute('x', String(SPLIT_X));
        activeRect.setAttribute('width', String(Math.max(0, x - SPLIT_X)));
        activeEnv.setAttribute('fill', 'rgba(187, 77, 0, 0.15)');
        activeLine.setAttribute('stroke', '#BB4D00');
        cursorDot.setAttribute('fill', '#BB4D00');
        barFill.style.width = (r * 100).toFixed(1) + '%';
        barFill.style.background = '#BB4D00';
        labelHigh.setAttribute('fill', '#52525C');
        labelHigh.setAttribute('font-weight', '600');
        labelMid.setAttribute('fill', '#BB4D00');
        labelMid.setAttribute('font-weight', '700');
      }

      timeCur.textContent = '0:0' + Math.round(r * 2);
    }

    function playSweep(targetRatio = 1, customDuration) {
      if (playRaf) cancelAnimationFrame(playRaf);
      const dur = customDuration || (isSlow ? 980 : 760);
      if (prefersReduced()) {
        renderProgress(targetRatio);
        return;
      }
      playBtn.classList.add('is-playing');
      const start = performance.now();
      function frame(now) {
        const t = Math.min(1, (now - start) / dur);
        const eased = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
        renderProgress(targetRatio * eased);
        if (t < 1) {
          playRaf = requestAnimationFrame(frame);
        } else {
          playBtn.classList.remove('is-playing');
          playRaf = null;
        }
      }
      playRaf = requestAnimationFrame(frame);
    }

    function selectTile(tile) {
      tiles.forEach((t) => {
        t.classList.remove('selected', 'is-correct', 'is-wrong', 'is-reveal');
        t.setAttribute('aria-pressed', 'false');
        const b = t.querySelector('.opt-check');
        if (b) b.remove();
      });
      selectedTile = tile;
      tile.classList.add('selected');
      tile.setAttribute('aria-pressed', 'true');
      const badge = document.createElement('span');
      badge.className = 'opt-check';
      badge.setAttribute('aria-hidden', 'true');
      badge.innerHTML = CHECK_SVG;
      tile.appendChild(badge);
      if (feedbackBanner) {
        feedbackBanner.classList.remove('show', 'ok', 'err');
        feedbackBanner.textContent = '';
      }
      if (!prefersReduced()) {
        tile.animate(
          [{ transform: 'scale(0.97)' }, { transform: 'scale(1)' }],
          { duration: 150, easing: EASE_OUT }
        );
      }
    }

    function triggerAnswerFeedback(forceTile) {
      const target = forceTile || selectedTile || tiles[0];
      if (forceTile) selectTile(forceTile);

      const isCorrect = target.getAttribute('data-correct') === 'true';
      const correctTile = tiles.find((t) => t.getAttribute('data-correct') === 'true');

      if (isCorrect) {
        target.classList.remove('selected');
        target.classList.add('is-correct');
        const badge = target.querySelector('.opt-check');
        if (badge) badge.innerHTML = CHECK_SVG;
        if (!prefersReduced()) {
          target.animate(
            [
              { transform: 'scale(1)' },
              { transform: 'scale(1.045)', offset: 0.42 },
              { transform: 'scale(1)' },
            ],
            { duration: 300, easing: EASE_SPRING }
          );
        }
        if (feedbackBanner) {
          feedbackBanner.className = 'answer-feedback show ok';
          feedbackBanner.innerHTML =
            '<svg class="ico-sm" viewBox="0 0 256 256" fill="currentColor" aria-hidden="true"><path d="M128,24A104,104,0,1,0,232,128,104.11,104.11,0,0,0,128,24Zm45.66,85.66-56,56a8,8,0,0,1-11.32,0l-24-24a8,8,0,0,1,11.32-11.32L112,148.69l50.34-50.35a8,8,0,0,1,11.32,11.32Z"/></svg><span>정답이에요 · 첫소리가 높은 소리 &ldquo;소&rdquo;</span>';
        }
      } else {
        target.classList.remove('selected');
        target.classList.add('is-wrong');
        const badge = target.querySelector('.opt-check');
        if (badge) badge.innerHTML = WRONG_SVG;
        if (!prefersReduced()) {
          target.animate(
            [
              { transform: 'translateX(0)' },
              { transform: 'translateX(-7px)', offset: 0.2 },
              { transform: 'translateX(7px)', offset: 0.42 },
              { transform: 'translateX(-4px)', offset: 0.65 },
              { transform: 'translateX(3px)', offset: 0.84 },
              { transform: 'translateX(0)' },
            ],
            { duration: 320, easing: EASE_OUT }
          );
        }
        if (correctTile) {
          correctTile.classList.add('is-correct', 'is-reveal');
          const cBadge = document.createElement('span');
          cBadge.className = 'opt-check';
          cBadge.setAttribute('aria-hidden', 'true');
          cBadge.innerHTML = CHECK_SVG;
          correctTile.appendChild(cBadge);
          if (!prefersReduced()) {
            correctTile.animate(
              [
                { transform: 'scale(0.96)', opacity: 0.7 },
                { transform: 'scale(1.03)', opacity: 1, offset: 0.55 },
                { transform: 'scale(1)', opacity: 1 },
              ],
              { duration: 300, delay: 90, easing: EASE_SPRING, fill: 'both' }
            );
          }
        }
        if (feedbackBanner) {
          feedbackBanner.className = 'answer-feedback show err';
          feedbackBanner.innerHTML =
            '<svg class="ico-sm" viewBox="0 0 256 256" fill="currentColor" aria-hidden="true"><path d="M128,24A104,104,0,1,0,232,128,104.11,104.11,0,0,0,128,24Zm0,192a88,88,0,1,1,88-88A88.1,88.1,0,0,1,128,216Zm-8-80V80a8,8,0,0,1,16,0v56a8,8,0,0,1-16,0Zm20,36a12,12,0,1,1-12-12A12,12,0,0,1,140,172Z"/></svg><span>정답은 &ldquo;소&rdquo;예요 · 첫소리가 높은 소리예요</span>';
        }
      }
    }

    tiles.forEach((tile) => tile.addEventListener('click', () => selectTile(tile)));
    speedBtns.forEach((btn, idx) => {
      btn.addEventListener('click', () => {
        speedBtns.forEach((b) => {
          b.classList.remove('on');
          b.setAttribute('aria-pressed', 'false');
        });
        btn.classList.add('on');
        btn.setAttribute('aria-pressed', 'true');
        isSlow = idx === 1;
      });
    });

    if (playBtn) playBtn.addEventListener('click', () => playSweep(1));
    if (replayAudioBtn) replayAudioBtn.addEventListener('click', () => playSweep(1));
    if (checkBtn) checkBtn.addEventListener('click', () => triggerAnswerFeedback());

    renderProgress(REST_RATIO);

    window.bc2Listen = {
      renderProgress,
      playSweep,
      selectTile,
      triggerAnswerFeedback,
      reset: () => {
        if (playRaf) cancelAnimationFrame(playRaf);
        playBtn.classList.remove('is-playing');
        selectTile(tiles[0]);
        renderProgress(REST_RATIO);
      },
    };
  }

  /* 8. 시안 확인용 인라인 '다시 보기' 단추 */
  function setupReplayButton() {
    const btn = document.getElementById('btnReplayMotion');
    if (!btn) return;
    btn.addEventListener('click', () => {
      if (window.bc2Listen) {
        window.bc2Listen.reset();
        runStaggerEntrance();
        runWaveDraw();
        setTimeout(() => window.bc2Listen.playSweep(0.66, 720), 120);
        return;
      }
      if (window.bc2LoadingReplay) {
        window.bc2LoadingReplay();
        return;
      }
      runStaggerEntrance();
      runWaveDraw();
      runCountUps();
      runWeekFill();
      document.querySelectorAll('[data-playable-wave]').forEach((p) => {
        if (p._bc2PlayInitial) setTimeout(() => p._bc2PlayInitial(), 120);
      });
    });
  }

  document.addEventListener('DOMContentLoaded', () => {
    bindSpringButtons();
    setupTodayWavePlayback();
    setupListenPage();
    setupReplayButton();

    runStaggerEntrance();
    runWaveDraw();
    runCountUps();
    runWeekFill();
  });
})();
