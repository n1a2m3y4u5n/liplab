// 새 디자인 · 소리 재생기와 듣기 설정 (듣기 문제 · 복습 · 소리 체크처럼 '소리를 크게 보며 듣는' 화면이 같이 쓴다)
// 쓰는 법
//   render: nPlayer({ id: 'lp', syl: '소', gear: true })
//   mount : const player = bindPlayer(root.querySelector('#lp'), { text: () => item.answer });
//           player.play(); player.stop(); player.setSound('조'); player.destroy();
//   톱니바퀴는 bindPlayer 가 듣기 설정 창까지 알아서 연다.
import { nRound, nGear, nTime, setNTime, nPick, nSwitchRow, openPanel, soundShape, speechShape, wavePath, waveBody, esc } from './nd.js';
import { getSavedSpeed, setSavedSpeed, getAutoplayEnabled } from './components.js';
import { setPref, prefs } from './screens/dc1-extra.js';
import { say, stop as stopTts, getKnownDuration, keyOf } from './tts-play.js';
import SHAPES from './data/listen-shapes.json' with { type: 'json' };
import { hapticPattern, hapticOn } from './motion.js';
import { usage } from './usage-log.js';
import { toast } from './components.js';

// 끊긴 동안 소리를 못 받았을 때만 한 번 알린다(QAFLOW: 끊기자마자 판 화면을 걷지 않게 바꾼 대신)
let offlineToldAt = 0;
const tellNoSound = () => { if (Date.now() - offlineToldAt < 60_000) return; offlineToldAt = Date.now(); try { toast('인터넷이 끊겨 소리를 못 받았어요. 연결되면 다시 들어 봐요', { icon: 'info' }); } catch { /* 계속 */ } };

export const SPEEDS = [{ value: '0.75', label: '천천히' }, { value: '1', label: '보통' }, { value: '1.25', label: '빠르게' }];
export const VOICES = [{ value: 'mix', label: '번갈아' }, { value: 'f', label: '여성' }, { value: 'm', label: '남성' }];
export function listenSpeed() {
  const v = getSavedSpeed(prefs().slow ? '0.75' : '1');
  return v === '0.5' ? '0.75' : v;
}
export function listenVoice() { try { return localStorage.getItem('liplab.voice') || 'mix'; } catch { return 'mix'; } }
export function setListenVoice(v) { try { localStorage.setItem('liplab.voice', v); } catch { /* 저장 못 해도 계속 */ } }

const W = 740; const H = 260;
/** 진짜 소리 모양(data/listen-shapes.json): 20ms 칸의 실제 크기(p)에 부드러운 물결을 얹어 점으로. 없으면 null */
function realPoints(text, n = 520) {
  const e = SHAPES[keyOf(text)];
  if (!e || !e.p?.length) return null;
  const cyc = Math.max(4, Math.round(e.d * 11));
  const gain = Math.max(...e.p) - Math.min(...e.p) < 0.3 ? 0.08 : 0.92; // 고르게 깔린 소리(조용한 방)는 거의 납작하게: '소리 없음'
  const pts = [];
  for (let i = 0; i <= n; i += 1) {
    const x = i / n; const f = x * (e.p.length - 1); const a = Math.floor(f);
    const amp = e.p[a] + (e.p[Math.min(e.p.length - 1, a + 1)] - e.p[a]) * (f - a);
    pts.push([x, gain * amp * Math.sin(x * Math.PI * 2 * cyc)]);
  }
  return { pts, split: e.s ?? 0 };
}
/**
 * 소리 모양을 따라 떨리는 진동 무늬(ms, 켬부터). 20ms 칸의 크기가 0.35 이상이면 켬. 짧은 조각(40ms 미만)은 옆에 붙인다.
 * 고르게 깔린 소리(조용한 방, 크기 차이 0.3 미만)는 빈 무늬: '소리 없음'은 진동도 없다. 모양이 없으면 null.
 */
export function vibrationFor(text, rate = 1) {
  const e = SHAPES[keyOf(text)];
  if (!e?.p?.length) return null;
  if (Math.max(...e.p) - Math.min(...e.p) < 0.3) return [];
  const bin = (e.d * 1000) / e.p.length / (rate || 1);
  const runs = [];
  for (const v of e.p) {
    const on = v >= 0.35;
    const last = runs[runs.length - 1];
    if (last && last.on === on) last.ms += bin; else runs.push({ on, ms: bin });
  }
  for (let i = 1; i < runs.length; i += 1) {
    if (runs[i].ms < 40 && i + 1 < runs.length) { runs[i - 1].ms += runs[i].ms + runs[i + 1].ms; runs.splice(i, 2); i -= 1; }
  }
  while (runs.length && !runs[runs.length - 1].on) runs.pop();
  const out = runs.map((r) => Math.round(r.ms));
  if (runs[0] && !runs[0].on) out.unshift(0);
  return out;
}

function waveInner(text) {
  const one = /^[가-힣]$/.test(String(text).trim());
  const real = realPoints(text);
  const s = one && !real ? soundShape(text.trim(), 560, 2) : null;
  const pts = real ? real.pts : one ? [...s.onset.slice(0, -1), ...s.vowel] : speechShape(text);
  const split = real ? real.split : one && s.cho ? s.split : 0;
  return {
    split,
    html: `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true"><path class="n-lwave__body" d="${waveBody(pts, W, H, 0)}"/><path class="n-lwave__rest" d="${wavePath(pts, W, H, 14)}"/></svg>${split ? `<i class="n-lwave__cut" style="left:${split * 100}%"></i>` : ''}<div class="n-lwave__played"><svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true"><path class="n-lwave__line" d="${wavePath(pts, W, H, 14)}"/></svg></div><i class="n-lwave__now"></i>`,
  };
}
const names = (split) => (split ? `<span style="left:${split * 50}%">앞부분</span><span style="left:${(1 + split) * 50}%">뒷부분</span>` : ''); // '첫소리·모음'은 어려운 말(페르소나 평가 12-15)

/** 큰 물결 + 시간 줄 + 둥근 듣기 단추(+톱니바퀴). controls: 듣기 단추 대신 넣을 것 */
export function nPlayer({ id = 'n-player', syl = '', gear = true, controls = '' } = {}) {
  const w = waveInner(syl);
  const sec = getKnownDuration(syl) || 1;
  return `<div class="n-player" id="${esc(id)}">
    <div class="n-lwave" style="--p:1" data-split="${w.split}" role="img" aria-label="소리 물결"><div class="n-lwave__in">${w.html}</div></div>
    <div class="n-lwave__names" aria-hidden="true">${names(w.split)}</div>
    ${nTime({ total: sec, p: 1 })}
    ${controls || `<div class="n-playrow">${nRound({ label: '소리 듣기', attrs: { 'data-n-play': true } })}${gear ? nGear() : ''}</div>`}
  </div>`;
}

/** opts.text: 들려줄 말(함수나 글자), opts.onPlay/onEnd, opts.settings=false 면 톱니바퀴를 직접 다룬다.
 *  opts.vibrate: true(또는 true를 돌려주는 함수)면 소리가 나는 동안 소리 모양을 따라 진동한다(vibrationFor) */
export function bindPlayer(el, opts = {}) {
  const lw = el.querySelector('.n-lwave'); const inner = el.querySelector('.n-lwave__in');
  const nameBox = el.querySelector('.n-lwave__names'); const time = el.querySelector('.n-time');
  const btn = el.querySelector('[data-n-play]'); const gear = el.querySelector('.n-gear');
  let raf = 0; let playing = false;
  const textOf = () => (typeof opts.text === 'function' ? opts.text() : opts.text);
  const put = (p, sec) => {
    lw.style.setProperty('--p', p);
    const split = Number(lw.dataset.split) || 0;
    const [a, b] = nameBox.children;
    a?.classList.toggle('is-now', p <= split); b?.classList.toggle('is-now', p > split);
    setNTime(time, { total: sec, p });
  };
  const wantBuzz = () => (typeof opts.vibrate === 'function' ? opts.vibrate() : !!opts.vibrate) && hapticOn();
  let buzzing = false;
  const buzz = (text, rate) => { const pat = vibrationFor(text, rate); if (pat?.length) buzzing = hapticPattern(pat) !== false; };
  const unbuzz = () => { if (buzzing) { buzzing = false; hapticPattern([]); } };
  const halt = () => { cancelAnimationFrame(raf); raf = 0; playing = false; btn?.classList.remove('is-playing'); btn?.setAttribute('aria-label', '소리 듣기'); };
  const stop = () => { const was = playing; halt(); unbuzz(); if (was) stopTts(); put(1, getKnownDuration(textOf()) || 1); };
  const play = () => {
    const text = textOf(); if (!text) return;
    stopTts(); halt(); unbuzz();
    playing = true; btn?.classList.add('is-playing'); btn?.setAttribute('aria-label', '멈추기');
    usage.note('play'); // 사용 기록: 이 문제에서 몇 번 들었는지(처음 자동 재생 포함)
    opts.onPlay?.();
    const rate = Number(listenSpeed()) || 1;
    let dur = (getKnownDuration(text) || Math.max(0.6, String(text).length * 0.18)) / rate;
    const t0 = performance.now();
    const step = (now) => {
      if (!playing) return;
      const p = Math.min(1, (now - t0) / 1000 / dur);
      put(p, dur); // 시간 줄은 움직임 줄이기 설정에서도 진행을 보여 준다(폰은 이 설정이 자주 켜져 있다)
      if (p < 1) raf = requestAnimationFrame(step); else { halt(); opts.onEnd?.(); }
    };
    raf = requestAnimationFrame(step);
    const vib = wantBuzz();
    say(text, { rate, onDuration: (d) => { if (d > 0) dur = d / rate; }, onStart: () => { if (vib && playing) buzz(text, rate); } }).then((r) => {
      // 브라우저가 저절로 나오는 소리를 막으면, 물결도 멈추고 듣기 단추를 기다린다
      if (r?.blocked && playing) { halt(); put(1, dur); }
      else if (r && !r.played && r.source !== 'silent' && typeof navigator !== 'undefined' && navigator.onLine === false) { halt(); put(1, dur); tellNoSound(); }
      if (vib && playing && r?.source === 'silent') buzz(text, rate); // '소리 없이 화면으로만'이어도 진동은 따라간다
    });
  };
  const setSound = (text) => {
    const w = waveInner(text); inner.innerHTML = w.html; nameBox.innerHTML = names(w.split); lw.dataset.split = w.split;
    put(1, getKnownDuration(text) || 1);
  };
  const onBtn = () => (playing ? stop() : play());
  const onGear = () => { if (gear.getAttribute('aria-expanded') !== 'true') openListenSettings({ anchor: gear }); };
  btn?.addEventListener('click', onBtn);
  if (opts.settings !== false) gear?.addEventListener('click', onGear);
  put(1, getKnownDuration(textOf()) || 1);
  return { play, stop, setSound, put, isPlaying: () => playing, destroy() { halt(); unbuzz(); stopTts(); btn?.removeEventListener('click', onBtn); gear?.removeEventListener('click', onGear); } };
}

/** 듣기 설정 창: 빠르기 · 목소리 · 문제가 나오면 바로 듣기 */
export function openListenSettings({ anchor, autoplay = true, voice = false, onClose } = {}) {
  const o = openPanel({
    title: '듣기 설정', anchor, width: 400, onClose,
    body: `<div class="n-win__group"><span class="n-win__label">빠르기</span>${nPick({ id: 'ls-speed', options: SPEEDS, value: listenSpeed(), label: '빠르기' })}</div>
      ${voice ? `<div class="n-win__group"><span class="n-win__label">목소리</span>${nPick({ id: 'ls-voice', options: VOICES, value: listenVoice(), label: '목소리' })}</div>` : ''}
      ${autoplay ? nSwitchRow({ id: 'ls-auto', label: '문제가 나오면 바로 듣기', on: getAutoplayEnabled() }) : ''}`,
  });
  o.win.querySelector('#ls-speed').addEventListener('n-pick', (e) => setSavedSpeed(e.detail.value));
  o.win.querySelector('#ls-voice')?.addEventListener('n-pick', (e) => setListenVoice(e.detail.value));
  o.win.querySelector('#ls-auto')?.addEventListener('n-switch', (e) => setPref('autoplay', e.detail.on));
  return o;
}
