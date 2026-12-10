// P9-2 · 대화 만드는 중 (로딩 L1 물이 차오름 · 한 줄 문구)
import { button, esc } from '../components.js';
import { reducedMotion } from '../motion.js';
import { ensureP9CSS, p9State } from './p9-data.js';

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
    const h = str.length === 4 ? str[1] + str[1] + str[2] + str[2] + str[3] + str[3] : str.slice(1);
    const n = parseInt(h, 16);
    if (!Number.isNaN(n)) return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  const m = str.match(/[\d.]+/g);
  return m && m.length >= 3 ? [+m[0], +m[1], +m[2]] : fallback;
}

function readPalette() {
  const cs = getComputedStyle(document.documentElement);
  const v = (k) => cs.getPropertyValue(k).trim();
  const isBc2 = document.documentElement.dataset.theme === 'bc2' && document.documentElement.dataset.mascot !== 'd1';
  const bodyTop = parseColor(v('--doka-top'), [102, 164, 255]);
  const bodyBot = parseColor(v('--doka-bottom'), [21, 93, 252]);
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

export function render() {
  ensureP9CSS();
  const title = (p9State.prompt || '다음 주 치과 스케일링').trim();
  const shortTitle = title.length > 18 ? `${title.slice(0, 18)}…` : title;
  return `<div class="page p9-load-page" role="status" aria-live="polite" aria-label="맞춤 대화를 만드는 중">
    <canvas class="p9-load-cv" id="p9-load-cv" aria-hidden="true"></canvas>
    <div class="p9-load-head">
      <span class="p9-beta-badge">베타 동안 무료</span>
      <h1 class="p9-load-phrase">${esc(shortTitle)} 대화를 만들고 있어요</h1>
      <p class="p9-load-sub" id="p9-load-sub"></p>
      <div class="p9-load-pct num" role="progressbar" aria-label="대화 만들기 진행률" aria-valuemin="0" aria-valuemax="100" aria-valuenow="64" id="p9-load-bar">
        <span id="p9-load-pct">64</span><span class="loading-overlay__unit">%</span>
      </div>
    </div>
    <div class="p9-load-foot">
      ${button({ label: '바로 보기', variant: 'secondary', href: '#/practice/my-situation?made=1', id: 'btn-p9-load-skip' })}
    </div>
  </div>`;
}

export function mount(root, ctx) {
  const canvas = root.querySelector('#p9-load-cv');
  const c = canvas?.getContext('2d');
  const pctEl = root.querySelector('#p9-load-pct');
  const barEl = root.querySelector('#p9-load-bar');
  if (!canvas || !c) return undefined;

  const auto = ctx.query.get('auto') === '1';
  const reduced = reducedMotion();
  const fillSec = 1.5;
  const gen = auto ? p9State.genPromise : null;   // 서버가 대화를 만드는 중이면 끝날 때까지 기다린다
  let settled = !gen;
  if (gen) gen.finally(() => { settled = true; });
  const subEl = root.querySelector('#p9-load-sub');
  let W = 0; let H = 0; let dpr = 1;
  let raf = 0; let T = 0; let last = 0; let disposed = false;

  const bubbles = Array.from({ length: 24 }, (_, i) => ({
    x0: ((i * 73 + 29) % 100) / 100,
    yOff: (i * 37) % 160,
    r: 3 + (i % 5) * 2.1,
    vy: 56 + (i % 6) * 14,
    ph: i * 0.9,
  }));

  const resize = () => {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = window.innerWidth;
    H = window.innerHeight;
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
  };
  resize();
  window.addEventListener('resize', resize);

  const frontY = (x, t, lv) => lv + 7 * Math.sin(((x - 72 * t) * TAU) / 240) + 2.4 * Math.sin(((x + 36 * t) * TAU) / 104 + 1.2);
  const backY = (x, t, lv) => lv - 11 + 8.5 * Math.sin(((x + 42 * t) * TAU) / 310 + 2) + 2.2 * Math.sin(((x - 28 * t) * TAU) / 136 + 0.5);

  const wavePath = (fn, t, lv) => {
    const p = new Path2D();
    p.moveTo(-2, H + 2);
    for (let x = -2; x <= W + 8; x += 8) p.lineTo(x, fn(x, t, lv));
    p.lineTo(W + 8, H + 2);
    p.closePath();
    return p;
  };

  const draw = (t) => {
    const pal = readPalette();
    c.fillStyle = pal.bg;
    c.fillRect(0, 0, W, H);

    const prog = auto ? Math.min(easeIO(t / fillSec), settled ? 1 : 0.92) : 0.64;
    const lv = lerp(0.84 * H, 0.44 * H, prog);

    const gb = c.createLinearGradient(0, lv - 10, 0, lv + 320);
    gb.addColorStop(0, rgba(pal.tone(0.64), 0.92));
    gb.addColorStop(1, rgba(pal.tone(0.46), 0.92));
    c.fillStyle = gb;
    c.fill(wavePath(backY, t, lv));

    const cx = W / 2;
    const s = window.matchMedia('(min-width: 1024px) and (orientation: landscape), (min-width: 1367px)').matches ? 0.86 : 0.72;
    const surf = frontY(cx, t, lv);
    const slope = (frontY(cx + 18, t, lv) - frontY(cx - 18, t, lv)) / 36;
    const bob = reduced ? 0 : Math.sin(t * 2.3) * 3;
    const by = surf + 0.16 * 192 * s + bob;
    const rot = Math.atan(slope) * 0.9 + (reduced ? 0 : Math.sin(t * 1.7 + 0.5) * 0.025);
    const breathe = reduced ? 0 : 0.014 * Math.sin(t * 2.3 + 1);
    if (BODY_PATH) drawDoka(c, pal, cx, by, s, { rot, sx: 1 + breathe, sy: 1 - breathe, open: 1 });

    const gf = c.createLinearGradient(0, lv - 8, 0, lv + 420);
    gf.addColorStop(0, rgba(pal.tone(0.46), 0.9));
    gf.addColorStop(1, rgba(pal.tone(0.32), 0.9));
    c.fillStyle = gf;
    c.fill(wavePath(frontY, t, lv));

    c.beginPath();
    for (let x = -2; x <= W + 8; x += 8) {
      const y = frontY(x, t, lv);
      if (x === -2) c.moveTo(x, y); else c.lineTo(x, y);
    }
    c.strokeStyle = 'rgba(255,255,255,0.72)';
    c.lineWidth = 2;
    c.stroke();

    c.lineWidth = 1.6;
    bubbles.forEach((b) => {
      const span = Math.max(120, H - lv + 20);
      const y = H - (((t * b.vy + b.yOff) % span));
      if (y < lv + 8) return;
      const x = 18 + b.x0 * (W - 36) + Math.sin(t * 2.2 + b.ph) * 4;
      c.beginPath();
      c.arc(x, y, b.r, 0, TAU);
      c.fillStyle = 'rgba(255,255,255,0.22)';
      c.fill();
      c.strokeStyle = 'rgba(255,255,255,0.9)';
      c.stroke();
    });

    const pct = Math.round(prog * 100);
    if (subEl && !settled && t > 7) subEl.textContent = '조금 더 걸려요. 곧 보여 드릴게요';
    if (pctEl) pctEl.textContent = String(pct);
    barEl?.setAttribute('aria-valuenow', String(pct));
  };

  if (reduced) {
    draw(0);
    let timer = 0;
    if (auto) {
      const go = () => { timer = window.setTimeout(() => { if (!disposed) ctx.go('#/practice/my-situation?made=1'); }, 750); };
      if (gen) gen.finally(go); else go();
    }
    return () => {
      disposed = true;
      clearTimeout(timer);
      window.removeEventListener('resize', resize);
    };
  }

  const frame = (now) => {
    if (disposed) return;
    if (!last) last = now;
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    T += dt;
    draw(T);
    if (auto && settled && T >= fillSec + 0.25) {
      ctx.go('#/practice/my-situation?made=1');
      return;
    }
    raf = requestAnimationFrame(frame);
  };
  raf = requestAnimationFrame(frame);

  return () => {
    disposed = true;
    cancelAnimationFrame(raf);
    window.removeEventListener('resize', resize);
  };
}
