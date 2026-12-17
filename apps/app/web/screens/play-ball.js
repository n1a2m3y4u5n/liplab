// G2 · 목소리 공 (피그마 '놀이' 89:11660 시작 · 89:1791 날 때 · 89:12204 마이크 없을 때 · 89:12049 끝)
// 소리를 내거나 단추를 길게 누르면 공이 올라가 구름 사이를 지난다. 소리는 처리만 하고 저장하지 않는다.
// 거리(m)와 내 최고 기록만 보여 주고, 말소리를 맞다·틀리다로 따지지 않는다.
import { nButton, nQuit, esc, appear } from '../nd.js';
import { noteProgress } from '../quit-state.js';
import { haptic, setRecording } from '../motion.js';
import { VOICE_BALL_META } from './play-gm1-data.js';
import { getBest, setBest } from './play-gm1-shared.js';
import { stageFor, logRound } from '../curriculum.js';
import {
  nTicks, setTicks, setAll, nLives, setLives, nRules, nBest, playStart, playDone, nWords, bindWords, overOpen, isPhone, isPC,
} from './nd-play-parts.js';

import { ballReport, LOUD_BAND } from '../round-report.js';
import { withRoundCard } from './nd-round-card.js';
export const nd = true;

const EXIT = '#/play';
// 빠르기와 구름 사이 넓이는 공 크기(반지름 22)를 기준으로 한 값. 화면이 크면 공과 함께 커진다.
const LEVEL_CFG = {
  1: { gap: 124, speed: 118, swing: 38 },
  2: { gap: 106, speed: 140, swing: 64 },
  3: { gap: 94, speed: 158, swing: 80 },
};
const WIND = {
  1: { name: ['잔잔한', '바람'], h: 16, mid: 7.85, up: 0.05, down: 15.65 },
  2: { name: ['언덕', '넘기'], h: 33, mid: 16.04, up: -2.68, down: 34.76 },
  3: { name: ['구름 사이', '비행'], h: 51, mid: 25.4, up: -5.8, down: 56.6 },
};
// 대화 카드에 담아 쓸 수 있는 말
const TALK = [['안녕하세요,', '천천히 말씀해 주세요'], ['조금 더 또렷하게', '말해 주실래요?'], ['잠시만요,', '다시 한번 들어 볼게요']];
const BARS = 39;

/* ───────── 구름 (꼭대기에서 아래로 갈수록 넓어진다. 공 반지름 42인 화면의 크기) ───────── */
const PUFFS = [[0, 58, 58], [-78, 94, 63], [75, 101, 60], [-89, 157, 48], [102, 163, 63], [-122, 219, 60], [107, 225, 45], [-129, 281, 45], [133, 288, 49], [-165, 343, 57], [161, 344, 54], [-150, 412, 52], [152, 418, 56], [-168, 486, 56], [160, 490, 52]];
const BODY = [[71, 87], [93, 149], [116, 211], [138, 273], [160, 335]];
const cloudSvg = (cx, tip, s, bottom) => `${PUFFS.map(([x, y, r]) => `<circle cx="${(cx + x * s).toFixed(1)}" cy="${(tip + y * s).toFixed(1)}" r="${(r * s).toFixed(1)}"/>`).join('')}${BODY.filter(([, y]) => tip + y * s < bottom).map(([w, y]) => `<rect x="${(cx - w * s).toFixed(1)}" y="${(tip + y * s).toFixed(1)}" width="${(2 * w * s).toFixed(1)}" height="${(bottom - tip - y * s).toFixed(1)}"/>`).join('')}`;
const skyArt = (cls, box, clouds, s, path, w, ball) => {
  const bottom = box[1] + box[3];
  return `<svg class="${cls}" viewBox="${box.join(' ')}" aria-hidden="true"><g fill="var(--n-blue-soft)">${clouds.map(([x, y]) => cloudSvg(x, y, s, bottom)).join('')}</g><path d="${path}" fill="none" stroke="var(--n-point)" stroke-width="${w}" stroke-linecap="round"/><circle cx="${ball[0]}" cy="${ball[1]}" r="${ball[2]}" fill="var(--n-ink)"/></svg>`;
};
const WIDE = [[220, 594], [620, 480], [860, 620]];
const WIDE_PATH = 'M-10 560C50 560 70 400 130 400C190 400 200 540 250 540C300 540 310 360 350 360C375 360 380 385 400 385';
const START_ART = `${skyArt('npl-big', [0, 330, 880, 570], WIDE, 1, WIDE_PATH, 10, [400, 384, 42])}${skyArt('npl-small npl-notphone', [0, 330, 880, 366], WIDE, 1, WIDE_PATH, 10, [400, 384, 42])}${skyArt('npl-onlyphone', [0, 200, 390, 184], [[249.5, 296], [387.5, 376], [35, 371]], 0.578, 'M-10 323C12 323 22 240 42 240C62 240 66 314 86 314C108 314 112 236 130 236', 6, [130, 234, 26])}`;

/* ───────── 시작 ───────── */
const windWave = ({ h, mid, up, down }) => `<svg viewBox="0 0 114 ${h}" preserveAspectRatio="xMinYMid meet" aria-hidden="true"><path d="M2 ${mid}C12.93 ${up} 18.4 ${up} 29.33 ${mid}C40.27 ${down} 45.73 ${down} 56.67 ${mid}C67.6 ${up} 73.07 ${up} 84 ${mid}C94.93 ${down} 100.4 ${down} 111.33 ${mid}"/></svg>`;
const startHtml = (level, best) => playStart({
  title: '목소리 공', exit: EXIT, art: START_ART, h: 384, ht: 640, cls: 'npl-ball-start',
  parts: [
    best > 0 ? nBest({ label: '내 최고 기록', value: `${best}m` }) : '',
    `<div><h2 class="npl-label n-t-body-b" id="gb-wind-h">바람 세기</h2><div class="npl-wind" role="group" aria-labelledby="gb-wind-h">${VOICE_BALL_META.levels.map((lv) => `<button type="button" class="npl-wind__opt" data-lv="${lv.level}" aria-pressed="${lv.level === level}">${windWave(WIND[lv.level])}<span>${WIND[lv.level].name.map((w) => `<span>${esc(w)} </span>`).join('')}</span></button>`).join('')}</div></div>`,
    `<div class="npl-go">${nRules(['소리를 내면 공이 올라가요', '소리는 저장하지 않아요'])}<div class="npl-acts">${nButton({ label: '마이크로 시작', kind: 'main', id: 'gb-mic' })}<button type="button" class="n-btn" id="gb-hand"><span class="npl-big">단추를 눌러서 하기</span><span class="npl-small">눌러서 하기</span></button></div></div>`,
  ],
});

/* ───────── 나는 동안 ───────── */
const voiceHtml = () => `<div class="npl-voice"><h2 class="npl-big n-t-card">내 목소리</h2><div class="npl-voice__bars" aria-hidden="true">${'<i></i>'.repeat(BARS)}</div><p class="npl-big n-t-body-b">소리를 내면 공이 올라가요</p></div>`;
const handHtml = (denied) => `<div class="npl-nomic"><div>${denied ? '<h2 class="n-t-body-b npl-nomic__t">마이크를 쓸 수 없어요</h2>' : ''}<p class="n-t-sub"><span class="npl-notphone">아래 단추를 길게 누르면 공이 올라가요</span><span class="npl-onlyphone">단추를 길게 누르면<br>공이 올라가요</span></p></div>${nButton({ label: '마이크 켜기', id: 'gb-on', cls: 'npl-btn48' })}</div>`;
const playHtml = ({ best, mid }) => `<div class="n-focus npl npl-ball" data-phase="play" tabindex="-1">
  <h1 class="sr-only">목소리 공</h1>
  <section class="npl-sky" aria-label="하늘">
    <div class="npl-sky__top">${nQuit({ href: EXIT })}<strong class="npl-onlyphone npl-dist" data-dist>0m</strong></div>
    <div class="npl-sky__cv"><canvas id="gb-canvas" role="img" aria-label="공이 구름 사이를 지나요"></canvas></div>
  </section>
  <section class="n-choose npl-fly">
    <div class="npl-fly__hud"><strong class="npl-dist" data-dist>0m</strong>${nTicks(0)}<span class="n-t-card" data-best>${best ? `최고 ${best}m` : ''}</span></div>
    <div class="npl-fly__mid" id="gb-mid">${mid}</div>
    <div class="npl-fly__row">${nLives(3)}<span class="npl-far n-t-body-b n-c-sub" data-best>${best ? `최고 ${best}m` : ''}</span></div>
    <button type="button" class="n-btn is-main npl-hold" id="gb-hold">길게 눌러서 띄우기</button>
  </section>
  <p class="sr-only" id="gb-say" role="status"></p>
</div>`;

/* ───────── 끝 ───────── */
const FLOWN = [[5, 95.72], [44.53, 95.72], [44.53, 24.44], [84.06, 24.44], [123.59, 24.44], [123.59, 108.68], [163.12, 108.68], [202.65, 108.68], [202.65, 50.36], [242.18, 50.36], [281.71, 50.36], [281.71, 121.64], [321.24, 121.64], [360.77, 121.64], [360.77, 5], [400.29, 5], [439.82, 5], [439.82, 69.8], [479.35, 69.8]];
/** 지나온 길. 공은 최고 기록에 견준 자리에, 검은 줄은 최고 기록 자리에 */
function flownArt({ dist, best, prev, big }) {
  const W = big ? 768 : 350; const H = big ? 180 : 72; const f = big ? 1 : 0.4; const r = 32 * (big ? 1 : 0.5); const lw = big ? 8 : 4;
  const cx = best > dist ? Math.max(r, Math.min(W - lw - r - 8, (dist / best) * W)) : W - r;
  const px = (x) => (((x - 5) / 474.35) * cx).toFixed(1); const py = (y) => (y * f + (big ? 27 : 11)).toFixed(1);
  const pt = FLOWN.map(([x, y]) => `${px(x)} ${py(y)}`);
  let d = `M${pt[0]}`; for (let i = 1; i < pt.length; i += 3) d += `C${pt[i]} ${pt[i + 1]} ${pt[i + 2]}`;
  const cy = Number(py(69.8)); const step = big ? 40 : 21.5; const dr = big ? 6 : 3;
  let dots = ''; if (best > dist) for (let x = W - (big ? 26 : 15); x > cx + r + dr + 4; x -= step) dots += `<circle cx="${x.toFixed(1)}" cy="${cy}" r="${dr}"/>`;
  const mark = best > dist ? W - lw : prev ? (prev / dist) * cx - lw / 2 : -1;
  return `<svg class="${big ? 'npl-notphone' : 'npl-onlyphone'}" viewBox="0 0 ${W} ${H}" aria-hidden="true">${mark >= 0 ? `<rect x="${mark.toFixed(1)}" width="${lw}" height="${H}" rx="${lw / 2}" fill="var(--n-ink)"/>` : ''}<g fill="var(--n-blue-soft)">${dots}</g><path d="${d}" fill="none" stroke="var(--n-point)" stroke-width="${big ? 10 : 5}" stroke-linecap="round"/><circle cx="${cx.toFixed(1)}" cy="${cy}" r="${r}" fill="var(--n-ink)"/></svg>`;
}

/* ───────── 목소리 크기와 높낮이 ───────── */
function estimatePitchHz(buf, sampleRate) {
  let rms = 0;
  for (let i = 0; i < buf.length; i += 1) rms += buf[i] * buf[i];
  rms = Math.sqrt(rms / buf.length);
  if (rms < 0.018) return { rms, hz: 0 };
  let bestOffset = -1; let bestCorr = 0;
  const minOffset = Math.floor(sampleRate / 480); const maxOffset = Math.min(buf.length - 1, Math.floor(sampleRate / 85));
  for (let offset = minOffset; offset <= maxOffset; offset += 2) {
    let corr = 0;
    for (let i = 0; i < 256 && i + offset < buf.length; i += 1) corr += buf[i] * buf[i + offset];
    if (corr > bestCorr) { bestCorr = corr; bestOffset = offset; }
  }
  return { rms, hz: bestOffset > 0 ? sampleRate / bestOffset : 0 };
}

// 바람 세기 = 단계(?lv=1~3, docs/app/curriculum-ui.md). 없으면 추천 단계. 시작 화면에서 바꿀 수 있다
export const render = (ctx) => `<div id="gb-slot">${startHtml(stageFor(ctx, 'ball'), getBest('ball', 0))}</div>`;

export function mount(root, ctx) {
  const slot = root.querySelector('#gb-slot');
  let phase = 'start'; let level = stageFor(ctx, 'ball'); let dist = 0; let holding = false; let disposed = false; let asking = false;
  // 판 끝 분석(RESULT4): 날아간 동안 공이 구름 사이 길에 있었나(칸 수), 마이크면 목소리 크기가 알맞은 띠(0.35~0.75)였나
  let meter = { frames: 0, inGap: 0, low: 0, high: 0, mic: false, voiced: 0, loudOk: 0, loud: 0 };
  let raf = 0; let onResize = null;
  let audioCtx = null; let analyser = null; let micStream = null; let micBuf = null;

  const stopMic = () => {
    setRecording(false);
    try { micStream?.getTracks().forEach((t) => t.stop()); } catch { /* 이미 멈춤 */ }
    try { audioCtx?.close(); } catch { /* 이미 닫힘 */ }
    micStream = null; audioCtx = null; analyser = null; micBuf = null;
  };
  const stopLoop = () => { cancelAnimationFrame(raf); raf = 0; if (onResize) { window.removeEventListener('resize', onResize); onResize = null; } };
  const openMic = async () => {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC || !navigator.mediaDevices?.getUserMedia) return false;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (disposed) { stream.getTracks().forEach((t) => t.stop()); return false; }
      audioCtx = new AC();
      analyser = audioCtx.createAnalyser(); analyser.fftSize = 1024;
      audioCtx.createMediaStreamSource(stream).connect(analyser);
      micStream = stream; micBuf = new Float32Array(analyser.fftSize);
      setRecording(true);
      return true;
    } catch { return false; }
  };

  const showStart = () => {
    stopLoop(); stopMic(); phase = 'start';
    slot.innerHTML = startHtml(level, getBest('ball', 0));
    window.scrollTo(0, 0); appear(slot.firstElementChild);
  };
  const showResult = () => {
    stopLoop(); stopMic(); phase = 'result';
    const now = Math.round(dist); const prev = getBest('ball', 0); const isNew = now > 0 && setBest('ball', now);
    const rep = ballReport(meter);
    logRound({ k: 'ball', s: level }); // 끝까지 한 판(말하기 1·2단계 기록으로도 센다)
    const art = { dist: now, best: isNew ? now : prev, prev: isNew ? prev : 0 };
    slot.innerHTML = withRoundCard(playDone({
      title: isNew ? '새 최고 기록이에요!' : now >= 80 ? '구름 사이를 부드럽게 날았어요!' : '편안하게 비행했어요!',
      big: `${now}m`, unit: '날았어요',
      best: prev ? `${isNew ? '지난' : '내'} 최고 기록 ${prev}m` : '', bestShort: prev ? `${isNew ? '지난 최고' : '최고'} ${prev}m` : '',
      art: now ? `<div class="npl-flown">${flownArt({ ...art, big: true })}${flownArt({ ...art, big: false })}</div>` : '',
      sideTitle: '대화할 때 쓰는 말',
      side: nWords(TALK.map((show) => ({ text: show.join(' '), show })), { kind: '목소리 놀이', cls: 'is-lines' }),
      actions: [{ label: '한 번 더 날기', id: 'gb-retry' }, { label: '나가기', href: EXIT }], cls: 'npl-ball-done',
    }), rep, { place: 'side' });
    window.scrollTo(0, 0); appear(slot.firstElementChild);
  };

  const startPlay = (denied) => {
    noteProgress(); stopLoop(); phase = 'play'; dist = 0; holding = false;
    meter = { frames: 0, inGap: 0, low: 0, high: 0, mic: !!analyser, voiced: 0, loudOk: 0, loud: 0 };
    const best = getBest('ball', 0); const cfg = LEVEL_CFG[level] || LEVEL_CFG[1];
    slot.innerHTML = playHtml({ best, mid: analyser ? voiceHtml() : handHtml(denied) });
    window.scrollTo(0, 0);
    slot.firstElementChild.focus({ preventScroll: true });

    const canvas = slot.querySelector('#gb-canvas'); const c2d = canvas.getContext('2d');
    const css = getComputedStyle(document.getElementById('app') || document.documentElement);
    const color = (n) => css.getPropertyValue(n).trim();
    const C = { cloud: color('--n-blue-soft'), ink: color('--n-ink'), point: color('--n-point'), sub: color('--n-ink-sub'), dot: color('--n-screen') };

    let k = 1; let W = 0; let H = 0; let dpr = 1; let ballX = 0; const R = 22; const CK = 22 / 42; const GATE = 60;
    const fit = () => {
      const w = canvas.clientWidth || 390; const h = canvas.clientHeight || 420;
      k = (isPhone() ? 26 : isPC() ? 42 : 40) / R; dpr = Math.min(2, window.devicePixelRatio || 1);
      canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
      W = w / k; H = h / k; ballX = W * (isPhone() ? 0.31 : 0.4);
    };
    fit();
    const keep = (y) => Math.max(82, Math.min(Math.max(82, H - 82), y));
    let ballY = H * 0.5; let ballVy = 0; let invuln = 0; let rescue = null; let lives = 3; let shown = -1;
    const trail = []; const gates = [];
    const spawnGate = (x, base) => { const prev = gates[gates.length - 1]; gates.push({ x, center: keep(base + (Math.random() - 0.5) * 2 * cfg.swing), fromX: prev ? prev.x : x - 265, from: prev ? prev.center : ballY }); };
    const firstX = ballX + 205;
    spawnGate(firstX, H * 0.5); spawnGate(firstX + 265, gates[0].center); spawnGate(firstX + 530, gates[1].center);
    onResize = () => { fit(); trail.length = 0; ballY = Math.min(ballY, H - R); gates.forEach((g) => { g.center = keep(g.center); }); };
    window.addEventListener('resize', onResize);
    /** 구름 사이 한가운데를 잇는 길 */
    const pathY = (x) => {
      for (const g of gates) { const c = g.x + GATE / 2; const f = g.fromX + GATE / 2; if (x <= c) { const p = Math.max(0, Math.min(1, (x - f) / (c - f))); return g.from + (g.center - g.from) * (0.5 - Math.cos(p * Math.PI) / 2); } }
      return gates[gates.length - 1].center;
    };
    const cloud = (cx, tip, dir) => {
      const far = dir > 0 ? H : 0; c2d.beginPath();
      PUFFS.forEach(([x, y, r]) => { const cy = tip + dir * y * CK; c2d.moveTo(cx + (x + r) * CK, cy); c2d.arc(cx + x * CK, cy, r * CK, 0, Math.PI * 2); });
      c2d.fill();
      BODY.forEach(([w, y]) => { const top = tip + dir * y * CK; if ((far - top) * dir > 0) c2d.fillRect(cx - w * CK, Math.min(top, far), 2 * w * CK, Math.abs(far - top)); });
    };
    let travelled = 0;
    const draw = () => {
      c2d.setTransform(dpr * k, 0, 0, dpr * k, 0, 0); c2d.clearRect(0, 0, W, H);
      c2d.fillStyle = C.cloud;
      gates.forEach((g) => { const cx = g.x + GATE / 2; if (cx - 120 > W) return; cloud(cx, g.center - cfg.gap / 2, -1); cloud(cx, g.center + cfg.gap / 2, 1); });
      c2d.fillStyle = C.dot;
      for (let x = ballX + 40 - (travelled % 40); x < W; x += 40) if (x > ballX + R + 8) { c2d.beginPath(); c2d.arc(x, pathY(x), 3.1, 0, Math.PI * 2); c2d.fill(); }
      c2d.strokeStyle = analyser ? C.point : C.sub; c2d.lineWidth = 5.2; c2d.lineCap = 'round'; c2d.lineJoin = 'round';
      c2d.beginPath(); trail.forEach((p, i) => (i ? c2d.lineTo(p.x, p.y) : c2d.moveTo(p.x, p.y))); c2d.lineTo(ballX, ballY); c2d.stroke();
      c2d.fillStyle = C.ink; c2d.beginPath(); c2d.arc(ballX, ballY, R, 0, Math.PI * 2); c2d.fill();
      if (invuln > 0) { c2d.strokeStyle = C.ink; c2d.lineWidth = 2; c2d.beginPath(); c2d.arc(ballX, ballY, R + 6, 0, Math.PI * 2); c2d.stroke(); }
    };

    const voice = Array(BARS).fill(0.08); let voiceAt = 0; let last = performance.now();
    // 마이크가 소리를 못 잡으면(5초 동안 거의 0) 이유 한 줄로 바꾼다. 소리가 들어오면 원래 말로(SPEAKSHOT 10)
    const MUTE_RMS = 0.004; const t0 = performance.now(); let heardAny = false; let muteShown = false;
    const voiceLine = () => slot.querySelector('.npl-voice > p');
    const noteMute = (rms, now) => {
      if (rms > MUTE_RMS) { heardAny = true; if (muteShown) { muteShown = false; const p = voiceLine(); if (p) p.textContent = '소리를 내면 공이 올라가요'; } return; }
      if (!heardAny && !muteShown && now - t0 > 5000) { muteShown = true; const p = voiceLine(); if (p) { p.textContent = '마이크에 소리가 안 들어와요. 마이크가 가려졌거나 다른 앱이 쓰고 있는지 봐 주세요'; p.setAttribute('role', 'status'); } }
    };
    const paintVoice = (lift, now) => {
      if (now - voiceAt < 70) return; voiceAt = now;
      voice.shift(); voice.push(Math.max(0.08, lift));
      slot.querySelectorAll('.npl-voice__bars > i').forEach((b, i) => b.style.setProperty('--v', voice[i].toFixed(2)));
    };
    const frame = (now) => {
      if (disposed || phase !== 'play') return;
      raf = requestAnimationFrame(frame);
      const dt = Math.min(0.05, (now - last) / 1000); last = now;
      if (asking || overOpen()) return;
      let lift = 0;
      if (analyser && micBuf) {
        analyser.getFloatTimeDomainData(micBuf);
        const { rms, hz } = estimatePitchHz(micBuf, audioCtx?.sampleRate || 44100);
        noteMute(rms, now);
        const vol = Math.min(1, rms * 8.5); const pitch = hz > 0 ? Math.max(0, Math.min(1, (hz - 110) / 260)) : 0;
        lift = Math.min(1, vol * 0.65 + pitch * 0.45);
        if (!holding && vol > 0.12) { meter.voiced += 1; if (vol >= LOUD_BAND[0] && vol <= LOUD_BAND[1]) meter.loudOk += 1; else if (vol > LOUD_BAND[1]) meter.loud += 1; }
      }
      if (holding) lift = Math.max(lift, 0.84);
      paintVoice(lift, now);

      if (rescue !== null) { // 구름에 닿으면 구름 사이 한가운데로 부드럽게 되돌린다
        ballY += (rescue - ballY) * Math.min(1, dt * 11); ballVy = 0; if (Math.abs(rescue - ballY) < 2) rescue = null;
      } else {
        ballVy = Math.max(-200, Math.min(190, ballVy + (lift > 0.12 ? -500 * lift : 275) * dt)) * 0.94;
        ballY += ballVy * dt;
      }
      if (ballY < R + 4) { ballY = R + 4; ballVy = 0; }
      if (ballY > H - R - 4) { ballY = H - R - 4; ballVy = 0; }
      if (invuln > 0) invuln = Math.max(0, invuln - dt);
      if (rescue === null) { // 구름 사이 길(가운데 선 ± 틈의 절반에서 공 반지름을 뺀 만큼) 안에 있었나
        const c = pathY(ballX); const tol = Math.max(6, cfg.gap / 2 - R);
        meter.frames += 1; if (ballY > c + tol) meter.low += 1; else if (ballY < c - tol) meter.high += 1; else meter.inGap += 1;
      }

      const step = cfg.speed * dt; travelled += step; dist += step / 12;
      trail.forEach((p) => { p.x -= step; }); trail.push({ x: ballX, y: ballY }); while (trail.length && trail[0].x < -20) trail.shift();
      const m = Math.floor(dist);
      if (m !== shown) {
        shown = m; setAll(slot, '[data-dist]', `${m}m`); setTicks(slot, Math.min(60, best ? Math.round((m / best) * 60) : m));
        if (best && m > best) setAll(slot, '[data-best]', `최고 ${m}m`);
      }
      for (const g of gates) {
        g.x -= step; g.fromX -= step;
        if (invuln <= 0 && ballX + R - 5 > g.x && ballX - R + 5 < g.x + GATE && (ballY - R + 6 < g.center - cfg.gap / 2 || ballY + R - 6 > g.center + cfg.gap / 2)) {
          lives -= 1; invuln = 1.25; rescue = g.center;
          setLives(slot, lives); haptic('err');
          slot.querySelector('#gb-say').textContent = `${Math.max(0, lives)}번 남았어요`;
          if (lives <= 0) { showResult(); return; }
        }
      }
      if (gates[0].x + GATE < -60) { gates.shift(); const end = gates[gates.length - 1]; spawnGate(end.x + 270, end.center); }
      draw();
    };
    draw();
    raf = requestAnimationFrame(frame);
  };

  const setHold = (on) => { holding = on; slot.querySelector('#gb-hold')?.classList.toggle('is-holding', on); };
  const onClick = async (e) => {
    const wind = e.target.closest('[data-lv]');
    if (wind) { level = Number(wind.dataset.lv) || 1; slot.querySelectorAll('[data-lv]').forEach((b) => b.setAttribute('aria-pressed', String(b === wind))); haptic('select'); return; }
    if (e.target.closest('#gb-hand')) { haptic('select'); startPlay(false); return; }
    if (e.target.closest('#gb-retry')) { haptic('select'); showStart(); return; }
    const mic = e.target.closest('#gb-mic'); const turnOn = e.target.closest('#gb-on');
    if ((!mic && !turnOn) || asking) return;
    haptic('select'); asking = true;
    const ok = await openMic();
    asking = false;
    if (disposed) return;
    if (mic) { startPlay(!ok); return; }
    const mid = slot.querySelector('#gb-mid');
    if (mid) { mid.innerHTML = ok ? voiceHtml() : handHtml(true); (ok ? slot.querySelector('#gb-hold') : mid.querySelector('#gb-on'))?.focus({ preventScroll: true }); }
  };
  const onDown = (e) => { const b = e.target.closest('#gb-hold'); if (!b) return; e.preventDefault(); b.focus({ preventScroll: true }); try { b.setPointerCapture(e.pointerId); } catch { /* 없어도 괜찮다 */ } setHold(true); };
  const onUp = () => { if (holding) setHold(false); };
  const onMenu = (e) => { if (e.target.closest('#gb-hold')) e.preventDefault(); };
  const spaceFly = (e) => phase === 'play' && e.code === 'Space' && !overOpen() && !e.target.closest?.('a, button:not(#gb-hold)');
  const onKeyDown = (e) => { if (spaceFly(e)) { e.preventDefault(); if (!e.repeat) setHold(true); } };
  const onKeyUp = (e) => { if (e.code === 'Space' && holding) setHold(false); };
  slot.addEventListener('click', onClick);
  slot.addEventListener('pointerdown', onDown); slot.addEventListener('pointerup', onUp); slot.addEventListener('pointercancel', onUp);
  slot.addEventListener('contextmenu', onMenu);
  window.addEventListener('blur', onUp);
  document.addEventListener('keydown', onKeyDown); document.addEventListener('keyup', onKeyUp);
  const unbind = bindWords(slot);

  if (ctx.query.get('auto') === 'play') startPlay(false);

  return () => {
    disposed = true; stopLoop(); stopMic(); unbind();
    window.removeEventListener('blur', onUp);
    document.removeEventListener('keydown', onKeyDown); document.removeEventListener('keyup', onKeyUp);
  };
}
