// O4 · 소리 체크 (피그마 '처음 만나는 화면' 확정) #/onboarding/sound-check — 세 단계 가운데 3
// 편하게 들리는 크기 고르기 → 들렸는지 답하기 → 들은 낱말 고르기 → 내 시작점 결과.
// - 답을 눌러도 맞고 틀림을 알려 주지 않고 다음 소리로 넘어간다. 소리가 없는 문제도 하나 섞여 있다.
// - 듣는 장면의 점 다섯 개는 듣는 시간이다. 소리가 없을 때도 똑같이 차오르고, 소리 모양은 보여 주지 않는다(답이 되니까).
// - 짧은 체크(기본)는 소리 3개 + 낱말 3개. ?full=1 은 여섯 소리 + 소리 짝 3개 + 낱말 3개.
//   ?step=ling|pair|word|done 으로 중간부터 열 수 있다.
import { nButton, nRound, nAnswer } from '../nd.js';
import { LING6, CONSONANT_CONTRASTS, WORDS } from '../data.js';
import { haptic, reducedMotion } from '../motion.js';
import { say, stop as stopTts, preload } from '../tts-play.js';
import { get, set } from './dc1-extra.js';
import { firstFrame, question, pictureCells, NOT_EXAM, saveStartPoint } from './nd-first.js';
import { loudScene, setLoud, hearScene, setHear } from './nd-first-art.js';
import { saveCheckResult } from '../learn-store.js';
import { pushSoundCheck } from '../hearing-sync.js';

export const nd = true;

const VOLUME = [0.16, 0.28, 0.42, 0.6, 0.8, 1]; // 여섯 칸의 소리 크기
const LOUD_SAMPLE = '안녕하세요';
const RESULT = '#/onboarding/result';

const hear = (text) => ({ kind: 'hear', text });
const pick = (ans, opts, part) => ({ kind: 'pick', part, text: ans, ans, opts });
const QUICK = [hear('음'), hear(''), hear('스'), pick('사', ['사', '자'], 'word'), pick('딸', ['딸', '달', '탈', '쌀'], 'word'), pick('손', ['손', '산', '순', '솔'], 'word')];
const PAIRS = [CONSONANT_CONTRASTS[4], CONSONANT_CONTRASTS[5], CONSONANT_CONTRASTS[2]]
  .map((c, n) => pick(c.examples[0], n === 1 ? [...c.examples].reverse() : c.examples, 'pair'));
const LONG_WORDS = [WORDS[0], WORDS[1], WORDS[5]].map((w, n) => {
  const opts = [w.word, ...w.alts.slice(0, 3)];
  if (n > 0) [opts[0], opts[n]] = [opts[n], opts[0]];
  return pick(w.word, opts, 'word');
});
const FULL = [...LING6.slice(0, 3).map(hear), hear(''), ...LING6.slice(3).map(hear), ...PAIRS, ...LONG_WORDS];

const foot = (btns) => `<div class="nf-foot">${NOT_EXAM}<div class="nf-foot__btns">${btns}</div></div>`;
const prevButton = nButton({ label: '이전', cls: 'is-prev', id: 'o4-prev' });

const loudBody = (level) => `${question({ step: 3, title: ['편하게 들리는', '크기를 골라요'], text: '칸을 누르면 그 크기로 소리가 나와요.' })}
  ${loudScene(level)}${foot(`${prevButton}${nButton({ label: '이 크기로 시작하기', kind: 'main', id: 'o4-start' })}`)}`;

function itemBody(items, i) {
  const it = items[i]; const isHear = it.kind === 'hear'; const size = it.opts?.some((o) => o.length > 2) ? 'title' : 'practice';
  return `${question({ step: 3, title: isHear ? '소리가 들렸어요?' : '어떤 소리가 들렸어요?', text: isHear ? '소리가 없을 때도 있어요.' : '잘 모르겠으면 비슷한 것을 골라요.' })}
    <div class="nf-hearing"><div class="nf-hearing__scene">${hearScene({ total: items.length, done: i, label: `소리 ${items.length}개 가운데 ${i + 1}번째` })}${nRound({ id: 'o4-play', label: '소리 듣기' }).replace('class="n-round', 'class="nf-hearing__play n-round')}</div>
    ${isHear ? pictureCells({ label: '들렸는지', options: [{ value: 'yes', label: '들렸어요', pic: 'yes' }, { value: 'no', label: '안 들렸어요', pic: 'no' }] })
    : `<div class="n-answers" role="group" aria-label="들은 것 고르기">${it.opts.map((o) => nAnswer({ label: o, size })).join('')}</div>`}</div>
    ${foot(prevButton)}`;
}

const isFull = (ctx) => ctx.query.get('full') === '1' || !!ctx.query.get('step');
const savedLevel = () => { const v = Number(get('soundLevel', 3)); return v >= 0 && v < VOLUME.length ? v : 3; };

export function render() {
  return firstFrame({ label: '소리 체크', back: '#/onboarding/level', skip: { label: '건너뛰기', href: RESULT }, body: loudBody(savedLevel()) });
}

export function mount(root, ctx) {
  const host = root.querySelector('.nf-first__body');
  const full = isFull(ctx); const items = full ? FULL : QUICK;
  const answers = Array(items.length).fill(null);
  let level = savedLevel(); let at = -1; let timer = 0; let raf = 0; let turn = 0;
  preload([LOUD_SAMPLE, ...items.map((x) => x.text).filter(Boolean)]);

  const quiet = () => { turn += 1; clearTimeout(timer); cancelAnimationFrame(raf); stopTts(); };
  const speak = (text, { onStart, onEnd } = {}) => say(text, { volume: VOLUME[level], onStart, onEnd });

  function showLoud() {
    quiet(); at = -1; host.innerHTML = loudBody(level);
    bindLoud(); top();
  }
  function bindLoud() {
    const scene = host.querySelector('.nf-loud'); setLoud(scene, level);
    scene.addEventListener('click', (e) => {
      const b = e.target.closest('[data-level].nf-loud__hit'); if (!b) return;
      level = Number(b.dataset.level); setLoud(scene, level); haptic('select'); speak(LOUD_SAMPLE);
    });
    host.querySelector('#o4-start').addEventListener('click', () => { set('soundLevel', level); haptic('select'); showItem(0, true); });
    host.querySelector('#o4-prev').addEventListener('click', () => ctx.go('#/onboarding/level'));
  }

  function showItem(i, autoplay) {
    quiet(); at = i; host.innerHTML = itemBody(items, i);
    const scene = host.querySelector('.nf-hear'); const play = host.querySelector('#o4-play');
    setHear(scene, { p: 0, done: i });
    const listen = () => {
      quiet(); const mine = turn; const it = items[i];
      const LEN = 1600; // 듣는 시간은 소리가 있든 없든 같다
      const t0 = performance.now();
      play.classList.add('is-playing'); play.setAttribute('aria-label', '멈추기');
      const tick = (now) => {
        if (mine !== turn) return;
        const p = Math.min(1, (now - t0) / LEN); setHear(scene, { p: reducedMotion() ? 1 : p });
        if (p < 1) raf = requestAnimationFrame(tick); else end();
      };
      raf = requestAnimationFrame(tick);
      if (it.text) speak(it.text);
    };
    const end = () => { play.classList.remove('is-playing'); play.setAttribute('aria-label', '소리 듣기'); };
    play.addEventListener('click', () => { if (play.classList.contains('is-playing')) { quiet(); setHear(scene, { p: 0 }); end(); } else listen(); });
    host.addEventListener('click', answer);
    host.querySelector('#o4-prev').addEventListener('click', () => { host.removeEventListener('click', answer); if (i > 0) showItem(i - 1, true); else showLoud(); });
    top();
    if (autoplay) timer = setTimeout(listen, 500);
  }
  function answer(e) {
    const b = e.target.closest('.nf-cell, .n-answer'); if (!b) return;
    host.removeEventListener('click', answer);
    quiet(); haptic('select');
    answers[at] = b.dataset.value ?? b.dataset.answer;
    if (b.classList.contains('nf-cell')) b.setAttribute('aria-pressed', 'true'); else b.classList.add('is-picked');
    setHear(host.querySelector('.nf-hear'), { done: at + 1 });
    timer = setTimeout(() => (at + 1 < items.length ? showItem(at + 1, true) : finish()), 420);
  }
  const top = () => { window.scrollTo({ top: 0, behavior: 'instant' }); host.querySelector('#nf-title')?.focus({ preventScroll: true }); };

  function finish() {
    const part = (test) => items.map((x, i) => [x, answers[i]]).filter(([x, a]) => test(x) && a !== null);
    const sounds = part((x) => x.kind === 'hear' && x.text); const hits = sounds.filter(([, a]) => a === 'yes').length;
    const ghost = part((x) => x.kind === 'hear' && !x.text).filter(([, a]) => a === 'yes').length; // 소리가 없는데 들렸다고 한 것
    const heard = Math.max(0, hits - ghost);
    const score = (name) => part((x) => x.part === name).filter(([x, a]) => a === x.ans).length;
    const words = part((x) => x.kind === 'pick'); const right = words.filter(([x, a]) => a === x.ans).length;
    let check = null;
    if (full) {
      check = {
        heard: hits, pairs: score('pair'), words: score('word'), digits: 0,
        skipLing: !sounds.length, skipPair: !part((x) => x.part === 'pair').length, skipWord: !part((x) => x.part === 'word').length, skipNoise: true,
      };
      set('check', check);
    } else {
      set('quickCheck', { score: right, total: words.length });
      // 짧은 체크는 낱말 3개만 기록으로 남긴다(소리 두 개로는 여섯 소리 결과를 대신할 수 없어서)
      if (words.length) check = { heard: 0, pairs: 0, words: right, digits: 0, skipLing: true, skipPair: true, skipWord: false, skipNoise: true };
    }
    // 학습 기록에 남기고, 건강정보 동의가 켜져 있으면 서버에도 올린다(전시 모드 제외)
    if (check) { saveCheckResult(check); pushSoundCheck(check); }
    if (sounds.length || words.length) saveStartPoint({ heard, sounds: sounds.length, right, words: words.length, full });
    ctx.go(RESULT);
  }

  const step = ctx.query.get('step');
  const jump = { ling: 0, pair: FULL.findIndex((x) => x.part === 'pair'), word: FULL.findIndex((x) => x.part === 'word') }[step];
  if (step === 'done' || step === 'noise') timer = setTimeout(() => ctx.go(RESULT));
  else if (jump !== undefined) showItem(jump, false);
  else bindLoud();
  return quiet;
}
