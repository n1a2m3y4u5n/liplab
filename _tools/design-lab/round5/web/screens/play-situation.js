// G3 · 상황 챌린지 — 8개 상황 × 105문항 · 단계별 소음·속도 상승 · 자막·입모양 보기 지원 · 몇 손님 기록
import { button, progress, icon, enhance, esc } from '../components.js';
import { bubbles, waterWave, haptic, staggerIn, reducedMotion } from '../motion.js';
import { mountHead3D } from './practice-3d.js';
import { ensurePracticeCSS } from './practice-extra.js';
import { SITUATION_LIST } from './play-gm1-data.js';
import {
  ensureGm1CSS, getBest, setBest, speakKorean, stopSpeech, createAmbientNoise,
  renderGameResult, bindSaveCardButtons,
} from './play-gm1-shared.js';

const STAGE_CFG = [
  { stage: 1, label: '1단계 · 조용함', rate: 0.9, noiseLv: 0 },
  { stage: 2, label: '2단계 · 잔잔한 소음', rate: 1.0, noiseLv: 1 },
  { stage: 3, label: '3단계 · 바쁜 소음', rate: 1.12, noiseLv: 2 },
  { stage: 4, label: '4단계 · 빠른 손님', rate: 1.22, noiseLv: 3 },
];

function getStageCfg(served) {
  const idx = Math.min(STAGE_CFG.length - 1, Math.floor(served / 2));
  return STAGE_CFG[idx];
}

function counterSvg(sit, stage) {
  const extraPlant = stage >= 2
    ? `<rect x="358" y="168" width="26" height="44" rx="8" fill="#15803D"/><rect x="354" y="208" width="34" height="22" rx="6" fill="${sit.accent}"/>`
    : '';
  const signTop = stage >= 3
    ? `<rect x="116" y="40" width="208" height="42" rx="14" fill="${sit.tint}"/><rect x="148" y="54" width="144" height="14" rx="7" fill="${sit.accent}" opacity="0.45"/>`
    : '';
  return `<svg viewBox="0 0 440 245" style="width:100%;max-width:340px;height:auto" role="img" aria-label="${esc(sit.shortName)} ${stage}단계 카운터">
    <ellipse cx="220" cy="230" rx="176" ry="11" fill="#101828" fill-opacity="0.08"/>
    ${signTop}
    <rect x="76" y="88" width="288" height="138" rx="22" fill="#FFFFFF"/>
    <rect x="66" y="80" width="308" height="32" rx="16" fill="${sit.accent}"/>
    <rect x="108" y="132" width="128" height="68" rx="14" fill="${sit.tint}"/>
    <rect x="260" y="138" width="68" height="88" rx="14" fill="#101828"/>
    <circle cx="172" cy="170" r="22" fill="#155DFC"/>
    <circle cx="165" cy="167" r="3.2" fill="#FFFFFF"/><circle cx="179" cy="167" r="3.2" fill="#FFFFFF"/>
    <path d="M165 176 Q 172 182 179 176" stroke="#FFFFFF" stroke-width="3.6" stroke-linecap="round" fill="none"/>
    ${extraPlant}
  </svg>`;
}

function renderStart(selectedSit) {
  const overallBest = getBest('situation', 12);
  const tiles = SITUATION_LIST.map((s) => {
    const b = getBest(`sit_${s.id}`, 0);
    return `<button type="button" class="gm1-sit-tile" data-sit-pick="${esc(s.id)}" aria-pressed="${s.id === selectedSit.id}" data-ripple>
      <div class="gm1-sit-tile__top">
        <span class="gm1-sit-tile__ico" aria-hidden="true">${icon(s.icon, { size: 'sm', fill: true })}</span>
        <span class="gm1-sit-tile__best num">${b > 0 ? `최고 ${b}손님` : `${s.totalCount}문항`}</span>
      </div>
      <span class="gm1-sit-tile__name">${esc(s.shortName)}</span>
    </button>`;
  }).join('');

  return `<div class="gm1-page" data-phase="start">
    <section class="gm1-card" data-stagger aria-label="8개 상황 고르기">
      <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap">
        <div>
          <h1 class="gm1-title">상황 챌린지 · 8개 장소</h1>
          <p class="gm1-lead" style="margin-top:4px">소음 속 손님 말을 듣고 알맞은 행동을 골라 보세요.</p>
        </div>
        <span class="gm1-tag num" data-tone="talk">전체 최고 ${overallBest}손님</span>
      </div>

      <div class="gm1-sit-grid" role="group" aria-label="8개 상황 선택">${tiles}</div>

      <div class="gm1-actions is-row" style="margin-top:2px">
        ${button({ label: `${selectedSit.shortName} 손님 맞이 시작`, variant: 'primary', icon: 'play-fill', id: 'gs-start', block: true })}
        ${button({ label: '놀이로 돌아가기', variant: 'secondary', href: '#/play', block: true })}
      </div>
    </section>
  </div>`;
}

function renderPlay(sit, item, { served, best, lives, captionOn, lipOn, speaking }) {
  const st = getStageCfg(served);
  const chancesHtml = [0, 1, 2].map((i) => `<span class="gm1-chance-dot${i >= lives ? ' is-used' : ''}"></span>`).join('');
  const visualBlock = lipOn
    ? `<div class="gm1-sit-lip-box" aria-label="입모양 보기 무대">
        <canvas id="gs-3d-canvas"></canvas>
        <div class="lip-loading-state" id="gs-3d-loading">
          <div class="lip-loading-bar">${progress({ value: 0.65, max: 1, size: 'tank', label: '3D 입모양 준비 중' })}</div>
        </div>
      </div>`
    : `<div id="gs-counter-svg" style="width:100%;display:grid;place-items:center">${counterSvg(sit, st.stage)}</div>`;

  return `<div class="gm1-shell is-wide-left" data-phase="play">
    <section class="gm1-card" data-stagger aria-label="${esc(sit.title)} 무대">
      <div class="gm1-hud">
        <div class="gm1-hud__left">
          <span class="gm1-tag" data-tone="${esc(sit.type)}" id="gs-stage-tag">${esc(st.label)}</span>
          <span class="gm1-tag num" id="gs-best-tag">최고 ${best}손님</span>
        </div>
        <div style="display:flex;align-items:center;gap:10px">
          <div class="gm1-chances" id="gs-chances" aria-label="남은 여유 ${lives}번">${chancesHtml}</div>
          <span class="gm1-result-num num" style="font-size:30px" id="gs-served">${served}</span><span class="gm1-result-unit" style="font-size:15px">손님</span>
        </div>
      </div>

      <div class="gm1-sit-stage" data-type="${esc(sit.type)}">
        ${visualBlock}
        <div class="gm1-sit-bubble" id="gs-bubble" aria-live="polite">
          ${captionOn ? `“${esc(item.t)}”` : (speaking ? '손님이 말하고 있어요…' : '다시 듣거나 자막을 켜서 확인해요')}
        </div>
      </div>

      <div class="gm1-ctrl-bar" role="group" aria-label="듣기와 보기 조절">
        <button type="button" class="gm1-ctrl-btn" id="gs-replay">
          ${icon('speaker', { size: 'xs' })}<span>다시 듣기</span>
        </button>
        <button type="button" class="gm1-ctrl-btn" id="gs-cap" aria-pressed="${captionOn}">
          ${icon('text-aa', { size: 'xs' })}<span>자막</span>
        </button>
        <button type="button" class="gm1-ctrl-btn" id="gs-lip" aria-pressed="${lipOn}">
          ${icon('eye', { size: 'xs' })}<span>입모양</span>
        </button>
      </div>
    </section>

    <section class="gm1-card" data-stagger aria-label="행동 고르기">
      <div style="display:flex;align-items:center;justify-content:space-between;gap:8px">
        <h1 class="gm1-title" style="font-size:clamp(19px,1.9vw,24px)">${esc(sit.shortName)} · ${esc(item.cu)}</h1>
        <span class="t-meta num">${sit.totalCount}문항</span>
      </div>

      <div class="gm1-opts" id="gs-opts" role="group" aria-label="손님 요청 고르기">
        ${item.o.map((opt) => `
          <button type="button" class="gm1-opt is-long" data-ans="${esc(opt)}" data-ripple>
            <span>${esc(opt)}</span>
          </button>
        `).join('')}
      </div>

      <div class="gm1-soft-retry" id="gs-feedback" role="status" aria-live="polite" hidden></div>
    </section>
  </div>`;
}

export function render(ctx) {
  ensurePracticeCSS();
  ensureGm1CSS();
  const sitId = ctx?.query?.get('sit') || SITUATION_LIST[0].id;
  const sit = SITUATION_LIST.find((s) => s.id === sitId) || SITUATION_LIST[0];
  return `<div class="page gm1-page"><div id="gs-slot">${renderStart(sit)}</div></div>`;
}

export function mount(root, ctx) {
  let sit = SITUATION_LIST.find((s) => s.id === (ctx?.query?.get('sit') || '')) || SITUATION_LIST[0];
  let phase = 'start';
  let pool = [];
  let idx = 0;
  let served = 0;
  let lives = 3;
  let captionOn = true; // 소리를 못 듣는 분도 즉시 진행 가능, 1탭으로 끄기 가능
  let lipOn = false;
  let speaking = false;
  let locked = false;
  let headCtl = null;
  let nextTimer = 0;
  let cleanSlot = null;
  let disposed = false;
  const missedWords = [];
  const seenWords = [];
  const noise = createAmbientNoise();

  ctx.setFocusProgress(0, 10);

  const disposeHead = () => {
    if (headCtl) {
      try { headCtl.dispose(); } catch { /* ignore */ }
      headCtl = null;
    }
  };

  const paintSlot = (html) => {
    const slot = root.querySelector('#gs-slot');
    if (!slot) return;
    if (cleanSlot) { cleanSlot(); cleanSlot = null; }
    slot.innerHTML = html;
    cleanSlot = enhance(slot);
    staggerIn(slot);
  };

  const buildOrderPool = (s) => {
    // 단계(band 1→2→3→4) 순으로 자연스럽게 섞어 단계가 올라가며 어려워지게 구성
    const out = [];
    for (let b = 1; b <= 4; b += 1) {
      const part = s.items.filter((it) => it.b === b);
      for (let i = part.length - 1; i > 0; i -= 1) {
        const j = Math.floor(Math.random() * (i + 1));
        [part[i], part[j]] = [part[j], part[i]];
      }
      out.push(...part);
    }
    return out.length ? out : s.items.slice();
  };

  const showStart = () => {
    clearTimeout(nextTimer);
    stopSpeech();
    noise.setLevel(0);
    disposeHead();
    phase = 'start';
    ctx.setFocusProgress(0, 10);
    ctx.setFocusExtra('');

    paintSlot(renderStart(sit));
    root.querySelectorAll('[data-sit-pick]').forEach((tile) => {
      tile.addEventListener('click', () => {
        const next = SITUATION_LIST.find((s) => s.id === tile.dataset.sitPick);
        if (!next) return;
        sit = next;
        root.querySelectorAll('[data-sit-pick]').forEach((t) => t.setAttribute('aria-pressed', String(t === tile)));
        const btnSpan = root.querySelector('#gs-start span');
        if (btnSpan) btnSpan.textContent = `${sit.shortName} 손님 맞이 시작`;
        haptic('select');
      });
    });

    root.querySelector('#gs-start')?.addEventListener('click', () => {
      haptic('select');
      startPlay();
    });
  };

  const showResult = () => {
    clearTimeout(nextTimer);
    stopSpeech();
    noise.setLevel(0);
    disposeHead();
    phase = 'result';
    ctx.setFocusProgress(10, 10);
    ctx.setFocusExtra('');

    const isNewSitBest = setBest(`sit_${sit.id}`, served);
    const isNewOverall = setBest('situation', served);
    const sitBest = getBest(`sit_${sit.id}`, served);
    const stageReached = getStageCfg(served).stage;
    const hard = missedWords.length ? missedWords.slice(0, 3) : seenWords.slice(0, 3);

    paintSlot(renderGameResult({
      type: sit.type,
      tag: `${sit.shortName} 상황 챌린지`,
      title: served >= 5 ? `${served}손님까지 차분히 맞이했어요!` : '손님 응대를 마쳤어요!',
      scoreNum: served,
      scoreUnit: '손님',
      bestNum: sitBest,
      bestUnit: '손님',
      isNewBest: isNewSitBest || isNewOverall,
      extraStatLabel: '도달 단계',
      extraStatValue: `${stageReached}단계`,
      hardWords: hard,
      hardKind: sit.shortName,
      retryId: 'gs-retry',
      retryLabel: `${sit.shortName} 다시 도전`,
      secondaryHtml: button({ label: '다른 상황 고르기', variant: 'secondary', id: 'gs-pick-other', block: true }),
      pose: served >= 4 ? 'cheer' : 'happy',
    }));

    bindSaveCardButtons(root);
    root.querySelector('#gs-retry')?.addEventListener('click', () => {
      haptic('select');
      startPlay();
    });
    root.querySelector('#gs-pick-other')?.addEventListener('click', () => {
      haptic('select');
      showStart();
    });
  };

  const playCustomerVoice = (item) => {
    const st = getStageCfg(served);
    noise.setLevel(st.noiseLv);
    speaking = true;
    const bub = root.querySelector('#gs-bubble');
    if (bub && !captionOn) bub.textContent = '손님이 말하고 있어요…';

    if (lipOn && headCtl) {
      headCtl.setText(item.t);
      headCtl.play(st.rate);
    }

    speakKorean(item.t, {
      rate: st.rate,
      onEnd() {
        speaking = false;
        const b = root.querySelector('#gs-bubble');
        if (b && !captionOn) b.textContent = '다시 듣거나 자막을 켜서 확인해요';
      },
    });
  };

  const mountLip3DIfNeeded = (item) => {
    disposeHead();
    if (!lipOn) return;
    const canvas = root.querySelector('#gs-3d-canvas');
    const loading = root.querySelector('#gs-3d-loading');
    if (!canvas) return;
    headCtl = mountHead3D(canvas, {
      text: item.t,
      camera: 'mouth',
      onState(st) {
        if (disposed || phase !== 'play') return;
        if (st === 'ready') {
          if (loading) loading.hidden = true;
          headCtl?.play(getStageCfg(served).rate);
        } else if (st === 'fail') {
          if (loading) loading.hidden = true;
        }
      },
    });
  };

  const renderCurrentCustomer = () => {
    clearTimeout(nextTimer);
    locked = false;
    const item = pool[idx % pool.length];
    if (!seenWords.includes(item.t)) seenWords.push(item.t);
    const sitBest = Math.max(getBest(`sit_${sit.id}`, 0), served);

    paintSlot(renderPlay(sit, item, {
      served, best: sitBest, lives, captionOn, lipOn, speaking: true,
    }));
    ctx.setFocusProgress(Math.min(10, served + 1), 10);

    mountLip3DIfNeeded(item);
    playCustomerVoice(item);

    root.querySelector('#gs-replay')?.addEventListener('click', () => {
      haptic('select');
      playCustomerVoice(item);
    });

    root.querySelector('#gs-cap')?.addEventListener('click', () => {
      captionOn = !captionOn;
      haptic('select');
      const btn = root.querySelector('#gs-cap');
      btn?.setAttribute('aria-pressed', String(captionOn));
      const bub = root.querySelector('#gs-bubble');
      if (bub) bub.textContent = captionOn ? `“${item.t}”` : '다시 듣거나 자막을 켜서 확인해요';
    });

    root.querySelector('#gs-lip')?.addEventListener('click', () => {
      lipOn = !lipOn;
      haptic('select');
      renderCurrentCustomer();
    });

    const tiles = [...root.querySelectorAll('#gs-opts .gm1-opt')];
    const fb = root.querySelector('#gs-feedback');

    tiles.forEach((tile) => {
      tile.addEventListener('click', () => {
        if (locked || phase !== 'play') return;
        const ok = tile.dataset.ans === item.ans;
        locked = true;

        if (ok) {
          served += 1;
          tile.classList.add('is-ok');
          bubbles(tile, { count: 10 });
          haptic('ok');
          const svEl = root.querySelector('#gs-served');
          if (svEl) svEl.textContent = String(served);

          if (fb) {
            fb.hidden = false;
            fb.className = 'gm1-soft-retry is-ok';
            fb.innerHTML = `<span>정확해요! 다음 손님이 들어오고 있어요.</span>`;
          }

          nextTimer = window.setTimeout(() => {
            if (phase !== 'play' || disposed) return;
            idx += 1;
            renderCurrentCustomer();
          }, reducedMotion() ? 260 : 520);
        } else {
          // 틀린 반응: 빨간 X 금지 — 다시 들어 볼 수 있게!
          lives -= 1;
          if (!missedWords.includes(item.t)) missedWords.push(item.t);
          tile.classList.add('is-soft-miss');
          waterWave(tile);
          tiles.forEach((t) => {
            if (t.dataset.ans === item.ans) t.classList.add('is-hint-ans');
          });
          haptic('select');

          const dots = root.querySelectorAll('#gs-chances .gm1-chance-dot');
          dots.forEach((d, i) => d.classList.toggle('is-used', i >= lives));

          if (fb) {
            fb.hidden = false;
            fb.className = 'gm1-soft-retry';
            const endNext = lives <= 0;
            fb.innerHTML = `
              <span>다시 한번 들어 볼까요?</span>
              <span style="display:inline-flex;gap:6px;flex-shrink:0">
                <button type="button" class="gm1-soft-retry__btn" id="gs-fb-replay">다시 듣기</button>
                <button type="button" class="gm1-soft-retry__btn" id="gs-fb-next">${endNext ? '결과 보기' : '다음 손님'}</button>
              </span>
            `;
            fb.querySelector('#gs-fb-replay')?.addEventListener('click', () => {
              clearTimeout(nextTimer);
              playCustomerVoice(item);
            });
            fb.querySelector('#gs-fb-next')?.addEventListener('click', () => {
              clearTimeout(nextTimer);
              if (endNext) showResult();
              else { idx += 1; renderCurrentCustomer(); }
            });
          }

          nextTimer = window.setTimeout(() => {
            if (phase !== 'play' || disposed) return;
            if (lives <= 0) showResult();
            else { idx += 1; renderCurrentCustomer(); }
          }, 2600);
        }
      });
    });
  };

  const startPlay = () => {
    phase = 'play';
    pool = buildOrderPool(sit);
    idx = 0;
    served = 0;
    lives = 3;
    missedWords.length = 0;
    seenWords.length = 0;

    const extra = ctx.setFocusExtra(`<button type="button" class="btn btn-tertiary" id="gs-finish-early" style="min-height:40px;padding:0 12px">마치기</button>`);
    extra?.querySelector('#gs-finish-early')?.addEventListener('click', showResult);

    renderCurrentCustomer();
  };

  if (ctx.query.get('auto') === 'play') startPlay();
  else showStart();

  return () => {
    disposed = true;
    clearTimeout(nextTimer);
    stopSpeech();
    noise.stop();
    disposeHead();
    if (cleanSlot) cleanSlot();
  };
}
