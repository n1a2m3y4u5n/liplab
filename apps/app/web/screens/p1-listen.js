// P1 · 듣기 문제 (피그마 '연습' 페이지, 나. 소리가 크게)
// 소리를 크게 보며 듣고 두 글자 중 하나를 고른다 → 맞았어요/틀렸어요만 보이고 바로 다음 문제.
// 복습(P7)도 같은 화면을 쓴다: createListenQuiz({ kind: 'review', items, exit, done })
import { nQuit, nProgress, setNProgress, nAnswer, markAnswer, afterAnswer } from '../nd.js';
import { nPlayer, bindPlayer, listenSpeed } from '../nd-listen.js';
import { getAutoplayEnabled, setSavedSpeed } from '../components.js';
import { LISTEN_ITEMS } from '../data.js';
import { haptic } from '../motion.js';
import { preload } from '../tts-play.js';
import { beginSession, logAttempt } from '../learn-store.js';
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

/** items: [{answer, options:[가, 나]}] */
export function createListenQuiz({ kind, items, exit, done }) {
  const answers = (it) => `<div class="n-answers ${it.options.length > 2 ? 'is-four' : 'is-two'}" id="lq-answers" role="group" aria-label="답 고르기">${it.options.map((o) => nAnswer({ label: o, size: 'practice' })).join('')}</div>`;
  return {
    render() {
      const it = items[0];
      return `<div class="n-focus lq">
        <section class="n-stage" aria-label="소리 듣기">
          <div class="n-topbar">${nQuit({ href: exit })}${nProgress({ value: 1, max: items.length, id: 'lq-progress' })}</div>
          <h1 class="n-stage__q n-t-title">어떤 소리가 들렸어요?</h1>
          <div class="n-stage__mid">${nPlayer({ id: 'lq-player', syl: it.play ?? it.answer })}</div>${tags(items)}
        </section>
        <section class="n-choose">${answers(it)}</section>
        <p class="sr-only" id="lq-say" role="status"></p>
      </div>`;
    },
    mount(root, ctx) {
      beginSession(kind);
      preload(items.map((x) => x.play ?? x.answer));
      const speed = ctx.query.get('speed');
      if (speed) setSavedSpeed(speed);
      let idx = 0; let judged = false; let timer = 0; let t0 = Date.now(); let hold = () => {}; let step = () => {};
      const player = bindPlayer(root.querySelector('#lq-player'), { text: () => items[idx].play ?? items[idx].answer, vibrate: () => buzzOn(items, idx) });
      const offReport = mountReportCorner(root, () => ({ kind, id: questionId(kind, items[idx].answer, pidOf(items, idx)) })); // 구석 '이 문제 알리기'(눌렀을 때만 열림)
      const box = () => root.querySelector('#lq-answers');
      const tiles = () => [...box().querySelectorAll('.n-answer')];

      const show = ({ auto = true } = {}) => {
        const it = items[idx];
        judged = false; t0 = Date.now();
        setNProgress(root.querySelector('#lq-progress'), idx + 1, items.length);
        root.querySelector('#lq-say').textContent = idx > 0 ? `${items.length}문제 중 ${idx + 1}번째예요` : '';
        if (idx > 0) { box().outerHTML = answers(it); player.setSound(it.play ?? it.answer); }
        if (idx > 0 && items.mix) { // 섞기: 짝이 바뀌면 소리 표도 바꾼다
          const old = root.querySelector('.lq-tag'); const html = tags(items, idx);
          if (old) old.outerHTML = html; else if (html) root.querySelector('.n-stage__mid').insertAdjacentHTML('afterend', html);
        }
        if (auto && getAutoplayEnabled()) timer = setTimeout(player.play, 250);
      };
      const next = () => {
        clearTimeout(timer); hold();
        player.stop();
        // 문제 사이 전환 화면(nd-step.js): 덮인 동안 다음 문제를 그리고, 걷힐 때 소리를 낸다
        if (idx < items.length - 1) step = stepTo({ n: idx + 2, total: items.length, swap: () => { idx += 1; show({ auto: false }); }, done: () => { if (getAutoplayEnabled()) player.play(); } });
        else step = stepTo({ last: true, swap: () => ctx.go(done) });
      };
      const judge = (el) => {
        if (judged || !el) return;
        judged = true; clearTimeout(timer);
        const it = items[idx]; const picked = el.dataset.answer; const ok = picked === it.answer;
        logAttempt({ kind, item: it.answer, chosen: picked, ok, options: it.options, ms: Date.now() - t0, extra: { speed: Number(listenSpeed()) || 1, ...(pidOf(items, idx) ? { pid: pidOf(items, idx), n: it.options.length, play: it.play ?? it.answer, ...(items.mix ? { mix: 1 } : {}) } : {}) } });
        tiles().forEach((x) => { x.disabled = true; });
        markAnswer(el, ok ? 'right' : 'wrong');
        if (!ok) markAnswer(tiles().find((x) => x.dataset.answer === it.answer), 'reveal'); // 틀리면 정답 칸도 보여 준다
        haptic(ok ? 'ok' : 'err');
        root.querySelector('#lq-say').textContent = ok ? '맞았어요' : `틀렸어요. 정답은 ${it.answer}. 다음 문제 단추를 누르면 넘어가요`;
        hold = afterAnswer({ ok, host: root.querySelector('.n-choose'), next });
      };
      const onClick = (e) => judge(e.target.closest('.n-answer'));
      const onKey = (e) => {
        if (document.querySelector('#overlay-root .n-over, #overlay-root .scrim')) return;
        if (e.code === 'Space' && !e.target.closest?.('button, a')) { e.preventDefault(); player.play(); }
        else if (/^[1-4]$/.test(e.key)) judge(tiles()[Number(e.key) - 1]);
        else if (e.key === 'Enter' && judged) { e.preventDefault(); next(); }
      };
      root.addEventListener('click', onClick);
      document.addEventListener('keydown', onKey);
      show();
      return () => {
        clearTimeout(timer); hold(); step(); player.destroy(); offReport();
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
      return createListenQuiz({ kind: 'listen', items, exit: `#/practice/stages?t=listen&n=${mixN}`, done: '#/practice/complete' });
    }
  }
  // 단계 화면 '틀린 것만'(?wrong=3): 그 단계에서 최근 틀리고 아직 다시 못 맞힌 문항만(CURR6)
  const wrongN = Number(ctx?.query?.get('wrong')) || 0;
  if (wrongN) {
    const items = wrongItems(wrongN);
    if (items.length) return createListenQuiz({ kind: 'listen', items, exit: `#/practice/stages?t=listen&n=${wrongN}`, done: '#/practice/complete' });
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
