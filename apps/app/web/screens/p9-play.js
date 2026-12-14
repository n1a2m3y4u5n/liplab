// P9-4 · 대화 연습 (상황 대화 P6 과 내 상황이 같이 쓴다)
// 한 사람씩 크게: 들을 차례는 상대 칸이, 말할 차례는 내 칸이 하늘색으로 커진다.
// - 들을 차례: 낱말마다 한 줄씩 소리 물결. '입 모양'과 '글자'를 누르면 물결 자리에 얼굴이나 글자가 나온다.
// - 말할 차례: 할 말이 크게 보이고, 말하고 나면 다음으로 간다. 점수는 매기지 않는다.
import { esc, nButton, nIcon, setNProgress, appear } from '../nd.js';
import { nFaceBox, bindFace } from '../nd-face.js';
import { getAutoplayEnabled } from '../components.js';
import { beginSession, logAttempt } from '../learn-store.js';
import { preload } from '../tts-play.js';
import { p9State, getActiveTurns, loadPlaceDialogue, hasDialogue } from './p9-data.js';
import { isExhibit } from '../exhibit.js';
import { findScene } from './p6-situation.js';
import { NK_TAG, nkTop, nkTurn, nkToggle, nkWordWaves, paintWave, nkVoice, openPast, bindSay, nkSayButton } from './nd-talk-parts.js';

export const nd = true;

/** 물결 자리에 무엇을 보여 줄지: 'wave' | 'lips' | 'text'. 고른 것은 다음 차례에도 이어진다 */
let show = 'wave';

/** 장소 대화를 이 화면의 차례로 바꾼다 */
function loadScene(scene) {
  loadPlaceDialogue(scene, '');
  const cards = scene.cards || [];
  p9State.customTurns = (p9State.customTurns || []).map((t, i) => {
    if (t.speaker === 'other') return { ...t, speakerName: scene.who?.[t.stage] ?? scene.role };
    const n = Math.floor(i / 2); // 다른 답: 이 장소에서 아직 안 쓴 카드 말
    return { ...t, altText: cards[3 + n] ?? t.text };
  });
}
function titleOf(scene, turns) {
  if (scene) {
    const stages = new Set(turns.map((t) => t.stage));
    return stages.size === 1 ? `${scene.title} ${turns[0].stage}` : scene.title;
  }
  return p9State.blanks?.where || p9State.genMeta?.place || '치과';
}

const sceneOf = (ctx) => (ctx.query.get('from') === 'p6' ? findScene(ctx.query.get('place')) : null);

export function renderTalk(ctx, scene = null) {
  if (scene) loadScene(scene);
  if (!hasDialogue(scene) && !isExhibit()) { setTimeout(() => location.replace('#/practice/my-situation')); return '<div data-nk-talk></div>'; } // 만든 대화가 없으면 만들기 화면으로
  return '<div data-nk-talk></div>';
}

export function mountTalk(view, ctx, scene = null) {
  const root = view.querySelector('[data-nk-talk]');
  if (!hasDialogue(scene) && !isExhibit()) return undefined;
  const turns = getActiveTurns();
  const exit = scene ? '#/practice' : '#/practice/my-situation';
  const doneHref = `#/practice/my-situation/done${scene ? `?from=p6&place=${encodeURIComponent(scene.id)}` : ''}`;
  const title = titleOf(scene, turns);
  const voice = nkVoice();
  let at = Math.max(0, Math.min(turns.length - 1, (Number(ctx.query.get('turn')) || 1) - 1));
  let shown = at; let face = null; let offSay = null; let dead = false;

  beginSession('talk');
  preload(turns.filter((t) => t.speaker === 'other').map((t) => t.text));

  const clear = () => { voice.stop(); face?.destroy(); face = null; offSay?.(); offSay = null; };
  const go = (n) => {
    if (dead) return;
    if (n >= turns.length) { clear(); p9State.completedOnce = true; ctx.go(doneHref); return; }
    at = n; draw(true);
  };

  function listenView(t) {
    const next = turns[at + 1];
    return `<div class="nk-talk is-listen">${nkTop({ title, href: exit, value: shown + 1, max: turns.length })}
      <section class="nk-them" aria-label="${esc(t.speakerName)}"><div class="nk-who"><p class="n-t-title nk-who__name">${esc(t.speakerName)}</p>${NK_TAG}</div><div class="nk-stage" data-stage></div></section>
      <section class="nk-me">${nkTurn('listen', '들을 차례예요')}
        <div class="nk-turns"><div class="nk-choices">${nButton({ label: '다시 듣기', id: 'nk-again' })}${nkToggle({ id: 'nk-lips', label: '입 모양', on: show === 'lips' })}${nkToggle({ id: 'nk-text', label: '글자', on: show === 'text' })}</div>
        ${nButton({ label: next ? (next.speaker === 'me' ? '답하기' : '다음') : '마치기', kind: 'main', id: 'nk-next', block: true })}</div>
      </section></div>`;
  }
  function speakView(t) {
    const prev = turns.slice(0, at).reverse().find((x) => x.speaker === 'other');
    const swap = t.altText && (p9State.swapped[t.id] || t.altText !== t.text);
    return `<div class="nk-talk is-speak">${nkTop({ title, href: exit, value: shown + 1, max: turns.length })}
      <section class="nk-them">${prev ? `<div class="nk-heard"><div class="nk-who"><p class="n-t-body n-c-sub">${esc(prev.speakerName)}</p>${NK_TAG}</div><p class="nk-heard__line">${esc(prev.text)}</p>
        <button type="button" class="n-btn is-block nk-replay" id="nk-again">${nIcon('start', { cls: 'n-round__go' })}${nIcon('stop', { cls: 'n-round__stop' })}<span>다시 듣기</span></button></div>` : ''}</section>
      <section class="nk-me">${nkTurn('mic', '말할 차례예요')}
        <div class="nk-sayline"><div class="nk-sayline__top"><p class="n-t-body n-c-sub">이렇게 말해 보세요</p>${swap ? '<button type="button" class="nk-other n-t-body-b" id="nk-other">다른 답</button>' : ''}</div><p class="n-t-practice" id="nk-line">${esc(t.text)}</p></div>
        <p class="nk-note n-t-sub n-c-sub" id="nk-note" role="status" hidden></p>
        <div class="nk-acts">${nkSayButton('nk-main')}</div>
      </section></div>`;
  }

  /** 들을 차례의 물결 자리 */
  function stage(t, autoplay) {
    const box = root.querySelector('[data-stage]');
    voice.stop(); face?.destroy(); face = null;
    root.querySelector('#nk-lips').setAttribute('aria-pressed', String(show === 'lips'));
    root.querySelector('#nk-text').setAttribute('aria-pressed', String(show === 'text'));
    if (show === 'lips') {
      box.innerHTML = `<div class="nk-show">${nFaceBox({ label: `${t.speakerName} 입 모양` })}</div>`;
      face = bindFace(box.querySelector('.n-facebox'), { text: () => t.text, sound: true, autoplay });
    } else if (show === 'text') box.innerHTML = `<div class="nk-show"><p class="n-t-practice">${esc(t.text)}</p></div>`;
    else box.innerHTML = nkWordWaves(t.text);
    if (autoplay && show !== 'lips') hear(t);
  }
  function hear(t) {
    if (face) { face.play(); return; }
    const w = root.querySelector('[data-wave]');
    voice.play(t.text, { onP: (p) => paintWave(w, p) });
  }

  function draw(move) {
    clear();
    const t = { ...turns[at], ...getActiveTurns()[at] };
    const rows = turns.slice(0, at).map((x) => ({ who: x.speaker === 'me' ? '나' : x.speakerName, text: x.text, me: x.speaker === 'me' }));
    root.innerHTML = t.speaker === 'me' ? speakView(t) : listenView(t);
    if (shown !== at) requestAnimationFrame(() => { shown = at; setNProgress(root.querySelector('#nk-progress'), at + 1, turns.length); });
    const past = root.querySelector('#nk-past');
    past.addEventListener('click', () => { voice.stop(); openPast({ rows, anchor: past }); });
    if (t.speaker === 'me') {
      const again = root.querySelector('#nk-again'); const prev = turns.slice(0, at).reverse().find((x) => x.speaker === 'other');
      const off = () => again.classList.remove('is-playing');
      again?.addEventListener('click', () => {
        if (voice.isPlaying()) { voice.stop(); off(); return; }
        again.classList.add('is-playing'); voice.play(prev.text, { onEnd: off });
      });
      root.querySelector('#nk-other')?.addEventListener('click', () => {
        p9State.swapped[t.id] = !p9State.swapped[t.id];
        turns[at].text = getActiveTurns()[at].text;
        const line = root.querySelector('#nk-line'); line.textContent = turns[at].text; appear(line);
      });
      offSay = bindSay(root.querySelector('#nk-say'), root.querySelector('#nk-note'), {
        onStart: () => { voice.stop(); if (again) off(); },
        onDone: () => { logAttempt({ kind: 'talk', item: turns[at].text, ok: true, where: p9State.genMeta?.title || p9State.prompt || '상황 대화', turns: turns.slice(Math.max(0, at - 3), at + 1).map((x) => ({ who: x.speaker === 'me' ? 'me' : 'them', text: x.text })) }); go(at + 1); },
      });
    } else {
      root.querySelector('#nk-again').addEventListener('click', () => hear(t));
      root.querySelector('#nk-lips').addEventListener('click', () => { show = show === 'lips' ? 'wave' : 'lips'; stage(t, true); });
      root.querySelector('#nk-text').addEventListener('click', () => { show = show === 'text' ? 'wave' : 'text'; stage(t, false); });
      root.querySelector('#nk-next').addEventListener('click', () => go(at + 1));
      stage(t, getAutoplayEnabled());
    }
    if (move) {
      window.scrollTo({ top: 0, behavior: 'instant' });
      root.querySelector('.nk-turn').focus({ preventScroll: true });
      appear(root.querySelector(t.speaker === 'me' ? '.nk-sayline' : '.nk-stage'));
    }
  }
  draw(false);
  return () => { dead = true; clear(); };
}

export function render(ctx) { return renderTalk(ctx, sceneOf(ctx)); }
export function mount(view, ctx) { return mountTalk(view, ctx, sceneOf(ctx)); }
