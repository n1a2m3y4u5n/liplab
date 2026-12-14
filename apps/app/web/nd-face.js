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
import { mountHead3D } from './screens/practice-3d.js';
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

/** opts: text(글자나 함수), sound(소리도 낼지: 값이나 함수), camera, autoplay(준비되면 바로), onEnd, onReady(ok), settings=false 면 톱니바퀴는 직접 */
export function bindFace(el, opts = {}) {
  const val = (v) => (typeof v === 'function' ? v() : v);
  const box = el.classList.contains('n-facebox') ? el : el.querySelector('.n-facebox');
  const time = el.querySelector('.n-time'); const btn = el.querySelector('[data-n-play]'); const gear = el.querySelector('.n-gear');
  const playName = btn?.getAttribute('aria-label') || '보기';
  let ctl = null; let ok = false; let dead = false; let raf = 0; let playing = false;
  let len = 1; let turn = 0; // len: 마지막으로 본 말의 길이(초). 끝나거나 멈춰도 그대로 보여 준다
  const put = (p, sec = len) => setNTime(time, { now: p >= 1 ? Math.max(1, sec) : Math.floor(sec * p), total: Math.max(1, sec), p });
  const halt = () => { cancelAnimationFrame(raf); raf = 0; playing = false; btn?.classList.remove('is-playing'); btn?.setAttribute('aria-label', playName); box.classList.remove('is-talking'); };
  const end = () => { if (!playing) return; halt(); put(1); opts.onEnd?.(); };
  const stop = () => { halt(); ctl?.stop?.(); stopTts(); put(1); };
  /** o.rate: 이번 한 번만 다른 빠르기(예: '천천히 보기' 0.75). 없으면 보기 설정의 빠르기 */
  const play = (o) => {
    const text = val(opts.text); if (!text || dead) return;
    stopTts(); halt(); playing = true;
    btn?.classList.add('is-playing'); btn?.setAttribute('aria-label', '멈추기'); box.classList.add('is-talking');
    const rate = Number(o?.rate) || Number(faceSpeed()) || 1; const sound = !!val(opts.sound);
    const known = getKnownDuration(text); const tr = ctl?.getTrack?.();
    const eff = sound && tr && known > 0 ? syncSpeed(tr.duration, known, rate) : rate;
    const sec = ok && tr ? tr.duration / eff : (known || Math.max(0.8, String(text).length * 0.22)) / rate;
    len = sec; const mine = ++turn;
    usage.note('play'); // 사용 기록: 입 모양을 몇 번 봤는지
    if (ok) ctl.play(eff);
    if (sound) say(text, { rate });
    const t0 = performance.now();
    const step = (now) => { if (!playing) return; const p = Math.min(1, (now - t0) / 1000 / sec); put(p, sec); if (p < 1) raf = requestAnimationFrame(step); else end(); };
    raf = requestAnimationFrame(step);
    // 화면이 뒤로 가 그리기가 멈춰도 끝은 알려 준다
    setTimeout(() => { if (playing && mine === turn && performance.now() - t0 > sec * 1000 + 250) end(); }, sec * 1000 + 400);
  };
  const load = () => {
    ctl?.dispose?.();
    ctl = mountHead3D(box.querySelector('canvas'), {
      text: val(opts.text) || '아', camera: opts.camera ?? faceCam(), backdrop: false,
      onState(st) {
        if (dead) return;
        if (st === 'ready') { ok = true; box.classList.add('is-ready'); opts.onReady?.(true); if (opts.autoplay ?? getAutoplayEnabled()) play(); }
        else if (st === 'fail') { ok = false; box.classList.add('is-fail'); box.querySelector('.n-facebox__fail').hidden = !!opts.quiet; opts.onReady?.(false); }
      },
    });
  };
  const onBtn = () => (playing ? stop() : play());
  const onGear = () => { if (gear.getAttribute('aria-expanded') !== 'true') openFaceSettings({ anchor: gear, hint: opts.hint, onCam: (v) => ctl?.setCamera?.(v), onHint: opts.onHint, onOpen: opts.onSettingsOpen, onClose: opts.onSettingsClose }); };
  btn?.addEventListener('click', onBtn);
  if (opts.settings !== false) gear?.addEventListener('click', onGear);
  load();
  return {
    play, stop, isReady: () => ok, isPlaying: () => playing,
    setText(t) { halt(); ctl?.stop?.(); stopTts(); len = 1; ctl?.setText?.(t); put(1); }, // 이전 재생·소리를 멈추고 새 말을 준비한다
    neutral() { halt(); ctl?.neutral?.(); },
    setCamera(v) { ctl?.setCamera?.(v); },
    destroy() { dead = true; halt(); stopTts(); ctl?.dispose?.(); ctl = null; btn?.removeEventListener('click', onBtn); gear?.removeEventListener('click', onGear); },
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
