// ST3 · 이야기 진행: 말하는 사람과 말이 크게 (상황 대화와 같은 틀에 얼굴만 더했다)
// 한 마디 → 다음 → … 사이사이에 듣고 고르기 · 입 모양 보고 고르기 · 할 말 고르기 · 따라 말하기가 나온다.
// 틀리면 정답을 보여 주고 다음으로 넘어간다.
import { esc, at, nButton, nIcon, nRound, nGear, nAnswer, markAnswer, setNProgress, appear } from '../nd.js';
import { listenSpeed, openListenSettings } from '../nd-listen.js';
import { nFaceBox, nFacePlayer, bindFace } from '../nd-face.js';
import { getAutoplayEnabled } from '../components.js';
import { haptic } from '../motion.js';
import { preload } from '../tts-play.js';
import { getEpisode, setLastViewed } from './story-data.js';
import { NK_TAG, nkTop, nkTurn, nkToggle, nkFace, nkLineWave, paintWave, nkVoice, openPast, bindSay, nkSayButton, storyName, curly } from './nd-talk-parts.js';

export const nd = true;

const of = (ctx) => getEpisode(Number(ctx.query.get('s')) || 1, Number(ctx.query.get('ep')) || 1);
const LONG = 24; // 이보다 길면 휴대폰에서 얼굴을 작게 해 글자 자리를 만든다
let lips = false; // '입 모양'을 켜 두면 다음 사람도 입 모양으로

/** 둘레 소리: 듣고 고르기에서 말소리 뒤에 작게 깔린다 */
function noisePlayer() {
  let ac = null;
  return {
    start() {
      this.stop();
      try {
        const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
        ac = new AC();
        const buf = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate); const data = buf.getChannelData(0); let last = 0;
        for (let i = 0; i < data.length; i += 1) { last = (last + 0.04 * (Math.random() * 2 - 1)) / 1.04; data[i] = last * 1.8; }
        const src = ac.createBufferSource(); src.buffer = buf; src.loop = true;
        const low = ac.createBiquadFilter(); low.type = 'lowpass'; low.frequency.value = 900;
        const gain = ac.createGain(); gain.gain.value = 0.08;
        src.connect(low); low.connect(gain); gain.connect(ac.destination); src.start();
      } catch { /* 소리를 못 깔아도 문제는 풀 수 있다 */ }
    },
    stop() { try { ac?.close(); } catch { /* ignore */ } ac = null; },
  };
}

/** 한 화를 차례로 편다 */
const buildSteps = (ep) => (ep.scenes || []).flatMap((sc) => [
  ...(sc.lines || []).map((line) => ({ kind: 'line', line })),
  ...(sc.interaction ? [{ kind: sc.interaction.type, it: sc.interaction }] : []),
]);

export function render() { return '<div data-nk-story></div>'; }

export function mount(view, ctx) {
  const root = view.querySelector('[data-nk-story]');
  const { season, ep } = of(ctx);
  if (!season.ready || !ep.scenes?.length) { location.replace('#/story'); return undefined; }
  setLastViewed(season.n, ep.n);
  const steps = buildSteps(ep); const total = steps.length;
  const title = `${storyName(season)} ${ep.n}화`; const exit = `#/story?s=${season.n}`;
  const voice = nkVoice(); const noise = noisePlayer();
  const past = []; // 지난 말
  let i = 0; let shown = 1; let face = null; let offSay = null; let timer = 0; let dead = false;

  const clear = () => { clearTimeout(timer); voice.stop(); noise.stop(); face?.destroy(); face = null; offSay?.(); offSay = null; };
  const later = (fn, ms) => { clearTimeout(timer); timer = setTimeout(() => { if (!dead) fn(); }, ms); };
  const speed = (line) => (Number(listenSpeed()) || 1) * (line?.speed || 1);
  const keep = (who, text) => past.push({ who, text });
  const nextStep = () => {
    if (dead) return;
    i += 1;
    if (i >= total) { clear(); ctx.go(`#/story/done?s=${season.n}&ep=${ep.n}`); return; }
    show(steps[i], true);
  };
  const top = () => nkTop({ title, href: exit, value: shown, max: total });
  /** 화면을 바꾸고 위쪽 줄을 잇는다 */
  function put(html, move) {
    clear();
    root.innerHTML = html;
    root.querySelector('.n-sq.is-quit')?.removeAttribute('data-nav-back'); // 그만하면 늘 이 이야기의 화 목록으로
    if (shown !== i + 1) { shown = i + 1; requestAnimationFrame(() => setNProgress(root.querySelector('#nk-progress'), shown, total)); }
    const btn = root.querySelector('#nk-past');
    btn.addEventListener('click', () => { voice.stop(); openPast({ rows: past, anchor: btn }); });
    if (move) {
      window.scrollTo({ top: 0, behavior: 'instant' });
      root.querySelector('.nk-turn')?.focus({ preventScroll: true });
      appear(root.querySelector('[data-in]'));
    }
  }
  const preloadNext = () => { const n = steps[i + 1]; const t = n?.line?.text ?? n?.it?.targetLine; if (t) preload([t]); };

  /* ── 들을 차례 ── */
  const actor = (id, name, text) => `<div class="nk-actor">${nkFace(id)}<div class="nk-actor__side"><div class="nk-who"><p class="n-t-title nk-who__name">${esc(name)}</p>${NK_TAG}</div>${nkLineWave(text)}</div></div><p class="nk-big n-t-practice">${esc(curly(text))}</p>`;
  function listen(line, move, onNext) {
    put(`<div class="nk-talk is-listen${line.text.length > LONG ? ' is-long' : ''}">${top()}
      <section class="nk-them" data-in>${actor(line.speakerId, line.speakerName, line.text)}</section>
      <section class="nk-me">${nkTurn('listen', '들을 차례예요')}<p class="nk-note n-t-sub n-c-sub" id="nk-note" role="status" hidden></p><div class="nk-turns"><div class="nk-choices">${nButton({ label: '다시 듣기', id: 'nk-again' })}${nkToggle({ id: 'nk-lips', label: '입 모양', on: lips })}</div>${nButton({ label: '다음', kind: 'main', id: 'nk-next', block: true })}</div></section></div>`, move);
    const wave = root.querySelector('[data-wave]');
    const hear = () => {
      if (face?.isReady()) face.play(); // 소리 없이 입만. 소리와 물결은 아래에서
      voice.play(line.text, { rate: speed(line), onP: (p) => paintWave(wave, p) });
    };
    const note = root.querySelector('#nk-note'); const toggle = root.querySelector('#nk-lips');
    const hideLips = () => { face?.destroy(); face = null; toggle.setAttribute('aria-pressed', 'false'); root.querySelector('[data-face]').outerHTML = nkFace(line.speakerId); };
    const showLips = (play) => {
      face?.destroy(); note.hidden = true; toggle.setAttribute('aria-pressed', 'true');
      const box = root.querySelector('[data-face]'); box.classList.add('is-live'); box.innerHTML = nFaceBox({ label: `${line.speakerName} 입 모양` });
      face = bindFace(box.querySelector('.n-facebox'), { text: () => line.text, sound: false, autoplay: false, camera: 'mouth', quiet: true, onReady: (ok) => {
        if (ok) { if (play) hear(); return; }
        lips = false; hideLips(); note.textContent = '얼굴을 불러오지 못했어요'; note.hidden = false;
      } });
    };
    root.querySelector('#nk-again').addEventListener('click', hear);
    toggle.addEventListener('click', () => { lips = !lips; if (lips) showLips(true); else hideLips(); });
    root.querySelector('#nk-next').addEventListener('click', () => { keep(line.speakerName, line.text); onNext(); });
    if (lips) showLips(false);
    if (getAutoplayEnabled()) later(hear, move ? 250 : 0);
    preloadNext();
  }

  /* ── 따라 말하기 ── */
  function shadow(it, move) {
    const text = it.targetLine;
    put(`<div class="nk-talk is-speak">${top()}
      <section class="nk-them"><div class="nk-model">${nkFace(it.speakerId)}<div class="nk-model__side"><p class="n-t-card nk-model__name">${esc(it.speakerName)}</p><button type="button" class="n-btn is-block nk-replay" id="nk-again">${nIcon('start', { cls: 'n-round__go' })}${nIcon('stop', { cls: 'n-round__stop' })}<span>들어 보기</span></button></div></div></section>
      <section class="nk-me">${nkTurn('mic', '말할 차례예요')}<div class="nk-sayline" data-in><p class="n-t-practice">${esc(curly(text))}</p></div>
        <p class="nk-note n-t-sub n-c-sub" id="nk-note" role="status" hidden></p>
        <div class="nk-acts">${nButton({ label: '건너뛰기', kind: 'white', id: 'nk-skip', cls: 'nk-skip' })}${nkSayButton('nk-main')}</div></section></div>`, move);
    const again = root.querySelector('#nk-again'); const off = () => again.classList.remove('is-playing');
    again.addEventListener('click', () => {
      if (voice.isPlaying()) { voice.stop(); off(); return; }
      again.classList.add('is-playing'); voice.play(text, { onEnd: off });
    });
    const go = () => { keep(it.speakerName, text); nextStep(); };
    root.querySelector('#nk-skip').addEventListener('click', go);
    offSay = bindSay(root.querySelector('#nk-say'), root.querySelector('#nk-note'), { onStart: () => { voice.stop(); off(); }, onDone: go });
    preloadNext();
  }

  /* ── 듣고 고르기 · 입 모양 보고 고르기 ── */
  const answers = (it) => `<div class="n-answers" role="group" aria-label="보기">${it.options.map((o, k) => nAnswer({ label: curly(o), value: k, size: 'title' })).join('')}</div>`;
  function judge(it, btn, text, after) {
    const btns = [...root.querySelectorAll('[data-answer]')]; if (btns[0].disabled) return;
    const pick = Number(btn.dataset.answer); const ok = pick === it.answerIndex;
    btns.forEach((x) => { x.disabled = true; });
    markAnswer(btns[it.answerIndex], ok ? 'right' : 'reveal');
    if (!ok) markAnswer(btn, 'wrong');
    haptic(ok ? 'ok' : 'err');
    root.querySelector('.nk-talk').classList.add('is-judged');
    keep(it.speakerName, text);
    noise.stop();
    after?.();
    // 큰 글자를 다 읽을 만큼 기다렸다가 다음으로
    later(nextStep, Math.max(ok ? 1800 : 2600, 1000 + text.length * 110));
  }
  function noisy(it, move) {
    const text = it.targetLine;
    put(`<div class="nk-talk is-listen is-quiz">${top()}
      <section class="nk-them"><div data-said><div class="nk-actor">${nkFace(it.speakerId)}<div class="nk-actor__side"><div class="nk-who"><p class="n-t-title nk-who__name">${esc(it.speakerName)}</p>${NK_TAG}</div></div></div>
        <div class="nk-hear">${nkLineWave(text, { noise: true })}<div class="n-playrow">${nRound({ id: 'nk-play', label: '소리 듣기' })}${nGear({ id: 'nk-gear' })}</div></div></div></section>
      <section class="nk-me is-top nk-quiz">${nkTurn('listen', '잘 듣고 골라요')}<p class="nk-quiz__q n-t-card">${esc(curly(it.prompt))}</p>${answers(it)}</section></div>`, move);
    const wave = root.querySelector('[data-wave]'); const play = root.querySelector('#nk-play'); const gear = root.querySelector('#nk-gear');
    const off = () => { noise.stop(); play.classList.remove('is-playing'); play.setAttribute('aria-label', '소리 듣기'); };
    const hear = () => {
      if (voice.isPlaying()) { voice.stop(); off(); paintWave(wave, 0); return; }
      noise.start(); play.classList.add('is-playing'); play.setAttribute('aria-label', '멈추기');
      voice.play(text, { onP: (p) => paintWave(wave, p), onEnd: off });
    };
    play.addEventListener('click', hear);
    gear.addEventListener('click', () => { voice.stop(); off(); openListenSettings({ anchor: gear }); });
    root.querySelector('.n-answers').addEventListener('click', (e) => {
      const b = e.target.closest('[data-answer]'); if (!b) return;
      judge(it, b, text, () => {
        voice.stop();
        const said = root.querySelector('[data-said]');
        said.innerHTML = actor(it.speakerId, it.speakerName, text);
        root.querySelector('.nk-talk').classList.add('is-said', ...(text.length > LONG ? ['is-long'] : []));
        paintWave(said, 1); appear(said.querySelector('.nk-big'));
      });
    });
    if (getAutoplayEnabled()) later(hear, 350);
    preloadNext();
  }
  function watch(it, move) {
    const text = it.silentLine;
    put(`<div class="nk-talk is-listen is-quiz">${top()}
      <section class="nk-them"><div class="nk-watch"><div class="nk-watch__who">${nkFace(it.speakerId)}<p class="n-t-title nk-who__name">${esc(it.speakerName)}</p></div>${nFacePlayer({ id: 'nk-lipplayer' })}</div></section>
      <section class="nk-me is-top nk-quiz">${nkTurn('lips', '잘 보고 골라요')}${answers(it)}</section></div>`, move);
    face = bindFace(root.querySelector('#nk-lipplayer'), { text: () => text, sound: false });
    root.querySelector('.n-answers').addEventListener('click', (e) => { const b = e.target.closest('[data-answer]'); if (b) judge(it, b, text); });
    preloadNext();
  }

  /* ── 할 말 고르기 ── */
  function branch(it, move) {
    const to = it.choices[0].replyLine;
    put(`<div class="nk-talk is-speak is-pick">${top()}
      <section class="nk-them"><div class="nk-model is-name">${nkFace(to.speakerId)}<div class="nk-model__side"><p class="n-t-title">${esc(to.speakerName)}</p></div></div></section>
      <section class="nk-me">${nkTurn('talk', '할 말을 골라요')}<div class="nk-lines" data-in role="group" aria-label="할 말">${it.choices.map((c, k) => `<button type="button" class="nk-lineopt"${at({ 'data-k': k })}>${nkFace(c.branchLine.speakerId)}<span class="nk-lineopt__text"><span class="n-t-sub-b n-c-sub">${esc(c.branchLine.speakerName)}</span><strong>${esc(curly(c.branchLine.text))}</strong></span></button>`).join('')}</div></section></div>`, move);
    root.querySelector('.nk-lines').addEventListener('click', (e) => {
      const b = e.target.closest('[data-k]'); if (!b || b.disabled) return;
      root.querySelectorAll('[data-k]').forEach((x) => { x.disabled = true; });
      b.classList.add('is-picked'); haptic('select');
      const c = it.choices[Number(b.dataset.k)];
      keep(c.branchLine.speakerName, c.branchLine.text);
      // 고른 말에 대한 대답을 이어서 듣는다 (차례 수는 그대로)
      later(() => listen(c.replyLine, true, nextStep), 420);
    });
    preload(it.choices.map((c) => c.replyLine.text));
  }

  function show(st, move) {
    if (st.kind === 'line') listen(st.line, move, nextStep);
    else if (st.kind === 'shadow_speak') shadow(st.it, move);
    else if (st.kind === 'noise_listen') noisy(st.it, move);
    else if (st.kind === 'lipread') watch(st.it, move);
    else if (st.kind === 'branch') branch(st.it, move);
    else nextStep();
  }
  // 확인용: ?step=5 이면 다섯째 차례부터
  i = Math.max(0, Math.min(total - 1, (Number(ctx.query.get('step')) || 1) - 1)); shown = i + 1;
  show(steps[i], false);
  return () => { dead = true; clear(); };
}
