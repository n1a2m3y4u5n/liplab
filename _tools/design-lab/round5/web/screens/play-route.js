// G5 · 길 찾기 미션 — 2D 동네 지도 + 안내 음성·자막·입모양 + 40개 미션 (games.json)
import { icon, esc } from '../components.js';
import { haptic, staggerIn } from '../motion.js';
import { WAYFINDING_ITEMS } from './play-gm2-data.js';
import {
  ensureGm2Css, getBest, saveBest, speakKo, stopSpeak,
  renderLipGuideHtml, updateLipGuide, celebrateHit, gentleRetry,
  renderResultScreen, bindResultScreen, unlockNextDokaItem, pickSessionItems,
} from './play-gm2-common.js';

const SESSION_LEN = 5;

const SLOTS = [
  { x: 24, y: 20, w: 196, h: 92, roof: '#155DFC', tint: '#DBEAFE', path: 'M280 256 L280 144 L122 144 L122 112' },
  { x: 340, y: 20, w: 196, h: 92, roof: '#0F766E', tint: '#CCFBF1', path: 'M280 256 L280 144 L438 144 L438 112' },
  { x: 24, y: 174, w: 196, h: 90, roof: '#C93B0B', tint: '#FFEDD5', path: 'M280 256 L280 218 L220 218' },
  { x: 340, y: 174, w: 196, h: 90, roof: '#3B7A0B', tint: '#DCFCE7', path: 'M280 256 L280 218 L340 218' },
];

function buildMapOptions(item, seed) {
  const cue = (item.steps || []).join(' ');
  // 안내 방향(오른쪽/왼쪽/직진)에 맞춰 정답 건물의 지도 좌표를 실제 방향과 일치시킴
  let targetSlot = (seed + item.destination.length) % 4;
  if (/오른쪽|우회전/.test(cue)) targetSlot = seed % 2 === 0 ? 1 : 3;
  else if (/왼쪽|좌회전/.test(cue)) targetSlot = seed % 2 === 0 ? 0 : 2;
  else if (/직진|건너|올라/.test(cue)) targetSlot = seed % 2 === 0 ? 0 : 1;

  const dist = item.distractors.slice(0, 3);
  const out = new Array(4);
  out[targetSlot] = item.destination;
  let d = 0;
  for (let i = 0; i < 4; i++) {
    if (!out[i]) out[i] = dist[d++] || '동네 가게';
  }
  return out;
}

function renderNeighborhoodMap(options, { pickedIdx = -1, correctIdx = -1, solved = false, landmark = '' } = {}) {
  const activeSlot = pickedIdx >= 0 ? SLOTS[pickedIdx] : null;
  const buildings = options.map((name, i) => {
    const s = SLOTS[i];
    const isOk = solved && i === correctIdx;
    const isRetry = !solved && i === pickedIdx;
    const cls = `gm2-map-bldg${isOk ? ' is-ok' : ''}${isRetry ? ' is-retry' : ''}`;
    const shortName = name.length > 9 ? `${name.slice(0, 8)}…` : name;
    return `<g class="${cls}" data-map-opt="${esc(name)}" data-map-idx="${i}" role="button" tabindex="0" aria-label="${esc(name)} 선택">
      <rect class="gm2-bldg-card" x="${s.x}" y="${s.y}" width="${s.w}" height="${s.h}" rx="18" fill="#FFFFFF" stroke="${isOk ? '#16A34A' : '#CBD5E1'}" stroke-width="${isOk ? 4 : 2}" />
      <rect x="${s.x + 8}" y="${s.y + 8}" width="${s.w - 16}" height="22" rx="9" fill="${s.roof}" />
      <rect x="${s.x + 14}" y="${s.y + 38}" width="32" height="28" rx="8" fill="${s.tint}" />
      <circle cx="${s.x + 30}" cy="${s.y + 52}" r="10" fill="${s.roof}" />
      <text x="${s.x + 30}" y="${s.y + 57}" text-anchor="middle" font-size="12" font-weight="800" fill="#FFFFFF">${i + 1}</text>
      <rect x="${s.x + 54}" y="${s.y + 38}" width="128" height="40" rx="10" fill="#F8FAFC" />
      <text x="${s.x + 118}" y="${s.y + 63}" text-anchor="middle" font-size="15" font-weight="800" fill="#101828">${esc(shortName)}</text>
      ${isOk ? `<circle cx="${s.x + s.w - 18}" cy="${s.y + 19}" r="11" fill="#16A34A"/><path d="M${s.x + s.w - 23} ${s.y + 19} l3.5 3.5 l6.5 -7" fill="none" stroke="#FFFFFF" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>` : ''}
    </g>`;
  }).join('');

  return `<div class="gm2-map-wrap">
    <svg class="gm2-map-svg" viewBox="0 0 560 288" role="img" aria-label="동네 2D 지도">
      <rect x="0" y="0" width="560" height="288" fill="#EEF3FA" />
      <!-- 잔디·보도 블록 -->
      <rect x="14" y="10" width="218" height="110" rx="18" fill="#E4ECF7" />
      <rect x="328" y="10" width="218" height="110" rx="18" fill="#E4ECF7" />
      <rect x="14" y="166" width="218" height="110" rx="18" fill="#E4ECF7" />
      <rect x="328" y="166" width="218" height="110" rx="18" fill="#E4ECF7" />
      <!-- 가로·세로 도로 -->
      <rect x="0" y="124" width="560" height="40" fill="#D5DFEC" />
      <rect x="252" y="0" width="56" height="288" fill="#D5DFEC" />
      <line x1="14" y1="144" x2="240" y2="144" stroke="#FFFFFF" stroke-width="3" stroke-dasharray="10 8" />
      <line x1="320" y1="144" x2="546" y2="144" stroke="#FFFFFF" stroke-width="3" stroke-dasharray="10 8" />
      <line x1="280" y1="12" x2="280" y2="112" stroke="#FFFFFF" stroke-width="3" stroke-dasharray="10 8" />
      <line x1="280" y1="176" x2="280" y2="236" stroke="#FFFFFF" stroke-width="3" stroke-dasharray="10 8" />
      <!-- 횡단보도 -->
      <rect x="260" y="168" width="40" height="5" rx="2" fill="#FFFFFF" />
      <rect x="260" y="177" width="40" height="5" rx="2" fill="#FFFFFF" />
      <!-- 가로수 -->
      <circle cx="242" cy="112" r="9" fill="#86EFAC" />
      <circle cx="318" cy="112" r="9" fill="#86EFAC" />
      <circle cx="242" cy="176" r="8" fill="#86EFAC" />
      <circle cx="318" cy="176" r="8" fill="#86EFAC" />
      ${landmark ? `<rect x="234" y="131" width="92" height="26" rx="13" fill="#FFFFFF" stroke="#CBD5E1" stroke-width="1.5" /><text x="280" y="149" text-anchor="middle" font-size="12" font-weight="800" fill="#334155">${esc(landmark)}</text>` : ''}
      <!-- 선택 경로 선 -->
      ${activeSlot ? `<path d="${activeSlot.path}" fill="none" stroke="${solved ? '#16A34A' : '#155DFC'}" stroke-width="7" stroke-linecap="round" stroke-linejoin="round" stroke-dasharray="${solved ? '0' : '9 7'}" />` : ''}
      ${buildings}
      <!-- 출발 표지 -->
      <g aria-label="출발 지점">
        <rect x="242" y="246" width="76" height="30" rx="15" fill="#155DFC" />
        <text x="280" y="266" text-anchor="middle" font-size="14" font-weight="800" fill="#FFFFFF">출발</text>
      </g>
    </svg>
  </div>`;
}

export function render() {
  ensureGm2Css();
  return `<div class="page gm2-page" id="gm2-route-root"></div>`;
}

export function mount(root, ctx) {
  let phase = 'start'; // start | play | result
  let sessionOffset = 0;
  let items = pickSessionItems(WAYFINDING_ITEMS, SESSION_LEN, sessionOffset);
  let idx = 0;
  let score = 0;
  let viewMode = 'caption'; // caption | lips
  let pickedIdx = -1;
  let solved = false;
  let missedWords = [];
  let stopAudio = () => {};
  let nextTimer = 0;

  const currentSpeech = (item) => `${item.steps[0]} ${item.steps[1]}`;

  const clearTimers = () => {
    stopAudio();
    clearTimeout(nextTimer);
    nextTimer = 0;
  };

  const playCurrent = () => {
    const item = items[idx];
    if (!item) return;
    stopAudio();
    const lipBox = root.querySelector('#gm2-route-lip');
    stopAudio = speakKo(currentSpeech(item), {
      rate: item.speed || 0.92,
      onFrame: (f) => updateLipGuide(lipBox, f),
      onSyllable: (s) => updateLipGuide(lipBox, null, s),
    });
  };

  const drawStart = () => {
    phase = 'start';
    ctx.setFocusProgress(0, SESSION_LEN);
    const best = getBest('route', 0);
    const previewOpts = ['약국', '빵집', '우체국', '도서관'];
    root.querySelector('#gm2-route-root').innerHTML = `
      <div class="gm2-grid">
        <section class="gm2-start-hero v4-wash" data-type="listen" data-stagger aria-label="길 찾기 미션 미리보기">
          <span class="gm2-tag" data-type="listen">2D 동네 지도 · ${WAYFINDING_ITEMS.length}미션</span>
          <h1 class="gm2-h1">길 찾기 미션</h1>
          <div class="gm2-start-art">${renderNeighborhoodMap(previewOpts, { pickedIdx: 0, correctIdx: 0, solved: true })}</div>
        </section>

        <section class="gm2-start-panel" data-stagger aria-label="길 찾기 시작 설정">
          <h2 class="gm2-h2">안내 말을 듣고 목적지를 찾아요</h2>
          <p class="gm2-lead">한 판에 5곳을 찾아가요. 지도에서 건물을 바로 누르거나 아래 단추로 고를 수 있어요.</p>
          <div class="gm2-start-meta">
            <div class="gm2-stat-box">
              <span class="gm2-stat-box__label">내 최고 기록</span>
              <span class="gm2-stat-box__val num">${best} / ${SESSION_LEN}곳</span>
            </div>
            <div class="gm2-stat-box">
              <span class="gm2-stat-box__label">준비된 미션</span>
              <span class="gm2-stat-box__val num">${WAYFINDING_ITEMS.length}개</span>
            </div>
          </div>
          <div class="gm2-mode-tabs" role="group" aria-label="안내 보기 방식">
            <button type="button" class="gm2-mode-tab" data-start-mode="caption" aria-pressed="${viewMode === 'caption'}" data-ripple>소리 + 자막</button>
            <button type="button" class="gm2-mode-tab" data-start-mode="lips" aria-pressed="${viewMode === 'lips'}" data-ripple>입모양 보기</button>
          </div>
          <button type="button" class="btn btn-primary" id="gm2-route-start" data-ripple>
            ${icon('play', { size: 'sm', fill: true })}
            <span>미션 시작</span>
          </button>
        </section>
      </div>
    `;
    root.querySelectorAll('[data-start-mode]').forEach((b) => {
      b.addEventListener('click', () => {
        viewMode = b.dataset.startMode;
        haptic('select');
        drawStart();
      });
    });
    root.querySelector('#gm2-route-start')?.addEventListener('click', () => {
      haptic('select');
      idx = 0;
      score = 0;
      missedWords = [];
      items = pickSessionItems(WAYFINDING_ITEMS, SESSION_LEN, sessionOffset);
      drawPlay();
    });
    staggerIn(root);
  };

  const drawPlay = () => {
    phase = 'play';
    clearTimers();
    const item = items[idx];
    const opts = buildMapOptions(item, idx + sessionOffset);
    const correctIdx = opts.indexOf(item.destination);
    pickedIdx = -1;
    solved = false;
    ctx.setFocusProgress(idx + 1, SESSION_LEN);

    const cueBlock = viewMode === 'lips'
      ? renderLipGuideHtml(currentSpeech(item), { id: 'gm2-route-lip', active: true })
      : `<div class="gm2-caption" id="gm2-route-cap">“${esc(item.steps[0])}”<br>“${esc(item.steps[1])}”</div>`;

    root.querySelector('#gm2-route-root').innerHTML = `
      <div class="gm2-grid">
        <section class="gm2-stage-card v4-wash" data-type="listen" aria-label="동네 지도와 길 안내">
          <div class="gm2-stage-top">
            <span class="gm2-tag" data-type="listen">${esc(item.title)}</span>
            <span class="gm2-best-pill num">도착 ${score} / ${SESSION_LEN}</span>
          </div>
          <div id="gm2-route-map">${renderNeighborhoodMap(opts, { landmark: '사거리' })}</div>
          ${cueBlock}
          <div class="gm2-ctrl-bar">
            <button type="button" class="gm2-ctrl-btn" id="gm2-route-replay" data-ripple>
              ${icon('speaker', { size: 'sm', fill: true })}
              <span>안내 듣기</span>
            </button>
            <button type="button" class="gm2-ctrl-btn" id="gm2-route-mode" aria-pressed="${viewMode === 'lips'}" data-ripple>
              ${icon(viewMode === 'lips' ? 'lips' : 'chat-text', { size: 'sm' })}
              <span>${viewMode === 'lips' ? '자막으로 보기' : '입모양 보기'}</span>
            </button>
          </div>
        </section>

        <section class="gm2-card" aria-label="목적지 고르기">
          <h2 class="gm2-h2">어느 건물로 가면 될까요?</h2>
          <div class="gm2-tiles" id="gm2-route-tiles" role="group" aria-label="목적지 보기">
            ${opts.map((o, i) => `
              <button type="button" class="gm2-tile" data-opt="${esc(o)}" data-idx="${i}" data-ripple>
                <span class="gm2-tile__num num">${i + 1}</span>
                <span class="gm2-tile__txt">${esc(o)}</span>
              </button>
            `).join('')}
          </div>
          <div class="gm2-feedback" id="gm2-route-fb" role="status" aria-live="polite" hidden></div>
        </section>
      </div>
    `;

    const handlePick = (chosenName, chosenIdx) => {
      if (solved) return;
      pickedIdx = chosenIdx;
      const tileEl = root.querySelector(`[data-opt][data-idx="${chosenIdx}"]`);
      const fb = root.querySelector('#gm2-route-fb');
      const ok = chosenName === item.destination;

      if (ok) {
        solved = true;
        score += 1;
        root.querySelector('#gm2-route-map').innerHTML = renderNeighborhoodMap(opts, { pickedIdx: chosenIdx, correctIdx, solved: true });
        celebrateHit(tileEl);
        if (fb) {
          fb.hidden = false;
          fb.className = 'gm2-feedback is-ok';
          fb.innerHTML = `<span>${esc(item.destination)}에 잘 도착했어요!</span>`;
        }
        nextTimer = window.setTimeout(() => {
          if (idx + 1 < SESSION_LEN) {
            idx += 1;
            drawPlay();
          } else {
            drawResult();
          }
        }, 900);
      } else {
        if (!missedWords.includes(item.destination)) missedWords.push(item.destination);
        root.querySelector('#gm2-route-map').innerHTML = renderNeighborhoodMap(opts, { pickedIdx: chosenIdx, correctIdx, solved: false });
        bindMapClicks();
        gentleRetry(tileEl);
        if (fb) {
          fb.hidden = false;
          fb.className = 'gm2-feedback is-retry';
          fb.innerHTML = `<span>안내를 한 번 더 들어 볼까요?</span><button type="button" class="btn btn-head-link" id="gm2-fb-again">다시 듣기</button>`;
          fb.querySelector('#gm2-fb-again')?.addEventListener('click', playCurrent);
        }
      }
    };

    const bindMapClicks = () => {
      root.querySelectorAll('[data-map-opt]').forEach((g) => {
        g.addEventListener('click', () => handlePick(g.dataset.mapOpt, Number(g.dataset.mapIdx)));
        g.addEventListener('keydown', (e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            handlePick(g.dataset.mapOpt, Number(g.dataset.mapIdx));
          }
        });
      });
    };

    bindMapClicks();
    root.querySelectorAll('#gm2-route-tiles [data-opt]').forEach((btn) => {
      btn.addEventListener('click', () => handlePick(btn.dataset.opt, Number(btn.dataset.idx)));
    });
    root.querySelector('#gm2-route-replay')?.addEventListener('click', () => {
      haptic('select');
      playCurrent();
    });
    root.querySelector('#gm2-route-mode')?.addEventListener('click', () => {
      viewMode = viewMode === 'lips' ? 'caption' : 'lips';
      haptic('select');
      drawPlay();
    });

    playCurrent();
  };

  const drawResult = () => {
    phase = 'result';
    clearTimers();
    ctx.setFocusProgress(SESSION_LEN, SESSION_LEN);
    const { best, isNew } = saveBest('route', score);
    const unlocked = unlockNextDokaItem();
    const hardWords = missedWords.length
      ? missedWords.slice(0, 3)
      : items.slice(0, 3).map((x) => x.destination);

    root.querySelector('#gm2-route-root').innerHTML = renderResultScreen({
      title: '길 찾기 미션',
      score,
      unit: ` / ${SESSION_LEN}곳`,
      best,
      isNewBest: isNew,
      type: 'listen',
      hardWords,
      unlockedItem: unlocked,
    });

    bindResultScreen(root, {
      score,
      note: '길 찾기 미션',
      onReplay() {
        sessionOffset = (sessionOffset + SESSION_LEN) % WAYFINDING_ITEMS.length;
        idx = 0;
        score = 0;
        missedWords = [];
        items = pickSessionItems(WAYFINDING_ITEMS, SESSION_LEN, sessionOffset);
        drawPlay();
      },
    });
    staggerIn(root);
  };

  drawStart();
  return () => clearTimers();
}
