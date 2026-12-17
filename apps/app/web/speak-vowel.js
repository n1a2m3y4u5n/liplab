// 말하기 4단계 '모음 만들기'의 소리 계산(화면 없이 node 로도 시험한다: speak-vowel.test.mjs)
// - 마이크 한 토막 → 목소리인지(크기·주기) → LPC(선형 예측)로 포먼트 F1·F2 → 모음 지도 위 점
// - 사람마다 성도 길이가 달라(남녀·아이) 처음에 '아' 한 번으로 배율 k 를 맞춘다(한 배율로 늘리고 줄이는 성도 길이 맞춤)
// - 기준값: 양병곤(1996) 서울말 성인 남성 평균 포먼트(Journal of Phonetics 24, 245-261). 판정은 '참고'일 뿐이다.

/**
 * 기준 모음(성인 남성 크기로 맞춘 값, Hz). ㅏ·ㅣ 는 양병곤(1996) 남성 평균 그대로,
 * ㅜ·ㅓ·ㅡ 는 양병곤(1996) 남성 평균과 립랩 합성 음성(요즘 서울말, '아'로 맞춤)의 기하 평균.
 * 요즘 서울말은 ㅜ·ㅓ 의 F2 가 1996년 값보다 낮아(뒤로 감) 옛 값만 쓰면 ㅓ 가 ㅜ 로 잡혔다(speak-vowel.test.mjs).
 * ㅗ 는 넣지 않는다: 여성 화자의 ㅗ·ㅜ 는 F1·F2 가 거의 겹친다(변희경 2018, 음성음운형태론연구·말소리와 음성과학 10(2)).
 */
export const VOWELS = {
  'ㅏ': { f1: 738, f2: 1372, say: '아' },
  'ㅣ': { f1: 330, f2: 2280, say: '이' },
  'ㅜ': { f1: 322, f2: 759, say: '우' },
  'ㅓ': { f1: 492, f2: 877, say: '어' },
  'ㅡ': { f1: 344, f2: 1337, say: '으' },
};
export const BASE_SET = ['ㅏ', 'ㅣ', 'ㅜ'];
export const MORE_SET = ['ㅓ', 'ㅡ'];
export const ALL_SET = [...BASE_SET, ...MORE_SET];
/** '아' 로 맞추는 배율(F1·F2 따로)의 범위: 성인 남성 1 근처, 여성 0.75~0.85, 아이 0.6~0.7 */
export const K_RANGE = [0.55, 1.2];
export const K_DEFAULT = { k1: 0.8, k2: 0.86 };
/** 목표 칸 안으로 볼 거리(로그 포먼트 공간). 가장 가까운 모음이 목표여야 하고, 그 거리가 이 안이어야 한다 */
export const NEAR = 0.3;
export const HOLD_MS = 700;

/* ───────── 신호 처리 ───────── */
const TARGET_SR = 11025;

/** 낮은 주파수만 남기고 솎아 낸다(창 씌운 sinc 31탭). 돌려주는 값: { x, sr } */
export function decimate(buf, sr) {
  const d = Math.max(1, Math.round(sr / TARGET_SR));
  if (d === 1) return { x: Float64Array.from(buf), sr };
  const taps = 31; const half = (taps - 1) / 2; const fc = 0.45 / d; const h = new Float64Array(taps);
  let sum = 0;
  for (let i = 0; i < taps; i += 1) {
    const n = i - half; const w = 0.54 - 0.46 * Math.cos((2 * Math.PI * i) / (taps - 1));
    h[i] = (n === 0 ? 2 * fc : Math.sin(2 * Math.PI * fc * n) / (Math.PI * n)) * w; sum += h[i];
  }
  for (let i = 0; i < taps; i += 1) h[i] /= sum;
  const out = new Float64Array(Math.floor((buf.length - taps) / d));
  for (let j = 0; j < out.length; j += 1) {
    let acc = 0; const o = j * d;
    for (let i = 0; i < taps; i += 1) acc += buf[o + i] * h[i];
    out[j] = acc;
  }
  return { x: out, sr: sr / d };
}

/** 소리 크기(RMS) */
export function rmsOf(buf) { let e = 0; for (let i = 0; i < buf.length; i += 1) e += buf[i] * buf[i]; return Math.sqrt(e / Math.max(1, buf.length)); }

/** 목소리 주기가 또렷한 정도(0~1)와 높이(Hz). 자기 상관 */
export function voicing(x, sr) {
  const lo = Math.floor(sr / 450); const hi = Math.min(x.length - 2, Math.floor(sr / 70));
  let e0 = 0; for (let i = 0; i < x.length; i += 1) e0 += x[i] * x[i];
  if (e0 <= 0) return { clarity: 0, hz: 0 };
  let best = 0; let lag = 0;
  for (let l = lo; l <= hi; l += 1) {
    let r = 0; let e1 = 0; let e2 = 0;
    for (let i = 0; i + l < x.length; i += 1) { r += x[i] * x[i + l]; e1 += x[i] * x[i]; e2 += x[i + l] * x[i + l]; }
    const c = r / Math.sqrt(e1 * e2 || 1);
    if (c > best) { best = c; lag = l; }
  }
  return { clarity: best, hz: lag ? sr / lag : 0 };
}

/** LPC 계수(레빈슨-더빈). a[0]=1 */
export function lpc(x, order) {
  const n = x.length; const r = new Float64Array(order + 1);
  for (let k = 0; k <= order; k += 1) { let s = 0; for (let i = 0; i + k < n; i += 1) s += x[i] * x[i + k]; r[k] = s; }
  r[0] *= 1 + 1e-9; // 아주 작은 잡음 바닥(수치 안정)
  if (r[0] <= 0) return null;
  let a = new Float64Array(order + 1); a[0] = 1; let err = r[0];
  for (let i = 1; i <= order; i += 1) {
    let acc = r[i]; for (let j = 1; j < i; j += 1) acc += a[j] * r[i - j];
    const k = -acc / err; const na = Float64Array.from(a);
    for (let j = 1; j < i; j += 1) na[j] = a[j] + k * a[i - j];
    na[i] = k; a = na; err *= 1 - k * k;
    if (err <= 0) return null;
  }
  return a;
}

/** 다항식 z^p + a1 z^(p-1) + … + ap 의 근(뒤랑-케르너) */
export function roots(a) {
  const p = a.length - 1; if (p < 1) return [];
  const re = new Float64Array(p); const im = new Float64Array(p);
  for (let i = 0; i < p; i += 1) { const ang = (2 * Math.PI * i) / p + 0.4; re[i] = 0.9 * Math.cos(ang); im[i] = 0.9 * Math.sin(ang); }
  for (let it = 0; it < 500; it += 1) {
    let moved = 0;
    for (let i = 0; i < p; i += 1) {
      // f(z) (호너)
      let fr = 1; let fi = 0;
      for (let k = 1; k <= p; k += 1) { const tr = fr * re[i] - fi * im[i] + a[k]; fi = fr * im[i] + fi * re[i]; fr = tr; }
      // ∏ (z_i - z_j)
      let dr = 1; let di = 0;
      for (let j = 0; j < p; j += 1) {
        if (j === i) continue;
        const xr = re[i] - re[j]; const xi = im[i] - im[j];
        const tr = dr * xr - di * xi; di = dr * xi + di * xr; dr = tr;
      }
      const den = dr * dr + di * di || 1e-30;
      const qr = (fr * dr + fi * di) / den; const qi = (fi * dr - fr * di) / den;
      re[i] -= qr; im[i] -= qi; moved = Math.max(moved, Math.abs(qr) + Math.abs(qi));
    }
    if (moved < 1e-10) break;
  }
  return Array.from({ length: p }, (_, i) => [re[i], im[i]]);
}

/**
 * 한 토막에서 포먼트. 돌려주는 값: { f1, f2, hz, rms, clarity } 또는 목소리가 아니면 null
 * gate: 크기 문턱(RMS). 마이크마다 다르니 화면이 잡음 바닥으로 정해 넘긴다
 */
export function formantsOf(buf, sr, { gate = 0.01, order: ord = 0 } = {}) {
  const rms = rmsOf(buf);
  if (rms < gate) return null;
  const { x, sr: fs } = decimate(buf, sr);
  if (x.length < 200) return null;
  const v = voicing(x, fs);
  if (v.clarity < 0.5 || v.hz < 70 || v.hz > 450) return null;
  // 앞 강조(50Hz 위) + 해밍 창
  const pre = Math.exp((-2 * Math.PI * 50) / fs); const n = x.length; const y = new Float64Array(n);
  for (let i = n - 1; i > 0; i -= 1) y[i] = x[i] - pre * x[i - 1];
  for (let i = 0; i < n; i += 1) y[i] *= 0.54 - 0.46 * Math.cos((2 * Math.PI * i) / (n - 1));
  const order = ord || Math.round(fs / 1000) + 2; // 11kHz 면 13
  const a = lpc(y, order); if (!a) return null;
  const fm = roots(a)
    .filter(([re, im]) => im > 0)
    .map(([re, im]) => ({ f: (Math.atan2(im, re) * fs) / (2 * Math.PI), bw: (-Math.log(Math.hypot(re, im)) * fs) / Math.PI }))
    .filter((q) => q.f > 180 && q.f < fs / 2 - 150 && q.bw > 0 && q.bw < 600)
    .sort((p, q) => p.f - q.f);
  if (fm.length < 2) return null;
  // 첫소리 높이 근처의 가짜 봉우리는 건너뛴다(F1 은 높이의 1.3배보다 높다)
  const real = fm.filter((q) => q.f > v.hz * 1.3);
  if (real.length < 2) return null;
  return { f1: real[0].f, f2: real[1].f, hz: v.hz, rms, clarity: v.clarity };
}

/* ───────── 지도와 판정 ───────── */
/** '아' 로 맞춘 배율 { k1, k2 }. 사람의 F1·F2 에 곱하면 기준(남성) 크기가 된다 */
export function scaleFromA(f1, f2) {
  if (!(f1 > 0 && f2 > 0)) return { ...K_DEFAULT };
  const c = (k) => Math.max(K_RANGE[0], Math.min(K_RANGE[1], k));
  return { k1: c(VOWELS['ㅏ'].f1 / f1), k2: c(VOWELS['ㅏ'].f2 / f2) };
}
/** 잰 포먼트에 배율을 곱한다 */
export const norm = (p, k = K_DEFAULT) => ({ f1: p.f1 * k.k1, f2: p.f2 * k.k2 });
/** 여러 토막의 가운데 값(튀는 값에 덜 흔들리게) */
export function median(xs) { const s = [...xs].sort((p, q) => p - q); return s.length ? s[Math.floor(s.length / 2)] : 0; }

/** 로그 포먼트 공간에서 두 점 사이 거리(F2 는 F1 보다 덜 무겁게) */
export const dist = (p, q) => Math.hypot(Math.log(p.f1 / q.f1), 0.8 * Math.log(p.f2 / q.f2));

/** 맞춘 점 p({f1,f2}, 이미 k 를 곱함)가 고른 모음들 중 어디에 가장 가까운지 */
export function nearest(p, set = BASE_SET) {
  let best = null;
  for (const v of set) { const d = dist(p, VOWELS[v]); if (!best || d < best.d) best = { v, d }; }
  return best;
}
/** 목표 칸 안인지: 가장 가까운 모음이 목표이고 거리가 NEAR 안 */
export function inTarget(p, target, set = BASE_SET) {
  const n = nearest(p, set);
  return !!n && n.v === target && n.d <= NEAR;
}

/** 지도 좌표(0~1). 가로: F2 높음(앞 모음)이 왼쪽, 세로: F1 낮음(높은 모음)이 위. 로그 눈금 */
export const MAP = { f1: [280, 950], f2: [700, 2600] };
export function toMap({ f1, f2 }) {
  const lx = (Math.log(MAP.f2[1]) - Math.log(f2)) / (Math.log(MAP.f2[1]) - Math.log(MAP.f2[0]));
  const ly = (Math.log(f1) - Math.log(MAP.f1[0])) / (Math.log(MAP.f1[1]) - Math.log(MAP.f1[0]));
  return { x: Math.max(0, Math.min(1, lx)), y: Math.max(0, Math.min(1, ly)) };
}

/** 한 판의 순서와 지도에 보일 모음: 처음엔 ㅏ·ㅣ·ㅜ, 이 셋을 다 머물러 본 적 있으면 ㅓ·ㅡ 까지 */
export function planOf(moreUnlocked) {
  return moreUnlocked ? { set: ALL_SET, items: ['ㅏ', 'ㅣ', 'ㅜ', 'ㅓ', 'ㅡ'] } : { set: BASE_SET, items: ['ㅏ', 'ㅣ', 'ㅜ', 'ㅣ', 'ㅏ', 'ㅜ'] };
}

/** 목표에 머문 시간을 센다. 목소리 아닌 토막은 세지 않고, 칸을 벗어나면 조금씩 줄어든다 */
export function holdStep(held, { inside, voiced }, dtMs) {
  if (!voiced) return held;
  return inside ? held + dtMs : Math.max(0, held - dtMs * 0.5);
}
