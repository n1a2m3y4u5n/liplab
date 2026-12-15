// 새 디자인 · 말하는 얼굴과 보기 설정 (입 모양 문제 · 비교 · 말하기 · 이야기 · 놀이 · 랭킹전이 같이 쓴다)
// 쓰는 법
//   render: nFacePlayer({ id: 'fp' })                 얼굴 + 시간 줄 + 둥근 보기 단추 + 톱니바퀴
//           nFaceBox({ id: 'f1' })                    얼굴만
//   mount : const face = bindFace(root.querySelector('#fp'), { text: () => item.answer, sound: false, onEnd });
//           face.play(); face.setText('오이'); face.setCamera('mouth'); face.destroy();
// 얼굴 파일을 못 불러오면 빈 얼굴과 '얼굴을 불러오지 못했어요'가 나오고, play()는 시간 줄만 움직인다.
import { nRound, nGear, nTime, setNTime, nPick, nSwitchRow, openPanel, nFaceBlank, esc } from './nd.js';
import { getSavedCam, setSavedCam, setSavedSpeed, getAutoplayEnabled } from './components.js';
import { listenSpeed } from './nd-listen.js';
import { mountHead3D, prefetchTrack } from './screens/practice-3d.js';
import { say, stop as stopTts, getKnownDuration, syncSpeed } from './tts-play.js';
import { usage } from './usage-log.js';

export const FACE_SIZES = [{ value: 'front', label: '얼굴 전체' }, { value: 'mouth', label: '입 크게' }];
export function faceCam(fallback = 'front') { const v = getSavedCam(fallback); return v === 'mouth' ? 'mouth' : 'front'; }
export const faceSpeed = () => (listenSpeed() === '0.75' ? '0.75' : '1');
export function getHint() { try { return localStorage.getItem('liplab.hint') === '1'; } catch { return false; } }
export function setHint(on) { try { localStorage.setItem('liplab.hint', on ? '1' : '0'); } catch { /* 저장 못 해도 계속 */ } usage.setting('hint', on ? 'on' : 'off'); }

export const nFaceBox = ({ id, cls = '', label = '말하는 얼굴' } = {}) => `<div class="n-facebox${cls ? ` ${cls}` : ''}"${id ? ` id="${esc(id)}"` : ''} role="img" aria-label="${esc(label)}">${nFaceBlank()}<canvas class="n-facebox__cv" aria-hidden="true"></canvas><p class="n-facebox__fail" hidden>얼굴을 불러오지 못했어요</p></div>`;

export function nFacePlayer({ id = 'n-face', gear = true, gearLabel = '보기 설정', playLabel = '입 모양 보기' } = {}) {
  return `<div class="n-faceplayer" id="${esc(id)}">${nFaceBox()}${nTime({ now: '0:01', total: '0:01', p: 1 })}<div class="n-playrow">${nRound({ label: playLabel, attrs: { 'data-n-play': true } })}${gear ? nGear({ label: gearLabel }) : ''}</div></div>`;
}

export const REPEAT_GAP_MS = 900; // 끝나고 다시 말하기까지 쉬는 틈(사장님 12-15: 0.8~1초)
/** 지금 화면의 얼굴들. 답 칸을 누르면 모두 멈추고 그 문제에서는 다시 되풀이하지 않는다 */
const LIVE = new Set();
if (typeof document !== 'undefined') {
  document.addEventListener('click', (e) => {
    if (!e.target?.closest?.('.n-answer, [data-answer]')) return;
    LIVE.forEach((f) => f.answered());
  }, true);
}

/** 재생 바: 0초 ─●─ 1초. 끌거나 눌러서 자리를 옮긴다(키보드 ← → Home End).
 *  start(): 손을 대는 순간, move(u): 자리(0~1), end(): 손을 뗄 때. 돌려주는 destroy() 로 걷는다 */
export function seekBar(time, { label = '재생 위치', start, move, end } = {}) {
  const bar = time?.querySelector('.n-time__bar');
  if (!bar) return { bar: null, destroy() {} };
  time.classList.add('n-time--seek');
  if (!bar.querySelector('.n-time__dot')) bar.insertAdjacentHTML('beforeend', '<b class="n-time__dot" aria-hidden="true"></b>');
  bar.setAttribute('role', 'slider'); bar.tabIndex = 0;
  bar.setAttribute('aria-label', label); bar.setAttribute('aria-valuemin', '0'); bar.setAttribute('aria-valuemax', '100');
  let drag = false;
  const uOf = (e) => { const r = bar.getBoundingClientRect(); return r.width ? Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)) : 0; };
  const now = () => Number(getComputedStyle(bar).getPropertyValue('--p')) || 0;
  const onDown = (e) => {
    if (e.button > 0) return;
    e.preventDefault(); drag = true; start?.();
    try { bar.setPointerCapture(e.pointerId); } catch { /* 못 잡아도 끌기는 된다 */ }
    bar.classList.add('is-drag'); move?.(uOf(e));
  };
  const onMove = (e) => { if (drag) move?.(uOf(e)); };
  const onUp = () => { if (!drag) return; drag = false; bar.classList.remove('is-drag'); end?.(); };
  const onKey = (e) => {
    const k = e.key; const p = now();
    const to = k === 'ArrowRight' || k === 'ArrowUp' ? p + 0.1 : k === 'ArrowLeft' || k === 'ArrowDown' ? p - 0.1 : k === 'Home' ? 0 : k === 'End' ? 1 : null;
    if (to === null) return;
    e.preventDefault(); start?.(); move?.(Math.max(0, Math.min(1, to)));
  };
  bar.addEventListener('pointerdown', onDown); bar.addEventListener('pointermove', onMove);
  bar.addEventListener('pointerup', onUp); bar.addEventListener('pointercancel', onUp); bar.addEventListener('keydown', onKey);
  return {
    bar,
    destroy() {
      bar.removeEventListener('pointerdown', onDown); bar.removeEventListener('pointermove', onMove);
      bar.removeEventListener('pointerup', onUp); bar.removeEventListener('pointercancel', onUp); bar.removeEventListener('keydown', onKey);
    },
  };
}

/** opts: text(글자나 함수), sound(소리도 낼지: 값이나 함수), camera, autoplay(준비되면 바로), onEnd(처음 한 바퀴가 끝났을 때만), onReady(ok), settings=false 면 톱니바퀴는 직접
 *  loop=false 면 끝나도 되풀이하지 않는다, bar=false 면 재생 바를 붙이지 않는다, rate(값이나 함수: 놀이가 정한 빠르기), speaker, hold(참이면 시작하지 않음), onPlay, no3d */
export function bindFace(el, opts = {}) {
  const val = (v) => (typeof v === 'function' ? v() : v);
  const box = el.classList.contains('n-facebox') ? el : el.querySelector('.n-facebox');
  let time = el.querySelector('.n-time');
  if (!time && opts.bar !== false) { box.insertAdjacentHTML('afterend', nTime({ now: 1, total: 1, p: 1 })); time = box.nextElementSibling; time.classList.add('n-time--face'); }
  const btn = el.querySelector('[data-n-play]'); const gear = el.querySelector('.n-gear');
  const playName = btn?.getAttribute('aria-label') || '보기';
  let ctl = null; let ok = false; let dead = false; let raf = 0;
  let moving = false; // 입이 지금 움직이는 중
  let looping = false; // 되풀이 중(틈에서 쉬는 동안도 참)
  let answered = false; // 답을 골랐다: 다음 말이 올 때까지 되풀이하지 않는다
  let gapTimer = 0; let endTimer = 0; let first = false; // first: 이번 보기의 첫 바퀴(onEnd 는 이때만)
  let len = 1; let pos = 1; let turn = 0; let once = 0; // once: 이번 한 번만 다른 빠르기
  const rateNow = () => once || Number(val(opts.rate)) || Number(faceSpeed()) || 1;
  const lenOf = (text, sound, rate) => {
    const known = getKnownDuration(text); const tr = ctl?.getTrack?.();
    const e = sound && tr && known > 0 ? syncSpeed(tr.duration, known, rate) : rate;
    return { e, sec: ok && tr ? tr.duration / e : (known || Math.max(0.8, String(text).length * 0.22)) / rate };
  };
  const put = (p, sec = len) => {
    pos = Math.max(0, Math.min(1, p));
    const total = Math.max(1, Math.round(sec));
    setNTime(time, { now: pos >= 1 ? total : Math.floor(sec * pos), total, p: pos });
    bar?.setAttribute('aria-valuenow', String(Math.round(pos * 100)));
    bar?.setAttribute('aria-valuetext', `${total}초 중 ${Math.floor(sec * pos)}초`);
  };
  const showBtn = (on) => { btn?.classList.toggle('is-playing', on); btn?.setAttribute('aria-label', on ? '멈추기' : playName); };
  const halt = () => { turn += 1; cancelAnimationFrame(raf); raf = 0; clearTimeout(endTimer); moving = false; box.classList.remove('is-talking'); };
  const quiet = () => { halt(); clearTimeout(gapTimer); gapTimer = 0; looping = false; showBtn(false); };
  const ended = () => {
    if (first) { first = false; once = 0; opts.onEnd?.(); }
    if (dead || !looping || answered || opts.loop === false) { looping = false; showBtn(false); return; }
    // 약 0.9초 쉬고 다시. 되풀이는 소리 없이 입만, 기록(본 횟수)은 늘리지 않는다
    gapTimer = setTimeout(() => { gapTimer = 0; if (!dead && looping && !answered && !val(opts.hold)) run(0, { sound: false }); else quiet(); }, REPEAT_GAP_MS);
  };
  /** from(0~1)부터 입을 움직인다. 소리는 처음부터 볼 때만 */
  function run(from, { sound }) {
    const text = val(opts.text); if (!text || dead) return;
    halt(); moving = true; box.classList.add('is-talking'); showBtn(true);
    const rate = rateNow();
    const { e, sec } = lenOf(text, sound, rate); len = sec; const mine = turn;
    if (ok) ctl.play(e, from);
    if (sound && from <= 0) say(text, { rate, speaker: opts.speaker });
    const t0 = performance.now() - from * sec * 1000;
    const done = () => { if (mine !== turn || !moving) return; halt(); put(1, sec); ended(); };
    const step = (now) => { if (mine !== turn) return; const p = Math.min(1, (now - t0) / 1000 / sec); put(p, sec); if (p < 1) raf = requestAnimationFrame(step); else done(); };
    raf = requestAnimationFrame(step);
    // 화면이 뒤로 가 그리기가 멈춰도 끝은 알려 준다
    endTimer = setTimeout(done, (1 - from) * sec * 1000 + 400);
  }
  /** 처음부터 보기. o.rate: 이번 한 번만 다른 빠르기(예: '천천히 보기' 0.75). 없으면 보기 설정의 빠르기 */
  /*  o.again: 화면이 스스로 되풀이하는 것(기록·onPlay 없음, 소리 없음). o.from(0~1): 그 자리부터(소리 없음) */
  const play = (o) => {
    const text = val(opts.text); if (!text || dead || val(opts.hold)) return;
    stopTts(); clearTimeout(gapTimer); gapTimer = 0;
    first = true; looping = opts.loop !== false && !answered; once = Number(o?.rate) || 0;
    if (!o?.again) { usage.note('play'); opts.onPlay?.(); } // 사용 기록: 입 모양을 몇 번 봤는지(되풀이는 세지 않는다)
    const from = Math.max(0, Math.min(1, Number(o?.from) || 0));
    run(from, { sound: !o?.again && from <= 0 && !!val(opts.sound) });
  };
  const stop = () => { quiet(); ctl?.stop?.(); stopTts(); put(pos <= 0 ? 1 : pos); };
  /** 바를 끌거나 눌렀을 때: 그 자리 입 모양. 재생 중이었으면 놓은 자리부터 이어서(소리 없이) */
  let wasOn = false;
  const seekTo = (u) => { put(u); ctl?.seek?.(pos); };
  const sb = opts.bar !== false ? seekBar(time, {
    label: '입 모양 재생 위치',
    start() { wasOn = moving || !!gapTimer; quiet(); ctl?.stop?.(); stopTts(); },
    move: seekTo,
    end() { if (wasOn && pos < 1) { looping = opts.loop !== false && !answered; first = false; run(pos, { sound: false }); } },
  }) : null;
  const bar = sb?.bar ?? null;
  const load = () => {
    ctl?.dispose?.();
    if (opts.no3d) { box.classList.add('is-fail'); queueMicrotask(() => { if (!dead && (opts.autoplay ?? getAutoplayEnabled())) play(); }); return; }
    ctl = mountHead3D(box.querySelector('canvas'), {
      text: val(opts.text) || '아', camera: opts.camera ?? faceCam(), backdrop: false,
      onState(st) {
        if (dead) return;
        if (st === 'ready') { ok = true; box.classList.add('is-ready'); opts.onReady?.(true); if (opts.autoplay ?? getAutoplayEnabled()) play(); }
        else if (st === 'fail') { ok = false; box.classList.add('is-fail'); box.querySelector('.n-facebox__fail').hidden = !!opts.quiet; opts.onReady?.(false); }
      },
    });
  };
  // 단추: 움직이는 중(쉬는 틈 포함)이면 멈추고, 바를 끌어 중간에 세워 뒀으면 그 자리부터, 아니면 처음부터
  const onBtn = () => {
    if (moving || gapTimer) return stop();
    if (pos > 0 && pos < 1 && !val(opts.hold)) { looping = opts.loop !== false && !answered; first = false; return run(pos, { sound: false }); }
    return play();
  };
  const onGear = () => { if (gear.getAttribute('aria-expanded') !== 'true') openFaceSettings({ anchor: gear, hint: opts.hint, onCam: (v) => ctl?.setCamera?.(v), onHint: opts.onHint, onOpen: opts.onSettingsOpen, onClose: opts.onSettingsClose }); };
  btn?.addEventListener('click', onBtn);
  if (opts.settings !== false) gear?.addEventListener('click', onGear);
  load();
  const me = { answered() { if (!el.isConnected) return; answered = true; if (moving || gapTimer) stop(); } };
  /* 답을 고른 화면이 직접 부를 때도(키보드로 고르기 등) 같은 일 */
  LIVE.add(me);
  return {
    play, stop, answered: me.answered, isReady: () => ok, isPlaying: () => moving || !!gapTimer,
    setText(t) { quiet(); answered = false; ctl?.stop?.(); stopTts(); len = 1; ctl?.setText?.(t); put(1); }, // 이전 재생·소리를 멈추고 새 말을 준비한다
    neutral() { quiet(); answered = false; ctl?.stop?.(); stopTts(); ctl?.neutral?.(); put(1); },
    /** 그 자리(0~1) 입 모양으로 멈춰 세운다(두 얼굴을 한 바로 다루는 화면용) */
    seek(u) { quiet(); ctl?.stop?.(); stopTts(); seekTo(u); },
    setCamera(v) { ctl?.setCamera?.(v); },
    prefetch(t) { try { prefetchTrack(t); } catch { /* 미리 만들기는 못 해도 된다 */ } },
    destroy() {
      dead = true; quiet(); stopTts(); LIVE.delete(me); ctl?.dispose?.(); ctl = null;
      btn?.removeEventListener('click', onBtn); gear?.removeEventListener('click', onGear);
      sb?.destroy();
    },
  };
}

/** 보기 설정 창: 빠르기 · 보이는 크기 · 힌트 보기(hint: true 일 때만). extra 로 줄을 더 넣을 수 있다 */
export function openFaceSettings({ anchor, hint = false, extra = '', place = 'beside', onCam, onHint, onOpen, onClose } = {}) {
  onOpen?.();
  const o = openPanel({
    title: '보기 설정', anchor, width: 320, place, onClose,
    body: `<div class="n-win__group"><span class="n-win__label">빠르기</span>${nPick({ id: 'fs-speed', options: [{ value: '0.75', label: '천천히' }, { value: '1', label: '보통' }], value: faceSpeed(), label: '빠르기' })}</div>
      <div class="n-win__group"><span class="n-win__label">보이는 크기</span>${nPick({ id: 'fs-cam', options: FACE_SIZES, value: faceCam(), label: '보이는 크기' })}</div>
      ${hint ? nSwitchRow({ id: 'fs-hint', label: '힌트 보기', on: getHint() }) : ''}${extra}`,
  });
  o.win.querySelector('#fs-speed').addEventListener('n-pick', (e) => setSavedSpeed(e.detail.value));
  o.win.querySelector('#fs-cam').addEventListener('n-pick', (e) => { setSavedCam(e.detail.value); usage.note('cam'); usage.setting('cam', e.detail.value); onCam?.(e.detail.value); });
  o.win.querySelector('#fs-hint')?.addEventListener('n-switch', (e) => { setHint(e.detail.on); onHint?.(e.detail.on); });
  return o;
}
