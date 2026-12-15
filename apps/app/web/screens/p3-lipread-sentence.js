// P3S · 입 모양 3단계 '문장 읽기'
// 낱말 고르기(P3)와 같은 3D 얼굴·재생 경로로 짧은 문장(2~4어절)을 소리 없이 말하고, 입 모양이 비슷한 문장 4개 중 고른다.
// - 다시 보기(가운데 둥근 단추) · 천천히 보기(0.75배, 왼쪽) · 보기 설정(톱니바퀴: 빠르기·보이는 크기·힌트)
// - 문제가 바뀔 때는 랭킹전과 같이 재생을 바로 멈추고 '다음 문제 N' 카드로 얼굴 칸을 덮은 뒤, 카드가 걷히면 새 문장을 처음부터 보여 준다
//   (이전 문장의 입 움직임이 남아 재생되지 않게. 늦게 뜬 3D 얼굴도 카드가 덮는 동안에는 시작하지 않는다)
// - 기록: learn-store 회차(kind 'lips', sent:1) → 기록 탭 회차·커리큘럼 입 모양 3단계
import { nQuit, nProgress, setNProgress, nAnswer, markAnswer, afterAnswer, nRound, nGear, nButton, nTime, esc } from '../nd.js';
import { nFaceBox, bindFace, faceCam, getHint, faceSpeed } from '../nd-face.js';
import { getAutoplayEnabled, getSavedSoundOn } from '../components.js';
import { haptic } from '../motion.js';
import { preload } from '../tts-play.js';
import { beginSession, logAttempt } from '../learn-store.js';
import { mountReportCorner } from '../feedback-ui.js';
import { questionId } from '../feedback-plan.js';
import { openLipSettings, showCam } from './nd-practice-lips.js';
import { pickRound, readSeen, saveSeen, hintOf } from '../lip-sentences.js';
import { prefetchTrack } from './practice-3d.js';

export const nd = true;

const TRANS_MS = 500;
const SLOW = 0.75;
const WHERE = '입 모양 보기'; // 기록 탭 줄: '입 모양 보기 · 문장 읽기'
const QA = () => /[?&]qa=1/.test(location.search + location.hash);
let ITEMS = [];

const answers = (it) => `<div class="n-answers nps-answers" id="nps-answers" role="group" aria-label="답 고르기">${it.options.map((o) => nAnswer({ label: o, size: 'card' })).join('')}</div>`;
const player = () => `<div class="n-faceplayer" id="nps-face">${nFaceBox({ label: '문장을 말하는 얼굴' })}${nTime({ now: '0:01', total: '0:01', p: 1 })}
  <div class="n-playrow">${nButton({ label: '천천히', kind: 'white', id: 'nps-slow' })}${nRound({ label: '다시 보기', attrs: { 'data-n-play': true } })}${nGear({ label: '보기 설정' })}</div></div>`;

export function render() {
  const day = Math.floor(Date.now() / 86_400_000);
  ITEMS = pickRound({ ...readSeen(), day });
  const it = ITEMS[0];
  return `<div class="n-focus np-lips nps${faceCam() === 'mouth' ? ' np-mouth' : ''}">
    <section class="n-stage" aria-label="입 모양 보기">
      <div class="n-topbar">${nQuit({ href: '#/practice?t=lips' })}${nProgress({ value: 1, max: ITEMS.length, id: 'nps-progress' })}</div>
      <h1 class="n-stage__q n-t-title">무슨 말일까요?</h1>
      <p class="np-hint n-t-body n-c-sub" id="nps-hint"${getHint() ? '' : ' hidden'}>${esc(hintOf(it))}</p>
      <div class="n-stage__mid">${player()}</div>
    </section>
    <section class="n-choose">${answers(it)}</section>
    <p class="sr-only" id="nps-say" role="status"></p>
  </div>`;
}

export function mount(root, ctx) {
  if (!ITEMS.length) render();
  beginSession('lips');
  if (getSavedSoundOn(false)) preload(ITEMS.map((x) => x.answer));
  const screen = root.querySelector('.nps');
  const gear = root.querySelector('.n-gear');
  const hint = root.querySelector('#nps-hint');
  const slowBtn = root.querySelector('#nps-slow');
  const say = root.querySelector('#nps-say');
  let idx = 0; let judged = false; let timer = 0; let t0 = Date.now(); let trans = false; let tok = 0; let dead = false; let hold = () => {};
  let slowUsed = false; let plays = 0; const missed = [];
  const it = () => ITEMS[idx];
  const mark = () => { if (QA()) { screen.dataset.qaN = String(idx + 1); screen.dataset.qaWord = it().answer; } }; // 시험용(?qa=1): 지금 문제와 얼굴이 보여 줘야 할 말
  const face = bindFace(root.querySelector('#nps-face'), {
    text: () => it().answer, sound: () => getSavedSoundOn(false), settings: false, autoplay: false,
    onReady: (ok) => { if (ok && !trans && !dead && getAutoplayEnabled()) play(); }, // 3D 가 늦게 떠도 전환 카드가 덮는 동안은 시작하지 않는다
  });
  const facebox = root.querySelector('#nps-face .n-facebox');
  const card = document.createElement('div'); card.className = 'npl-trans'; card.setAttribute('aria-hidden', 'true');
  facebox.append(card);
  const offReport = mountReportCorner(root, () => ({ kind: 'lips', id: questionId('lips', it().answer) }));
  const box = () => root.querySelector('#nps-answers');
  const tiles = () => [...box().querySelectorAll('.n-answer')];
  function play(o) { if (trans || dead) return; plays += 1; face.play(o); }
  const lockPlay = (on) => root.querySelectorAll('[data-n-play], #nps-slow').forEach((b) => { b.disabled = on; }); // 카드가 덮는 동안은 재생 단추도 쉰다
  const playSlow = () => { if (trans) return; slowUsed = true; play({ rate: SLOW }); };

  const show = () => {
    judged = false; slowUsed = false; plays = 0;
    setNProgress(root.querySelector('#nps-progress'), idx + 1, ITEMS.length);
    hint.textContent = hintOf(it());
    box().outerHTML = answers(it());
    mark();
  };
  const next = () => {
    clearTimeout(timer); hold();
    if (idx >= ITEMS.length - 1) { finish(); return; }
    idx += 1;
    // 문제가 바뀌는 순간: 재생을 바로 멈추고(입 다문 얼굴) 카드로 덮은 채 새 문장을 준비한다. 카드가 걷히면 처음부터 재생
    const mine = ++tok;
    trans = true; face.stop(); face.neutral();
    card.innerHTML = `<span class="npl-trans__s n-t-card">다음 문제</span><strong class="npl-trans__n n-t-practice n-num">${idx + 1}</strong>`;
    card.classList.add('is-on'); facebox.classList.add('is-covered'); lockPlay(true);
    show(); tiles().forEach((x) => { x.disabled = true; });
    say.textContent = `${ITEMS.length}문제 중 ${idx + 1}번째예요`;
    face.setText(it().answer); face.neutral();
    if (ITEMS[idx + 1]) { try { prefetchTrack(ITEMS[idx + 1].answer); } catch { /* 미리 만들기는 못 해도 된다 */ } }
    timer = setTimeout(() => {
      if (mine !== tok || dead) return;
      trans = false; card.classList.remove('is-on'); facebox.classList.remove('is-covered'); lockPlay(false);
      tiles().forEach((x) => { x.disabled = false; });
      t0 = Date.now();
      if (getAutoplayEnabled() && face.isReady()) play();
    }, TRANS_MS);
  };
  function finish() {
    const { seen, missed: before } = readSeen();
    const done = ITEMS.map((x) => x.answer);
    saveSeen({ seen: [...seen.filter((s) => !done.includes(s)), ...done], missed: [...before.filter((s) => !done.includes(s)), ...missed] });
    ctx.go('#/practice/complete?from=lipread-sentence');
  }
  const judge = (el) => {
    if (judged || trans || !el) return;
    judged = true; clearTimeout(timer); face.stop();
    const cur = it(); const picked = el.dataset.answer; const ok = picked === cur.answer;
    if (!ok) missed.push(cur.answer);
    logAttempt({
      kind: 'lips', item: cur.answer, chosen: picked, ok, options: cur.options, ms: Date.now() - t0, where: WHERE, step: '문장 읽기',
      extra: { sent: 1, speed: Number(faceSpeed()) || 1, plays, ...(slowUsed ? { slow: 1 } : {}), ...(getHint() ? { hint: true } : {}) },
    });
    tiles().forEach((x) => { x.disabled = true; });
    markAnswer(el, ok ? 'right' : 'wrong');
    if (!ok) markAnswer(tiles().find((x) => x.dataset.answer === cur.answer), 'reveal');
    haptic(ok ? 'ok' : 'err');
    say.textContent = ok ? '맞았어요' : `틀렸어요. 정답은 ${cur.answer}. 다음 문제 단추를 누르면 넘어가요`;
    hold = afterAnswer({ ok, host: root.querySelector('.n-choose'), next });
  };
  const onClick = (e) => {
    if (e.target.closest('#nps-slow')) { playSlow(); return; }
    if (e.target.closest('[data-n-play]')) { if (face.isPlaying()) plays += 1; return; } // 다시 보기(재생은 bindFace 가 한다)
    judge(e.target.closest('.n-answer'));
  };
  const onGear = () => openLipSettings({
    anchor: gear, hint: true,
    onCam: (v) => { showCam(screen, v); face.setCamera(v); },
    onHint: (on) => { hint.hidden = !on; },
  });
  const onKey = (e) => {
    if (document.querySelector('#overlay-root .n-over, #overlay-root .scrim')) return;
    if (e.code === 'Space' && !e.target.closest?.('button, a')) { e.preventDefault(); play(); }
    else if (/^[1-4]$/.test(e.key)) judge(tiles()[Number(e.key) - 1]);
    else if (e.key === 'Enter' && judged && !trans) { e.preventDefault(); next(); }
  };
  mark();
  root.addEventListener('click', onClick);
  gear.addEventListener('click', onGear);
  document.addEventListener('keydown', onKey);
  slowBtn.setAttribute('aria-label', '천천히 다시 보기');
  return () => {
    dead = true; tok += 1; clearTimeout(timer); hold(); face.destroy(); offReport();
    root.removeEventListener('click', onClick);
    gear.removeEventListener('click', onGear);
    document.removeEventListener('keydown', onKey);
  };
}
