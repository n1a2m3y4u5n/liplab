// O4 · 짧은 듣기 확인 (3/3 · 기본 3문항 30초 · 건너뛰기 상시) + 정밀 소리 체크(?full=1, 설정·기록에서 진입)
import { button, playButton, waveform, waveControl, progress, setProgress, optionGrid, toggleRow, listRow, enhance, esc } from '../components.js';
import { LING6, CONSONANT_CONTRASTS, WORDS } from '../data.js';
import { haptic, staggerIn } from '../motion.js';
import { useCss, set, guideList } from './dc1-extra.js';
import { say, stop as stopTts, preload } from '../tts-play.js';
import { saveCheckResult } from '../learn-store.js';
import { pushSoundCheck } from '../hearing-sync.js';

const DIGIT_SPOKEN = { '3 · 8 · 2': '삼, 팔, 이', '5 · 1 · 9': '오, 일, 구', '7 · 4 · 6': '칠, 사, 육' };

const QUICK_ITEMS = [
  { q: '어느 소리가 들렸나요?', opts: ['사', '자'], ans: '사', wave: 'so', onset: 0.44 },
  { q: '어느 낱말이 들렸나요?', opts: ['딸', '달', '탈', '쌀'], ans: '딸', wave: 'jo', onset: 0.32 },
  { q: '생활 소음 속 낱말을 골라 보세요', opts: ['손', '산', '순', '솔'], ans: '손', wave: 'cho', onset: 0.38 },
];

const STEPS = ['준비', '소리 알아차리기', '소리 구별', '낱말 듣기', '소음 속 숫자'];
const KIND = { 아: 'a', 우: 'a', 이: 'a', 스: 'so', 쉬: 'cho', 음: 'a' };
const PAIR_WAVES = [{ wave: 'so', onset: 0.44 }, { wave: 'jo', onset: 0.30 }, { wave: 'a', onset: 0.35 }];
const PAIRS = [CONSONANT_CONTRASTS[4], CONSONANT_CONTRASTS[5], CONSONANT_CONTRASTS[2]].map((c, n) => ({
  opts: n === 1 ? [...c.examples].reverse() : c.examples, ans: c.examples[0], wave: PAIR_WAVES[n].wave, onset: PAIR_WAVES[n].onset,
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

function quickView(i) {
  const item = QUICK_ITEMS[i];
  return `<div class="v4-ob-shell">
    <section class="v4-ob-visual" data-stagger aria-label="짧은 듣기 확인">
      <span class="v4-ob-step num">3 / 3 · 짧은 확인 (${i + 1}/${QUICK_ITEMS.length})</span>
      <h1 class="v4-h1">${esc(item.q)}</h1>
      ${waveform({ kind: item.wave, onset: item.onset, mode: 'played', cursor: 0.55, height: 84, width: 320, id: 'o4-wave', label: '들려주는 소리 파형' })}
      ${playButton({ label: '소리 듣기', id: 'o4-play' })}
    </section>
    <section class="v4-ob-panel" data-stagger aria-label="보기 고르기">
      <div class="dc1-step">
        <span class="dc1-step__text num">${i + 1} / ${QUICK_ITEMS.length}</span>
        ${progress({ value: i + 1, max: QUICK_ITEMS.length, size: 'thin', label: '짧은 듣기 확인 진행', id: 'o4-bar' })}
      </div>
      ${optionGrid(item.opts, { numbered: true, label: '보기 선택' })}
      <div class="v4-ob-actions">
        ${button({ label: '건너뛰고 바로 첫 연습', variant: 'secondary', href: '#/practice/listen', iconRight: 'arrow-right' })}
      </div>
    </section>
  </div>`;
}

const fullShell = (step, inner) => `<div class="dc1-split dc1-split--57">
  <section class="dc1-panel dc1-panel--tall dc1-o4-intro" data-stagger aria-label="정밀 소리 체크">
    <h1 class="dc1-title dc1-title--xl">정밀 소리 체크</h1>
    ${guideList(STEPS, step)}
  </section>
  <section class="dc1-col" data-stagger>${inner}</section>
</div>`;

function fullPrep() {
  return fullShell(0, `
    <div class="dc1-panel">
      <h2>시작 전에 확인해요</h2>
      <div class="dc1-checks">
        ${toggleRow({ label: '조용한 곳이에요', name: 'c1' })}
        ${toggleRow({ label: '평소 쓰는 기기를 착용했어요', name: 'c2' })}
        ${toggleRow({ label: '소리 크기를 평소 듣는 정도로 맞췄어요', name: 'c3' })}
      </div>
    </div>
    <div class="dc1-actions">
      ${button({ label: '정밀 체크 시작', variant: 'primary', id: 'o4-start', iconRight: 'arrow-right' })}
      ${button({ label: '내 정도로 돌아가기', variant: 'secondary', href: '#/settings/profile' })}
    </div>`);
}

function fullLing(i) {
  const s = LING6[i];
  return fullShell(1, `
    <div class="dc1-panel">
      <div class="dc1-step"><span class="dc1-step__text num">${i + 1} / ${LING6.length}</span>${progress({ value: i + 1, max: LING6.length, size: 'thin', label: '진행', id: 'o4-bar' })}</div>
      <div class="dc1-stage">
        <div class="dc1-sound">${esc(s)}</div>
        ${waveform({ kind: KIND[s], onset: 0.35, mode: 'played', cursor: 0, height: 76, width: 320, id: 'o4-wave', label: `${s} 소리 모양` })}
        ${playButton({ label: `${s} 소리 듣기`, id: 'o4-play' })}
        <div class="dc1-resp" role="group">
          ${button({ label: '들렸어요', variant: 'primary', attrs: { 'data-ans': 'yes' } })}
          ${button({ label: '잘 모르겠어요', variant: 'secondary', attrs: { 'data-ans': 'maybe' } })}
          ${button({ label: '안 들렸어요', variant: 'secondary', attrs: { 'data-ans': 'no' } })}
        </div>
      </div>
    </div>
    ${button({ label: '이 단계 건너뛰기', variant: 'tertiary', id: 'o4-skip' })}`);
}

function fullChoice(stepIdx, title, i, total, item, nextLabel) {
  return fullShell(stepIdx, `
    <div class="dc1-panel">
      <div class="dc1-step"><span class="dc1-step__text num">${i + 1} / ${total}</span>${progress({ value: i + 1, max: total, size: 'thin', label: '진행', id: 'o4-bar' })}</div>
      <div class="dc1-stage">
        <p class="dc1-plain" style="font-weight:700;color:var(--c-ink)">${esc(title)}</p>
        ${waveform({ kind: item.wave, onset: item.onset || 0.38, mode: 'played', cursor: 0, height: 76, width: 320, id: 'o4-wave', label: '소리 모양' })}
        ${playButton({ label: '소리 듣기', id: 'o4-play' })}
        <div class="dc1-pair">${optionGrid(item.opts, { label: '보기 선택' }).replace('class="options"', 'class="options" style="display:contents"')}</div>
      </div>
    </div>
    <div class="dc1-actions">${button({ label: nextLabel, variant: 'primary', id: 'o4-next', disabled: true })}</div>
    ${button({ label: '이 단계 건너뛰기', variant: 'tertiary', id: 'o4-skip' })}`);
}

function fullDone(r) {
  const fmt = (v, max, sk) => (sk ? '건너뜀' : `${v} / ${max}`);
  return `<div class="dc1-col dc1-o4-done" data-stagger>
    <div class="dc1-panel">
      <h1 class="dc1-title">정밀 소리 체크를 마쳤어요</h1>
      <div class="dc1-rows dc1-done-rows">
        ${listRow({ title: '소리 알아차리기', value: fmt(r.heard, LING6.length, r.skipLing) })}
        ${listRow({ title: '소리 구별', value: fmt(r.pairs, PAIRS.length, r.skipPair) })}
        ${listRow({ title: '낱말 듣기', value: fmt(r.words, WORD_ITEMS.length, r.skipWord) })}
        ${listRow({ title: '소음 속 숫자', value: fmt(r.digits, NOISE_DIGITS.length, r.skipNoise) })}
      </div>
    </div>
    <div class="dc1-actions">${button({ label: '내 시작점 결과 보기', variant: 'primary', href: '#/onboarding/result', iconRight: 'arrow-right' })}</div>
  </div>`;
}

export function render(ctx) {
  useCss();
  const isFull = ctx?.query?.get('full') === '1' || !!ctx?.query?.get('step');
  return `<div class="page dc1-page" id="o4-root">${isFull ? fullPrep() : quickView(0)}</div>`;
}

export function mount(root, ctx) {
  const host = root.querySelector('#o4-root');
  const isFull = ctx?.query?.get('full') === '1' || !!ctx?.query?.get('step');
  let timer = 0;
  let cleanup = null;

  const paint = (html, after) => {
    if (cleanup) { cleanup(); cleanup = null; }
    host.innerHTML = html;
    cleanup = enhance(host);
    staggerIn(host);
    after?.();
    window.scrollTo({ top: 0, behavior: 'instant' });
  };

  const bindPlay = (spokenText) => {
    const w = waveControl(host.querySelector('#o4-wave'));
    const pb = host.querySelector('#o4-play');
    pb?.addEventListener('click', () => {
      pb.classList.add('is-playing');
      let startedWave = false;
      const runWave = (durSec) => {
        if (startedWave) return;
        startedWave = true;
        w?.play(Math.max(450, Math.round((durSec || 1.05) * 1000)), 0);
      };
      say(spokenText, {
        onDuration: runWave,
        onEnd: () => pb?.classList.remove('is-playing'),
      });
      if (!startedWave) runWave(1.05);
    });
    host.querySelector('#o4-wave')?.addEventListener('wave:end', () => pb?.classList.remove('is-playing'));
  };

  if (!isFull) {
    preload(QUICK_ITEMS.map((x) => x.ans));
    let qi = 0;
    let score = 0;
    const showQuick = (idx) => {
      qi = idx;
      paint(quickView(qi), () => {
        bindPlay(QUICK_ITEMS[qi].ans);
        requestAnimationFrame(() => setProgress(host.querySelector('#o4-bar'), qi + 1, QUICK_ITEMS.length));
        host.querySelectorAll('.opt').forEach((tile) => tile.addEventListener('click', () => {
          const picked = tile.dataset.opt;
          if (picked === QUICK_ITEMS[qi].ans) score += 1;
          tile.classList.add('is-selected');
          haptic('select');
          host.querySelectorAll('.opt').forEach((x) => { x.disabled = true; });
          timer = setTimeout(() => {
            if (qi + 1 < QUICK_ITEMS.length) showQuick(qi + 1);
            else {
              set('quickCheck', { score, total: QUICK_ITEMS.length });
              ctx.go('#/practice/listen');
            }
          }, 340);
        }));
      });
    };
    showQuick(0);
    return () => { stopTts(); clearTimeout(timer); if (cleanup) cleanup(); };
  }

  // 정밀 소리 체크(?full=1)
  preload([...LING6, ...PAIRS.map((x) => x.ans), ...WORD_ITEMS.map((x) => x.ans), ...Object.values(DIGIT_SPOKEN)]);
  const r = { heard: 0, pairs: 0, words: 0, digits: 0, skipLing: false, skipPair: false, skipWord: false, skipNoise: false };
  const bindStage = (total, cur, ans, onScore, onNext, onSkip, spoken = ans) => {
    let sel = '';
    bindPlay(spoken);
    requestAnimationFrame(() => setProgress(host.querySelector('#o4-bar'), cur + 1, total));
    const next = host.querySelector('#o4-next');
    host.querySelectorAll('.opt').forEach((t) => t.addEventListener('click', () => {
      sel = t.dataset.opt;
      host.querySelectorAll('.opt').forEach((x) => x.classList.toggle('is-selected', x === t));
      if (next) { next.disabled = false; next.removeAttribute('aria-disabled'); }
      haptic('select');
    }));
    next?.addEventListener('click', () => { if (!sel) return; if (sel === ans) onScore(); onNext(); });
    host.querySelector('#o4-skip')?.addEventListener('click', onSkip);
  };
  const showPrep = () => paint(fullPrep(), () => host.querySelector('#o4-start')?.addEventListener('click', () => showLing(0)));
  const showLing = (i) => paint(fullLing(i), () => {
    bindPlay(LING6[i]);
    host.querySelectorAll('[data-ans]').forEach((b) => b.addEventListener('click', () => {
      if (b.dataset.ans === 'yes') r.heard += 1;
      timer = setTimeout(() => (i + 1 < LING6.length ? showLing(i + 1) : showPair(0)), 320);
    }));
    host.querySelector('#o4-skip')?.addEventListener('click', () => { r.skipLing = true; showPair(0); });
  });
  const showPair = (i) => paint(fullChoice(2, '들려준 소리는 어느 쪽인가요?', i, PAIRS.length, PAIRS[i], i === PAIRS.length - 1 ? '낱말 듣기로' : '다음'), () => bindStage(PAIRS.length, i, PAIRS[i].ans, () => { r.pairs += 1; }, () => (i + 1 < PAIRS.length ? showPair(i + 1) : showWord(0)), () => { r.skipPair = true; showWord(0); }));
  const showWord = (i) => paint(fullChoice(3, '들은 낱말을 골라 보세요', i, WORD_ITEMS.length, WORD_ITEMS[i], i === WORD_ITEMS.length - 1 ? '소음 속 숫자로' : '다음'), () => bindStage(WORD_ITEMS.length, i, WORD_ITEMS[i].ans, () => { r.words += 1; }, () => (i + 1 < WORD_ITEMS.length ? showWord(i + 1) : showNoise(0)), () => { r.skipWord = true; showNoise(0); }));
  const showNoise = (i) => paint(fullChoice(4, '소음 속 숫자 세 개를 골라 보세요', i, NOISE_DIGITS.length, NOISE_DIGITS[i], i === NOISE_DIGITS.length - 1 ? '체크 마치기' : '다음'), () => bindStage(NOISE_DIGITS.length, i, NOISE_DIGITS[i].ans, () => { r.digits += 1; }, () => (i + 1 < NOISE_DIGITS.length ? showNoise(i + 1) : finish()), () => { r.skipNoise = true; finish(); }, DIGIT_SPOKEN[NOISE_DIGITS[i].ans] || NOISE_DIGITS[i].ans));
  const finish = () => { stopTts(); set('check', r); saveCheckResult(r); pushSoundCheck(r); paint(fullDone(r)); };

  const initStep = ctx?.query?.get('step');
  if (initStep === 'ling') showLing(0);
  else if (initStep === 'pair') showPair(0);
  else if (initStep === 'word') showWord(0);
  else if (initStep === 'noise') showNoise(0);
  else if (initStep === 'done') finish();
  else showPrep();

  return () => { stopTts(); clearTimeout(timer); if (cleanup) cleanup(); };
}
