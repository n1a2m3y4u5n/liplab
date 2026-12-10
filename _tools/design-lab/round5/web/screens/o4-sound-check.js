// O4 · 비진단 소리 체크 — 준비 → 소리 알아차리기(6소리) → 소리 구별 → 낱말 듣기 → 소음 속 숫자 → 끝
// 소리는 넣지 않고 화면 움직임(파형·재생 표시)으로만 보여 준다.
import { button, playButton, waveform, waveControl, progress, setProgress, optionGrid, toggleRow, listRow, notice, enhance, esc } from '../components.js';
import { LING6, NOTICE, CONSONANT_CONTRASTS, WORDS } from '../data.js';
import { haptic, staggerIn } from '../motion.js';
import { useCss, set, guideList } from './dc1-extra.js';

const STEPS = ['준비', '소리 알아차리기', '소리 구별', '낱말 듣기', '소음 속 숫자'];
const KIND = { 아: 'a', 우: 'a', 이: 'a', 스: 'so', 쉬: 'cho', 음: 'a' };

const PAIR_WAVES = [
  { wave: 'so', onset: 0.44 },
  { wave: 'jo', onset: 0.30 },
  { wave: 'a', onset: 0.35 },
];
const PAIRS = [CONSONANT_CONTRASTS[4], CONSONANT_CONTRASTS[5], CONSONANT_CONTRASTS[2]].map((c, n) => ({
  opts: n === 1 ? [...c.examples].reverse() : c.examples,
  ans: c.examples[0],
  wave: PAIR_WAVES[n].wave,
  onset: PAIR_WAVES[n].onset,
}));

const WORD_ITEMS = [WORDS[0], WORDS[1], WORDS[5]].map((w, idx) => {
  const opts = [w.word, ...w.alts.slice(0, 3)];
  if (idx === 1) [opts[0], opts[1]] = [opts[1], opts[0]];
  if (idx === 2) [opts[0], opts[2]] = [opts[2], opts[0]];
  return { ans: w.word, topic: w.topic, opts, wave: idx === 2 ? 'so' : 'jo' };
});

const NOISE_DIGITS = [
  { ans: '3 · 8 · 2', noise: '생활 소음 보통', opts: ['3 · 8 · 2', '3 · 6 · 2', '4 · 8 · 2', '3 · 8 · 9'], wave: 'so' },
  { ans: '5 · 1 · 9', noise: '생활 소음 보통', opts: ['5 · 7 · 9', '5 · 1 · 9', '2 · 1 · 9', '5 · 1 · 6'], wave: 'cho' },
  { ans: '7 · 4 · 6', noise: '생활 소음 약간 큼', opts: ['7 · 3 · 6', '1 · 4 · 6', '7 · 4 · 6', '7 · 4 · 8'], wave: 'so' },
];

const shell = (step, inner, foot = '') => {
  const activeStage = step >= 1 && step < STEPS.length;
  const stepName = STEPS[Math.min(step, STEPS.length - 1)];
  return `<div class="dc1-split dc1-split--57">
  <section class="dc1-panel dc1-panel--tall dc1-o4-intro${activeStage ? ' is-compact-m' : ''}" data-stagger aria-label="소리 체크 안내">
    <div class="dc1-o4-intro__head">
      <h1 class="dc1-title dc1-title--xl">소리 체크</h1>
      ${activeStage ? `<span class="dc1-o4-intro__step only-mobile num">${step + 1}/${STEPS.length} · ${esc(stepName)}</span>` : ''}
    </div>
    <p class="dc1-plain dc1-o4-intro__desc">연습 시작점을 찾는 짧은 체크예요. 점수를 매기지 않고, 연습 시작점을 고르는 데만 써요.</p>
    ${guideList(STEPS, step)}
  </section>
  <section class="dc1-col" data-stagger>${inner}${foot}</section>
</div>`;
};

function prep() {
  return shell(0, `
    <div class="dc1-panel">
      <h2>시작 전에 확인해요</h2>
      <div class="dc1-checks">
        ${toggleRow({ label: '조용한 곳이에요', name: 'c1' })}
        ${toggleRow({ label: '평소 쓰는 기기를 착용했어요', name: 'c2' })}
        ${toggleRow({ label: '소리 크기를 평소 듣는 정도로 맞췄어요', name: 'c3' })}
      </div>
      <p class="dc1-plain">소리가 안 나와도 괜찮아요. 화면의 모양을 보며 ‘들렸어요’를 골라요.</p>
    </div>
    <div class="dc1-actions">
      ${button({ label: '소리 체크 시작', variant: 'primary', id: 'o4-start', iconRight: 'arrow-right' })}
      ${button({ label: '소리 체크 건너뛰기', variant: 'secondary', href: '#/onboarding/result' })}
    </div>`);
}

function ling(i) {
  const s = LING6[i];
  return shell(1, `
    <div class="dc1-panel">
      <div class="dc1-step"><span class="dc1-step__text num">${i + 1} / ${LING6.length}</span>${progress({ value: i + 1, max: LING6.length, size: 'thin', label: '소리 알아차리기 진행', id: 'o4-bar' })}</div>
      <div class="dc1-stage">
        <p class="dc1-plain" style="font-weight:var(--w-bold);color:var(--c-ink)">이 소리가 들렸나요?</p>
        <div class="dc1-sound" aria-label="소리 ${esc(s)}">${esc(s)}</div>
        ${waveform({ kind: KIND[s], onset: 0.35, mode: 'played', cursor: 0, height: 76, width: 320, id: 'o4-wave', label: `${s} 소리 모양` })}
        ${playButton({ label: `${s} 소리 듣기`, id: 'o4-play' })}
        <div class="dc1-resp" role="group" aria-label="들린 정도">
          ${button({ label: '들렸어요', variant: 'primary', attrs: { 'data-ans': 'yes' } })}
          ${button({ label: '잘 모르겠어요', variant: 'secondary', attrs: { 'data-ans': 'maybe' } })}
          ${button({ label: '안 들렸어요', variant: 'secondary', attrs: { 'data-ans': 'no' } })}
        </div>
      </div>
    </div>
    ${button({ label: '소리 알아차리기 건너뛰기', variant: 'tertiary', id: 'o4-skip' })}`);
}

function pair(i, sel) {
  const p = PAIRS[i];
  return shell(2, `
    <div class="dc1-panel">
      <div class="dc1-step"><span class="dc1-step__text num">${i + 1} / ${PAIRS.length}</span>${progress({ value: i + 1, max: PAIRS.length, size: 'thin', label: '소리 구별 진행', id: 'o4-bar' })}</div>
      <div class="dc1-stage">
        <p class="dc1-plain" style="font-weight:var(--w-bold);color:var(--c-ink)">들려준 소리는 어느 쪽인가요?</p>
        ${waveform({ kind: p.wave, onset: p.onset, mode: 'played', cursor: 0, height: 76, width: 320, id: 'o4-wave', label: '들려주는 소리 모양' })}
        ${playButton({ label: '소리 듣기', id: 'o4-play' })}
        <div class="dc1-pair">${optionGrid(p.opts, { selected: sel, label: '보기 선택' }).replace('class="options"', 'class="options" style="display:contents"')}</div>
      </div>
    </div>
    <div class="dc1-actions">${button({ label: i === PAIRS.length - 1 ? '낱말 듣기로' : '다음 문제로', variant: 'primary', id: 'o4-next', disabled: !sel })}</div>
    ${button({ label: '소리 구별 건너뛰기', variant: 'tertiary', id: 'o4-skip' })}`);
}

function wordStep(i, sel) {
  const w = WORD_ITEMS[i];
  return shell(3, `
    <div class="dc1-panel">
      <div class="dc1-step"><span class="dc1-step__text num">${i + 1} / ${WORD_ITEMS.length}</span>${progress({ value: i + 1, max: WORD_ITEMS.length, size: 'thin', label: '낱말 듣기 진행', id: 'o4-bar' })}</div>
      <div class="dc1-stage">
        <p class="dc1-plain" style="font-weight:var(--w-bold);color:var(--c-ink)">들은 낱말을 골라 보세요 (${esc(w.topic)})</p>
        ${waveform({ kind: w.wave, onset: 0.36, mode: 'played', cursor: 0, height: 76, width: 320, id: 'o4-wave', label: '낱말 소리 모양' })}
        ${playButton({ label: '낱말 소리 듣기', id: 'o4-play' })}
        <div class="dc1-pair">${optionGrid(w.opts, { selected: sel, label: '낱말 보기 선택' }).replace('class="options"', 'class="options" style="display:contents"')}</div>
      </div>
    </div>
    <div class="dc1-actions">${button({ label: i === WORD_ITEMS.length - 1 ? '소음 속 숫자로' : '다음 낱말로', variant: 'primary', id: 'o4-next', disabled: !sel })}</div>
    ${button({ label: '낱말 듣기 건너뛰기', variant: 'tertiary', id: 'o4-skip' })}`);
}

function noiseStep(i, sel) {
  const d = NOISE_DIGITS[i];
  return shell(4, `
    <div class="dc1-panel">
      <div class="dc1-step"><span class="dc1-step__text num">${i + 1} / ${NOISE_DIGITS.length}</span>${progress({ value: i + 1, max: NOISE_DIGITS.length, size: 'thin', label: '소음 속 숫자 진행', id: 'o4-bar' })}</div>
      <div class="dc1-stage">
        <p class="dc1-plain" style="font-weight:var(--w-bold);color:var(--c-ink)">소음 속에서 들린 숫자 세 개를 골라 보세요</p>
        <p class="t-meta">${esc(d.noise)}</p>
        ${waveform({ kind: d.wave, onset: 0.42, mode: 'played', cursor: 0, height: 76, width: 320, id: 'o4-wave', label: '소음 속 숫자 소리 모양' })}
        ${playButton({ label: '소음 속 숫자 듣기', id: 'o4-play' })}
        <div class="dc1-pair dc1-pair--digits">${optionGrid(d.opts, { selected: sel, label: '숫자 보기 선택' }).replace('class="options"', 'class="options" style="display:contents"')}</div>
      </div>
    </div>
    <div class="dc1-actions">${button({ label: i === NOISE_DIGITS.length - 1 ? '체크 마치기' : '다음 숫자로', variant: 'primary', id: 'o4-next', disabled: !sel })}</div>
    ${button({ label: '소음 속 숫자 건너뛰기', variant: 'tertiary', id: 'o4-skip' })}`);
}

function done(r) {
  const fmt = (v, max, skipped) => (skipped ? '건너뜀' : `${v} / ${max}`);
  return `<div class="dc1-col dc1-o4-done" data-stagger>
    <div class="dc1-panel">
      <h1 class="dc1-title">소리 체크를 마쳤어요</h1>
      <div class="dc1-rows dc1-done-rows">
        ${listRow({ title: '소리 알아차리기', value: fmt(r.heard, LING6.length, r.skipLing) })}
        ${listRow({ title: '소리 구별', value: fmt(r.pairs, PAIRS.length, r.skipPair) })}
        ${listRow({ title: '낱말 듣기', value: fmt(r.words, WORD_ITEMS.length, r.skipWord) })}
        ${listRow({ title: '소음 속 숫자', value: fmt(r.digits, NOISE_DIGITS.length, r.skipNoise) })}
      </div>
      <p class="dc1-plain">이 숫자는 연습 시작점을 고르는 참고예요. 4주마다 다시 해 볼 수 있어요.</p>
    </div>
    <div class="dc1-actions">${button({ label: '내 시작점 보기', variant: 'primary', href: '#/onboarding/result', iconRight: 'arrow-right' })}</div>
  </div>`;
}

export function render() {
  useCss();
  return `<div class="page dc1-page" id="o4-root">${prep()}</div>`;
}

export function mount(root, ctx) {
  const host = root.querySelector('#o4-root');
  const r = { heard: 0, pairs: 0, words: 0, digits: 0, skipLing: false, skipPair: false, skipWord: false, skipNoise: false };
  let timer = 0;
  let cleanup = null;

  const onboardTop = document.querySelector('.onboard-top');
  const setTopSkipVisible = (visible) => {
    if (onboardTop) onboardTop.hidden = !visible;
  };

  const paint = (html, after, { showTopSkip = false } = {}) => {
    if (cleanup) { cleanup(); cleanup = null; }
    setTopSkipVisible(showTopSkip);
    host.innerHTML = html;
    cleanup = enhance(host);
    staggerIn(host);
    after?.();
    window.scrollTo({ top: 0, behavior: 'instant' });
  };

  const bindPlay = () => {
    const w = waveControl(host.querySelector('#o4-wave'));
    const pb = host.querySelector('#o4-play');
    pb?.addEventListener('click', () => { pb.classList.add('is-playing'); w.play(1100, 0); });
    host.querySelector('#o4-wave')?.addEventListener('wave:end', () => pb?.classList.remove('is-playing'));
  };

  const showPrep = () => paint(prep(), () => host.querySelector('#o4-start')?.addEventListener('click', () => showLing(0)), { showTopSkip: true });

  function showLing(i) {
    paint(ling(i), () => {
      bindPlay();
      requestAnimationFrame(() => setProgress(host.querySelector('#o4-bar'), i + 1, LING6.length));
      host.querySelectorAll('[data-ans]').forEach((b) => b.addEventListener('click', () => {
        if (b.dataset.ans === 'yes') r.heard += 1;
        haptic('select');
        host.querySelectorAll('[data-ans]').forEach((x) => { x.disabled = true; });
        timer = setTimeout(() => (i + 1 < LING6.length ? showLing(i + 1) : showPair(0)), 360);
      }));
      host.querySelector('#o4-skip')?.addEventListener('click', () => { r.skipLing = true; showPair(0); });
    });
  }

  function bindChoiceStage({ total, curIdx, ans, onScore, onNext, onSkip }) {
    let sel = '';
    bindPlay();
    requestAnimationFrame(() => setProgress(host.querySelector('#o4-bar'), curIdx + 1, total));
    const next = host.querySelector('#o4-next');
    host.querySelectorAll('.opt').forEach((t) => t.addEventListener('click', () => {
      sel = t.dataset.opt;
      host.querySelectorAll('.opt').forEach((x) => {
        const on = x === t;
        x.classList.toggle('is-selected', on);
        x.setAttribute('aria-pressed', String(on));
      });
      next.disabled = false;
      next.removeAttribute('aria-disabled');
      haptic('select');
    }));
    next?.addEventListener('click', () => {
      if (!sel) return;
      if (sel === ans) onScore();
      haptic('select');
      onNext();
    });
    host.querySelector('#o4-skip')?.addEventListener('click', onSkip);
  }

  function showPair(i) {
    paint(pair(i, ''), () => bindChoiceStage({
      total: PAIRS.length,
      curIdx: i,
      ans: PAIRS[i].ans,
      onScore: () => { r.pairs += 1; },
      onNext: () => (i + 1 < PAIRS.length ? showPair(i + 1) : showWord(0)),
      onSkip: () => { r.skipPair = true; showWord(0); },
    }));
  }

  function showWord(i) {
    paint(wordStep(i, ''), () => bindChoiceStage({
      total: WORD_ITEMS.length,
      curIdx: i,
      ans: WORD_ITEMS[i].ans,
      onScore: () => { r.words += 1; },
      onNext: () => (i + 1 < WORD_ITEMS.length ? showWord(i + 1) : showNoise(0)),
      onSkip: () => { r.skipWord = true; showNoise(0); },
    }));
  }

  function showNoise(i) {
    paint(noiseStep(i, ''), () => bindChoiceStage({
      total: NOISE_DIGITS.length,
      curIdx: i,
      ans: NOISE_DIGITS[i].ans,
      onScore: () => { r.digits += 1; },
      onNext: () => (i + 1 < NOISE_DIGITS.length ? showNoise(i + 1) : finish()),
      onSkip: () => { r.skipNoise = true; finish(); },
    }));
  }

  function finish() { set('check', r); paint(done(r)); }

  const initStep = ctx?.query?.get('step');
  if (initStep === 'ling') showLing(0);
  else if (initStep === 'pair') showPair(0);
  else if (initStep === 'word') showWord(0);
  else if (initStep === 'noise') showNoise(0);
  else if (initStep === 'done') finish();
  else showPrep();

  return () => { clearTimeout(timer); setTopSkipVisible(true); if (cleanup) cleanup(); };
}
