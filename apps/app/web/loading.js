// 립랩 5바퀴 · 첫 로딩 화면 (round4/loading2 L1 「물이 차오른다」 기반)
// - 도카가 차오르는 물결 위에 떠서 오르내리고, 물속 기포가 수면에서 톡 터진다.
// - 색은 현재 테마(--c-bg, --c-ink, --doka-*, --c-accent)를 그대로 따라간다.
// - prefers-reduced-motion이면 50% 정지 장면을 잠깐 보여 준 뒤 넘어간다.
// - 화면 아무 곳이나 누르면 바로 건너뛸 수 있다.

import { reducedMotion } from './motion.js';

const TAU = Math.PI * 2;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
const easeIO = (x) => { const c = clamp(x, 0, 1); return 0.5 - 0.5 * Math.cos(Math.PI * c); };
const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const rgba = (c, a = 1) => `rgba(${Math.round(c[0])},${Math.round(c[1])},${Math.round(c[2])},${a})`;
const WHITE = [255, 255, 255];

function parseColor(s, fallback = [21, 93, 252]) {
  const str = String(s || '').trim();
  if (str.startsWith('#')) {
    const h = str.length === 4
      ? str[1] + str[1] + str[2] + str[2] + str[3] + str[3]
      : str.slice(1);
    const n = parseInt(h, 16);
    if (!Number.isNaN(n)) return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  const m = str.match(/[\d.]+/g);
  return m && m.length >= 3 ? [+m[0], +m[1], +m[2]] : fallback;
}

function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function readPalette() {
  const cs = getComputedStyle(document.documentElement);
  const v = (k) => cs.getPropertyValue(k).trim();
  const isBc2 = document.documentElement.dataset.theme === 'bc2' && document.documentElement.dataset.mascot !== 'd1';
  const bodyTop = parseColor(v('--doka-top'), [102, 164, 255]);
  const bodyBot = parseColor(v('--doka-bottom'), [21, 93, 252]);
  // BC2는 몸이 먹색이므로 물빛은 소리색(--c-accent)을 쓴다. 나머지는 도카 주색을 쓴다.
  const waterBase = isBc2 ? parseColor(v('--c-accent'), [0, 132, 209]) : bodyBot;
  return {
    bg: v('--c-bg') || '#F3F4F6',
    bodyTop,
    bodyBot,
    eye: v('--doka-eye') || '#101828',
    catchOp: parseFloat(v('--doka-catch')) || 0,
    hlOp: parseFloat(v('--doka-hl')) || 0.42,
    smile: v('--doka-smile') || '#FFFFFF',
    cheek: v('--doka-cheek') || '#FFFFFF',
    cheekOp: parseFloat(v('--doka-cheek-op')) || 0.34,
    tone: (t) => mix(waterBase, WHITE, t),
  };
}

const BODY_PATH = typeof Path2D !== 'undefined'
  ? new Path2D('M24 108C24 57.2 65.2 16 116 16H132C178.4 16 216 53.6 216 100V112C216 165 173 208 120 208H112C63.4 208 24 168.6 24 120V108Z')
  : null;
const MOUTH_PATH = typeof Path2D !== 'undefined'
  ? new Path2D('M94 145C102 171 138 171 146 145')
  : null;

function drawDoka(c, pal, cx, by, s, { rot, sx, sy, open }) {
  c.save();
  c.translate(cx, by);
  if (rot) c.rotate(rot);
  c.scale(s * sx, s * sy);
  c.translate(-120, -208);

  const g = c.createLinearGradient(44, 24, 194, 196);
  g.addColorStop(0, rgba(pal.bodyTop));
  g.addColorStop(1, rgba(pal.bodyBot));
  c.fillStyle = g;
  c.fill(BODY_PATH);

  c.save();
  c.translate(78, 56);
  c.rotate((-32 * Math.PI) / 180);
  c.scale(40, 22);
  const hl = c.createRadialGradient(0, 0, 0, 0, 0, 1);
  hl.addColorStop(0, `rgba(255,255,255,${pal.hlOp})`);
  hl.addColorStop(0.65, 'rgba(255,255,255,0.12)');
  hl.addColorStop(1, 'rgba(255,255,255,0)');
  c.fillStyle = hl;
  c.beginPath(); c.arc(0, 0, 1, 0, TAU); c.fill();
  c.restore();

  c.save();
  c.globalAlpha = pal.cheekOp;
  c.fillStyle = pal.cheek;
  c.beginPath(); c.arc(57, 118, 12, 0, TAU); c.fill();
  c.beginPath(); c.arc(183, 118, 12, 0, TAU); c.fill();
  c.restore();

  for (const ex of [96, 144]) {
    c.save();
    c.translate(ex, 106);
    c.scale(1, open);
    c.fillStyle = pal.eye;
    c.beginPath(); c.arc(0, 0, 15, 0, TAU); c.fill();
    if (pal.catchOp > 0) {
      c.fillStyle = `rgba(255,255,255,${pal.catchOp})`;
      c.beginPath(); c.arc(-4.8, -4.8, 4.2, 0, TAU); c.fill();
    }
    c.restore();
  }

  c.strokeStyle = pal.smile;
  c.lineWidth = 11.5;
  c.lineCap = 'round';
  c.stroke(MOUTH_PATH);
  c.restore();
}

function blinkOpen(T, times) {
  for (const at of times) {
    const d = T - at;
    if (d >= 0 && d < 0.18) return 1 - 0.92 * Math.sin((d / 0.18) * Math.PI);
  }
  return 1;
}


/**
 * 물 차오름 장면(캔버스). 첫 로딩 화면과 '다 불러온 뒤 들어가는' 로딩 화면이 같이 쓴다.
 * frame(dt, T, f, cover): f(0~1) = 물이 찬 정도, cover(0~1) = 다 찬 뒤 화면을 덮는 정도.
 */
function createWaterScene(canvas, { reduced = false } = {}) {
  const ctx = canvas.getContext('2d');
  let W = 0; let H = 0; let dpr = 1;
  const rand = rng(1207);
  const bubbles = [];
  const drops = [];
  let acc = 0;
  const BLINK = [0.68, 1.52];

  const resize = () => {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = window.innerWidth;
    H = window.innerHeight;
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  };
  resize();
  window.addEventListener('resize', resize);

  const fillLevel = (f) => lerp(0.86 * H, 0.44 * H, clamp(f, 0, 1));
  const levelOf = (f, cover) => lerp(fillLevel(f), -0.22 * H, clamp(cover, 0, 1));
  const frontY = (x, t, lv) => lv + 6.5 * Math.sin(((x - 75 * t) * TAU) / 230) + 2.2 * Math.sin(((x + 38 * t) * TAU) / 97 + 1.3);
  const backY = (x, t, lv) => lv - 10 + 8 * Math.sin(((x + 44 * t) * TAU) / 320 + 2) + 2.4 * Math.sin(((x - 30 * t) * TAU) / 130 + 0.4);

  const wavePath = (fn, t, lv) => {
    const p = new Path2D();
    p.moveTo(-2, H + 2);
    for (let x = -2; x <= W + 8; x += 8) p.lineTo(x, fn(x, t, lv));
    p.lineTo(W + 8, H + 2);
    p.closePath();
    return p;
  };

  const step = (dt, t, f, cover) => {
    const rate = cover <= 0 ? 10 + 8 * f : 5;
    const lv = levelOf(f, cover);
    acc += rate * dt;
    while (acc >= 1) {
      acc -= 1;
      if (bubbles.length < 56) {
        const r = 2.5 + 11 * Math.pow(rand(), 2);
        const y0 = rand() < 0.5 ? H + r + rand() * 12 : Math.min(H + r, lv + 26 + rand() * 150);
        bubbles.push({ x0: 14 + rand() * (W - 28), x: 0, y: y0, r, r0: r, vy: 80 + r * 9 + rand() * 30, ph: rand() * TAU, wf: 1.8 + rand() * 2.2, wa: 1.5 + rand() * 3.5, age: 0, pop: -1, py: 0 });
      }
    }
    for (let i = bubbles.length - 1; i >= 0; i--) {
      const b = bubbles[i];
      if (b.pop >= 0) {
        b.pop += dt;
        if (b.pop > 0.22) bubbles.splice(i, 1);
        continue;
      }
      b.age += dt;
      b.y -= b.vy * dt;
      b.r = b.r0 * (1 + 0.12 * Math.min(1, b.age / 3));
      b.x = b.x0 + Math.sin(b.age * b.wf + b.ph) * b.wa;
      const lim = frontY(b.x, t, lv);
      if (b.y - b.r * 0.55 <= lim) {
        b.pop = 0; b.py = b.y;
        if (b.r0 >= 4.5) {
          for (let k = 0; k < 2; k++) {
            drops.push({ x: b.x + (rand() - 0.5) * b.r, y: lim, vx: (rand() - 0.5) * 70, vy: -(70 + rand() * 80), r: 1.4 + rand() * 1.3, age: 0 });
          }
        }
      }
    }
    for (let i = drops.length - 1; i >= 0; i--) {
      const d = drops[i];
      d.age += dt; d.vy += 500 * dt; d.x += d.vx * dt; d.y += d.vy * dt;
      if (d.age > 0.4) drops.splice(i, 1);
    }
  };

  const draw = (t, f, cover) => {
    const pal = readPalette();
    ctx.fillStyle = pal.bg;
    ctx.fillRect(0, 0, W, H);
    const lv = levelOf(f, cover);
    const fl = fillLevel(f);

    const gb = ctx.createLinearGradient(0, lv - 10, 0, lv + 320);
    gb.addColorStop(0, rgba(pal.tone(0.64), 0.92));
    gb.addColorStop(1, rgba(pal.tone(0.46), 0.92));
    ctx.fillStyle = gb;
    ctx.fill(wavePath(backY, t, lv));

    const cx = W / 2;
    const s = window.matchMedia('(min-width: 1024px) and (orientation: landscape), (min-width: 1367px)').matches ? 0.84 : 0.72;
    const surf = frontY(cx, t, fl);
    const slope = (frontY(cx + 18, t, fl) - frontY(cx - 18, t, fl)) / 36;
    const bob = reduced ? 0 : Math.sin(t * 2.3) * 3;
    const by = surf + 0.16 * 192 * s + bob;
    const rot = Math.atan(slope) * 0.9 + (reduced ? 0 : Math.sin(t * 1.7 + 0.5) * 0.025);
    const breathe = reduced ? 0 : 0.014 * Math.sin(t * 2.3 + 1);
    if (BODY_PATH) drawDoka(ctx, pal, cx, by, s, { rot, sx: 1 + breathe, sy: 1 - breathe, open: reduced ? 1 : blinkOpen(t, BLINK) });

    const gf = ctx.createLinearGradient(0, lv - 8, 0, lv + 420);
    const fa = 0.88 + 0.12 * clamp(cover, 0, 1);
    gf.addColorStop(0, rgba(pal.tone(0.46), fa));
    gf.addColorStop(1, rgba(pal.tone(0.32), fa));
    ctx.fillStyle = gf;
    ctx.fill(wavePath(frontY, t, lv));

    ctx.beginPath();
    for (let x = -2; x <= W + 8; x += 8) {
      const y = frontY(x, t, lv);
      if (x === -2) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.strokeStyle = 'rgba(255,255,255,0.7)';
    ctx.lineWidth = 2; ctx.lineJoin = 'round';
    ctx.stroke();

    if (!reduced) {
      ctx.lineWidth = 1.6;
      for (const b of bubbles) {
        ctx.beginPath();
        if (b.pop < 0) {
          ctx.arc(b.x, b.y, b.r, 0, TAU);
          ctx.fillStyle = 'rgba(255,255,255,0.2)'; ctx.fill();
          ctx.strokeStyle = 'rgba(255,255,255,0.92)'; ctx.stroke();
        } else {
          const e = b.pop / 0.22;
          ctx.globalAlpha = 1 - e;
          ctx.arc(b.x, b.py, b.r * (1 + 0.85 * (1 - (1 - e) * (1 - e))), 0, TAU);
          ctx.strokeStyle = rgba(pal.tone(0.22), 0.85); ctx.stroke();
          ctx.globalAlpha = 1;
        }
      }
      ctx.fillStyle = rgba(pal.tone(0.42));
      for (const d of drops) {
        ctx.globalAlpha = 1 - d.age / 0.4;
        ctx.beginPath(); ctx.arc(d.x, d.y, d.r, 0, TAU); ctx.fill();
      }
      ctx.globalAlpha = 1;
    }
  };

  return {
    frame(dt, t, f, cover = 0) {
      if (!reduced) step(dt, t, f, cover);
      draw(t, f, cover);
    },
    /** 미리 몇 틱 채워서 시작하자마자 물속 기포가 보이게 */
    prime(f = 0) { if (!reduced) for (let i = 0; i < 40; i++) step(1 / 60, 0, f, 0); },
    destroy() { window.removeEventListener('resize', resize); },
  };
}

function overlayMarkup({ phrase, pct, skip }) {
  return `
      <canvas class="loading-overlay__cv" aria-hidden="true"></canvas>
      <div class="loading-overlay__head">
        <div class="loading-overlay__brand"><img class="loading-overlay__logo" src="./brand/lockup-ko.svg" alt="립랩" /></div>
        <p class="loading-overlay__phrase">${phrase}</p>
        <div class="loading-overlay__pct num" role="progressbar" aria-label="준비 진행률" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pct}">
          <span data-pct>${pct}</span><span class="loading-overlay__unit">%</span>
        </div>
      </div>
      <button type="button" class="loading-overlay__skip" data-skip${skip ? '' : ' hidden'}>바로 들어가기</button>
    `;
}

/**
 * 첫 로딩 화면을 보여 주고 끝나면 resolve한다.
 * @param {object} [o]
 * @param {number} [o.fillSec=1.8] 물이 차오르는 시간(초)
 * @param {number} [o.coverSec=0.55] 다 찬 뒤 화면을 덮는 시간(초)
 */
export function showLoading({ fillSec = 1.8, coverSec = 0.55 } = {}) {
  return new Promise((resolve) => {
    const existing = document.querySelector('.loading-overlay:not(.loading-overlay--gate)');
    if (existing) existing.remove();

    const reduced = reducedMotion();
    const wrap = document.createElement('div');
    wrap.className = 'loading-overlay';
    wrap.setAttribute('role', 'status');
    wrap.setAttribute('aria-live', 'polite');
    wrap.setAttribute('aria-label', '립랩 불러오는 중');
    wrap.innerHTML = overlayMarkup({ phrase: '오늘 연습을 준비하고 있어요', pct: reduced ? 50 : 0, skip: true });
    document.body.appendChild(wrap);

    const scene = createWaterScene(wrap.querySelector('canvas'), { reduced });
    const numEl = wrap.querySelector('[data-pct]');
    const barEl = wrap.querySelector('[role="progressbar"]');
    let raf = 0; let done = false; let T = 0; let last = 0;
    const total = fillSec + coverSec;

    const finish = () => {
      if (done) return;
      done = true;
      cancelAnimationFrame(raf);
      scene.destroy();
      wrap.classList.add('is-leaving');
      setTimeout(() => { wrap.remove(); resolve(); }, reduced ? 0 : 280);
    };

    wrap.querySelector('[data-skip]').addEventListener('click', finish);

    if (reduced) {
      scene.frame(0, 0, 0.5, 0);
      setTimeout(finish, 700);
      return;
    }

    scene.prime(0);

    const frame = (now) => {
      if (done) return;
      if (!last) last = now;
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      T += dt;
      const f = easeIO(T / fillSec);
      scene.frame(dt, T, f, easeIO((T - fillSec) / coverSec));
      const pct = Math.round(f * 100);
      numEl.textContent = pct;
      barEl.setAttribute('aria-valuenow', pct);
      if (T >= total) { finish(); return; }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
  });
}

/* ───────────────────────────────────────────────────────────────
 * 다 불러온 뒤에 들어가는 로딩 화면(로드 게이트)
 * - 3D 얼굴처럼 '반쯤 된 상태'를 보이면 안 되는 화면이 열면, 같은 물 차오름 화면이 화면 전체를 덮는다.
 * - 물은 실제 진행률(받은 바이트·단계)만큼 차오른다. 모두 done() 하면 끝까지 차고 덮은 뒤 걷힌다.
 * - 같은 순간에 여러 곳이 열면(얼굴 두 개 등) 한 화면을 같이 쓰고, 진행률은 평균이다.
 * - 아주 빨리 끝나면(캐시) 덮는 움직임 없이 짧게 걷는다. 움직임 줄이기면 물 높이만 바뀐다.
 * - 오래 걸리면(15초) '바로 들어가기'가 나온다.
 * ─────────────────────────────────────────────────────────────── */
const gateState = { el: null, scene: null, handles: new Set(), raf: 0, waiters: [], closing: false, t0: 0, f: 0, T: 0, last: 0, cover: 0, skipTimer: 0, reduced: false };

function gateTarget() {
  const hs = [...gateState.handles];
  if (!hs.length) return 1;
  return hs.reduce((s, h) => s + (h.finished ? 1 : h.p), 0) / hs.length;
}

function gateResolveWaiters() {
  const ws = gateState.waiters.splice(0);
  ws.forEach((fn) => { try { fn(); } catch { /* */ } });
  try { window.dispatchEvent(new CustomEvent('liplab:gate-clear')); } catch { /* */ }
}

/** 덮개가 떠 있는 동안 뒤 화면(#app)은 누르기·Tab·화면 읽기에서 빠진다(QAA11Y 2). 덮개는 body 바로 아래라 영향 없음 */
function setAppInert(on) {
  const app = document.getElementById('app'); if (!app) return;
  if (on) { app.inert = true; app.setAttribute('aria-hidden', 'true'); if (app.contains(document.activeElement)) document.activeElement.blur?.(); }
  else { app.inert = false; app.removeAttribute('aria-hidden'); }
}

function gateRemove() {
  const g = gateState;
  cancelAnimationFrame(g.raf); g.raf = 0;
  clearTimeout(g.skipTimer);
  g.scene?.destroy();
  const el = g.el;
  g.el = null; g.scene = null; g.closing = false; g.cover = 0; g.f = 0; g.T = 0; g.last = 0;
  g.handles.clear();
  document.documentElement.classList.remove('gate-open');
  setAppInert(false);
  if (el) {
    const fast = g.reduced || performance.now() - g.t0 < 450;
    el.classList.add(fast ? 'is-leaving-fast' : 'is-leaving');
    el.setAttribute('aria-busy', 'false');
    setTimeout(() => el.remove(), g.reduced ? 0 : fast ? 160 : 280);
  }
  gateResolveWaiters();
}

function gateCheck() {
  const g = gateState;
  if (!g.el || g.closing) return;
  const hs = [...g.handles];
  if (hs.length && hs.every((h) => h.finished)) {
    g.closing = true;
    // 아주 빨리 끝났거나(캐시) 움직임 줄이기면 덮는 움직임 없이 바로 걷는다
    if (g.reduced || performance.now() - g.t0 < 450) gateRemove();
  } else if (!hs.length) {
    gateRemove();
  }
}

function gateFrame(now) {
  const g = gateState;
  if (!g.el) return;
  if (!g.last) g.last = now;
  const dt = Math.min(0.05, (now - g.last) / 1000);
  g.last = now;
  g.T += dt;
  const target = gateTarget();
  // 물 높이는 진행률을 부드럽게 따라가고 내려가지 않는다
  g.f = Math.max(g.f, g.f + (target - g.f) * Math.min(1, dt * 7));
  if (g.closing && target >= 1 && g.f > 0.985) g.f = 1;
  if (g.closing && g.f >= 1) g.cover = Math.min(1, g.cover + dt / 0.42);
  g.scene.frame(dt, g.T, g.f, easeIO(g.cover));
  const pct = Math.round(g.f * 100);
  const num = g.el.querySelector('[data-pct]');
  if (num && num.textContent !== String(pct)) {
    num.textContent = pct;
    g.el.querySelector('[role="progressbar"]')?.setAttribute('aria-valuenow', pct);
  }
  if (g.cover >= 1) { gateRemove(); return; }
  g.raf = requestAnimationFrame(gateFrame);
}

function gateMount(phrase) {
  const g = gateState;
  if (g.el) return;
  g.reduced = reducedMotion();
  g.t0 = performance.now();
  const el = document.createElement('div');
  el.className = 'loading-overlay loading-overlay--gate';
  el.setAttribute('role', 'status');
  el.setAttribute('aria-live', 'polite');
  el.setAttribute('aria-busy', 'true');
  el.setAttribute('aria-label', phrase);
  el.innerHTML = overlayMarkup({ phrase, pct: 0, skip: false });
  document.body.appendChild(el);
  document.documentElement.classList.add('gate-open');
  setAppInert(true);
  g.el = el;
  g.scene = createWaterScene(el.querySelector('canvas'), { reduced: g.reduced });
  g.scene.prime(0);
  g.scene.frame(0, 0, 0, 0); // 붙이자마자 한 장 그려 둔다(첫 rAF 전에 빈 바탕이 보이지 않게)
  const skip = el.querySelector('[data-skip]');
  skip.addEventListener('click', () => {
    g.handles.forEach((h) => { h.finished = true; });
    gateRemove();
  });
  g.skipTimer = setTimeout(() => { if (g.el === el) skip.hidden = false; }, 15000);
  g.raf = requestAnimationFrame(gateFrame);
}

/**
 * 로딩 게이트 열기. 돌려주는 손잡이로 진행률(0~1)을 알리고, 다 되면 done(), 그만두면 cancel().
 * @param {{ phrase?: string }} [o]
 */
export function openGate({ phrase = '입 모양을 볼 얼굴을 준비하고 있어요' } = {}) {
  if (typeof document === 'undefined') return { set() {}, done() {}, cancel() {} };
  const g = gateState;
  if (g.el && g.closing) {
    // 걷히는 중에 새로 열리면 이어서 쓴다(다시 덮는다)
    g.closing = false; g.cover = 0;
  }
  gateMount(phrase);
  const h = { p: 0, finished: false };
  g.handles.add(h);
  return {
    set(p) { if (!h.finished) h.p = Math.max(h.p, clamp(Number(p) || 0, 0, 0.99)); },
    done() { h.finished = true; h.p = 1; gateCheck(); },
    cancel() { g.handles.delete(h); gateCheck(); },
  };
}

/** 게이트가 열려 있으면 다 걷힌 뒤에, 아니면 바로 resolve */
export function whenGateClear() {
  if (!gateState.el) return Promise.resolve();
  return new Promise((r) => gateState.waiters.push(r));
}

export const isGateOpen = () => !!gateState.el;

/**
 * 기다리는 일 하나를 게이트로 덮는다. 0.3초 안에 끝나면 아예 띄우지 않는다(깜빡임 방지).
 * progress(fn) 를 받는 일이면 진행률도 물 높이로 보인다.
 * @template T
 * @param {(set: (p:number)=>void) => Promise<T>} work
 * @param {{ phrase?: string, delayMs?: number }} [o]
 * @returns {Promise<T>}
 */
export async function withGate(work, { phrase = '준비하고 있어요', delayMs = 300 } = {}) {
  let h = null; let p = 0;
  const set = (v) => { p = v; h?.set(v); };
  const timer = setTimeout(() => { h = openGate({ phrase }); h.set(p); }, delayMs);
  try {
    const out = await work(set);
    clearTimeout(timer);
    if (h) { h.done(); await whenGateClear(); }
    return out;
  } catch (e) {
    clearTimeout(timer);
    h?.cancel();
    throw e;
  }
}
