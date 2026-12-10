// G5 · 길 찾기 미션 — 경유지 랜드마크 포함 2D 동네 지도 + 2단계 안내 + 자막·입모양 보기 · 40미션 (games.json)
import { icon, esc } from '../components.js';
import { haptic, staggerIn } from '../motion.js';
import { WAYFINDING_ITEMS } from './play-gm2-data.js';
import {
  ensureGm2Css, clearStaleToasts, getBest, saveBest, speakKo, stopSpeak,
  renderLipGuideHtml, updateLipGuide, celebrateHit, gentleRetry,
  renderResultScreen, bindResultScreen, unlockNextDokaItem, pickSessionItems,
} from './play-gm2-common.js';

const SESSION_LEN = 5;

const SLOTS = [
  { x: 22, y: 18, w: 196, h: 98, roof: '#155DFC', tint: '#DBEAFE', path: 'M280 282 L280 156 L120 156 L120 116', lmX: 162, lmY: 138 },
  { x: 342, y: 18, w: 196, h: 98, roof: '#0F766E', tint: '#CCFBF1', path: 'M280 282 L280 156 L440 156 L440 116', lmX: 356, lmY: 138 },
  { x: 22, y: 192, w: 196, h: 98, roof: '#C93B0B', tint: '#FFEDD5', path: 'M280 282 L280 240 L218 240', lmX: 162, lmY: 138 },
  { x: 342, y: 192, w: 196, h: 98, roof: '#3B7A0B', tint: '#DCFCE7', path: 'M280 282 L280 240 L342 240', lmX: 356, lmY: 138 },
];

const LANDMARK_PATTERNS = [
  '빵집', '파란 간판', '개찰구', '분수대', '우체통', '편의점', '횡단보도',
  '공원 정문', '버스 정류장', '카페', '은행', '약국', '안내소', '계단', '에스컬레이터',
  '꽃집', '서점', '문구점', '화단', '놀이터', '정문', '신호등', '사거리',
];

function extractLandmark(item) {
  const txt = (item.steps || []).join(' ');
  for (const lm of LANDMARK_PATTERNS) {
    if (txt.includes(lm) && lm !== item.destination) return lm;
  }
  return '사거리 표지';
}

function buildMapOptions(item, seed) {
  const cue = (item.steps || []).join(' ');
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
  return { opts: out, targetSlot };
}

function renderNeighborhoodMap(options, { pickedIdx = -1, correctIdx = -1, solved = false, landmark = '빵집', landmarkSlot = 1 } = {}) {
  const activeSlot = pickedIdx >= 0 ? SLOTS[pickedIdx] : null;
  const lm = SLOTS[landmarkSlot % 4];
  const buildings = options.map((name, i) => {
    const s = SLOTS[i];
    const isOk = solved && i === correctIdx;
    const isRetry = !solved && i === pickedIdx;
    const shortName = name.length > 9 ? `${name.slice(0, 8)}…` : name;
    return `<g class="gm2-map-bldg${isOk ? ' is-ok' : ''}${isRetry ? ' is-retry' : ''}" data-map-opt="${esc(name)}" data-map-idx="${i}" role="button" tabindex="0" aria-label="${esc(name)} 선택">
      <rect class="gm2-bldg-card" x="${s.x}" y="${s.y}" width="${s.w}" height="${s.h}" rx="18" fill="#FFFFFF" stroke="${isOk ? '#16A34A' : '#CBD5E1'}" stroke-width="${isOk ? 4 : 2}" />
      <!-- 지붕 어닝 + 창문 -->
      <path d="M${s.x + 8} ${s.y + 24} Q${s.x + 8} ${s.y + 8} ${s.x + 24} ${s.y + 8} H${s.x + s.w - 24} Q${s.x + s.w - 8} ${s.y + 8} ${s.x + s.w - 8} ${s.y + 24} V${s.y + 32} H${s.x + 8} Z" fill="${s.roof}" />
      <rect x="${s.x + 14}" y="${s.y + 42}" width="32" height="42" rx="8" fill="${s.tint}" />
      <circle cx="${s.x + 30}" cy="${s.y + 63}" r="11" fill="${s.roof}" />
      <text x="${s.x + 30}" y="${s.y + 68}" text-anchor="middle" font-size="13" font-weight="800" fill="#FFFFFF">${i + 1}</text>
      <rect x="${s.x + 54}" y="${s.y + 42}" width="128" height="42" rx="10" fill="#F8FAFC" />
      <text x="${s.x + 118}" y="${s.y + 68}" text-anchor="middle" font-size="16" font-weight="800" fill="#101828">${esc(shortName)}</text>
      ${isOk ? `<circle cx="${s.x + s.w - 18}" cy="${s.y + 20}" r="11" fill="#16A34A"/><path d="M${s.x + s.w - 23} ${s.y + 20} l3.5 3.5 l6.5 -7" fill="none" stroke="#FFFFFF" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>` : ''}
    </g>`;
  }).join('');

  return `<div class="gm2-map-wrap">
    <svg class="gm2-map-svg" viewBox="0 0 560 320" role="img" aria-label="동네 2D 지도">
      <rect x="0" y="0" width="560" height="320" fill="#EDF3FA" />
      <!-- 동네 블록 · 공원 잔디 -->
      <rect x="12" y="10" width="218" height="118" rx="20" fill="#E1ECF7" />
      <rect x="330" y="10" width="218" height="118" rx="20" fill="#E1ECF7" />
      <rect x="12" y="182" width="218" height="122" rx="20" fill="#E1ECF7" />
      <rect x="330" y="182" width="218" height="122" rx="20" fill="#E1ECF7" />
      <!-- 가로·세로 도로 -->
      <rect x="0" y="136" width="560" height="40" fill="#CFDCEB" />
      <rect x="252" y="0" width="56" height="320" fill="#CFDCEB" />
      <line x1="14" y1="156" x2="238" y2="156" stroke="#FFFFFF" stroke-width="3" stroke-dasharray="10 8" />
      <line x1="322" y1="156" x2="546" y2="156" stroke="#FFFFFF" stroke-width="3" stroke-dasharray="10 8" />
      <line x1="280" y1="12" x2="280" y2="124" stroke="#FFFFFF" stroke-width="3" stroke-dasharray="10 8" />
      <line x1="280" y1="196" x2="280" y2="264" stroke="#FFFFFF" stroke-width="3" stroke-dasharray="10 8" />
      <!-- 횡단보도 -->
      <rect x="260" y="180" width="40" height="5" rx="2" fill="#FFFFFF" />
      <rect x="260" y="189" width="40" height="5" rx="2" fill="#FFFFFF" />
      <!-- 동네 가로수 -->
      <circle cx="242" cy="126" r="10" fill="#4ADE80" fill-opacity="0.7" />
      <circle cx="318" cy="126" r="10" fill="#4ADE80" fill-opacity="0.7" />
      <circle cx="242" cy="186" r="9" fill="#4ADE80" fill-opacity="0.7" />
      <circle cx="318" cy="186" r="9" fill="#4ADE80" fill-opacity="0.7" />
      <!-- 안내문 경유지 랜드마크 표지 (예: 빵집) -->
      <g aria-label="경유지 ${esc(landmark)}">
        <rect x="${lm.lmX}" y="${lm.lmY}" width="84" height="34" rx="12" fill="#FEF3C7" stroke="#F59E0B" stroke-width="2" />
        <text x="${lm.lmX + 42}" y="${lm.lmY + 22}" text-anchor="middle" font-size="13" font-weight="800" fill="#92400E">${esc(landmark)}</text>
      </g>
      <!-- 사거리 표지 -->
      <circle cx="280" cy="156" r="12" fill="#FFFFFF" stroke="#94A3B8" stroke-width="2" />
      <path d="M280 149 v14 M273 156 h14" stroke="#64748B" stroke-width="2.2" stroke-linecap="round" />
      <!-- 이동 경로 선 -->
      ${activeSlot ? `<path d="${activeSlot.path}" fill="none" stroke="${solved ? '#16A34A' : '#155DFC'}" stroke-width="7" stroke-linecap="round" stroke-linejoin="round" stroke-dasharray="${solved ? '0' : '9 7'}" />` : ''}
      ${buildings}
      <!-- 출발 핀 -->
      <g aria-label="출발 지점">
        <rect x="240" y="274" width="80" height="32" rx="16" fill="#155DFC" />
        <text x="280" y="295" text-anchor="middle" font-size="14" font-weight="800" fill="#FFFFFF">출발</text>
      </g>
    </svg>
  </div>`;
}

export function render() {
  ensureGm2Css();
  return `<div class="page gm2-page" id="gm2-route-root"></div>`;
}

export function mount(root, ctx) {
  clearStaleToasts();
  let sessionOffset = 0;
  let items = pickSessionItems(WAYFINDING_ITEMS, SESSION_LEN, sessionOffset);
  let idx = 0;
  let score = 0;
  let viewMode = 'caption'; // caption | lips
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
    clearTimers();
    ctx.setFocusProgress(0, SESSION_LEN);
    const best = getBest('route', 0);
    const previewOpts = ['우체국', '약국', '편의점', '도서관'];
    root.querySelector('#gm2-route-root').innerHTML = `
      <div class="gm2-grid">
        <section class="gm2-start-hero v4-wash" data-type="listen" data-stagger aria-label="길 찾기 미션 미리보기">
          <span class="gm2-tag" data-type="listen">2D 동네 지도 · ${WAYFINDING_ITEMS.length}미션</span>
          <h1 class="gm2-h1">길 찾기 미션</h1>
          <div class="gm2-start-art">${renderNeighborhoodMap(previewOpts, { pickedIdx: 1, correctIdx: 1, solved: true, landmark: '빵집', landmarkSlot: 1 })}</div>
        </section>

        <section class="gm2-start-panel" data-stagger aria-label="길 찾기 시작 설정">
          <h2 class="gm2-h2">안내 말을 듣고 지도의 건물을 찾아가요</h2>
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
    clearTimers();
    const item = items[idx];
    const { opts, targetSlot } = buildMapOptions(item, idx + sessionOffset);
    const landmark = extractLandmark(item);
    solved = false;
    ctx.setFocusProgress(idx + 1, SESSION_LEN);

    const cueBlock = viewMode === 'lips'
      ? renderLipGuideHtml(currentSpeech(item), { id: 'gm2-route-lip', active: true })
      : `<div class="gm2-stepper" aria-label="2단계 길 안내">
          <div class="gm2-step-item"><span class="gm2-step-num num">1</span><span>${esc(item.steps[0])}</span></div>
          <div class="gm2-step-item"><span class="gm2-step-num num">2</span><span>${esc(item.steps[1])}</span></div>
        </div>`;

    root.querySelector('#gm2-route-root').innerHTML = `
      <div class="gm2-grid">
        <section class="gm2-stage-card v4-wash" data-type="listen" aria-label="동네 지도 무대">
          <div class="gm2-stage-top">
            <span class="gm2-tag" data-type="listen">${esc(item.title)}</span>
            <span class="gm2-best-pill num">도착 ${score} / ${SESSION_LEN}</span>
          </div>
          <div id="gm2-route-map">${renderNeighborhoodMap(opts, { landmark, landmarkSlot: targetSlot })}</div>
          <div class="gm2-ctrl-bar">
            <button type="button" class="gm2-ctrl-btn" id="gm2-route-replay" data-ripple>
              ${icon('speaker', { size: 'sm', fill: true })}
              <span>안내 듣기</span>
            </button>
            <button type="button" class="gm2-ctrl-btn" id="gm2-route-mode" aria-pressed="${viewMode === 'lips'}" data-ripple>
              ${icon(viewMode === 'lips' ? 'chat-text' : 'lips', { size: 'sm' })}
              <span>${viewMode === 'lips' ? '단계 자막 보기' : '입모양 보기'}</span>
            </button>
          </div>
        </section>

        <section class="gm2-card" aria-label="길 안내와 목적지 고르기">
          <h2 class="gm2-h2">어느 건물로 가면 될까요?</h2>
          ${cueBlock}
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
      const tileEl = root.querySelector(`[data-opt][data-idx="${chosenIdx}"]`);
      const fb = root.querySelector('#gm2-route-fb');
      const ok = chosenName === item.destination;

      if (ok) {
        solved = true;
        score += 1;
        root.querySelector('#gm2-route-map').innerHTML = renderNeighborhoodMap(opts, {
          pickedIdx: chosenIdx, correctIdx: targetSlot, solved: true, landmark, landmarkSlot: targetSlot,
        });
        celebrateHit(tileEl);
        if (fb) {
          fb.hidden = false;
          fb.className = 'gm2-feedback is-ok';
          fb.textContent = `${item.destination}에 잘 도착했어요!`;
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
        root.querySelector('#gm2-route-map').innerHTML = renderNeighborhoodMap(opts, {
          pickedIdx: chosenIdx, correctIdx: targetSlot, solved: false, landmark, landmarkSlot: targetSlot,
        });
        bindMapClicks();
        gentleRetry(tileEl);
        if (fb) {
          fb.hidden = false;
          fb.className = 'gm2-feedback is-retry';
          fb.innerHTML = `<span>‘${esc(landmark)}’ 쪽 안내를 한 번 더 들어 볼까요?</span><button type="button" class="btn btn-head-link" id="gm2-fb-again">다시 듣기</button>`;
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
