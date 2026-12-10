/* BC3 「표현적 대비」 바닐라 JS + Web Animations API 모션 컨트롤러
   외부 라이브러리 0건 · prefers-reduced-motion 완벽 준수 */
(function () {
  const prefersReduced = () =>
    window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const EASE_OUT = 'cubic-bezier(0.22, 1, 0.36, 1)';
  const SPRING_BOUNCE = 'cubic-bezier(0.34, 1.45, 0.64, 1)';

  /* 1. SVG 연속 파형 그리기 (stroke-dashoffset + 마스크 클립) */
  function animateWaveDraw(root = document, duration = 720) {
    const strokes = root.querySelectorAll('[data-wave-stroke]');
    const reveals = root.querySelectorAll('[data-wave-reveal]');

    if (prefersReduced()) {
      strokes.forEach((el) => {
        el.style.strokeDasharray = 'none';
        el.style.strokeDashoffset = '0';
      });
      reveals.forEach((rect) => {
        const full = rect.getAttribute('data-full-width');
        if (full) rect.setAttribute('width', full);
      });
      return;
    }

    strokes.forEach((el, idx) => {
      const len = typeof el.getTotalLength === 'function' ? el.getTotalLength() : 600;
      el.style.strokeDasharray = `${len}`;
      el.style.strokeDashoffset = `${len}`;
      el.animate(
        [
          { strokeDashoffset: len },
          { strokeDashoffset: 0 }
        ],
        {
          duration,
          delay: idx * 90,
          easing: EASE_OUT,
          fill: 'forwards'
        }
      );
    });

    reveals.forEach((rect, idx) => {
      const full = Number(rect.getAttribute('data-full-width') || 260);
      const start = performance.now() + idx * 90;
      rect.setAttribute('width', '0');
      function step(now) {
        const raw = Math.max(0, Math.min(1, (now - start) / duration));
        const eased = 1 - Math.pow(1 - raw, 3);
        rect.setAttribute('width', (full * eased).toFixed(1));
        if (raw < 1) requestAnimationFrame(step);
      }
      requestAnimationFrame(step);
    });
  }

  /* 2. 숫자 세기 (600ms 이내 완료) */
  function animateCounters(root = document, duration = 540) {
    const nodes = root.querySelectorAll('[data-count-to]');
    nodes.forEach((el) => {
      const target = Number(el.getAttribute('data-count-to'));
      const suffix = el.getAttribute('data-count-suffix') || '';
      if (prefersReduced() || Number.isNaN(target)) {
        el.textContent = `${target}${suffix}`;
        return;
      }
      const start = performance.now();
      el.textContent = `0${suffix}`;
      function tick(now) {
        const t = Math.min(1, (now - start) / duration);
        const eased = 1 - Math.pow(1 - t, 3);
        const val = Math.round(target * eased);
        el.textContent = `${val}${suffix}`;
        if (t < 1) requestAnimationFrame(tick);
      }
      requestAnimationFrame(tick);
    });
  }

  /* 3. 순차 등장 + 주간 원/진행 바 채우기 리플레이 */
  function replayEntrance(root = document) {
    if (prefersReduced()) return;
    root.querySelectorAll('.stagger-item, .pop-mark').forEach((el) => {
      el.style.animation = 'none';
      void el.offsetWidth;
      el.style.animation = '';
    });
    animateWaveDraw(root);
    animateCounters(root);
  }

  /* 4. 주 단추 0.96배 촉감 스프링 누름 */
  function bindTactilePress(selector = '.btn-primary, .btn-pc-primary, .play-circle') {
    document.querySelectorAll(selector).forEach((btn) => {
      btn.addEventListener('click', () => {
        if (prefersReduced() || btn.disabled) return;
        btn.classList.add('is-pressing');
        setTimeout(() => btn.classList.remove('is-pressing'), 150);
      });
    });
  }

  /* 5. 듣기 화면 전용: 재생 표시(커서 + 채움 + 음절 강조) & 답 피드백(정답/오답) */
  function initListenInteractions() {
    const playBtn = document.getElementById('playBtn');
    const replayBtn = document.getElementById('replayAudioBtn');
    const checkBtn = document.getElementById('checkBtn');
    const playedRect = document.getElementById('playedClipRect');
    const restRect = document.getElementById('restClipRect');
    const cursorLine = document.getElementById('playCursorLine');
    const cursorOuter = document.getElementById('playCursorOuter');
    const cursorInner = document.getElementById('playCursorInner');
    const audioFill = document.getElementById('audioProgressFill');
    const curTimeEl = document.getElementById('curTime');
    const lblOnset = document.getElementById('lblOnset');
    const lblVowel = document.getElementById('lblVowel');
    const feedbackBanner = document.getElementById('feedbackBanner');
    const feedbackIcon = document.getElementById('feedbackIcon');
    const feedbackText = document.getElementById('feedbackText');
    const tiles = Array.from(document.querySelectorAll('.opt-tile'));
    const speedOpts = Array.from(document.querySelectorAll('.speed-opt'));

    if (!playBtn || !playedRect) return;

    const SVG_W = 318;
    const MIN_X = 8;
    const MAX_X = 310;
    const CORRECT_WORD = '소';

    let isSlow = false;
    let selectedWord = null;
    let playRaf = null;

    function syncPrimaryHierarchy() {
      const hasChoice = Boolean(selectedWord);
      if (checkBtn) {
        checkBtn.disabled = !hasChoice;
      }
      // 선택 전에는 원형 재생 버튼이 유일한 주색 CTA, 선택 후에는 정답 확인이 주색 CTA
      playBtn.classList.toggle('is-subordinate', hasChoice);
    }

    function setPlaybackProgress(p) {
      const clamped = Math.max(0, Math.min(1, p));
      const x = MIN_X + (MAX_X - MIN_X) * clamped;
      playedRect.setAttribute('width', x.toFixed(1));
      restRect.setAttribute('x', x.toFixed(1));
      restRect.setAttribute('width', Math.max(0, SVG_W - x).toFixed(1));
      cursorLine.setAttribute('x1', x.toFixed(1));
      cursorLine.setAttribute('x2', x.toFixed(1));
      cursorOuter.setAttribute('cx', x.toFixed(1));
      cursorInner.setAttribute('cx', x.toFixed(1));
      if (audioFill) audioFill.style.width = `${(clamped * 100).toFixed(1)}%`;
      if (curTimeEl) {
        const secs = Math.round(clamped * 2);
        curTimeEl.textContent = `0:0${secs}`;
      }
      // 지금 나오는 구간(첫소리 vs 모음)과 선택 음절 실시간 강조
      const inOnset = x <= 142;
      if (lblOnset && lblVowel) {
        lblOnset.setAttribute('fill', inOnset ? '#CA3500' : '#57534D');
        lblOnset.setAttribute('font-weight', inOnset ? '700' : '600');
        lblVowel.setAttribute('fill', !inOnset ? '#CA3500' : '#1C1917');
        lblVowel.setAttribute('font-weight', !inOnset ? '700' : '600');
      }
      tiles.forEach((tile) => {
        const isCorrectTile = tile.dataset.word === CORRECT_WORD;
        if (clamped > 0.02 && clamped < 0.99 && isCorrectTile) {
          tile.classList.add('is-speaking');
        } else {
          tile.classList.remove('is-speaking');
        }
      });
    }

    function runPlayback(customDuration) {
      if (playRaf) cancelAnimationFrame(playRaf);
      playBtn.classList.add('is-playing');
      if (prefersReduced()) {
        setPlaybackProgress(0.66);
        playBtn.classList.remove('is-playing');
        return;
      }
      const dur = customDuration || (isSlow ? 1150 : 840);
      const start = performance.now();
      setPlaybackProgress(0);
      function frame(now) {
        const raw = Math.min(1, (now - start) / dur);
        // 부드러운 재생 가속/감속
        const p = raw < 0.5 ? 2 * raw * raw : 1 - Math.pow(-2 * raw + 2, 2) / 2;
        setPlaybackProgress(p);
        if (raw < 1) {
          playRaf = requestAnimationFrame(frame);
        } else {
          playBtn.classList.remove('is-playing');
        }
      }
      playRaf = requestAnimationFrame(frame);
    }

    function clearFeedback() {
      tiles.forEach((t) => {
        t.classList.remove('is-correct', 'is-wrong', 'is-shaking');
        const badge = t.querySelector('.opt-check');
        if (badge) badge.remove();
      });
      if (feedbackBanner) {
        feedbackBanner.hidden = true;
        feedbackBanner.className = 'feedback-banner';
      }
    }

    function makeBadgeSvg(kind) {
      const span = document.createElement('span');
      span.className = `opt-check ${kind}`;
      span.setAttribute('aria-hidden', 'true');
      if (kind === 'wrong') {
        span.innerHTML =
          '<svg width="15" height="15" viewBox="0 0 256 256" fill="currentColor"><path d="M205.66,194.34a8,8,0,0,1-11.32,11.32L128,139.31,61.66,205.66a8,8,0,0,1-11.32-11.32L116.69,128,50.34,61.66A8,8,0,0,1,61.66,50.34L128,116.69l66.34-66.35a8,8,0,0,1,11.32,11.32L139.31,128Z"/></svg>';
      } else {
        span.innerHTML =
          '<svg width="15" height="15" viewBox="0 0 256 256" fill="currentColor"><path d="M229.66,77.66l-128,128a8,8,0,0,1-11.32,0l-56-56a8,8,0,0,1,11.32-11.32L96,188.69,218.34,66.34a8,8,0,0,1,11.32,11.32Z"/></svg>';
      }
      return span;
    }

    function selectTile(word) {
      selectedWord = word || null;
      clearFeedback();
      tiles.forEach((t) => {
        const on = Boolean(selectedWord) && t.dataset.word === selectedWord;
        t.classList.toggle('selected', on);
        t.setAttribute('aria-pressed', on ? 'true' : 'false');
        if (on) {
          t.appendChild(makeBadgeSvg('selected'));
          if (!prefersReduced()) {
            t.animate(
              [{ transform: 'scale(0.96)' }, { transform: 'scale(1)' }],
              { duration: 240, easing: SPRING_BOUNCE }
            );
          }
        }
      });
      syncPrimaryHierarchy();
    }

    function showAnswerFeedback(forcedWord) {
      if (forcedWord) selectTile(forcedWord);
      const chosenTile = tiles.find((t) => t.dataset.word === selectedWord);
      const correctTile = tiles.find((t) => t.dataset.word === CORRECT_WORD);
      if (!chosenTile || !correctTile) return;

      clearFeedback();
      const isCorrect = selectedWord === CORRECT_WORD;

      if (isCorrect) {
        correctTile.classList.add('selected', 'is-correct');
        correctTile.appendChild(makeBadgeSvg('correct'));
        if (!prefersReduced()) {
          correctTile.animate(
            [
              { transform: 'scale(1)' },
              { transform: 'scale(1.045)' },
              { transform: 'scale(1)' }
            ],
            { duration: 320, easing: SPRING_BOUNCE }
          );
        }
        if (feedbackBanner) {
          feedbackBanner.hidden = false;
          feedbackBanner.className = 'feedback-banner positive';
          feedbackIcon.innerHTML =
            '<svg class="ico-sm" viewBox="0 0 256 256" fill="currentColor"><path d="M128,24A104,104,0,1,0,232,128,104.11,104.11,0,0,0,128,24Zm45.66,85.66-56,56a8,8,0,0,1-11.32,0l-24-24a8,8,0,0,1,11.32-11.32L112,148.69l50.34-50.35a8,8,0,0,1,11.32,11.32Z"/></svg>';
          feedbackText.textContent = "정답이에요! 첫소리 'ㅅ'이 길게 이어져요.";
        }
      } else {
        chosenTile.classList.remove('selected');
        chosenTile.classList.add('is-wrong');
        chosenTile.appendChild(makeBadgeSvg('wrong'));
        if (!prefersReduced()) {
          chosenTile.animate(
            [
              { transform: 'translateX(0)' },
              { transform: 'translateX(-7px)' },
              { transform: 'translateX(6px)' },
              { transform: 'translateX(-3px)' },
              { transform: 'translateX(0)' }
            ],
            { duration: 320, easing: EASE_OUT }
          );
        }
        correctTile.classList.add('selected', 'is-correct');
        correctTile.appendChild(makeBadgeSvg('correct'));
        if (!prefersReduced()) {
          correctTile.animate(
            [
              { transform: 'scale(0.96)' },
              { transform: 'scale(1.03)' },
              { transform: 'scale(1)' }
            ],
            { duration: 320, delay: 120, easing: SPRING_BOUNCE }
          );
        }
        if (feedbackBanner) {
          feedbackBanner.hidden = false;
          feedbackBanner.className = 'feedback-banner critical';
          feedbackIcon.innerHTML =
            '<svg class="ico-sm" viewBox="0 0 256 256" fill="currentColor"><path d="M128,24A104,104,0,1,0,232,128,104.11,104.11,0,0,0,128,24Zm37.66,130.34a8,8,0,0,1-11.32,11.32L128,139.31l-26.34,26.35a8,8,0,0,1-11.32-11.32L116.69,128,90.34,101.66a8,8,0,0,1,11.32-11.32L128,116.69l26.34-26.35a8,8,0,0,1,11.32,11.32L139.31,128Z"/></svg>';
          feedbackText.textContent = "정답은 '소'예요. 첫소리 구간을 다시 들어 볼까요?";
        }
      }
    }

    speedOpts.forEach((opt) => {
      opt.addEventListener('click', () => {
        speedOpts.forEach((o) => {
          const active = o === opt;
          o.classList.toggle('on', active);
          o.setAttribute('aria-pressed', active ? 'true' : 'false');
        });
        isSlow = opt.textContent.includes('0.75');
      });
    });

    tiles.forEach((tile) => {
      tile.addEventListener('click', () => selectTile(tile.dataset.word));
    });

    playBtn.addEventListener('click', () => runPlayback());
    if (replayBtn) replayBtn.addEventListener('click', () => runPlayback());
    if (checkBtn) checkBtn.addEventListener('click', () => showAnswerFeedback());
    syncPrimaryHierarchy();

    /* 결정적 타임스탬프 스냅샷 API (motion-strip.png 촬영용) */
    window.__bc3Listen = {
      setPlaybackProgress,
      runPlayback,
      selectTile,
      showAnswerFeedback,
      /* 답 피드백(오답→흔들림+정답 드러남) 결정적 프레임 (ms: 0, 150, 300, 600) */
      setFeedbackFrame(ms) {
        clearFeedback();
        selectedWord = '조';
        syncPrimaryHierarchy();
        tiles.forEach((t) => {
          t.style.transform = '';
          t.classList.remove('selected', 'is-correct', 'is-wrong', 'is-speaking');
        });
        const wrongTile = tiles.find((t) => t.dataset.word === '조');
        const rightTile = tiles.find((t) => t.dataset.word === '소');

        if (ms <= 0) {
          // 0ms: '조' 선택한 직후 정답 확인 누르기 직전
          wrongTile.classList.add('selected');
          wrongTile.appendChild(makeBadgeSvg('selected'));
          if (feedbackBanner) feedbackBanner.hidden = true;
          return;
        }
        if (ms <= 150) {
          // 150ms: 오답 타일 좌측 흔들림 + 분홍 오류 표시 시작 + 주 단추 눌림
          wrongTile.classList.add('is-wrong');
          wrongTile.appendChild(makeBadgeSvg('wrong'));
          wrongTile.style.transform = 'translateX(-7px)';
          if (checkBtn) checkBtn.classList.add('is-pressing');
          if (feedbackBanner) feedbackBanner.hidden = true;
          return;
        }
        if (checkBtn) checkBtn.classList.remove('is-pressing');
        if (ms <= 300) {
          // 300ms: 오답 타일 반대편 반동 + 정답('소') 초록 강조 튀어오름 + 배너 등장 시작
          wrongTile.classList.add('is-wrong');
          wrongTile.appendChild(makeBadgeSvg('wrong'));
          wrongTile.style.transform = 'translateX(4px)';
          rightTile.classList.add('selected', 'is-correct');
          rightTile.appendChild(makeBadgeSvg('correct'));
          rightTile.style.transform = 'scale(1.045)';
          if (feedbackBanner) {
            feedbackBanner.hidden = false;
            feedbackBanner.className = 'feedback-banner critical';
            feedbackBanner.style.opacity = '0.75';
            feedbackBanner.style.transform = 'translateY(4px)';
            feedbackIcon.innerHTML =
              '<svg class="ico-sm" viewBox="0 0 256 256" fill="currentColor"><path d="M128,24A104,104,0,1,0,232,128,104.11,104.11,0,0,0,128,24Zm37.66,130.34a8,8,0,0,1-11.32,11.32L128,139.31l-26.34,26.35a8,8,0,0,1-11.32-11.32L116.69,128,90.34,101.66a8,8,0,0,1,11.32-11.32L128,116.69l26.34-26.35a8,8,0,0,1,11.32,11.32L139.31,128Z"/></svg>';
            feedbackText.textContent = "정답은 '소'예요. 첫소리 구간을 다시 들어 볼까요?";
          }
          return;
        }
        // 600ms: 흔들림 종료 · 최종 안정 상태(오답 표시 + 정답 초록 확정 + 코치 문구 완료)
        wrongTile.classList.add('is-wrong');
        wrongTile.appendChild(makeBadgeSvg('wrong'));
        wrongTile.style.transform = 'translateX(0)';
        rightTile.classList.add('selected', 'is-correct');
        rightTile.appendChild(makeBadgeSvg('correct'));
        rightTile.style.transform = 'scale(1)';
        if (feedbackBanner) {
          feedbackBanner.hidden = false;
          feedbackBanner.className = 'feedback-banner critical';
          feedbackBanner.style.opacity = '1';
          feedbackBanner.style.transform = 'translateY(0)';
          feedbackIcon.innerHTML =
            '<svg class="ico-sm" viewBox="0 0 256 256" fill="currentColor"><path d="M128,24A104,104,0,1,0,232,128,104.11,104.11,0,0,0,128,24Zm37.66,130.34a8,8,0,0,1-11.32,11.32L128,139.31l-26.34,26.35a8,8,0,0,1-11.32-11.32L116.69,128,90.34,101.66a8,8,0,0,1,11.32-11.32L128,116.69l26.34-26.35a8,8,0,0,1,11.32,11.32L139.31,128Z"/></svg>';
          feedbackText.textContent = "정답은 '소'예요. 첫소리 구간을 다시 들어 볼까요?";
        }
      }
    };
  }

  document.addEventListener('DOMContentLoaded', () => {
    animateWaveDraw();
    animateCounters();
    bindTactilePress();
    initListenInteractions();

    const replayBtn = document.getElementById('replayMotionBtn');
    if (replayBtn) {
      replayBtn.addEventListener('click', () => {
        replayEntrance();
        if (window.__bc3Listen) {
          window.__bc3Listen.selectTile(null);
          window.__bc3Listen.runPlayback(840);
        }
        if (window.__bc3LoadingReplay) {
          window.__bc3LoadingReplay();
        }
      });
    }
  });

  window.__bc3Motion = { animateWaveDraw, animateCounters, replayEntrance };
})();
