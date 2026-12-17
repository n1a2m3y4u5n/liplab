// P1 · 듣기 문제 (피그마 '연습' 페이지, 나. 소리가 크게)
// 소리를 크게 보며 듣고 두 글자 중 하나를 고른다. 맞으면 바로 다음, 틀리면 입 모양 힌트 → 소리만 다시(아래 '듣기 힌트 흐름').
// 복습(P7)도 같은 화면을 쓴다: createListenQuiz({ kind: 'review', items, exit, done })
import { nQuit, nProgress, setNProgress, nAnswer, markAnswer, afterAnswer, nButton, nRound, nIcon } from '../nd.js';
import { nFaceBox, bindFace } from '../nd-face.js';
import { hasWebGL } from './practice-3d.js';
import { nPlayer, bindPlayer, listenSpeed } from '../nd-listen.js';
import { getAutoplayEnabled, setSavedSpeed } from '../components.js';
import { LISTEN_ITEMS } from '../data.js';
import { haptic } from '../motion.js';
import { whenGateClear } from '../loading.js';
import { preload } from '../tts-play.js';
import { beginSession, logAttempt, logHintUsed, logRetest } from '../learn-store.js';
import STAGES from '../data/listen-stages.json' with { type: 'json' };
import { vibrateFor } from '../learner.js';
import { mixItems, wrongItems } from '../curriculum.js';
import { hapticOn } from '../motion.js';
import { mountReportCorner } from '../feedback-ui.js';
import { questionId } from '../feedback-plan.js';
import { stepTo } from './nd-step.js';

export const nd = true;

const TOTAL = 12;
const ITEMS = Array.from({ length: TOTAL }, (_, i) => {
  const it = LISTEN_ITEMS[i % LISTEN_ITEMS.length];
  return { answer: it.answer, options: it.two };
});

/** 소리 아래 작은 표: 소리 출처(합성 등), 고도 경로에서 진동을 같이 쓰면 '진동도 함께' */
// 자동 섞기(?mix=n)는 문항마다 짝이 달라서 i번째 문항의 짝(pid)·표(chip)를 본다
const pidOf = (items, i = 0) => items[i]?.pid || items.pid;
const buzzOn = (items, i = 0) => !!pidOf(items, i) && vibrateFor(pidOf(items, i)) && hapticOn();
const tags = (items, i = 0) => {
  const chip = items[i]?.chip ?? items.chip;
  const xs = [chip ? `<span class="nk-tag n-t-sub n-c-sub">${chip}</span>` : '', buzzOn(items, i) ? '<span class="nk-tag n-t-sub">진동도 함께</span>' : ''].filter(Boolean);
  return xs.length ? `<p class="lq-tag">${xs.join('')}</p>` : '';
};

/* ───────── 듣기 힌트 흐름(LISTENHINT, 12-17): ① 소리만 → 틀리면 ② 입 모양 힌트 → ③ 소리만 다시 ─────────
   ① 맞으면 바로 다음. 틀리면 '입 모양 힌트 보기' → ② 실시간 3D 얼굴과 함께 듣기(앞서 틀린 보기는 흐리게) →
   맞히면 ③ 소리만 다시 → 맞으면 '기록에 남겨요'(통과 계산은 첫 시도만), 또 틀리면 정답을 보여 주고 다음.
   통과 계산은 ① 첫 시도만(curriculum.js 그대로). ③ 결과는 retest 기록으로 따로 남는다(learn-store.js logRetest).
   생활 소리(@…)·소음 구별(L0·L6)처럼 입 모양이 답과 상관없는 문항은 예전처럼 정답을 보여 주고 다음 문제. */
const NO_LIPS_UNITS = new Set(['L0', 'L6']);
const PAIR_UNIT = new Map(STAGES.pairs.map((p) => [p.id, p.unit]));
// 1단계 길이(아·아—)·높낮이(네?·네.) 짝은 입 모양으로 가려지지 않는다(QAFLOW): 힌트 없이 정답을 보이고 다음
const NO_LIPS_PIDS = new Set(STAGES.pairs.filter((p) => p.unit === 'L1' && (p.step === '길이' || p.step === '높낮이')).map((p) => p.id));
export function hintable(items, i = 0) {
  const it = items[i]; if (!it) return false;
  if (String(it.play ?? it.answer).startsWith('@')) return false;
  const pid = pidOf(items, i);
  return !(pid && (NO_LIPS_UNITS.has(PAIR_UNIT.get(pid)) || NO_LIPS_PIDS.has(pid)));
}
const STEP_NAMES = [['sound', '소리만'], ['hint', '입 모양 힌트'], ['retest', '소리만 다시']];
const TITLES = { sound: '어떤 소리가 들렸어요?', hint: '입 모양을 보며 다시 들어요', retest: '이번엔 소리만으로 다시' };
const stepsHtml = (show) => `<ol class="lq-steps" data-step="sound" aria-label="문제 단계"${show ? '' : ' hidden'}>${STEP_NAMES.map(([k, l], i) => `<li class="lq-step${i === 0 ? ' is-now' : ''}" data-k="${k}"${i === 0 ? ' aria-current="step"' : ''}>${nIcon('check', { cls: 'lq-step__ok' })}<span>${'①②③'[i]} ${l}</span></li>`).join('')}</ol>`;
const faceHtml = () => `<div class="n-faceplayer lq-face" id="lq-face">${nFaceBox({ label: '입 모양을 보여 주는 얼굴' })}<div class="n-playrow lq-face__row">${nRound({ label: '입 모양과 함께 듣기', attrs: { 'data-n-play': true } })}<span class="lq-face__name n-t-body-b" aria-hidden="true">입 모양과 함께 듣기</span><button type="button" class="lq-slow n-t-sub" data-lq-slow>느리게</button></div></div>`;

/** items: [{answer, options:[가, 나]}] */
export function createListenQuiz({ kind, items, exit, done }) {
  const answers = (it) => `<div class="n-answers ${it.options.length > 2 ? 'is-four' : 'is-two'}" id="lq-answers" role="group" aria-label="답 고르기">${it.options.map((o) => nAnswer({ label: o, size: 'practice' })).join('')}</div>`;
  return {
    render() {
      const it = items[0];
      return `<div class="n-focus lq">
        <section class="n-stage" aria-label="소리 듣기">
          <div class="n-topbar">${nQuit({ href: exit })}${nProgress({ value: 1, max: items.length, id: 'lq-progress' })}</div>
          ${stepsHtml(hintable(items, 0))}
          <h1 class="n-stage__q n-t-title" id="lq-title" tabindex="-1">${TITLES.sound}</h1>
          <div class="n-stage__mid">${nPlayer({ id: 'lq-player', syl: it.play ?? it.answer })}</div>${tags(items)}
        </section>
        <section class="n-choose">${answers(it)}<div class="lq-act" hidden><p class="lq-note n-t-body-b"></p>${nButton({ label: '다음', kind: 'main', block: true, cls: 'lq-go' })}</div></section>
        <p class="sr-only" id="lq-say" role="status"></p>
      </div>`;
    },
    mount(root, ctx) {
      beginSession(kind);
      preload(items.map((x) => x.play ?? x.answer));
      const speed = ctx.query.get('speed');
      if (speed) setSavedSpeed(speed);
      let idx = 0; let judged = false; let timer = 0; let t0 = Date.now(); let hold = () => {}; let step = () => {};
      // 힌트 흐름 상태: phase 'sound'(①) | 'hint'(②) | 'retest'(③), ref: 첫 시도 기록, firstPick: ①에서 고른 틀린 답
      let phase = 'sound'; let ref = null; let firstPick = ''; let face = null; let faceOk = true; let onGo = null; let hintTimer = 0;
      const player = bindPlayer(root.querySelector('#lq-player'), { text: () => items[idx].play ?? items[idx].answer, vibrate: () => buzzOn(items, idx) });
      const offReport = mountReportCorner(root, () => ({ kind, id: questionId(kind, items[idx].answer, pidOf(items, idx)) })); // 구석 '이 문제 알리기'(눌렀을 때만 열림)
      const box = () => root.querySelector('#lq-answers');
      const tiles = () => [...box().querySelectorAll('.n-answer')];
      const say = (t) => { root.querySelector('#lq-say').textContent = t; };
      const act = root.querySelector('.lq-act'); const note = act.querySelector('.lq-note'); const goBtn = act.querySelector('.lq-go');
      const setAct = (tone, text, label, fn, mark) => {
        act.hidden = false; act.dataset.tone = tone; note.textContent = text;
        goBtn.querySelector('span').textContent = label;
        goBtn.removeAttribute('data-lq-hint'); goBtn.removeAttribute('data-lq-retest');
        if (mark) goBtn.setAttribute(mark, '');
        onGo = fn;
        // 폰 세로는 소리 판이 길어 단추가 화면 밖일 수 있다: 안내·단추가 보이게 내려 주고 단추에 초점
        setTimeout(() => {
          try { goBtn.focus({ preventScroll: true }); } catch { /* 계속 */ }
          try { const r = goBtn.getBoundingClientRect(); if (r.bottom > innerHeight) act.scrollIntoView({ block: 'end', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); } catch { /* 계속 */ }
        }, 0);
      };
      const hideAct = () => { act.hidden = true; onGo = null; };
      const setSteps = () => {
        const ol = root.querySelector('.lq-steps'); if (!ol) return;
        ol.hidden = !hintable(items, idx); ol.dataset.step = phase; root.querySelector('.lq').dataset.phase = phase; // 모션: ③에서 소리 판이 다시 떠오름
        const at = STEP_NAMES.findIndex(([k]) => k === phase);
        [...ol.children].forEach((li, i) => {
          li.classList.toggle('is-now', i === at); li.classList.toggle('is-done', i < at);
          if (i === at) li.setAttribute('aria-current', 'step'); else li.removeAttribute('aria-current');
        });
        root.querySelector('#lq-title').textContent = TITLES[phase];
      };
      /** 단계가 바뀌면(누른 단추가 사라지므로) 새 단계 제목으로 키보드 초점을 옮긴다(QAA11Y 1). 덮개가 떠 있으면 걷힌 뒤에 */
      const focusTitle = () => { try { root.querySelector('#lq-title')?.focus({ preventScroll: true }); } catch { /* 계속 */ } };
      const playerEl = () => root.querySelector('#lq-player');
      // 얼굴은 한 번 만들면 다음 문제 ②에서 다시 쓴다(새로 불러오고 덮개를 다시 띄우지 않게, QAA11Y 3). 문제 사이엔 숨겨만 둔다
      const parkFace = () => { clearTimeout(hintTimer); face?.stop(); const el = root.querySelector('#lq-face'); if (el) el.hidden = true; playerEl().hidden = false; };
      const dropFace = () => { clearTimeout(hintTimer); face?.destroy(); face = null; root.querySelector('#lq-face')?.remove(); playerEl().hidden = false; };
      const freshTiles = (dim = '') => {
        box().outerHTML = answers(items[idx]);
        // 앞서 틀린 보기: 흐리게(0.3) + 비활성으로 알림·Tab 에서 뺀다(누르면 '아니에요' 안내는 그대로, QAA11Y 10)
        const d = dim ? tiles().find((x) => x.dataset.answer === dim) : null;
        if (d) { d.classList.add('is-dim'); d.setAttribute('aria-disabled', 'true'); d.tabIndex = -1; }
      };

      const show = ({ auto = true } = {}) => {
        const it = items[idx];
        judged = false; t0 = Date.now(); phase = 'sound'; ref = null; firstPick = '';
        parkFace(); hideAct(); setSteps();
        setNProgress(root.querySelector('#lq-progress'), idx + 1, items.length);
        root.querySelector('#lq-progress')?.setAttribute('aria-valuetext', `${items.length}문제 중 ${idx + 1}번째`);
        say(idx > 0 ? `${items.length}문제 중 ${idx + 1}번째예요` : '');
        if (idx > 0) { box().outerHTML = answers(it); player.setSound(it.play ?? it.answer); }
        if (idx > 0 && items.mix) { // 섞기: 짝이 바뀌면 소리 표도 바꾼다
          const old = root.querySelector('.lq-tag'); const html = tags(items, idx);
          if (old) old.outerHTML = html; else if (html) root.querySelector('.n-stage__mid').insertAdjacentHTML('afterend', html);
        }
        if (auto && getAutoplayEnabled()) timer = setTimeout(player.play, 250);
      };
      const next = () => {
        clearTimeout(timer); hold(); hideAct();
        player.stop(); face?.stop();
        // 문제 사이 전환 화면(nd-step.js): 덮인 동안 다음 문제를 그리고, 걷힐 때 소리를 낸다
        if (idx < items.length - 1) step = stepTo({ n: idx + 2, total: items.length, swap: () => { idx += 1; show({ auto: false }); }, done: () => { if (getAutoplayEnabled()) player.play(); } });
        else step = stepTo({ last: true, swap: () => ctx.go(done) });
      };
      const extraOf = (it) => ({ speed: Number(listenSpeed()) || 1, ...(pidOf(items, idx) ? { pid: pidOf(items, idx), n: it.options.length, play: it.play ?? it.answer, ...(items.mix ? { mix: 1 } : {}) } : {}) });

      /** ② 입 모양 힌트: 소리 물결 자리에 실시간 3D 얼굴(독화 얼굴 nd-face.js). 얼굴을 못 띄우면 안내 한 줄 + 소리로 다시 듣기 */
      const toHint = () => {
        const it = items[idx];
        phase = 'hint'; judged = false; hideAct(); setSteps();
        player.stop(); playerEl().hidden = true;
        freshTiles(firstPick);
        const old = root.querySelector('#lq-face');
        if (face && old && faceOk && face.isReady()) { // 앞 문제에서 만든 얼굴을 그대로: 말만 바꾼다
          old.hidden = false;
          face.setText(it.play ?? it.answer);
          logHintUsed(ref, { face: true });
          say('입 모양을 보며 다시 들어요');
          focusTitle();
          if (getAutoplayEnabled()) face.play();
          return;
        }
        dropFace(); playerEl().hidden = true;
        root.querySelector('.n-stage__mid').insertAdjacentHTML('beforeend', faceHtml());
        const el = root.querySelector('#lq-face');
        el.querySelector('.n-facebox__fail').textContent = '입 모양을 불러오지 못했어요';
        faceOk = true;
        const failed = () => {
          if (!faceOk) return;
          faceOk = false; el.classList.add('is-noface');
          el.querySelector('.n-facebox__fail').hidden = false;
          el.querySelector('.lq-face__name').textContent = '소리 다시 듣기';
          el.querySelector('[data-n-play]').setAttribute('aria-label', '소리 다시 듣기');
          logHintUsed(ref, { face: false });
          say('입 모양을 불러오지 못했어요. 소리로 다시 들어 봐요');
        };
        const no3d = !hasWebGL();
        face = bindFace(el, { text: () => { const x = items[idx]; return x.play ?? x.answer; }, sound: true, settings: false, bar: false, autoplay: getAutoplayEnabled(), no3d, onReady: (ok) => { if (!ok) failed(); } });
        logHintUsed(ref, { face: !no3d });
        if (no3d) failed(); else say('입 모양을 보며 다시 들어요');
        // 덮개가 떠 있으면 걷힌 뒤 새 단계 제목으로 초점
        Promise.resolve().then(() => whenGateClear()).then(() => { if (phase === 'hint') focusTitle(); });
      };
      /** ③ 소리만 다시: 얼굴을 걷고 소리 물결로 돌아와 보기를 새로 */
      const toRetest = () => {
        phase = 'retest'; judged = false; t0 = Date.now();
        parkFace(); hideAct(); setSteps(); freshTiles();
        say('이번엔 소리만으로 다시 골라요');
        focusTitle();
        if (getAutoplayEnabled()) timer = setTimeout(player.play, 250);
      };

      const judge = (el) => {
        if (judged || !el || el.disabled) return;
        const it = items[idx]; const picked = el.dataset.answer; const ok = picked === it.answer;
        if (phase === 'hint') { // ② 입 모양 보며: 맞을 때까지 다시 고를 수 있다. 소리만이 아니어서 맞음·틀림 기록에는 넣지 않는다
          face?.stop();
          if (!ok) {
            judged = true; markAnswer(el, 'wrong'); haptic('err');
            say('아니에요. 입 모양을 한 번 더 보고 골라요');
            hintTimer = setTimeout(() => { if (phase !== 'hint') return; markAnswer(el, ''); judged = false; }, 900);
            return;
          }
          judged = true; tiles().forEach((x) => { x.disabled = true; });
          markAnswer(el, 'right'); haptic('ok');
          say('힌트로 맞았어요. 이제 소리만으로 확인해요');
          setAct('info', '힌트로 맞았어요 · 이제 소리만으로 확인해요', '소리만으로 다시 듣기', toRetest, 'data-lq-retest');
          return;
        }
        judged = true; clearTimeout(timer);
        tiles().forEach((x) => { x.disabled = true; });
        if (phase === 'retest') { // ③ 소리만 다시
          logRetest(ref, { kind, item: it.answer, chosen: picked, ok, options: it.options, ms: Date.now() - t0, extra: extraOf(it) });
          markAnswer(el, ok ? 'right' : 'wrong');
          if (!ok) markAnswer(tiles().find((x) => x.dataset.answer === it.answer), 'reveal');
          haptic(ok ? 'ok' : 'err');
          say(ok ? '소리만으로 맞혔어요. 기록에 남겨요' : `틀렸어요. 정답은 ${it.answer}예요`);
          setAct(ok ? 'right' : 'wrong', ok ? '소리만으로 맞혔어요 · 기록에 남겨요' : `정답은 ${it.answer} · 다음에 다시 연습해요`, '다음 문제', next);
          return;
        }
        // ① 소리만(첫 시도): 통과 계산에 들어가는 답
        const lips = hintable(items, idx);
        ref = logAttempt({ kind, item: it.answer, chosen: picked, ok, options: it.options, ms: Date.now() - t0, extra: extraOf(it), trace: lips });
        markAnswer(el, ok ? 'right' : 'wrong');
        haptic(ok ? 'ok' : 'err');
        if (!ok && lips) { // 정답은 아직 알려 주지 않고 입 모양 힌트로
          firstPick = picked;
          say('틀렸어요. 입 모양을 보며 다시 들어 봐요');
          setAct('wrong', '틀렸어요 · 입 모양을 보며 다시 들어 봐요', '입 모양 힌트 보기', toHint, 'data-lq-hint');
          return;
        }
        if (!ok) markAnswer(tiles().find((x) => x.dataset.answer === it.answer), 'reveal'); // 틀리면 정답 칸도 보여 준다
        say(ok ? '맞았어요' : `틀렸어요. 정답은 ${it.answer}. 다음 문제 단추를 누르면 넘어가요`);
        hold = afterAnswer({ ok, host: root.querySelector('.n-choose'), next });
      };
      const onClick = (e) => {
        if (e.target.closest('.lq-go')) { onGo?.(); return; }
        if (e.target.closest('[data-lq-slow]')) { face?.play({ rate: 0.75 }); return; }
        judge(e.target.closest('.n-answer'));
      };
      const onKey = (e) => {
        if (document.querySelector('#overlay-root .n-over, #overlay-root .scrim')) return;
        if (e.code === 'Space' && !e.target.closest?.('button, a')) { e.preventDefault(); if (phase === 'hint') face?.play(); else player.play(); }
        else if (/^[1-4]$/.test(e.key)) judge(tiles()[Number(e.key) - 1]);
        else if (e.key === 'Enter' && onGo) { if (!e.target.closest?.('button, a')) { e.preventDefault(); onGo(); } }
        else if (e.key === 'Enter' && judged && phase === 'sound') { e.preventDefault(); next(); }
      };
      root.addEventListener('click', onClick);
      document.addEventListener('keydown', onKey);
      show();
      return () => {
        clearTimeout(timer); clearTimeout(hintTimer); hold(); step(); player.destroy(); face?.destroy(); offReport();
        root.removeEventListener('click', onClick);
        document.removeEventListener('keydown', onKey);
      };
    },
  };
}

/** 자동 섞기(?mix=4)면 그 단계 짝들을 섞은 문항, 소리 짝 하나(?pair=L3-4)면 그 짝의 문항, 아니면 처음 시안 문항 */
function quizFor(ctx) {
  const mixN = Number(ctx?.query?.get('mix')) || 0;
  if (mixN) {
    const items = mixItems(mixN, { total: TOTAL_PAIR });
    if (items.length) {
      items.mix = true;
      return createListenQuiz({ kind: 'listen', items, exit: `#/practice/stages?c=3&n=${mixN}`, done: '#/practice/complete' });
    }
  }
  // 단계 화면 '틀린 것만'(?wrong=3): 그 단계에서 최근 틀리고 아직 다시 못 맞힌 문항만(CURR6)
  const wrongN = Number(ctx?.query?.get('wrong')) || 0;
  if (wrongN) {
    const items = wrongItems(wrongN);
    if (items.length) return createListenQuiz({ kind: 'listen', items, exit: `#/practice/stages?c=1&n=${wrongN}&p=wrong`, done: '#/practice/complete' });
    // 틀린 것이 없으면(주소로 바로 열거나 다 풀고 새로고침) 시안 문항으로 바꾸지 말고 그 단계 화면으로(QAFLOW)
    const to = `#/practice/stages?c=1&n=${Math.max(1, Math.min(6, wrongN))}`;
    return { render: () => '<div class="n-page"></div>', mount: () => { location.replace(to); return () => {}; } };
  }
  const pair = STAGES.pairs.find((p) => p.id === ctx?.query?.get('pair'));
  if (pair?.ready) {
    const items = Array.from({ length: Math.max(TOTAL_PAIR, pair.items.length) }, (_, i) => pair.items[i % pair.items.length]);
    items.chip = pair.chip;
    items.pid = pair.id; // 학습자 모델이 이 짝의 기록을 읽는다(learner.js)
    return createListenQuiz({ kind: 'listen', items, exit: '#/practice/listen/units?unit=' + pair.unit, done: '#/practice/complete' });
  }
  return createListenQuiz({ kind: 'listen', items: ITEMS, exit: '#/today', done: '#/practice/complete' });
}
const TOTAL_PAIR = 8;
let current = quizFor();
export const render = (ctx) => { current = quizFor(ctx); return current.render(ctx); };
export const mount = (root, ctx) => current.mount(root, ctx);
