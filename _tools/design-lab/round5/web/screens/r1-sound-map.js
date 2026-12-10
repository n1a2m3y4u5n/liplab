// R1 · 20자모 소리 지도 상세 — 자모 지도(듣기·독화·말하기) + 헷갈린 짝 지도(칸 색 진하기, 누르면 바로 연습)
import { appHeader, banner, button, card, progress, doka, notice, icon, esc } from '../components.js';
import { PHONEMES, BAND_LABEL, MAP_STATE_LABEL, CONSONANT_CONTRASTS, CONFUSED, NOTICE } from '../data.js';
import { staggerIn, haptic } from '../motion.js';
import { mapLegend, pitchBars } from './t4-records.js';
import { LIP_GROUPS, SPEAK_DONE_SET } from './dc3-extra.js';
import { applyLearning } from '../learn-store.js';

const BANDS = ['low', 'mid', 'high'];
const STATE_ICON = { familiar: 'check', practicing: 'waveform', todo: '' };

const MATRIX_CHARS = ['ㅅ', 'ㅈ', 'ㅊ', 'ㅂ', 'ㅍ', 'ㄷ'];
const CONFUSION_COUNTS = {
  'ㅅ-ㅈ': 14, 'ㅈ-ㅅ': 14,
  'ㅅ-ㅊ': 8,  'ㅊ-ㅅ': 8,
  'ㅈ-ㅊ': 6,  'ㅊ-ㅈ': 6,
  'ㅂ-ㅍ': 9,  'ㅍ-ㅂ': 9,
  'ㅂ-ㄷ': 3,  'ㄷ-ㅂ': 3,
  'ㅍ-ㄷ': 2,  'ㄷ-ㅍ': 2,
  'ㅅ-ㄷ': 4,  'ㄷ-ㅅ': 4,
};

function heatLevel(n) {
  if (!n) return 0;
  if (n >= 10) return 3;
  if (n >= 6) return 2;
  return 1;
}

function partners(label) {
  const out = new Set();
  CONSONANT_CONTRASTS.forEach((c) => { if (c.set.includes(label)) c.set.forEach((x) => x !== label && out.add(x)); });
  return [...out];
}
const stepsOf = (label) => [...new Set(CONSONANT_CONTRASTS.filter((c) => c.set.includes(label)).map((c) => c.step))];

function detail(p, mode = 'listen') {
  const pr = partners(p.label);
  const isPair = p.label === 'ㅅ' || p.label === 'ㅈ';
  const speakDone = SPEAK_DONE_SET.has(p.label);

  let stateText = MAP_STATE_LABEL[p.state];
  let stateCls = p.state;
  if (mode === 'speak') {
    stateText = speakDone ? '연습함' : '아직';
    stateCls = speakDone ? 'familiar' : 'todo';
  }

  const rate = mode === 'speak'
    ? `<p class="dc3-det__rate is-none">${speakDone ? '발음 연습을 해 본 소리예요. (참고)' : '아직 발음 연습을 하지 않았어요.'}</p>`
    : isPair
      ? `<div style="display:flex;flex-direction:column;gap:8px">
          <p class="dc3-det__rate"><span class="dc3-det__big num">${CONFUSED.acc}%</span><span class="dc3-det__unit">ㅅ과 ㅈ 짝의 정답</span></p>
          ${progress({ value: CONFUSED.acc, max: 100, size: 'md', label: 'ㅅ과 ㅈ 정답률' })}
        </div>`
      : `<p class="dc3-det__rate is-none">${p.state === 'todo' ? '아직 연습하지 않았어요.' : '첫 시도 기록이 쌓이면 여기에 보여요.'}</p>`;

  const pairs = pr.length
    ? `<div class="dc3-det__pairs" aria-label="헷갈리기 쉬운 소리">${pr.map((x) => `<a class="dc3-det__pair" href="#/practice/review?pair=${encodeURIComponent(`${p.label}${x}`)}"><span>${esc(p.label)}</span><span aria-hidden="true">${icon('swap', { size: 'xs' })}</span><span>${esc(x)}</span></a>`).join('')}</div>`
    : '<p class="dc3-det__rate is-none">짝으로 묶인 소리가 아직 없어요.</p>';

  const goHref = mode === 'lips' ? '#/practice/lipread' : mode === 'speak' ? '#/practice/speak' : (p.state === 'practicing' || isPair ? '#/practice/listen' : '#/practice/listen/units');
  const goLabel = mode === 'lips' ? `${p.label} 독화 바로 연습` : mode === 'speak' ? `${p.label} 말하기 연습` : (p.state === 'practicing' || isPair ? `${p.label} 듣기 바로 연습` : `${p.label} 연습 시작`);
  const goIcon = mode === 'lips' ? 'lips' : mode === 'speak' ? 'mic' : 'ear';
  const dokaPose = stateCls === 'familiar' ? 'happy' : stateCls === 'practicing' ? 'think' : 'base';

  return `<div class="dc3-det__spotlight">
      <div class="dc3-det__head">
        <span class="dc3-det__c" aria-hidden="true">${esc(p.label)}</span>
        <div class="dc3-det__meta">
          <p class="dc3-det__state is-${stateCls}">${STATE_ICON[stateCls] ? icon(STATE_ICON[stateCls], { size: 'sm' }) : ''}${stateText}</p>
          <p class="dc3-det__band">${BAND_LABEL[p.band]}${stepsOf(p.label).filter((s) => s !== '높은 소리').length ? ` · ${stepsOf(p.label).filter((s) => s !== '높은 소리').join(', ')}` : ''}</p>
        </div>
      </div>
      ${doka({ pose: dokaPose, size: 64, label: '' })}
    </div>
    <div class="dc3-det__body">
      ${rate}
      ${pairs}
      ${button({ label: goLabel, variant: 'primary', icon: goIcon, href: goHref, block: true })}
    </div>`;
}

function renderJamoGrid(mode, sel) {
  if (mode === 'lips') {
    return LIP_GROUPS.map((g) => `<section class="dc3-band" aria-label="${esc(g.label)}">
      <h2 class="dc3-band__t">${esc(g.label)}</h2>
      <div class="dc3-band__g">${g.chars.map((c) => PHONEMES.find((p) => p.label === c)).filter(Boolean).map((p) => `
        <button type="button" class="dc3-jamo is-${p.state}${p.label === sel ? ' is-sel' : ''}" data-j="${esc(p.label)}" aria-pressed="${p.label === sel}" aria-label="${esc(p.label)} ${MAP_STATE_LABEL[p.state]}">
          <span class="dc3-jamo__c">${esc(p.label)}</span>
          <span class="dc3-jamo__m" aria-hidden="true">${STATE_ICON[p.state] ? icon(STATE_ICON[p.state], { size: 'xs' }) : ''}</span>
        </button>`).join('')}</div>
    </section>`).join('');
  }

  if (mode === 'speak') {
    return `<section class="dc3-band" aria-label="말하기 연습 지도">
      <div class="dc3-band__g">${PHONEMES.map((p) => {
        const done = SPEAK_DONE_SET.has(p.label);
        const st = done ? 'familiar' : 'todo';
        return `<button type="button" class="dc3-jamo is-${st}${p.label === sel ? ' is-sel' : ''}" data-j="${esc(p.label)}" aria-pressed="${p.label === sel}" aria-label="${esc(p.label)} ${done ? '연습함' : '아직'}">
          <span class="dc3-jamo__c">${esc(p.label)}</span>
          <span class="dc3-jamo__m" aria-hidden="true">${done ? icon('check', { size: 'xs' }) : ''}</span>
        </button>`;
      }).join('')}</div>
    </section>`;
  }

  return BANDS.map((b) => `<section class="dc3-band" aria-label="${BAND_LABEL[b]}">
    <h2 class="dc3-band__t">${pitchBars(b)}<span>${BAND_LABEL[b]}</span></h2>
    <div class="dc3-band__g">${PHONEMES.filter((p) => p.band === b).map((p) => `
      <button type="button" class="dc3-jamo is-${p.state}${p.label === sel ? ' is-sel' : ''}" data-j="${esc(p.label)}" aria-pressed="${p.label === sel}" aria-label="${esc(p.label)} ${MAP_STATE_LABEL[p.state]}">
        <span class="dc3-jamo__c">${esc(p.label)}</span>
        <span class="dc3-jamo__m" aria-hidden="true">${STATE_ICON[p.state] ? icon(STATE_ICON[p.state], { size: 'xs' }) : ''}</span>
      </button>`).join('')}</div>
  </section>`).join('');
}

function confusionMatrix() {
  const headRow = `<span class="dc3-mx__corner" aria-hidden="true"></span>${MATRIX_CHARS.map((c) => `<span class="dc3-mx__col">${esc(c)}</span>`).join('')}`;
  const rows = MATRIX_CHARS.map((r) => {
    const cells = MATRIX_CHARS.map((c) => {
      if (r === c) return '<span class="dc3-mx__cell is-diag" aria-hidden="true">—</span>';
      const n = CONFUSION_COUNTS[`${r}-${c}`] || 0;
      const h = heatLevel(n);
      const href = `#/practice/review?pair=${encodeURIComponent(`${r}${c}`)}`;
      return `<a class="dc3-mx__cell is-h${h} num" href="${href}" aria-label="${esc(r)}과 ${esc(c)} 헷갈린 횟수 ${n}번, 눌러서 연습" data-ripple>${n || '·'}</a>`;
    }).join('');
    return `<span class="dc3-mx__row">${esc(r)}</span>${cells}`;
  }).join('');

  return `<div class="dc3-mx-legend">
      <span class="dc3-mx-legend__i"><i class="is-h1"></i>적음</span>
      <span class="dc3-mx-legend__i"><i class="is-h2"></i>보통</span>
      <span class="dc3-mx-legend__i"><i class="is-h3"></i>자주 헷갈림</span>
    </div>
    <div class="dc3-mx" role="grid" aria-label="자모 헷갈린 짝 지도">${headRow}${rows}</div>`;
}

export function render(ctx) {
  applyLearning();
  const sel = ctx.query.get('j') || 'ㅅ';
  const modeParam = ctx.query.get('type');
  const mode = ['listen', 'lips', 'speak'].includes(modeParam) ? modeParam : 'listen';
  const p0 = PHONEMES.find((p) => p.label === sel) ?? PHONEMES[19];

  const modeBtns = [
    { key: 'listen', label: '듣기', icon: 'ear' },
    { key: 'lips', label: '독화', icon: 'lips' },
    { key: 'speak', label: '말하기', icon: 'mic' },
  ].map((m) => `<button type="button" class="dc3-map-tab" data-r1-mode="${m.key}" data-type="${m.key}" aria-pressed="${m.key === mode}" data-ripple>
    ${icon(m.icon, { size: 'sm' })}<span>${m.label}</span>
  </button>`).join('');

  const matrixCard = card({
    title: '헷갈린 짝 지도',
    meta: '칸을 누르면 연습',
    cls: 'dc3-mx-card',
    label: '자모별 헷갈린 짝 지도',
    body: confusionMatrix(),
  });

  return `<div class="page">
    ${appHeader({ title: '20자모 소리 지도', back: '#/records', settings: false })}
    <div class="dc3-r1">
      <div class="dc3-r1__right-col" data-stagger>
        <section class="card dc3-det" id="r1-det" aria-live="polite">${detail(p0, mode)}</section>
        <div class="dc3-r1__mx">${matrixCard}</div>
      </div>
      <div class="dc3-r1__map" data-stagger>
        <section class="card" style="gap:16px" aria-label="20자모 상태 선택">
          <div class="dc3-map-tabs" role="group" aria-label="지도 유형 고르기">${modeBtns}</div>
          <div id="r1-legend">${mapLegend(mode)}</div>
          <div class="dc3-r1__bands" id="r1-bands">${renderJamoGrid(mode, sel)}</div>
        </section>
      </div>
    </div>
  </div>`;
}

export function mount(root, ctx) {
  staggerIn(root);
  const det = root.querySelector('#r1-det');
  const legendEl = root.querySelector('#r1-legend');
  const bandsEl = root.querySelector('#r1-bands');
  let curMode = ['listen', 'lips', 'speak'].includes(ctx.query.get('type')) ? ctx.query.get('type') : 'listen';
  let curJ = ctx.query.get('j') || 'ㅅ';

  root.addEventListener('click', (e) => {
    const mBtn = e.target.closest('[data-r1-mode]');
    if (mBtn) {
      curMode = mBtn.dataset.r1Mode;
      root.querySelectorAll('[data-r1-mode]').forEach((x) => x.setAttribute('aria-pressed', String(x === mBtn)));
      legendEl.innerHTML = mapLegend(curMode);
      bandsEl.innerHTML = renderJamoGrid(curMode, curJ);
      const p = PHONEMES.find((x) => x.label === curJ) ?? PHONEMES[19];
      det.innerHTML = detail(p, curMode);
      haptic('select');
      return;
    }

    const b = e.target.closest('[data-j]');
    if (!b) return;
    curJ = b.dataset.j;
    root.querySelectorAll('[data-j]').forEach((x) => { const on = x === b; x.classList.toggle('is-sel', on); x.setAttribute('aria-pressed', String(on)); });
    det.innerHTML = detail(PHONEMES.find((p) => p.label === curJ), curMode);
    det.classList.remove('is-swap'); void det.offsetWidth; det.classList.add('is-swap');
    haptic('select');
  });
}
