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
 * 첫 로딩 화면을 보여 주고 끝나면 resolve한다.
 * @param {object} [o]
 * @param {number} [o.fillSec=1.8] 물이 차오르는 시간(초)
 * @param {number} [o.coverSec=0.55] 다 찬 뒤 화면을 덮는 시간(초)
 */
export function showLoading({ fillSec = 1.8, coverSec = 0.55 } = {}) {
  return new Promise((resolve) => {
    const existing = document.querySelector('.loading-overlay');
    if (existing) existing.remove();

    const reduced = reducedMotion();
    const wrap = document.createElement('div');
    wrap.className = 'loading-overlay';
    wrap.setAttribute('role', 'status');
    wrap.setAttribute('aria-live', 'polite');
    wrap.setAttribute('aria-label', '립랩 불러오는 중');
    wrap.innerHTML = `
      <canvas class="loading-overlay__cv" aria-hidden="true"></canvas>
      <div class="loading-overlay__head">
        <div class="loading-overlay__brand"><img class="loading-overlay__logo" src="../brand/lockup-ko.svg" alt="립랩" /></div>
        <p class="loading-overlay__phrase">오늘 연습을 준비하고 있어요</p>
        <div class="loading-overlay__pct num" role="progressbar" aria-label="준비 진행률" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${reduced ? 50 : 0}">
          <span data-pct>${reduced ? 50 : 0}</span><span class="loading-overlay__unit">%</span>
        </div>
      </div>
      <button type="button" class="loading-overlay__skip" data-skip>바로 들어가기</button>
    `;
    document.body.appendChild(wrap);

    const canvas = wrap.querySelector('canvas');
    const ctx = canvas.getContext('2d');
    const numEl = wrap.querySelector('[data-pct]');
    const barEl = wrap.querySelector('[role="progressbar"]');
    let W = 0; let H = 0; let dpr = 1;
    let raf = 0; let done = false; let T = 0; let last = 0;
    const rand = rng(1207);
    const bubbles = [];
    const drops = [];
    let acc = 0;
    const BLINK = [0.68, 1.52];
    const total = fillSec + coverSec;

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

    const fillLevel = (t) => (reduced ? lerp(0.86 * H, 0.44 * H, 0.5) : lerp(0.86 * H, 0.44 * H, easeIO(t / fillSec)));
    const level = (t) => (reduced ? fillLevel(t) : lerp(fillLevel(t), -0.22 * H, easeIO((t - fillSec) / coverSec)));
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

    const step = (dt, t) => {
      const p = easeIO(t / fillSec);
      const rate = t < fillSec + 0.25 ? 10 + 8 * p : 5;
      acc += rate * dt;
      while (acc >= 1) {
        acc -= 1;
        if (bubbles.length < 56) {
          const r = 2.5 + 11 * Math.pow(rand(), 2);
          const lv = level(t);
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
        const lim = frontY(b.x, t, level(t));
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

    const draw = (t) => {
      const pal = readPalette();
      ctx.fillStyle = pal.bg;
      ctx.fillRect(0, 0, W, H);
      const lv = level(t);
      const fl = fillLevel(t);
      const cover = reduced ? 0 : easeIO((t - fillSec) / coverSec);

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
      const fa = 0.88 + 0.12 * cover;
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

    const finish = () => {
      if (done) return;
      done = true;
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', resize);
      wrap.classList.add('is-leaving');
      setTimeout(() => { wrap.remove(); resolve(); }, reduced ? 0 : 280);
    };

    wrap.querySelector('[data-skip]').addEventListener('click', finish);

    if (reduced) {
      draw(0);
      setTimeout(finish, 700);
      return;
    }

    // 미리 몇 틱 채워서 시작하자마자 물속 기포가 보이게
    for (let i = 0; i < 40; i++) step(1 / 60, 0);

    const frame = (now) => {
      if (done) return;
      if (!last) last = now;
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      T += dt;
      step(dt, T);
      draw(T);
      const pct = Math.round(easeIO(T / fillSec) * 100);
      numEl.textContent = pct;
      barEl.setAttribute('aria-valuenow', pct);
      if (T >= total) { finish(); return; }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
  });
}
