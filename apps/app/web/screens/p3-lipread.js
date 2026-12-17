// P3 · 입 모양 문제 (피그마 '연습' 페이지)
// 소리 없이 입 모양만 보고 낱말 넷 중 하나를 고른다 → 맞았어요/틀렸어요만 보이고 바로 다음 문제.
import { nQuit, nProgress, setNProgress, nAnswer, markAnswer, afterAnswer, nMiss, showMiss, hideMiss, esc } from '../nd.js';
import { nFacePlayer, bindFace, faceCam, getHint, faceSpeed } from '../nd-face.js';
import { getAutoplayEnabled, getSavedSoundOn } from '../components.js';
import { haptic } from '../motion.js';
import { preload } from '../tts-play.js';
import { beginSession, logAttempt } from '../learn-store.js';
import { mountReportCorner } from '../feedback-ui.js';
import { questionId } from '../feedback-plan.js';
import { LIP_QUESTIONS } from './practice-extra.js';
import { lipHint } from '../lip-hint.js';
import { openLipSettings, showCam } from './nd-practice-lips.js';
import { stepTo } from './nd-step.js';

export const nd = true;

const TOTAL = 8;
// 문항이 모자라면 한 번 더 돌되, 자리를 외우지 않게 보기 순서를 뒤집는다
const ITEMS = Array.from({ length: TOTAL }, (_, i) => {
  const q = LIP_QUESTIONS[i % LIP_QUESTIONS.length];
  const again = Math.floor(i / LIP_QUESTIONS.length) % 2 === 1;
  return { answer: q.answer, options: again ? [...q.options].reverse() : q.options, hint: lipHint(q.answer, q.options) }; // 보기끼리 구별되는 힌트(예전 captionHint 앞부분은 '첫소리 …'라 어렵고 보기 둘에 맞기도 했다)
});

const answers = (it) => `<div class="n-answers is-four" id="np-answers" role="group" aria-label="답 고르기">${it.options.map((o) => nAnswer({ label: o, size: 'title' })).join('')}</div>`;

export function render() {
  const it = ITEMS[0];
  return `<div class="n-focus np-lips${faceCam() === 'mouth' ? ' np-mouth' : ''}">
    <section class="n-stage" aria-label="독화">
      <div class="n-topbar">${nQuit({ href: '#/practice' })}${nProgress({ value: 1, max: TOTAL, id: 'np-progress' })}</div>
      <h1 class="n-stage__q n-t-title">어떤 낱말일까요?</h1>
      <p class="np-hint n-t-body n-c-sub" id="np-hint"${getHint() ? '' : ' hidden'}>${esc(it.hint)}</p>
      ${nMiss({ id: 'np-miss' })}
      <div class="n-stage__mid">${nFacePlayer({ id: 'np-face' })}</div>
    </section>
    <section class="n-choose">${answers(it)}</section>
    <p class="sr-only" id="np-say" role="status"></p>
  </div>`;
}

export function mount(root, ctx) {
  beginSession('lips');
  if (getSavedSoundOn(false)) preload(ITEMS.map((x) => x.answer));
  const screen = root.querySelector('.np-lips');
  const gear = root.querySelector('.n-gear');
  const hint = root.querySelector('#np-hint');
  const miss = root.querySelector('#np-miss');
  let idx = 0; let judged = false; let timer = 0; let t0 = Date.now(); let hold = () => {}; let step = () => {};
  const face = bindFace(root.querySelector('#np-face'), { text: () => ITEMS[idx].answer, sound: () => getSavedSoundOn(false), settings: false });
  const offReport = mountReportCorner(root, () => ({ kind: 'lips', id: questionId('lips', ITEMS[idx].answer) })); // 구석 '이 문제 알리기'
  const box = () => root.querySelector('#np-answers');
  const tiles = () => [...box().querySelectorAll('.n-answer')];

  const show = ({ auto = true } = {}) => {
    const it = ITEMS[idx];
    judged = false; t0 = Date.now();
    setNProgress(root.querySelector('#np-progress'), idx + 1, TOTAL);
    root.querySelector('#np-say').textContent = idx > 0 ? `${TOTAL}문제 중 ${idx + 1}번째예요` : '';
    hint.textContent = it.hint; hideMiss(miss);
    box().outerHTML = answers(it);
    face.stop(); face.setText(it.answer);
    if (auto && getAutoplayEnabled() && face.isReady()) timer = setTimeout(face.play, 250);
  };
  const autoplay = () => { if (getAutoplayEnabled() && face.isReady()) face.play(); };
  const next = () => {
    clearTimeout(timer); hold();
    // 문제 사이 전환 화면(nd-step.js): 덮인 동안 다음 문제를 그리고, 걷힐 때 재생한다
    if (idx < TOTAL - 1) step = stepTo({ n: idx + 2, total: TOTAL, swap: () => { idx += 1; show({ auto: false }); }, done: autoplay });
    else step = stepTo({ last: true, swap: () => ctx.go('#/practice/complete?from=lipread') });
  };
  const judge = (el) => {
    if (judged || !el) return;
    judged = true; clearTimeout(timer);
    const it = ITEMS[idx]; const picked = el.dataset.answer; const ok = picked === it.answer;
    logAttempt({ kind: 'lips', item: it.answer, chosen: picked, ok, options: it.options, ms: Date.now() - t0, extra: { speed: Number(faceSpeed()) || 1, ...(getHint() ? { hint: true } : {}) } });
    tiles().forEach((x) => { x.disabled = true; });
    markAnswer(el, ok ? 'right' : 'wrong');
    if (!ok) { markAnswer(tiles().find((x) => x.dataset.answer === it.answer), 'reveal'); showMiss(miss, it.answer, picked); }
    haptic(ok ? 'ok' : 'err');
    root.querySelector('#np-say').textContent = ok ? '맞았어요' : `틀렸어요. 정답은 ${it.answer}. 다음 문제 단추를 누르면 넘어가요`;
    hold = afterAnswer({ ok, host: root.querySelector('.n-choose'), next });
  };
  const onClick = (e) => {
    if (e.target.closest('[data-miss-again]')) { face.play(); return; } // 틀린 뒤 '다시 보기': 이 문제 얼굴을 처음부터 한 번 더
    judge(e.target.closest('.n-answer'));
  };
  const onGear = () => openLipSettings({
    anchor: gear, hint: true,
    onCam: (v) => { showCam(screen, v); face.setCamera(v); },
    onHint: (on) => { hint.hidden = !on; },
  });
  const onKey = (e) => {
    if (document.querySelector('#overlay-root .n-over, #overlay-root .scrim')) return;
    if (e.code === 'Space' && !e.target.closest?.('button, a')) { e.preventDefault(); face.play(); }
    else if (/^[1-4]$/.test(e.key)) judge(tiles()[Number(e.key) - 1]);
    else if (e.key === 'Enter' && judged) { e.preventDefault(); next(); }
  };
  root.addEventListener('click', onClick);
  gear.addEventListener('click', onGear);
  document.addEventListener('keydown', onKey);
  return () => {
    clearTimeout(timer); hold(); step(); face.destroy(); offReport();
    root.removeEventListener('click', onClick);
    gear.removeEventListener('click', onGear);
    document.removeEventListener('keydown', onKey);
  };
}
