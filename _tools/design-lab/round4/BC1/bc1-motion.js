/**
 * BC1 「선명한 한 색」 인터랙티브 모션 그래픽 엔진 (바닐라 JS + Web Animations API)
 * - 외부 라이브러리 없음, prefers-reduced-motion 완전 준수
 * - 재생 표시, 숫자 세기, 버튼 스프링 누름, 답 피드백, 등장 다시 보기 제공
 */
(function () {
  const prefersReduced = () =>
    window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const EASE_OUT = 'cubic-bezier(0.22, 1, 0.36, 1)';
  const EASE_SPRING = 'cubic-bezier(0.34, 1.38, 0.64, 1)';

  /* 1. 숫자 세기 (0 -> target, 520ms 이내) */
  function runCountUp(el) {
    const target = Number(el.dataset.countTo || el.textContent.trim());
    if (!Number.isFinite(target)) return;
    if (prefersReduced()) {
      el.textContent = String(target);
      return;
    }
    const duration = Number(el.dataset.countDuration || 520);
    const start = performance.now();
    el.textContent = '0';
    function step(now) {
      const t = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      el.textContent = String(Math.round(target * eased));
      if (t < 1) requestAnimationFrame(step);
    }
    requestAnimationFrame(step);
  }

  /* 2. 주 단추·타일 스프링 눌림 피드백 (0.96 -> 1.0) */
  function bindSpringPress() {
    document.querySelectorAll('.btn-primary, .pressable').forEach((el) => {
      el.addEventListener('click', () => {
        if (prefersReduced() || !el.animate) return;
        el.animate(
          [
            { transform: 'scale(1)' },
            { transform: 'scale(0.96)', offset: 0.35 },
            { transform: 'scale(1.015)', offset: 0.72 },
            { transform: 'scale(1)' },
          ],
          { duration: 240, easing: EASE_OUT }
        );
      });
    });
  }

  /* 3. 오늘 화면(모바일·PC) 파형 행 탭 시 재생 커서 스윕 + 음절 강조 */
  function bindTodayWavePlayback() {
    document.querySelectorAll('.wave-pair, .wave-pair-pc').forEach((pair) => {
      const svg = pair.querySelector('svg');
      const syll = pair.querySelector('.syllable-big, .syllable-pc');
      const onsetRect = svg && svg.querySelector('clipPath[id$="-onset"] rect');
      const vowelRect = svg && svg.querySelector('clipPath[id$="-vowel"] rect');
      const markerLine = svg && svg.querySelector('.onset-cursor-line');
      const markerDot = svg && svg.querySelector('.onset-cursor-dot');
      if (!svg || !onsetRect || !vowelRect || !markerLine || !markerDot) return;

      const fullW = Number(svg.getAttribute('viewBox').split(' ')[2]);
      const restX = Number(onsetRect.getAttribute('width'));
      let rafId = null;

      pair.style.cursor = 'pointer';
      pair.setAttribute('role', 'button');
      pair.setAttribute('tabindex', '0');

      function applyX(x) {
        onsetRect.setAttribute('width', String(x));
        vowelRect.setAttribute('x', String(x));
        vowelRect.setAttribute('width', String(Math.max(0, fullW - x)));
        markerLine.setAttribute('x1', String(x));
        markerLine.setAttribute('x2', String(x));
        markerDot.setAttribute('cx', String(x));
      }

      function playPair() {
        if (rafId) cancelAnimationFrame(rafId);
        if (prefersReduced()) {
          applyX(restX);
          return;
        }
        const dur = 760;
        const start = performance.now();
        if (syll) {
          syll.style.color = 'var(--brand-primary)';
          syll.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.08)' }, { transform: 'scale(1)' }], {
            duration: 240,
            easing: EASE_SPRING,
          });
        }
        function tick(now) {
          const t = Math.min(1, (now - start) / dur);
          const eased = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
          const x = 6 + (fullW - 12) * eased;
          applyX(x);
          if (t < 1) {
            rafId = requestAnimationFrame(tick);
          } else {
            setTimeout(() => {
              applyX(restX);
              if (syll) syll.style.color = '';
            }, 220);
          }
        }
        rafId = requestAnimationFrame(tick);
      }

      pair.addEventListener('click', playPair);
      pair.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          playPair();
        }
      });
    });
  }

  /* 4. 듣기 문제 화면: 실시간 재생 커서 + 속도 전환 + 답 피드백 */
  function initListenScreen() {
    const svg = document.getElementById('listen-wave-svg');
    if (!svg) return;

    const playedRect = document.querySelector('#listen-played rect');
    const remainRect = document.querySelector('#listen-remain rect');
    const cursorLine = document.getElementById('listen-cursor-line');
    const cursorDot = document.getElementById('listen-cursor-dot');
    const lblOnset = document.getElementById('lbl-onset');
    const lblVowel = document.getElementById('lbl-vowel');
    const timeCur = document.getElementById('play-time-cur');
    const playFill = document.getElementById('play-bar-fill');
    const playBtn = document.getElementById('btn-play-main');
    const replayBtn = document.getElementById('btn-play-replay');
    const speedBtns = document.querySelectorAll('.speed-opt');
    const tiles = Array.from(document.querySelectorAll('.opt-tile'));
    const submitBtn = document.getElementById('btn-submit-answer');
    const fbBar = document.getElementById('feedback-bar');
    const fbIcon = document.getElementById('feedback-icon');
    const fbText = document.getElementById('feedback-text');

    const CORRECT = '소';
    const CHECK_SVG =
      '<svg width="15" height="15" viewBox="0 0 256 256" fill="currentColor" aria-hidden="true"><path d="M229.66,77.66l-128,128a8,8,0,0,1-11.32,0l-56-56a8,8,0,0,1,11.32-11.32L96,188.69,218.34,66.34a8,8,0,0,1,11.32,11.32Z"/></svg>';
    const WRONG_SVG =
      '<svg width="15" height="15" viewBox="0 0 256 256" fill="currentColor" aria-hidden="true"><path d="M205.66,194.34a8,8,0,0,1-11.32,11.32L128,139.31,61.66,205.66a8,8,0,0,1-11.32-11.32L116.69,128,50.34,61.66A8,8,0,0,1,61.66,50.34L128,116.69l66.34-66.35a8,8,0,0,1,11.32,11.32L139.31,128Z"/></svg>';

    let speed = 1;
    let playRaf = null;
    let selectedVal = '소';

    function setPlaybackProgress(ratio) {
      const r = Math.max(0, Math.min(1, ratio));
      const x = 6 + (312 - 6) * r;
      playedRect.setAttribute('width', String(x));
      remainRect.setAttribute('x', String(x));
      remainRect.setAttribute('width', String(Math.max(0, 318 - x)));
      cursorLine.setAttribute('x1', String(x));
      cursorLine.setAttribute('x2', String(x));
      cursorDot.setAttribute('cx', String(x));
      playFill.style.width = `${Math.round(r * 100)}%`;

      const sec = Math.min(2, Math.floor(r * 2.1));
      timeCur.textContent = `0:0${sec}`;

      const inOnset = x > 10 && x <= 142;
      const inVowel = x > 142;
      lblOnset.setAttribute('fill', inOnset ? 'var(--brand-primary)' : 'var(--fg-secondary)');
      lblOnset.setAttribute('font-weight', inOnset ? '700' : '600');
      lblVowel.setAttribute('fill', inVowel ? 'var(--brand-primary)' : 'var(--fg-secondary)');
      lblVowel.setAttribute('font-weight', inVowel ? '700' : '600');
    }

    function startPlayback() {
      if (playRaf) cancelAnimationFrame(playRaf);
      if (prefersReduced()) {
        setPlaybackProgress(0.66);
        return;
      }
      playBtn.classList.add('is-playing');
      const duration = speed === 1 ? 1200 : 1600;
      const start = performance.now();
      function tick(now) {
        const t = Math.min(1, (now - start) / duration);
        setPlaybackProgress(t);
        if (t < 1) {
          playRaf = requestAnimationFrame(tick);
        } else {
          playBtn.classList.remove('is-playing');
        }
      }
      playRaf = requestAnimationFrame(tick);
    }

    function clearFeedback() {
      tiles.forEach((tile) => {
        tile.classList.remove('is-correct', 'is-wrong', 'anim-correct-pop', 'anim-wrong-shake');
        const badge = tile.querySelector('.opt-check');
        if (badge) badge.remove();
      });
      if (fbBar) {
        fbBar.hidden = true;
        fbBar.classList.remove('ok', 'err');
      }
    }

    function selectTile(tile) {
      clearFeedback();
      tiles.forEach((t) => {
        t.classList.remove('selected');
        t.setAttribute('aria-pressed', 'false');
      });
      tile.classList.add('selected');
      tile.setAttribute('aria-pressed', 'true');
      selectedVal = tile.dataset.val;
      const badge = document.createElement('span');
      badge.className = 'opt-check';
      badge.setAttribute('aria-hidden', 'true');
      badge.innerHTML = CHECK_SVG;
      tile.appendChild(badge);
      if (submitBtn) submitBtn.textContent = '정답 확인';
    }

    function evaluateAnswer(forceVal) {
      const choice = forceVal || selectedVal;
      const chosenTile = tiles.find((t) => t.dataset.val === choice);
      const correctTile = tiles.find((t) => t.dataset.val === CORRECT);
      if (!chosenTile || !correctTile) return;

      clearFeedback();
      tiles.forEach((t) => t.classList.remove('selected'));

      if (choice === CORRECT) {
        correctTile.classList.add('is-correct');
        const b = document.createElement('span');
        b.className = 'opt-check ok';
        b.setAttribute('aria-hidden', 'true');
        b.innerHTML = CHECK_SVG;
        correctTile.appendChild(b);
        if (!prefersReduced()) {
          void correctTile.offsetWidth;
          correctTile.classList.add('anim-correct-pop');
        }
        if (fbBar) {
          fbBar.hidden = false;
          fbBar.className = 'feedback-bar ok';
          fbIcon.innerHTML = CHECK_SVG;
          fbText.textContent = "정답이에요 · '소'의 긴 첫소리 마찰음";
        }
        if (submitBtn) submitBtn.textContent = '다음 문제로';
      } else {
        chosenTile.classList.add('is-wrong');
        const wb = document.createElement('span');
        wb.className = 'opt-check err';
        wb.setAttribute('aria-hidden', 'true');
        wb.innerHTML = WRONG_SVG;
        chosenTile.appendChild(wb);

        correctTile.classList.add('is-correct');
        const cb = document.createElement('span');
        cb.className = 'opt-check ok';
        cb.setAttribute('aria-hidden', 'true');
        cb.innerHTML = CHECK_SVG;
        correctTile.appendChild(cb);

        if (!prefersReduced()) {
          void chosenTile.offsetWidth;
          chosenTile.classList.add('anim-wrong-shake');
          correctTile.classList.add('anim-correct-pop');
        }
        if (fbBar) {
          fbBar.hidden = false;
          fbBar.className = 'feedback-bar err';
          fbIcon.innerHTML = WRONG_SVG;
          fbText.textContent = "아쉬워요 · 정답은 '소'예요";
        }
        if (submitBtn) submitBtn.textContent = '다시 들어 보기';
      }
    }

    speedBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        speedBtns.forEach((b) => {
          b.classList.remove('on');
          b.setAttribute('aria-pressed', 'false');
        });
        btn.classList.add('on');
        btn.setAttribute('aria-pressed', 'true');
        speed = btn.dataset.speed === '0.75' ? 0.75 : 1;
      });
    });

    playBtn.addEventListener('click', startPlayback);
    replayBtn.addEventListener('click', startPlayback);
    tiles.forEach((tile) => tile.addEventListener('click', () => selectTile(tile)));
    submitBtn.addEventListener('click', () => evaluateAnswer());

    /* 검수용 타임스탬프 결정적 시크 API (motion-strip.png 0/150/300/600ms 촬영 전용) */
    window.__BC1_MOTION = {
      seekPlayback(ms) {
        if (playRaf) cancelAnimationFrame(playRaf);
        const total = 600;
        const r = Math.max(0, Math.min(1, ms / total));
        setPlaybackProgress(r);
        playBtn.classList.toggle('is-playing', ms > 0 && ms < total);
      },
      seekFeedback(mode, ms) {
        clearFeedback();
        tiles.forEach((t) => {
          t.style.transform = '';
          t.style.transition = 'none';
          t.classList.remove('selected');
        });
        const chosenTile = tiles.find((t) => t.dataset.val === (mode === 'wrong' ? '조' : '소'));
        const correctTile = tiles.find((t) => t.dataset.val === '소');

        if (ms <= 0) {
          selectTile(chosenTile);
          return;
        }
        if (mode === 'wrong') {
          chosenTile.classList.add('is-wrong');
          const wb = document.createElement('span');
          wb.className = 'opt-check err';
          wb.innerHTML = WRONG_SVG;
          chosenTile.appendChild(wb);

          if (ms < 280) {
            const offset = ms <= 150 ? -6 : 4;
            chosenTile.style.transform = `translateX(${offset}px)`;
          }
          if (ms >= 300) {
            correctTile.classList.add('is-correct');
            const cb = document.createElement('span');
            cb.className = 'opt-check ok';
            cb.innerHTML = CHECK_SVG;
            correctTile.appendChild(cb);
            if (ms === 300) correctTile.style.transform = 'scale(1.04)';
          }
          if (fbBar && ms >= 300) {
            fbBar.hidden = false;
            fbBar.className = 'feedback-bar err';
            fbIcon.innerHTML = WRONG_SVG;
            fbText.textContent = "아쉬워요 · 정답은 '소'예요";
          }
          if (submitBtn && ms >= 300) submitBtn.textContent = '다시 들어 보기';
        } else {
          correctTile.classList.add('is-correct');
          const cb = document.createElement('span');
          cb.className = 'opt-check ok';
          cb.innerHTML = CHECK_SVG;
          correctTile.appendChild(cb);
          if (ms === 150) correctTile.style.transform = 'scale(1.04)';
          else if (ms === 300) correctTile.style.transform = 'scale(1.01)';
          if (fbBar && ms >= 150) {
            fbBar.hidden = false;
            fbBar.className = 'feedback-bar ok';
            fbIcon.innerHTML = CHECK_SVG;
            fbText.textContent = "정답이에요 · '소'의 긴 첫소리 마찰음";
          }
          if (submitBtn && ms >= 300) submitBtn.textContent = '다음 문제로';
        }
      },
    };
  }

  /* 5. 등장 움직임 전체 다시 보기 (사장님 확인용 구석 단추) */
  function replayEntrance() {
    document.querySelectorAll('.stagger-item, .wave-stroke-anim, .wave-fill-anim, .day-mark, .progress-fill.anim-enter').forEach((el) => {
      el.style.animation = 'none';
      void el.offsetWidth;
      el.style.animation = '';
    });
    document.querySelectorAll('[data-count-to]').forEach(runCountUp);
    if (typeof window.__BC1_ON_REPLAY === 'function') {
      window.__BC1_ON_REPLAY();
    }
  }

  document.addEventListener('DOMContentLoaded', () => {
    document.querySelectorAll('[data-count-to]').forEach(runCountUp);
    bindSpringPress();
    bindTodayWavePlayback();
    initListenScreen();

    const replayTrigger = document.getElementById('btn-replay-motion');
    if (replayTrigger) {
      replayTrigger.addEventListener('click', replayEntrance);
    }
  });
})();
