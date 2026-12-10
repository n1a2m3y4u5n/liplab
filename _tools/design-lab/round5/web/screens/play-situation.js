// G3 · 소음 속 손님 응대(옛 '상황 챌린지', 12-10 FX5 이름·목적 분리: 연습이 아닌 게임) — 가게 8곳 · 정화된 자연 문항 · 답 전 자막 스포일러 차단(자막/입모양 1탭 선택) · 단계별 소음·속도 상승
import { button, progress, icon, enhance, esc } from '../components.js';
import { bubbles, waterWave, haptic, staggerIn, reducedMotion } from '../motion.js';
import { mountHead3D } from './practice-3d.js';
import { ensurePracticeCSS } from './practice-extra.js';
import { SITUATION_LIST } from './play-gm1-data.js';
import {
  ensureGm1CSS, getBest, setBest, sayText, stopSpeech, preloadSpeech, createAmbientNoise,
  renderGameResult, bindSaveCardButtons,
} from './play-gm1-shared.js';

const STAGE_CFG = [
  { stage: 1, label: '1단계 · 조용함', rate: 0.9, noiseLv: 0 },
  { stage: 2, label: '2단계 · 잔잔한 소음', rate: 1.0, noiseLv: 1 },
  { stage: 3, label: '3단계 · 바쁜 소음', rate: 1.12, noiseLv: 2 },
  { stage: 4, label: '4단계 · 빠른 손님', rate: 1.22, noiseLv: 3 },
];

function getStageCfg(served) {
  return STAGE_CFG[Math.min(STAGE_CFG.length - 1, Math.floor(served / 2))];
}

function sceneDetailSvg(sit) {
  // 8개 장소별 고유 소품·디테일 일러스트
  const details = {
    cafe: `<rect x="270" y="138" width="44" height="34" rx="8" fill="#FFFFFF" stroke="${sit.accent}" stroke-width="3"/><path d="M314 146 H322 A6 6 0 0 1 322 162 H314" fill="none" stroke="${sit.accent}" stroke-width="3"/><rect x="130" y="42" width="180" height="32" rx="10" fill="${sit.tint}"/><rect x="150" y="53" width="84" height="10" rx="5" fill="${sit.accent}" opacity="0.6"/>`,
    convenience: `<rect x="256" y="134" width="76" height="44" rx="10" fill="${sit.tint}"/><rect x="268" y="144" width="16" height="24" rx="4" fill="${sit.accent}"/><rect x="292" y="144" width="16" height="24" rx="4" fill="#60A5FA"/><rect x="314" y="144" width="10" height="24" rx="3" fill="#0F766E"/>`,
    pharmacy: `<rect x="274" y="132" width="44" height="44" rx="12" fill="${sit.tint}"/><rect x="292" y="140" width="8" height="28" rx="3" fill="${sit.accent}"/><rect x="282" y="150" width="28" height="8" rx="3" fill="${sit.accent}"/>`,
    bank: `<rect x="254" y="132" width="80" height="48" rx="12" fill="#101828"/><text x="294" y="163" text-anchor="middle" fill="#FFFFFF" font-size="19" font-weight="800">104</text>`,
    delivery: `<rect x="258" y="136" width="72" height="50" rx="10" fill="#FEF3C7" stroke="#B45309" stroke-width="3"/><line x1="258" y1="156" x2="330" y2="156" stroke="#B45309" stroke-width="3"/><rect x="286" y="136" width="16" height="20" fill="#F59E0B" opacity="0.5"/>`,
    restaurant: `<ellipse cx="294" cy="166" rx="36" ry="16" fill="${sit.tint}" stroke="${sit.accent}" stroke-width="3"/><path d="M276 146 Q280 134 276 126 M294 144 Q298 132 294 124 M312 146 Q316 134 312 126" stroke="${sit.accent}" stroke-width="3" stroke-linecap="round" fill="none"/>`,
    gov_office: `<rect x="254" y="130" width="80" height="54" rx="10" fill="${sit.tint}" stroke="${sit.accent}" stroke-width="2.5"/><line x1="270" y1="148" x2="318" y2="148" stroke="${sit.accent}" stroke-width="3" stroke-linecap="round"/><line x1="270" y1="164" x2="306" y2="164" stroke="${sit.accent}" stroke-width="3" stroke-linecap="round"/>`,
    hair_salon: `<rect x="262" y="122" width="64" height="68" rx="28" fill="#EFF6FF" stroke="${sit.accent}" stroke-width="3.5"/><line x1="278" y1="138" x2="294" y2="154" stroke="#FFFFFF" stroke-width="4" stroke-linecap="round"/>`,
  }[sit.id] || '';

  return `<svg viewBox="0 0 440 226" style="width:100%;max-width:360px;height:auto" role="img" aria-label="${esc(sit.shortName)} 카운터">
    <ellipse cx="220" cy="212" rx="176" ry="10" fill="#101828" fill-opacity="0.07"/>
    <rect x="72" y="84" width="296" height="126" rx="22" fill="#FFFFFF"/>
    <rect x="64" y="76" width="312" height="28" rx="14" fill="${sit.accent}"/>
    <rect x="102" y="124" width="132" height="68" rx="16" fill="${sit.tint}"/>
    <circle cx="168" cy="158" r="22" fill="#155DFC"/>
    <circle cx="161" cy="155" r="3" fill="#FFFFFF"/><circle cx="175" cy="155" r="3" fill="#FFFFFF"/>
    <path d="M161 164 Q 168 170 175 164" stroke="#FFFFFF" stroke-width="3.4" stroke-linecap="round" fill="none"/>
    ${details}
  </svg>`;
}

function renderStart(selectedSit) {
  const overallBest = getBest('situation', 0);
  const tiles = SITUATION_LIST.map((s) => {
    const b = getBest(`sit_${s.id}`, 0);
    return `<button type="button" class="gm1-sit-tile" data-sit-pick="${esc(s.id)}" aria-pressed="${s.id === selectedSit.id}" data-ripple>
      <div class="gm1-sit-tile__top">
        <span class="gm1-sit-tile__ico" aria-hidden="true">${icon(s.icon, { size: 'sm', fill: true })}</span>
        <span class="gm1-sit-tile__best num">${b > 0 ? `최고 ${b}손님` : '도전 전'}</span>
      </div>
      <span class="gm1-sit-tile__name">${esc(s.shortName)}</span>
    </button>`;
  }).join('');

  return `<div class="gm1-page" data-phase="start">
    <section class="gm1-card" data-stagger aria-label="가게 고르기">
      <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap">
        <div>
          <h1 class="gm1-title">소음 속 손님 응대 · 가게 8곳</h1>
          <p class="gm1-lead" style="margin-top:4px">소음 속 손님 말을 듣고 알맞은 행동을 골라 보세요.</p>
        </div>
        <span class="gm1-meta-line num" data-tone="talk"><strong>전체 최고 ${overallBest}손님</strong></span>
      </div>

      <div class="gm1-sit-grid" role="group" aria-label="가게 선택">${tiles}</div>

      <div class="gm1-actions is-row">
        ${button({ label: `${selectedSit.shortName} 손님 맞이 시작`, variant: 'primary', icon: 'play-fill', id: 'gs-start', block: true })}
        ${button({ label: '놀이로 돌아가기', variant: 'secondary', href: '#/play', block: true })}
      </div>
    </section>
  </div>`;
}

function renderPlay(sit, item, { served, best, lives, captionOn, lipOn, speaking, revealed }) {
  const st = getStageCfg(served);
  const visualBlock = lipOn
    ? `<div class="gm1-sit-lip-box" aria-label="입모양 보기 무대">
        <canvas id="gs-3d-canvas"></canvas>
        <div class="lip-loading-state" id="gs-3d-loading">
          <div class="lip-loading-bar">${progress({ value: 0.65, max: 1, size: 'tank', label: '3D 입모양 준비 중' })}</div>
        </div>
      </div>`
    : `<div id="gs-counter-svg" style="width:100%;display:grid;place-items:center">${sceneDetailSvg(sit)}</div>`;

  // 답하기 전 기본 자막 스포일러 차단! (자막 버튼을 켰거나 답을 고른 뒤에만 문장 공개)
  const bubbleText = (captionOn || revealed)
    ? `“${esc(item.t)}”`
    : (speaking ? '손님이 말하고 있어요… 귀 기울여 들어 보세요' : '다시 듣거나 자막·입모양을 켜서 확인해요');

  return `<div class="gm1-shell is-wide-left" data-phase="play">
    <section class="gm1-card" data-stagger aria-label="${esc(sit.title)} 무대">
      <div class="gm1-hud">
        <div class="gm1-hud__left">
          <span class="gm1-meta-line" data-tone="talk"><strong>${esc(st.label)}</strong></span>
          <span class="gm1-meta-line num" id="gs-best-tag">최고 ${best}손님</span>
          <span class="gm1-meta-line num" id="gs-lives-txt">여유 ${lives}번</span>
        </div>
        <div>
          <span class="gm1-result-num num" style="font-size:32px" id="gs-served">${served}</span><span class="gm1-result-unit" style="font-size:16px">손님</span>
        </div>
      </div>

      <div class="gm1-sit-stage" data-type="${esc(sit.type)}">
        <div id="gs-visual-slot" style="width:100%;display:grid;place-items:center">${visualBlock}</div>
        <div class="gm1-sit-bubble" id="gs-bubble" aria-live="polite">${bubbleText}</div>
      </div>

      <div class="gm1-ctrl-bar" role="group" aria-label="듣기와 보기 조절">
        <button type="button" class="gm1-ctrl-btn" id="gs-replay">
          ${icon('speaker', { size: 'xs' })}<span>다시 듣기</span>
        </button>
        <button type="button" class="gm1-ctrl-btn" id="gs-cap" aria-pressed="${captionOn}">
          ${icon('text-aa', { size: 'xs' })}<span>자막</span>
        </button>
        <button type="button" class="gm1-ctrl-btn" id="gs-lip" aria-pressed="${lipOn}">
          ${icon('lips', { size: 'xs' })}<span>입모양</span>
        </button>
      </div>
    </section>

    <section class="gm1-card" data-stagger aria-label="행동 고르기">
      <div style="display:flex;align-items:center;justify-content:space-between;gap:8px">
        <h1 class="gm1-title" style="font-size:clamp(19px,1.9vw,24px)">${esc(sit.shortName)} · ${esc(item.cu)}</h1>
        <span class="gm1-meta-line num">${served + 1}번째 손님</span>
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
  let captionOn = false; // 기본 꺼짐(답 전 자막 스포일러 차단) · 1탭으로 즉시 켜기 가능
  let lipOn = true; // 무음 사용자도 진입 즉시 3D 입모양 단서를 볼 수 있게 기본 켜짐
  let speaking = false;
  let locked = false;
  let headCtl = null;
  let nextTimer = 0;
  let cleanSlot = null;
  let disposed = false;
  const missedWords = [];
  const seenWords = [];
  const noise = createAmbientNoise();

  ctx.setFocusProgress(0, 0);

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
    ctx.setFocusProgress(0, 0);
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
    ctx.setFocusProgress(0, 0);
    ctx.setFocusExtra('');

    const isNewSitBest = served > 0 && setBest(`sit_${sit.id}`, served);
    const isNewOverall = served > 0 && setBest('situation', served);
    const sitBest = getBest(`sit_${sit.id}`, 0);
    const stageReached = getStageCfg(served).stage;
    const hard = missedWords.length ? missedWords.slice(0, 3) : seenWords.slice(0, 3);

    paintSlot(renderGameResult({
      type: sit.type,
      tag: `${sit.shortName} 소음 속 손님 응대`,
      title: served >= 5 ? `${served}손님까지 차분히 맞이했어요!` : served > 0 ? '손님 응대를 마쳤어요!' : '손님 맞이를 체험했어요',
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
      secondaryHtml: button({ label: '다른 상황', variant: 'secondary', id: 'gs-pick-other', block: true }),
      pose: served >= 4 ? 'cheer' : served > 0 ? 'happy' : 'rest',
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

  const playCustomerVoice = (item, overrideRate) => {
    const st = getStageCfg(served);
    const rate = overrideRate || st.rate;
    noise.setLevel(overrideRate ? Math.max(0, st.noiseLv - 1) : st.noiseLv);
    speaking = true;
    const bub = root.querySelector('#gs-bubble');
    if (bub && !captionOn && !locked) bub.textContent = '손님이 말하고 있어요… 귀 기울여 들어 보세요';

    let mouthStarted = false;
    let fallbackMouthTimer = 0;
    const startMouth = (durSec) => {
      if (!lipOn || !headCtl || mouthStarted) return;
      mouthStarted = true;
      clearTimeout(fallbackMouthTimer);
      const track = headCtl.setText(item.t);
      const speed = durSec > 0 && track?.duration
        ? Math.max(0.5, Math.min(2.0, track.duration / durSec))
        : rate;
      headCtl.play(speed);
    };

    sayText(item.t, {
      speaker: 'ming_f_adult',
      rate,
      onDuration(durSec) {
        startMouth(durSec);
      },
      onEnd() {
        speaking = false;
        const b = root.querySelector('#gs-bubble');
        if (b && !captionOn && !locked) b.textContent = '다시 듣거나 자막·입모양을 켜서 확인해요';
      },
    });
    if (lipOn && headCtl && !mouthStarted) {
      fallbackMouthTimer = window.setTimeout(() => {
        if (!disposed && phase === 'play' && !mouthStarted) startMouth(0);
      }, 180);
    }
  };

  const mountLip3DIfNeeded = (item) => {
    disposeHead();
    if (!lipOn) return;
    const canvas = root.querySelector('#gs-3d-canvas');
    const loading = root.querySelector('#gs-3d-loading');
    if (!canvas) return;
    headCtl = mountHead3D(canvas, {
      text: item.t,
      camera: 'front',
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
      served, best: sitBest, lives, captionOn, lipOn, speaking: true, revealed: false,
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
      if (bub) bub.textContent = captionOn ? `“${item.t}”` : '다시 듣거나 자막·입모양을 켜서 확인해요';
    });

    root.querySelector('#gs-lip')?.addEventListener('click', () => {
      lipOn = !lipOn;
      haptic('select');
      const btn = root.querySelector('#gs-lip');
      btn?.setAttribute('aria-pressed', String(lipOn));
      const vSlot = root.querySelector('#gs-visual-slot');
      if (!vSlot) return;
      if (lipOn) {
        vSlot.innerHTML = `<div class="gm1-sit-lip-box" aria-label="입모양 보기 무대">
          <canvas id="gs-3d-canvas"></canvas>
          <div class="lip-loading-state" id="gs-3d-loading">
            <div class="lip-loading-bar">${progress({ value: 0.65, max: 1, size: 'tank', label: '3D 입모양 준비 중' })}</div>
          </div>
        </div>`;
        mountLip3DIfNeeded(item);
      } else {
        disposeHead();
        vSlot.innerHTML = `<div id="gs-counter-svg" style="width:100%;display:grid;place-items:center">${sceneDetailSvg(sit)}</div>`;
      }
    });

    const tiles = [...root.querySelectorAll('#gs-opts .gm1-opt')];
    const fb = root.querySelector('#gs-feedback');

    tiles.forEach((tile) => {
      tile.addEventListener('click', () => {
        if (locked || phase !== 'play') return;
        const ok = tile.dataset.ans === item.ans;
        locked = true;

        // 답을 고른 뒤에는 실제 말 문장을 보여 줌
        const bub = root.querySelector('#gs-bubble');
        if (bub) bub.textContent = `“${item.t}”`;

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
          }, reducedMotion() ? 260 : 540);
        } else {
          lives -= 1;
          if (!missedWords.includes(item.t)) missedWords.push(item.t);
          tile.classList.add('is-soft-miss');
          waterWave(tile);
          tiles.forEach((t) => {
            if (t.dataset.ans === item.ans) t.classList.add('is-hint-ans');
          });
          haptic('select');

          const lvTxt = root.querySelector('#gs-lives-txt');
          if (lvTxt) lvTxt.textContent = `여유 ${Math.max(0, lives)}번`;

          if (fb) {
            fb.hidden = false;
            fb.className = 'gm1-soft-retry';
            const endNext = lives <= 0;
            fb.innerHTML = `
              <span>천천히 다시 들어 볼까요?</span>
              <span style="display:inline-flex;gap:8px;flex-shrink:0">
                <button type="button" class="gm1-soft-retry__btn" id="gs-fb-replay">0.75배 듣기</button>
                <button type="button" class="gm1-soft-retry__btn" id="gs-fb-next">${endNext ? '결과 보기' : '다음 손님'}</button>
              </span>
            `;
            fb.querySelector('#gs-fb-replay')?.addEventListener('click', () => {
              clearTimeout(nextTimer);
              playCustomerVoice(item, 0.75);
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
          }, 4200);
        }
      });
    });
  };

  const startPlay = () => {
    phase = 'play';
    pool = buildOrderPool(sit);
    preloadSpeech(pool.slice(0, 6).map((it) => it.t));
    idx = 0;
    served = 0;
    lives = 3;
    missedWords.length = 0;
    seenWords.length = 0;

    const extra = ctx.setFocusExtra(`<button type="button" class="btn btn-tertiary" id="gs-finish-early" style="min-height:44px;padding:0 14px;font-size:15px">결과 보기</button>`);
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
