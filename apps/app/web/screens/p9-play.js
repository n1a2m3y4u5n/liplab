// P9-4 · 대화 연습 (상황 대화 P6 과 내 상황이 같이 쓴다)
// 한 사람씩 크게: 들을 차례는 상대 칸이, 말할 차례는 내 칸이 하늘색으로 커진다.
// - 들을 차례: 낱말마다 한 줄씩 소리 물결. '입 모양'과 '글자'를 누르면 물결 자리에 얼굴이나 글자가 나온다.
// - 말할 차례: 할 말이 크게 보이고, 말하고 나면 '이렇게 들렸어요'와 같고 다른 낱말을 보여 준다. 다음으로는 내가 누를 때만 간다. 점수는 매기지 않는다.
import { esc, nButton, nIcon, nPick, setNProgress, appear } from '../nd.js';
import { nFaceBox, bindFace } from '../nd-face.js';
import { getAutoplayEnabled } from '../components.js';
import { beginSession, logAttempt } from '../learn-store.js';
import { preload } from '../tts-play.js';
import { p9State, getActiveTurns, loadPlaceDialogue, hasDialogue } from './p9-data.js';
import { isExhibit } from '../exhibit.js';
import { mountAiReportCorner } from '../feedback-ui.js';
import { dialogueId, dialogueContext } from '../feedback-plan.js';
import { lengthKey, rememberVariant } from './situation-data.js';
import { findScene } from './p6-situation.js';
import { compare, usable, verdictView } from '../speak-heard.js';
import { createTalkNoise, placeNoise, LEVELS, levelOf, readLevel, saveLevel } from '../talk-noise.js';
import { NK_TAG, nkTop, nkTurn, nkToggle, nkWordWaves, paintWave, nkVoice, bindSay, nkSayButton, nkMarked, nkHeardPanel, nkChoices, nkWriteButton } from './nd-talk-parts.js';

export const nd = true;

/** 물결 자리에 무엇을 보여 줄지: 'wave' | 'lips' | 'text'. 고른 것은 다음 차례에도 이어진다 */
let show = 'wave';

function titleOf(scene, turns) {
  if (scene) return scene.title;
  return p9State.genMeta?.title || p9State.genMeta?.place || '내 상황';
}

const sceneOf = (ctx) => (ctx.query.get('from') === 'p6' ? findScene(ctx.query.get('place')) : null);
const lenIn = (ctx) => lengthKey(ctx.query.get('len') || p9State.length);

export function renderTalk(ctx, scene = null, len = 'long', variant = 0) {
  if (scene) loadPlaceDialogue(scene, '', len, variant);
  if (!hasDialogue(scene) && !isExhibit()) { setTimeout(() => location.replace('#/practice/my-situation')); return '<div data-nk-talk></div>'; } // 만든 대화가 없으면 만들기 화면으로
  return '<div data-nk-talk></div>';
}

export function mountTalk(view, ctx, scene = null, len = 'long', variant = 0) {
  const root = view.querySelector('[data-nk-talk]');
  if (!hasDialogue(scene) && !isExhibit()) return undefined;
  const turns = getActiveTurns();
  if (scene) rememberVariant(scene.id, len, variant); // 다음에 이 장소를 열면 다른 대화가 나오게
  if (!turns.length) { location.replace('#/practice/my-situation'); return undefined; } // 만든 대화가 없으면 예시로 채우지 않고 만들기 화면으로
  const exit = scene ? '#/practice' : '#/practice/my-situation';
  // 시끄러운 곳 대화(상황 대화 3단계, ?noise=1): 들을 차례에 장소 소음을 깐다(talk-noise.js). 장소 대화에서만
  const noisy = !!scene && ctx.query.get('noise') === '1';
  const doneHref = `#/practice/my-situation/done${scene ? `?from=p6&place=${encodeURIComponent(scene.id)}&len=${len}&v=${variant}${noisy ? '&noise=1' : ''}` : ''}`;
  const bed = noisy ? placeNoise(scene.id) : null;
  let level = readLevel();
  const noise = noisy ? createTalkNoise({ bed: bed.bed, onState: (st) => noteNoise(st) }) : null;
  const title = titleOf(scene, turns);
  // 오늘 탭 '바로 복습'이 어느 상황의 어느 대화였는지 보여 줄 수 있게 장소와 앞뒤 대화를 함께 적는다
  const logTalk = (i) => logAttempt({ kind: 'talk', item: turns[i].text, ok: true, where: `${p9State.genMeta?.title || p9State.prompt || '상황 대화'}${noisy ? ' · 시끄러운 곳' : ''}`, turns: turns.slice(Math.max(0, i - 3), i + 1).map((x) => ({ who: x.speaker === 'me' ? 'me' : 'them', text: x.text })), ...(noisy ? { extra: { noise: levelOf(level).snr } } : {}) });
  const voice = nkVoice();
  let at = Math.max(0, Math.min(turns.length - 1, (Number(ctx.query.get('turn')) || 1) - 1));
  let shown = at; let face = null; let offSay = null; let dead = false; let offReport = null;
  // 구석 '이 대화 알리기': AI가 만든 대화를 앱 안에서 신고(대화 번호·생성 문장 자동). 장소 대화는 장소·길이·변형, 내 상황은 대화 글 지문이 번호
  const reportOf = () => { const now = getActiveTurns(); return { id: dialogueId({ sceneId: scene?.id, len, variant, lines: now.map((x) => x.text) }), context: dialogueContext(now, at) }; };

  beginSession('talk');
  if (at === 0) { p9State.heard = {}; p9State.aids = {}; } // 처음부터 하는 대화면 내 차례 결과·들을 때 쓴 도움을 새로 적는다
  if (!p9State.aids) p9State.aids = {};
  /** 들을 차례에 쓴 도움(판 끝 분석 RESULT4): 다시 듣기 수·글자·입 모양. i 는 상대 차례 번호 */
  const aid = (i, k) => { if (i < 0) return; const a = p9State.aids[i] || (p9State.aids[i] = { again: 0, text: false, lips: false }); if (k === 'again') a.again += 1; else a[k] = true; };
  preload(turns.filter((t) => t.speaker === 'other').map((t) => t.text));

  /** 소음 상태 한 줄: 못 불러왔으면 소음 없이 이어간다고, 소리가 막혔으면 화면을 누르라고 */
  function noteNoise(st) {
    const el = root.querySelector('#nk-noise-note'); if (!el) return;
    const txt = st === 'fail' ? '소음을 불러오지 못했어요. 소음 없이 이어서 해요.' : st === 'blocked' ? '화면을 한 번 누르면 소음이 나와요.' : '';
    el.textContent = txt; el.hidden = !txt;
  }
  const noiseRow = () => (noisy ? `<div class="nk-noise"><p class="n-t-body-b nk-noise__name">${esc(bed.name)}</p>${nPick({ id: 'nk-noise', options: LEVELS.map(({ value, label }) => ({ value, label })), value: level, label: '소음 크기' })}</div><p class="nk-noise__note n-t-sub" id="nk-noise-note" role="status" hidden></p>` : '');
  const wake = () => { noise?.wake(); };
  if (noise) root.addEventListener('pointerdown', wake);
  const clear = () => { voice.stop(); face?.destroy(); face = null; offSay?.(); offSay = null; offReport?.(); offReport = null; };
  const go = (n) => {
    if (dead) return;
    if (n >= turns.length) { clear(); p9State.completedOnce = true; ctx.go(doneHref); return; }
    at = n; draw(true);
  };

  function listenView(t) {
    const next = turns[at + 1];
    return `<div class="nk-talk is-listen">${nkTop({ title, href: exit, value: shown + 1, max: turns.length })}
      <section class="nk-them" aria-label="${esc(t.speakerName)}"><div class="nk-who"><p class="n-t-title nk-who__name">${esc(t.speakerName)}</p>${NK_TAG}</div><div class="nk-stage" data-stage></div>${noiseRow()}</section>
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
        <div class="nk-acts">${nkSayButton('nk-main')}${nkWriteButton()}</div>
      </section></div>`;
  }

  /** 들을 차례의 물결 자리 */
  function stage(t, autoplay) {
    const box = root.querySelector('[data-stage]');
    voice.stop(); face?.destroy(); face = null;
    root.querySelector('#nk-lips').setAttribute('aria-pressed', String(show === 'lips'));
    root.querySelector('#nk-text').setAttribute('aria-pressed', String(show === 'text'));
    if (show !== 'wave') aid(at, show); // 글자·입 모양을 켠 채로 들었으면 그 줄은 도움을 쓴 줄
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
    root.innerHTML = t.speaker === 'me' ? speakView(t) : listenView(t);
    offReport = mountAiReportCorner(root, reportOf);
    if (shown !== at) requestAnimationFrame(() => { shown = at; setNProgress(root.querySelector('#nk-progress'), at + 1, turns.length); });
    noise?.level(t.speaker === 'me' ? null : levelOf(level).snr); // 들을 차례에만 소음. 말할 차례는 마이크를 위해 조용히
    if (noise) noteNoise(noise.state);
    root.querySelector('#nk-noise')?.addEventListener('n-pick', (e) => { level = levelOf(e.detail.value).value; saveLevel(level); noise.level(levelOf(level).snr); });
    if (t.speaker === 'me') {
      const again = root.querySelector('#nk-again'); const prev = turns.slice(0, at).reverse().find((x) => x.speaker === 'other');
      const off = () => again.classList.remove('is-playing');
      again?.addEventListener('click', () => {
        if (voice.isPlaying()) { voice.stop(); off(); return; }
        again.classList.add('is-playing'); voice.play(prev.text, { onEnd: off }); aid(turns.lastIndexOf(prev), 'again');
      });
      root.querySelector('#nk-other')?.addEventListener('click', () => {
        p9State.swapped[t.id] = !p9State.swapped[t.id];
        turns[at].text = getActiveTurns()[at].text;
        const line = root.querySelector('#nk-line'); line.textContent = turns[at].text; appear(line);
      });
      const showPanel = (kind, o = {}) => {
        const acts = root.querySelector('[data-heardbox]') || root.querySelector('.nk-acts'); const note = root.querySelector('#nk-note');
        note.hidden = true; root.querySelector('#nk-other')?.remove();
        acts.outerHTML = nkHeardPanel(kind, { ...o, last: at + 1 >= turns.length });
        if (kind === 'heard') p9State.heard[at] = o.typed ? 'typed' : o.manual ? 'picked' : o.cmp?.same ? 'same' : 'differ';
        root.querySelector('.nk-talk').classList.add('is-checked');
        const box = root.querySelector('[data-heardbox]'); appear(box);
        box.querySelector('.nk-verdict')?.focus({ preventScroll: true });
        box.scrollIntoView({ block: 'nearest', behavior: 'instant' });
        box.querySelector('#nk-ok')?.addEventListener('click', () => { logTalk(at); go(at + 1); });
        box.querySelector('#nk-retry')?.addEventListener('click', () => draw(false));
        box.querySelector('#nk-pick')?.addEventListener('click', () => choose(box, false));
      };
      /** 문장 고르기: 말한 뒤 '글자로 고르기'(typed=false) · 말하지 않고 '글로 답하기'(typed=true) */
      const choose = (box, typed) => {
        const cur = getActiveTurns()[at]; const opts = [...new Set([cur.text, cur.altText].filter(Boolean))];
        box.outerHTML = nkChoices(opts, { typed });
        const b2 = root.querySelector('[data-heardbox]');
        if (typed) { root.querySelector('#nk-note').hidden = true; root.querySelector('#nk-other')?.remove(); root.querySelector('.nk-talk').classList.add('is-checked'); }
        b2.querySelector('#nk-retry').addEventListener('click', () => draw(false));
        b2.addEventListener('click', (e) => {
          const pick = e.target.closest('[data-choice]'); if (!pick) return;
          const said = opts[Number(pick.dataset.choice)];
          root.querySelector('#nk-line').textContent = said;
          showPanel('heard', { heard: said, cmp: compare(said, said), manual: true, typed });
        });
        b2.querySelector('[data-choice]')?.focus({ preventScroll: true });
      };
      root.querySelector('#nk-write')?.addEventListener('click', () => { offSay?.(); offSay = null; voice.stop(); if (again) off(); choose(root.querySelector('.nk-acts'), true); });
      offSay = bindSay(root.querySelector('#nk-say'), root.querySelector('#nk-note'), {
        onStart: () => { voice.stop(); if (again) off(); },
        expected: () => { const cur = getActiveTurns()[at]; return [cur.text, cur.altText].filter(Boolean); },
        onSkip: () => { p9State.heard[at] = 'skip'; logTalk(at); go(at + 1); },
        onResult: (res) => {
          offSay?.(); offSay = null;
          const target = getActiveTurns()[at].text;
          const sv = verdictView(res, target);
          if (sv) { // 우리 서버 인식: 맞게 들림 · 다르게 들림 · 잘 안 들렸어요(확실치 않음) · 조용히 이어가기
            if (sv.kind === 'differ') root.querySelector('#nk-line').outerHTML = nkMarked(sv.cmp.words);
            showPanel(sv.kind === 'same' || sv.kind === 'differ' ? 'heard' : sv.kind, { heard: sv.heard, cmp: sv.cmp });
            return;
          }
          if (!res.supported || ((res.error === 'network' || res.error === 'unsupported') && !res.text)) { showPanel('none'); return; }
          if (!usable(res)) { showPanel('low'); return; }
          const cmp = compare(target, res.text);
          root.querySelector('#nk-line').outerHTML = nkMarked(cmp.words);
          showPanel('heard', { heard: res.text, cmp });
        },
      });
    } else {
      root.querySelector('#nk-again').addEventListener('click', () => { aid(at, 'again'); hear(t); });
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
  return () => { dead = true; clear(); noise?.destroy(); root.removeEventListener('pointerdown', wake); };
}

export function render(ctx) { return renderTalk(ctx, sceneOf(ctx), lenIn(ctx)); }
export function mount(view, ctx) { return mountTalk(view, ctx, sceneOf(ctx), lenIn(ctx)); }
