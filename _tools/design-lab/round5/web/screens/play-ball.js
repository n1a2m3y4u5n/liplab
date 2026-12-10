// G2 · 목소리 공 띄우기 — 구름 통로와 목표 고도선, 하늘·파랑 통일 팔레트, 마이크 크기·높낮이 또는 길게 누르기
// - 말하기는 참고로만(점수·정확도·맞음/틀림 판정 금지), 거리(m)와 내 최고 기록만
// - 소리는 처리만 하고 저장하지 않음을 화면에 명시
import { button, visIllust, icon, enhance, esc } from '../components.js';
import { haptic, setRecording, staggerIn, reducedMotion } from '../motion.js';
import { VOICE_BALL_META } from './play-gm1-data.js';
import {
  ensureGm1CSS, getBest, setBest, renderGameResult, bindSaveCardButtons,
} from './play-gm1-shared.js';

const LEVEL_CFG = {
  1: { name: '잔잔한 바람', gap: 124, speed: 118, swing: 38 },
  2: { name: '언덕 넘기', gap: 106, speed: 140, swing: 64 },
  3: { name: '구름 사이 비행', gap: 94, speed: 158, swing: 80 },
};

// 대화 카드에 실제로 담아 쓸 수 있는 발성·대화 문장
const PRACTICE_CARDS = [
  '안녕하세요, 천천히 말씀해 주세요',
  '조금 더 또렷하게 말해 주실래요?',
  '잠시만요, 다시 한번 들어 볼게요',
];

function estimatePitchHz(buf, sampleRate) {
  let rms = 0;
  for (let i = 0; i < buf.length; i += 1) rms += buf[i] * buf[i];
  rms = Math.sqrt(rms / buf.length);
  if (rms < 0.018) return { rms, hz: 0 };

  let bestOffset = -1;
  let bestCorr = 0;
  const minOffset = Math.floor(sampleRate / 480);
  const maxOffset = Math.min(buf.length - 1, Math.floor(sampleRate / 85));
  for (let offset = minOffset; offset <= maxOffset; offset += 2) {
    let corr = 0;
    for (let i = 0; i < 256 && i + offset < buf.length; i += 1) {
      corr += buf[i] * buf[i + offset];
    }
    if (corr > bestCorr) {
      bestCorr = corr;
      bestOffset = offset;
    }
  }
  const hz = bestOffset > 0 ? sampleRate / bestOffset : 0;
  return { rms, hz };
}

function drawCloudBank(ctx, x, y, w, h, fromTop, passed) {
  if (h <= 4) return;
  ctx.save();
  ctx.fillStyle = passed ? '#DCFCE7' : '#FFFFFF';
  ctx.strokeStyle = passed ? '#4ADE80' : '#93C5FD';
  ctx.lineWidth = 2.5;

  // 몸통 + 둥근 구름 봉우리
  const r = Math.min(26, w * 0.45);
  ctx.beginPath();
  if (fromTop) {
    ctx.roundRect(x, -12, w, h + 12, [0, 0, r, r]);
  } else {
    ctx.roundRect(x, y, w, h + 12, [r, r, 0, 0]);
  }
  ctx.fill();
  ctx.stroke();

  // 구름 솜털 봉우리 3개
  const puffY = fromTop ? h - 8 : y + 8;
  const puffs = [
    { dx: 8, dy: 0, pr: 17 },
    { dx: w * 0.5, dy: fromTop ? 4 : -4, pr: 21 },
    { dx: w - 8, dy: 0, pr: 17 },
  ];
  ctx.fillStyle = passed ? '#DCFCE7' : '#FFFFFF';
  for (const p of puffs) {
    ctx.beginPath();
    ctx.arc(x + p.dx, puffY + p.dy, p.pr, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function renderStart(level, best) {
  const levelsHtml = VOICE_BALL_META.levels.map((lv) => `
    <button type="button" class="gm1-level-tile" data-lv="${lv.level}" aria-pressed="${lv.level === level}" data-ripple>
      <span>${esc(lv.name)}</span>
      <span class="gm1-level-tile__sub">${lv.level}단계</span>
    </button>
  `).join('');

  return `<div class="gm1-shell" data-phase="start">
    <section class="gm1-hero-box" data-type="listen" data-stagger aria-label="목소리 공 띄우기 안내">
      <span class="gm1-meta-line" data-tone="brand">참고 연습 · 내 최고 ${best}m</span>
      <div class="gm1-start-art" style="width:clamp(150px,19vw,230px);height:clamp(118px,15vw,180px);display:grid;place-items:center">
        ${visIllust('intro-feat-speak', { decorative: true })}
      </div>
      <h1 class="gm1-title">목소리 공 띄우기</h1>
      <p class="gm1-lead">목소리 크기와 높낮이로 공을 띄워 구름 사이를 지나가요.</p>
      <span class="gm1-privacy-line">${icon('lock', { size: 'xs' })}<span>소리는 처리만 하고 저장하지 않아요</span></span>
    </section>

    <section class="gm1-card" data-stagger aria-label="단계 고르기와 시작">
      <div style="display:flex;flex-direction:column;gap:14px">
        <h2 class="t-section">바람 세기 고르기</h2>
        <div class="gm1-level-grid" role="group" aria-label="단계 3개">${levelsHtml}</div>
        <p class="gm1-lead">마이크를 쓰기 어렵다면 길게 누르기로도 즐길 수 있어요.</p>
      </div>
      <div class="gm1-actions">
        ${button({ label: '마이크로 비행 시작', variant: 'primary', icon: 'mic', id: 'gb-start-mic', block: true })}
        ${button({ label: '길게 누르기로 시작', variant: 'secondary', icon: 'hand', id: 'gb-start-hold', block: true })}
        <div class="gm1-sub-links">
          <a class="btn btn-tertiary" href="#/practice/speak">말하기 연습으로</a>
          <a class="btn btn-tertiary" href="#/play">다른 놀이 고르기</a>
        </div>
      </div>
    </section>
  </div>`;
}

function renderPlay({ level, best, inputMode, micNote }) {
  const cfg = LEVEL_CFG[level] || LEVEL_CFG[1];
  return `<div class="gm1-shell is-wide-left" data-phase="play">
    <section class="gm1-card" data-stagger aria-label="공 비행 무대">
      <div class="gm1-hud">
        <div class="gm1-hud__left">
          <span class="gm1-meta-line" data-tone="brand"><strong>${esc(cfg.name)}</strong></span>
          <span class="gm1-meta-line num" id="gb-best">최고 ${best}m</span>
          <span class="gm1-meta-line num" id="gb-lives-txt">여유 3번</span>
        </div>
        <div style="text-align:right">
          <span class="gm1-result-num num" style="font-size:34px" id="gb-dist">0</span><span class="gm1-result-unit" style="font-size:17px">m</span>
        </div>
      </div>

      <div class="gm1-ball-canvas-wrap" aria-label="공이 구름 사이를 지나는 2D 비행 무대">
        <canvas class="gm1-ball-canvas" id="gb-canvas"></canvas>
      </div>

      <span class="gm1-privacy-line" style="justify-content:center">
        ${icon('lock', { size: 'xs' })}<span>소리는 처리만 하고 저장하지 않아요</span>
      </span>
    </section>

    <section class="gm1-card" data-stagger aria-label="비행 조작">
      <div style="display:flex;flex-direction:column;gap:14px">
        <div class="gm1-stat-pair">
          <div class="gm1-stat-box">
            <span class="gm1-stat-box__k">조작 방식</span>
            <span class="gm1-stat-box__v" id="gb-mode-txt">${inputMode === 'mic' ? '마이크 감지' : '길게 누르기'}</span>
          </div>
          <div class="gm1-stat-box">
            <span class="gm1-stat-box__k">목소리 참고</span>
            <span class="gm1-stat-box__v" id="gb-pitch-txt">아— 소리 내기</span>
          </div>
        </div>

        <div>
          <div style="display:flex;justify-content:space-between;font-size:15px;font-weight:700;color:var(--c-ink-2);margin-bottom:6px">
            <span>올리는 힘 (참고)</span>
            <span id="gb-mic-note">${esc(micNote)}</span>
          </div>
          <div class="gm1-meter-track"><div class="gm1-meter-fill" id="gb-meter"></div></div>
        </div>
      </div>

      <div class="gm1-actions">
        <button type="button" class="gm1-hold-pad" id="gb-hold-pad" aria-label="길게 눌러 공 띄우기">
          ${icon(inputMode === 'mic' ? 'mic' : 'hand', { size: 'sm', fill: true })}
          <span id="gb-hold-label">${inputMode === 'mic' ? '소리 내거나 길게 눌러 띄우기' : '길게 눌러 공 띄우기'}</span>
        </button>
        <p class="gm1-lead only-pc" style="text-align:center;color:var(--c-ink-2);font-size:15px">키보드 스페이스바를 길게 눌러도 올라가요.</p>
      </div>
    </section>
  </div>`;
}

export function render() {
  ensureGm1CSS();
  return `<div class="page gm1-page"><div id="gb-slot">${renderStart(1, getBest('ball', 0))}</div></div>`;
}

export function mount(root, ctx) {
  let phase = 'start';
  let level = 1;
  let inputMode = 'hold';
  let micNote = '길게 눌러 띄우기';
  let dist = 0;
  let gatesCleared = 0;
  let lives = 3;
  let holding = false;
  let raf = 0;
  let cleanSlot = null;
  let disposed = false;

  let audioCtx = null;
  let analyser = null;
  let micStream = null;
  let micBuf = null;

  ctx.setFocusProgress(0, 0);

  const stopMic = () => {
    setRecording(false);
    if (micStream) {
      try { micStream.getTracks().forEach((t) => t.stop()); } catch { /* ignore */ }
      micStream = null;
    }
    if (audioCtx) {
      try { audioCtx.close(); } catch { /* ignore */ }
      audioCtx = null;
    }
    analyser = null;
    micBuf = null;
  };

  const stopLoop = () => {
    if (raf) { cancelAnimationFrame(raf); raf = 0; }
  };

  const paintSlot = (html) => {
    const slot = root.querySelector('#gb-slot');
    if (!slot) return;
    if (cleanSlot) { cleanSlot(); cleanSlot = null; }
    slot.innerHTML = html;
    cleanSlot = enhance(slot);
    staggerIn(slot);
  };

  const tryOpenMic = async () => {
    if (!navigator.mediaDevices?.getUserMedia) return false;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (disposed) {
        stream.getTracks().forEach((t) => t.stop());
        return false;
      }
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) {
        stream.getTracks().forEach((t) => t.stop());
        return false;
      }
      audioCtx = new AC();
      const src = audioCtx.createMediaStreamSource(stream);
      analyser = audioCtx.createAnalyser();
      analyser.fftSize = 1024;
      src.connect(analyser);
      micStream = stream;
      micBuf = new Float32Array(analyser.fftSize);
      setRecording(true);
      return true;
    } catch {
      return false;
    }
  };

  const showStart = () => {
    stopLoop();
    stopMic();
    phase = 'start';
    ctx.setFocusProgress(0, 0);
    ctx.setFocusExtra('');
    paintSlot(renderStart(level, getBest('ball', 0)));

    root.querySelectorAll('[data-lv]').forEach((btn) => {
      btn.addEventListener('click', () => {
        level = Number(btn.dataset.lv) || 1;
        root.querySelectorAll('[data-lv]').forEach((b) => b.setAttribute('aria-pressed', String(b === btn)));
        haptic('select');
      });
    });

    root.querySelector('#gb-start-mic')?.addEventListener('click', async () => {
      haptic('select');
      const ok = await tryOpenMic();
      if (ok) {
        inputMode = 'mic';
        micNote = '마이크 감지 중';
      } else {
        inputMode = 'hold';
        micNote = '마이크 미허용 · 길게 누르기';
      }
      startPlay();
    });

    root.querySelector('#gb-start-hold')?.addEventListener('click', () => {
      haptic('select');
      inputMode = 'hold';
      micNote = '길게 눌러 띄우기';
      startPlay();
    });
  };

  const showResult = () => {
    stopLoop();
    stopMic();
    phase = 'result';
    ctx.setFocusProgress(0, 0);
    ctx.setFocusExtra('');

    const finalDist = Math.round(dist);
    const isNewBest = finalDist > 0 && setBest('ball', finalDist);
    const best = getBest('ball', 0);

    paintSlot(renderGameResult({
      type: 'listen',
      tag: '목소리 공 띄우기',
      title: finalDist >= 80 ? '구름 사이를 부드럽게 날았어요!' : '편안하게 비행했어요!',
      scoreNum: finalDist,
      scoreUnit: 'm',
      bestNum: best,
      bestUnit: 'm',
      isNewBest,
      extraStatLabel: '지난 구름 통로',
      extraStatValue: `${gatesCleared}곳`,
      hardHeading: '함께 쓰면 좋은 대화 카드',
      hardWords: PRACTICE_CARDS,
      hardKind: '목소리 놀이',
      retryId: 'gb-retry',
      retryLabel: '한 번 더 날기',
      pose: 'happy',
    }));
    bindSaveCardButtons(root);
    root.querySelector('#gb-retry')?.addEventListener('click', () => {
      haptic('select');
      showStart();
    });
  };

  const startPlay = () => {
    stopLoop();
    phase = 'play';
    dist = 0;
    gatesCleared = 0;
    lives = 3;
    holding = false;

    const best = getBest('ball', 0);
    paintSlot(renderPlay({ level, best, inputMode, micNote }));

    const extra = ctx.setFocusExtra(`<button type="button" class="btn btn-tertiary" id="gb-finish" style="min-height:44px;padding:0 14px;font-size:15px">결과 보기</button>`);
    extra?.querySelector('#gb-finish')?.addEventListener('click', showResult);

    const canvas = root.querySelector('#gb-canvas');
    const c2d = canvas?.getContext('2d');
    const distEl = root.querySelector('#gb-dist');
    const bestEl = root.querySelector('#gb-best');
    const livesEl = root.querySelector('#gb-lives-txt');
    const meterEl = root.querySelector('#gb-meter');
    const pitchEl = root.querySelector('#gb-pitch-txt');
    const pad = root.querySelector('#gb-hold-pad');

    const setHold = (on) => {
      holding = on;
      pad?.classList.toggle('is-holding', on);
    };
    pad?.addEventListener('pointerdown', (e) => { e.preventDefault(); setHold(true); });
    pad?.addEventListener('pointerup', () => setHold(false));
    pad?.addEventListener('pointercancel', () => setHold(false));
    pad?.addEventListener('pointerleave', () => setHold(false));

    const cfg = LEVEL_CFG[level] || LEVEL_CFG[1];
    const W = Math.max(320, Math.round(canvas?.clientWidth || 640));
    const H = Math.max(220, Math.round(canvas?.clientHeight || 300));
    if (canvas) {
      canvas.width = W;
      canvas.height = H;
    }

    let ballY = H * 0.48;
    let ballVy = 0;
    const ballX = Math.round(W * 0.24);
    const ballR = Math.round(Math.min(26, Math.max(20, H * 0.075)));
    let invuln = 0;
    let wavePhase = 0;
    const bubblesList = [];
    const bgClouds = [
      { x: 110, y: 58, s: 1.0 },
      { x: 360, y: 82, s: 0.85 },
      { x: 560, y: 50, s: 1.1 },
    ];

    const gates = [];
    const spawnGate = (xPos, prevCenter) => {
      const base = prevCenter ?? H * 0.48;
      const delta = (Math.random() - 0.5) * 2 * cfg.swing;
      const center = Math.max(82, Math.min(H - 96, base + delta));
      gates.push({ x: xPos, w: 60, center, gap: cfg.gap, passed: false });
    };
    // 첫 구름이 모바일(390) 화면 오른편에도 자연스럽게 보이도록 배치
    const firstX = Math.min(W - 30, Math.max(290, Math.round(W * 0.86)));
    spawnGate(firstX, H * 0.48);
    spawnGate(firstX + 265, H * 0.52);
    spawnGate(firstX + 530, H * 0.44);

    const spawnPassBubbles = (x, y) => {
      if (reducedMotion()) return;
      for (let i = 0; i < 8; i += 1) {
        bubblesList.push({
          x: x + (Math.random() - 0.5) * 32,
          y: y + (Math.random() - 0.5) * 28,
          r: 4 + Math.random() * 6,
          vy: -36 - Math.random() * 44,
          life: 1,
        });
      }
    };

    let lastNow = performance.now();
    const frame = (now) => {
      if (disposed || phase !== 'play') return;
      const dt = Math.min(0.05, (now - lastNow) / 1000);
      lastNow = now;
      wavePhase += dt * 2.0;

      let lift = 0;
      let pitchLabel = '편안히 대기';
      if (analyser && micBuf) {
        analyser.getFloatTimeDomainData(micBuf);
        const { rms, hz } = estimatePitchHz(micBuf, audioCtx?.sampleRate || 44100);
        const volNorm = Math.min(1, rms * 8.5);
        const pitchNorm = hz > 0 ? Math.max(0, Math.min(1, (hz - 110) / 260)) : 0;
        lift = Math.min(1, volNorm * 0.65 + pitchNorm * 0.45);
        if (volNorm > 0.14) {
          pitchLabel = hz >= 240 ? '높은 톤 ↑' : hz >= 160 ? '중간 톤' : '낮은 톤';
        }
      }
      if (holding) {
        lift = Math.max(lift, 0.84);
        pitchLabel = '위로 뜨는 중 ↑';
      }

      if (meterEl) meterEl.style.width = `${Math.round(lift * 100)}%`;
      if (pitchEl) pitchEl.textContent = pitchLabel;

      const targetAcc = lift > 0.12 ? -500 * lift : 275;
      ballVy = Math.max(-200, Math.min(190, ballVy + targetAcc * dt));
      ballVy *= 0.94;
      ballY += ballVy * dt;
      if (ballY < 32) { ballY = 32; ballVy = 0; }
      if (ballY > H - 46) { ballY = H - 46; ballVy = 0; }

      if (invuln > 0) invuln = Math.max(0, invuln - dt);

      dist += dt * (cfg.speed / 12);
      const distInt = Math.floor(dist);
      if (distEl) distEl.textContent = String(distInt);
      if (distInt > best && bestEl) bestEl.textContent = `최고 ${distInt}m`;

      for (const g of gates) {
        g.x -= cfg.speed * dt;
        if (!g.passed && g.x + g.w < ballX - ballR) {
          g.passed = true;
          gatesCleared += 1;
          spawnPassBubbles(ballX, ballY);
        }
        if (invuln <= 0 && ballX + ballR - 5 > g.x && ballX - ballR + 5 < g.x + g.w) {
          const topEnd = g.center - g.gap / 2;
          const botStart = g.center + g.gap / 2;
          if (ballY - ballR + 6 < topEnd || ballY + ballR - 6 > botStart) {
            lives -= 1;
            invuln = 1.25;
            if (livesEl) livesEl.textContent = `여유 ${Math.max(0, lives)}번`;
            ballY = g.center;
            ballVy = 0;
            if (lives <= 0) {
              showResult();
              return;
            }
          }
        }
      }

      if (gates.length && gates[0].x + gates[0].w < -30) {
        gates.shift();
        const last = gates[gates.length - 1];
        spawnGate((last?.x ?? W) + 270, last?.center ?? H * 0.5);
      }

      if (c2d) {
        c2d.clearRect(0, 0, W, H);
        const sky = c2d.createLinearGradient(0, 0, 0, H);
        sky.addColorStop(0, '#E3F0FF');
        sky.addColorStop(0.75, '#F5F9FF');
        sky.addColorStop(1, '#DBEAFE');
        c2d.fillStyle = sky;
        c2d.fillRect(0, 0, W, H);

        // 원경 구름
        c2d.fillStyle = 'rgba(255, 255, 255, 0.72)';
        for (const cl of bgClouds) {
          cl.x -= cfg.speed * 0.16 * dt;
          if (cl.x < -80) cl.x = W + 70;
          c2d.beginPath();
          c2d.arc(cl.x, cl.y, 18 * cl.s, 0, Math.PI * 2);
          c2d.arc(cl.x + 18 * cl.s, cl.y - 6 * cl.s, 22 * cl.s, 0, Math.PI * 2);
          c2d.arc(cl.x + 38 * cl.s, cl.y, 16 * cl.s, 0, Math.PI * 2);
          c2d.fill();
        }

        // 목표 비행 안내 점선 (구름 통로 중앙을 부드럽게 이음)
        if (gates.length) {
          c2d.save();
          c2d.setLineDash([7, 8]);
          c2d.strokeStyle = 'rgba(21, 93, 252, 0.28)';
          c2d.lineWidth = 3;
          c2d.beginPath();
          c2d.moveTo(ballX, ballY);
          for (const g of gates) {
            if (g.x + g.w > ballX) c2d.lineTo(g.x + g.w * 0.5, g.center);
          }
          c2d.stroke();
          c2d.restore();
        }

        // 구름 통로(위·아래 푹신한 구름)
        for (const g of gates) {
          const topH = Math.max(0, g.center - g.gap / 2);
          const botY = g.center + g.gap / 2;
          const botH = Math.max(0, H - 22 - botY);
          drawCloudBank(c2d, g.x, 0, g.w, topH, true, g.passed);
          drawCloudBank(c2d, g.x, botY, g.w, botH, false, g.passed);
        }

        // 바닥 물결
        c2d.beginPath();
        c2d.moveTo(0, H - 22);
        for (let x = 0; x <= W; x += 40) {
          const wy = H - 22 + (reducedMotion() ? 0 : Math.sin(x * 0.02 + wavePhase) * 3.5);
          c2d.lineTo(x, wy);
        }
        c2d.lineTo(W, H);
        c2d.lineTo(0, H);
        c2d.closePath();
        c2d.fillStyle = '#BFDBFE';
        c2d.fill();

        // 통과 기포
        for (let i = bubblesList.length - 1; i >= 0; i -= 1) {
          const b = bubblesList[i];
          b.y += b.vy * dt;
          b.life -= dt * 1.4;
          if (b.life <= 0) { bubblesList.splice(i, 1); continue; }
          c2d.beginPath();
          c2d.arc(b.x, b.y, b.r, 0, Math.PI * 2);
          c2d.strokeStyle = `rgba(21, 93, 252, ${b.life * 0.7})`;
          c2d.lineWidth = 2;
          c2d.stroke();
        }

        // 2D 도카 공 (점멸 대신 부드러운 보호 링)
        c2d.save();
        c2d.translate(ballX, ballY);
        if (invuln > 0) {
          c2d.beginPath();
          c2d.arc(0, 0, ballR + 7, 0, Math.PI * 2);
          c2d.strokeStyle = 'rgba(21, 93, 252, 0.38)';
          c2d.lineWidth = 3;
          c2d.stroke();
        }
        c2d.beginPath();
        c2d.arc(0, 0, ballR, 0, Math.PI * 2);
        c2d.fillStyle = '#155DFC';
        c2d.fill();
        c2d.fillStyle = '#FFFFFF';
        c2d.beginPath(); c2d.arc(-7, -3, 3.2, 0, Math.PI * 2); c2d.fill();
        c2d.beginPath(); c2d.arc(7, -3, 3.2, 0, Math.PI * 2); c2d.fill();
        c2d.beginPath();
        c2d.arc(0, 3, 7, 0.15 * Math.PI, 0.85 * Math.PI);
        c2d.strokeStyle = '#FFFFFF';
        c2d.lineWidth = 3;
        c2d.lineCap = 'round';
        c2d.stroke();
        c2d.restore();
      }

      raf = requestAnimationFrame(frame);
    };

    raf = requestAnimationFrame(frame);
  };

  const onKeyDown = (e) => {
    if (phase === 'play' && e.code === 'Space') {
      e.preventDefault();
      holding = true;
      root.querySelector('#gb-hold-pad')?.classList.add('is-holding');
    }
  };
  const onKeyUp = (e) => {
    if (phase === 'play' && e.code === 'Space') {
      holding = false;
      root.querySelector('#gb-hold-pad')?.classList.remove('is-holding');
    }
  };
  document.addEventListener('keydown', onKeyDown);
  document.addEventListener('keyup', onKeyUp);

  if (ctx.query.get('auto') === 'play') startPlay();
  else showStart();

  return () => {
    disposed = true;
    stopLoop();
    stopMic();
    document.removeEventListener('keydown', onKeyDown);
    document.removeEventListener('keyup', onKeyUp);
    if (cleanSlot) cleanSlot();
  };
}
