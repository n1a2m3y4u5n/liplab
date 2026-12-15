// P4 · 입 모양 비교 (피그마 '연습' 페이지, 가. 두 얼굴을 나란히)
// 보기 단추 하나로 왼쪽과 오른쪽이 차례로 말하고, 말하는 쪽에 파란 테두리가 생긴다. 오른쪽(아래)에서 소리 짝을 고른다.
import { nHead, nRound, nGear, nTime, setNTime, esc } from '../nd.js';
import { nFaceBox, bindFace, faceCam, faceSpeed, REPEAT_GAP_MS, seekBar } from '../nd-face.js';
import { getAutoplayEnabled, getSavedSoundOn } from '../components.js';
import { haptic } from '../motion.js';
import { getKnownDuration, preload, syncSpeed } from '../tts-play.js';
import { buildMouthTrack } from './practice-3d.js';
import { LIP_COMPARE_PAIRS } from './practice-extra.js';
import { openLipSettings, showCam } from './nd-practice-lips.js';
import { logRound } from '../curriculum.js';

export const nd = true;
export const layout = 'focus';

const GAP_MS = 250; // 왼쪽이 끝나고 오른쪽이 말하기까지
// 연습 완료에서 헷갈린 낱말 두 개(?a=&b=)로 오면 그 짝부터 보여 준다
const asked = (ctx) => { const a = ctx.query.get('a')?.trim().slice(0, 6); const b = ctx.query.get('b')?.trim().slice(0, 6); return a && b ? { id: 'asked', a, b } : null; };
const first = (ctx) => { const q = asked(ctx); if (q) return LIP_COMPARE_PAIRS.findIndex((p) => p.a === q.a && p.b === q.b); return Math.max(0, LIP_COMPARE_PAIRS.findIndex((p) => p.id === ctx.query.get('pair'))); };
const firstPair = (ctx) => LIP_COMPARE_PAIRS[first(ctx)] ?? asked(ctx);
const side = (key, syl) => `<div class="np-face2" data-side="${key}">${nFaceBox({ label: `${syl} 말하는 얼굴` })}<p class="np-face2__syl n-t-practice">${esc(syl)}</p></div>`;
/** 얼굴 아래 한 줄: 짝의 차이(없으면 무엇을 하는지). 페르소나 평가 2026-12-15: 안내·차이 설명이 없었음 */
const HOW = '얼굴을 누르면 그 입 모양만 다시 보여요';
const diffLine = (pair) => (pair?.diff ? `차이: ${pair.diff}` : HOW);

export function render(ctx) {
  const on = first(ctx); const pair = firstPair(ctx);
  return `<div class="n-focus np-cmp${faceCam('mouth') === 'mouth' ? ' np-mouth' : ''}">
    <section class="n-stage" aria-label="두 입 모양 보기">
      ${nHead({ title: '입 모양 비교', back: '#/practice' })}
      <div class="np-faces">${side('a', pair.a)}${side('b', pair.b)}</div>
      <p class="np-cmp__diff n-t-body-b" id="np-diff">${esc(diffLine(pair))}</p>
      <div class="np-cmp__play">${nTime({ now: '0:01', total: '0:01', p: 1 })}<div class="n-playrow">${nRound({ id: 'np-play', label: `${pair.a}, ${pair.b} 입 모양 차례로 보기` })}${nGear({ id: 'np-gear', label: '보기 설정' })}</div></div>
    </section>
    <p class="sr-only" id="np-say" role="status"></p>
    <section class="n-choose"><p class="np-cmp__how n-t-body-b" id="np-how">짝을 누르면 두 입 모양이 차례로 움직여요</p><div class="np-pairs6" id="np-pairs" role="group" aria-label="소리 짝 고르기">${LIP_COMPARE_PAIRS.map((p, i) => `<button type="button" class="n-answer np-duo${i === on ? ' is-picked' : ''}" data-i="${i}" aria-pressed="${i === on}" aria-label="${esc(`${p.a}와 ${p.b} 비교`)}"><span class="np-duo__set n-t-title"><span>${esc(p.a)}</span> <span>${esc(p.b)}</span></span></button>`).join('')}</div></section>
  </div>`;
}

export function mount(root, ctx) {
  const screen = root.querySelector('.np-cmp');
  const time = root.querySelector('.n-time');
  const btn = root.querySelector('#np-play');
  const gear = root.querySelector('#np-gear');
  const sides = [...root.querySelectorAll('.np-face2')];
  let pair = firstPair(ctx);
  let playing = false; let turn = 0; let raf = 0; let gapTimer = 0; let ready = 0;
  const syl = (i) => (i ? pair.b : pair.a);
  const sound = () => getSavedSoundOn(false);

  const secOf = (i) => {
    const rate = Number(faceSpeed()) || 1; const known = getKnownDuration(syl(i));
    if (!faces[i].isReady()) return (known || 0.8) / rate;
    const d = buildMouthTrack(syl(i)).duration;
    return d / (sound() && known > 0 ? syncSpeed(d, known, rate) : rate);
  };
  const put = (p, sec) => { pos = p; setNTime(time, { now: p >= 1 ? Math.max(1, sec) : Math.floor(sec * p), total: Math.max(1, sec), p }); time.querySelector('.n-time__bar')?.setAttribute('aria-valuenow', String(Math.round(p * 100))); };
  const playLabel = () => `${pair.a}, ${pair.b} 입 모양 차례로 보기`;
  const say = root.querySelector('#np-say');
  const talk = (i) => sides.forEach((el, k) => el.querySelector('.n-facebox').classList.toggle('is-talking', k === i)); // 말하는 쪽 파란 테두리(-1 = 없음)
  let solo = false; // 얼굴 하나만 다시 보는 중
  let again = false; // 스스로 되풀이하는 바퀴(소리·기록 없음)
  let pos = 1; // 바의 자리(0~1, 두 얼굴을 합친 길이)
  const reset = () => {
    playing = false; solo = false; again = false; cancelAnimationFrame(raf); clearTimeout(gapTimer); talk(-1);
    btn.classList.remove('is-playing'); btn.setAttribute('aria-label', playLabel());
  };
  /** u: 그 얼굴의 어디부터(0~1, 바를 끌어 둔 자리) */
  const speak = (i, from, total, u = 0) => {
    turn = i; talk(i); if (!again) say.textContent = `${syl(i)} 입 모양`; faces[i].play(again || u > 0 ? { again: true, from: u } : undefined);
    const sec = secOf(i); const t0 = performance.now() - u * sec * 1000;
    const step = (now) => {
      if (!playing || turn !== i) return;
      const t = Math.min(sec, (now - t0) / 1000);
      put(Math.min(0.999, (from + t) / total), total);
      if (t < sec) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
  };
  const done = (i) => {
    if (!playing || turn !== i) return;
    if (solo) { put(1, secOf(i)); talk(-1); gapTimer = setTimeout(() => { if (playing) { again = true; speak(i, 0, secOf(i)); } }, REPEAT_GAP_MS); return; }
    if (i === 0) { gapTimer = setTimeout(() => { if (playing) speak(1, secOf(0), secOf(0) + secOf(1)); }, GAP_MS); return; }
    // 다 보면 약 0.9초 쉬고 처음부터 다시(소리 없이 입만, 기록은 늘리지 않는다). 멈추기·짝 고르기·화면 나가기로 끝난다
    put(1, secOf(0) + secOf(1)); talk(-1);
    gapTimer = setTimeout(() => { if (playing) { again = true; speak(0, 0, secOf(0) + secOf(1)); } }, REPEAT_GAP_MS);
  };
  const faces = sides.map((el, i) => bindFace(el.querySelector('.n-facebox'), {
    text: () => syl(i), sound, camera: faceCam('mouth'), autoplay: false, loop: false, bar: false, // 되풀이와 바는 이 화면이 두 얼굴을 묶어서 한다
    onEnd: () => done(i),
    onReady: (ok) => { if (ok && (ready += 1) === 2 && getAutoplayEnabled() && !playing) play(); },
  }));
  function stop() { reset(); faces.forEach((f) => f.stop()); put(1, secOf(0) + secOf(1)); }
  function play() {
    stop(); playing = true;
    btn.classList.add('is-playing'); btn.setAttribute('aria-label', '멈추기');
    speak(0, 0, secOf(0) + secOf(1));
  }
  /** 얼굴 하나를 누르면 그 입 모양만 다시 보여 준다 */
  function playOne(i) {
    stop(); playing = true; solo = true;
    btn.classList.add('is-playing'); btn.setAttribute('aria-label', '멈추기');
    speak(i, 0, secOf(i));
  }
  /* 재생 바: 끌면 그 자리 입 모양(앞쪽은 왼쪽 얼굴, 뒤쪽은 오른쪽 얼굴). 재생 중이었으면 놓은 자리부터 이어서 */
  let wasOn = false;
  const seek = (u) => {
    const a = secOf(0); const b = secOf(1); const total = a + b; const t = u * total;
    pos = u; put(u, total);
    if (t < a) { talk(0); faces[1].seek(0); faces[0].seek(a ? t / a : 0); } else { talk(1); faces[0].seek(1); faces[1].seek(b ? (t - a) / b : 1); }
  };
  const bar = seekBar(time, {
    label: '두 입 모양 재생 위치',
    start() { wasOn = playing && !solo; reset(); faces.forEach((f) => f.stop()); },
    move: seek,
    end() {
      if (!wasOn || pos >= 1) { talk(-1); return; }
      const a = secOf(0); const b = secOf(1); const total = a + b; const t = pos * total;
      playing = true; again = true; btn.classList.add('is-playing'); btn.setAttribute('aria-label', '멈추기');
      if (t < a) speak(0, 0, total, a ? t / a : 0); else speak(1, a, total, b ? (t - a) / b : 0);
    },
  });
  const load = () => { if (sound()) preload([pair.a, pair.b]); };
  const pick = (i) => {
    if (!LIP_COMPARE_PAIRS[i]) return;
    stop(); pair = LIP_COMPARE_PAIRS[i]; load(); haptic('select');
    root.querySelectorAll('.np-duo').forEach((b, k) => { b.classList.toggle('is-picked', k === i); b.setAttribute('aria-pressed', String(k === i)); });
    sides.forEach((el, k) => {
      el.querySelector('.np-face2__syl').textContent = syl(k);
      el.querySelector('.n-facebox').setAttribute('aria-label', `${syl(k)} 말하는 얼굴`);
      faces[k].setText(syl(k));
    });
    root.querySelector('#np-diff').textContent = diffLine(pair);
    play();
  };
  const onPairs = (e) => { const b = e.target.closest('.np-duo'); if (b) pick(Number(b.dataset.i)); };
  const onFace = (e) => { const f = e.target.closest('.np-face2'); if (f) { haptic('select'); playOne(sides.indexOf(f)); } };
  sides.forEach((el) => { const box = el.querySelector('.n-facebox'); box.setAttribute('role', 'button'); box.setAttribute('tabindex', '0'); });
  const onFaceKey = (e) => { if ((e.key === 'Enter' || e.key === ' ') && e.target.closest?.('.np-face2 .n-facebox')) { e.preventDefault(); e.stopPropagation(); onFace(e); } };
  // 커리큘럼(입 모양 1단계): 짝을 하나 볼 때마다 적는다(서로 다른 4짝을 보면 다음 단계를 제안)
  const onPlay = () => { if (!playing && pair?.id && pair.id !== 'asked') logRound({ k: 'lips', s: 1, x: pair.id }); return playing ? stop() : play(); };
  const onGear = () => openLipSettings({ anchor: gear, fallback: 'mouth', onCam: (v) => { showCam(screen, v); faces.forEach((f) => f.setCamera(v)); } });
  const onKey = (e) => {
    if (document.querySelector('#overlay-root .n-over, #overlay-root .scrim')) return;
    if (e.code === 'Space' && !e.target.closest?.('button, a')) { e.preventDefault(); play(); }
    else if (/^[1-6]$/.test(e.key)) pick(Number(e.key) - 1);
  };
  load();
  btn.addEventListener('click', onPlay);
  gear.addEventListener('click', onGear);
  root.querySelector('#np-pairs').addEventListener('click', onPairs);
  root.querySelector('.np-faces').addEventListener('click', onFace);
  root.querySelector('.np-faces').addEventListener('keydown', onFaceKey);
  document.addEventListener('keydown', onKey);
  return () => {
    reset(); bar.destroy(); faces.forEach((f) => f.destroy());
    btn.removeEventListener('click', onPlay);
    gear.removeEventListener('click', onGear);
    document.removeEventListener('keydown', onKey);
  };
}
