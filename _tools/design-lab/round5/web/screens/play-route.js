// G5 · 길 찾기 미션 — 연습(5미션 · 소리+자막 / 3D 입모양 무음) / 랭킹전(소리 끔·글+입모양·주간 미션 8개·맞힌 수+빠른 시간) · 40미션 (games.json)
import { button, doka, icon, esc } from '../components.js';
import { haptic, staggerIn } from '../motion.js';
import { RANK_SEASON } from '../data.js';
import { WAYFINDING_ITEMS } from './play-gm2-data.js';
import { mountHead3D } from './practice-3d.js';
import {
  ensureGm1CSS, getSavedCardSet, bindSaveCardButtons, renderRankNeighborsBlock,
} from './play-gm1-shared.js';
import { RANK_GAMES, getGameRankRecord, saveGameRankResult } from './play-rank-data.js';
import {
  ensureGm2Css, clearStaleToasts, getBest, saveBest, speakKo, stopSpeak,
  renderLipGuideHtml, updateLipGuide, celebrateHit, gentleRetry,
  renderResultScreen, bindResultScreen, pickSessionItems,
} from './play-gm2-common.js';

const PRACTICE_LEN = 5;
const RANK_LEN = 8;
const WEEKLY_ROUTE_SET = Array.from({ length: RANK_LEN }, (_, i) => WAYFINDING_ITEMS[(i * 5 + 1) % WAYFINDING_ITEMS.length]);

const SLOTS = [
  { x: 22, y: 18, w: 196, h: 98, roof: '#475569', tint: '#E2E8F0', path: 'M280 282 L280 156 L120 156 L120 116', lmX: 78, lmY: 120 },
  { x: 342, y: 18, w: 196, h: 98, roof: '#0F766E', tint: '#CCFBF1', path: 'M280 282 L280 156 L440 156 L440 116', lmX: 398, lmY: 120 },
  { x: 22, y: 192, w: 196, h: 98, roof: '#C93B0B', tint: '#FFEDD5', path: 'M280 282 L280 240 L218 240', lmX: 78, lmY: 158 },
  { x: 342, y: 192, w: 196, h: 98, roof: '#3B7A0B', tint: '#DCFCE7', path: 'M280 282 L280 240 L342 240', lmX: 398, lmY: 158 },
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
      <rect x="12" y="10" width="218" height="118" rx="20" fill="#E1ECF7" />
      <rect x="330" y="10" width="218" height="118" rx="20" fill="#E1ECF7" />
      <rect x="12" y="182" width="218" height="122" rx="20" fill="#E1ECF7" />
      <rect x="330" y="182" width="218" height="122" rx="20" fill="#E1ECF7" />
      <rect x="0" y="136" width="560" height="40" fill="#CFDCEB" />
      <rect x="252" y="0" width="56" height="320" fill="#CFDCEB" />
      <line x1="14" y1="156" x2="238" y2="156" stroke="#FFFFFF" stroke-width="3" stroke-dasharray="10 8" />
      <line x1="322" y1="156" x2="546" y2="156" stroke="#FFFFFF" stroke-width="3" stroke-dasharray="10 8" />
      <line x1="280" y1="12" x2="280" y2="124" stroke="#FFFFFF" stroke-width="3" stroke-dasharray="10 8" />
      <line x1="280" y1="196" x2="280" y2="264" stroke="#FFFFFF" stroke-width="3" stroke-dasharray="10 8" />
      <rect x="260" y="180" width="40" height="5" rx="2" fill="#FFFFFF" />
      <rect x="260" y="189" width="40" height="5" rx="2" fill="#FFFFFF" />
      <circle cx="242" cy="126" r="10" fill="#4ADE80" fill-opacity="0.7" />
      <circle cx="318" cy="126" r="10" fill="#4ADE80" fill-opacity="0.7" />
      <circle cx="242" cy="186" r="9" fill="#4ADE80" fill-opacity="0.7" />
      <circle cx="318" cy="186" r="9" fill="#4ADE80" fill-opacity="0.7" />
      <g aria-label="경유지 ${esc(landmark)}">
        <rect x="${lm.lmX}" y="${lm.lmY}" width="84" height="34" rx="12" fill="${/파란/.test(landmark) ? '#DBEAFE' : '#FEF3C7'}" stroke="${/파란/.test(landmark) ? '#155DFC' : '#F59E0B'}" stroke-width="2" />
        <text x="${lm.lmX + 42}" y="${lm.lmY + 22}" text-anchor="middle" font-size="13" font-weight="800" fill="${/파란/.test(landmark) ? '#1E40AF' : '#92400E'}">${esc(landmark)}</text>
      </g>
      <circle cx="280" cy="156" r="12" fill="#FFFFFF" stroke="#94A3B8" stroke-width="2" />
      <path d="M280 149 v14 M273 156 h14" stroke="#64748B" stroke-width="2.2" stroke-linecap="round" />
      ${activeSlot ? `<path d="${activeSlot.path}" fill="none" stroke="${solved ? '#16A34A' : '#155DFC'}" stroke-width="7" stroke-linecap="round" stroke-linejoin="round" stroke-dasharray="${solved ? '0' : '9 7'}" />` : ''}
      ${buildings}
      <g aria-label="출발 지점">
        <rect x="240" y="274" width="80" height="32" rx="16" fill="#155DFC" />
        <text x="280" y="295" text-anchor="middle" font-size="14" font-weight="800" fill="#FFFFFF">출발</text>
      </g>
    </svg>
  </div>`;
}

export function render() {
  ensureGm1CSS();
  ensureGm2Css();
  return `<div class="page gm2-page" id="gm2-route-root"></div>`;
}

export function mount(root, ctx) {
  clearStaleToasts();
  let mode = ctx?.query?.get('mode') === 'rank' ? 'rank' : 'practice';
  let sessionOffset = 0;
  let items = pickSessionItems(WAYFINDING_ITEMS, PRACTICE_LEN, sessionOffset);
  let idx = 0;
  let score = 0;
  let startedAt = 0;
  let elapsedSec = 0;
  let viewMode = 'caption'; // caption(소리+자막) | lips(3D 입모양·소리 끔)
  let solved = false;
  let missedWords = [];
  let stopAudio = () => {};
  let headCtl = null;
  let isFallback3D = ctx?.query?.get('no3d') === '1';
  let tickTimer = 0;
  let nextTimer = 0;
  let disposed = false;

  const sessionLen = () => (mode === 'rank' ? RANK_LEN : PRACTICE_LEN);
  const isSilentLips = () => mode === 'rank' || viewMode === 'lips';
  const currentSpeech = (item) => `${item.steps[0]} ${item.steps[1]}`;

  const disposeHead = () => {
    if (headCtl) {
      try { headCtl.dispose(); } catch { /* ignore */ }
      headCtl = null;
    }
  };

  const clearTimers = () => {
    stopAudio();
    stopSpeak();
    disposeHead();
    clearInterval(tickTimer);
    tickTimer = 0;
    clearTimeout(nextTimer);
    nextTimer = 0;
  };

  const playCurrent = () => {
    const item = items[idx];
    if (!item) return;
    stopAudio();
    const speech = currentSpeech(item);
    const lipBox = root.querySelector('#gm2-route-lip');
    if (isSilentLips()) {
      // 입모양 보기 / 랭킹전: 소리 완전 끔 + 3D 얼굴(또는 2D 입모양)만 실제 재생
      if (headCtl) {
        headCtl.setText(speech);
        headCtl.play(item.speed || 0.92);
      }
      stopAudio = speakKo(speech, {
        rate: item.speed || 0.92,
        silentAudio: true,
        onFrame: (f) => updateLipGuide(lipBox, f),
        onSyllable: (s) => updateLipGuide(lipBox, null, s),
      });
    } else {
      stopAudio = speakKo(speech, {
        rate: item.speed || 0.92,
        silentAudio: false,
        onFrame: (f) => updateLipGuide(lipBox, f),
        onSyllable: (s) => updateLipGuide(lipBox, null, s),
      });
    }
  };

  const mount3DLipIfNeeded = (speech) => {
    disposeHead();
    if (!isSilentLips() || isFallback3D) return;
    const canvas = root.querySelector('#gm2-route-3d');
    const loading = root.querySelector('#gm2-route-3d-loading');
    if (!canvas) return;
    headCtl = mountHead3D(canvas, {
      text: speech,
      camera: 'mouth',
      onState(st) {
        if (disposed) return;
        if (st === 'ready') {
          if (loading) loading.hidden = true;
          headCtl?.play(0.92);
        } else if (st === 'fail') {
          isFallback3D = true;
          if (loading) loading.hidden = true;
          if (canvas.parentElement) canvas.parentElement.hidden = true;
        }
      },
    });
  };

  const drawStart = () => {
    clearTimers();
    const len = sessionLen();
    ctx.setFocusProgress(0, len);
    ctx.setFocusExtra('');
    const best = getBest('route', 0);
    const isRank = mode === 'rank';
    const rankCfg = RANK_GAMES.route;
    const rankRec = getGameRankRecord('route');
    const rankBestTxt = rankRec.hasPlayed && rankRec.bestScore !== null
      ? rankCfg.formatScore(rankRec.bestScore, rankRec.bestTime)
      : '참여 전';
    const previewOpts = ['우체국', '약국', '편의점', '도서관'];

    root.querySelector('#gm2-route-root').innerHTML = `
      <div class="gm2-grid">
        <section class="gm2-start-hero v4-wash" data-type="listen" data-stagger aria-label="길 찾기 미션 미리보기">
          <span class="gm2-tag" data-type="listen">${isRank ? rankCfg.ruleLine : `2D 동네 지도 · ${WAYFINDING_ITEMS.length}미션`}</span>
          <h1 class="gm2-h1">길 찾기 미션</h1>
          <div class="gm2-start-art">${renderNeighborhoodMap(previewOpts, { pickedIdx: 1, correctIdx: 1, solved: true, landmark: '빵집', landmarkSlot: 1 })}</div>
        </section>

        <section class="gm2-start-panel" data-stagger aria-label="길 찾기 모드와 시작">
          <h2 class="gm2-h2">모드 고르기</h2>
          <div class="gm3-mode-pair" role="group" aria-label="연습 또는 랭킹전">
            <button type="button" class="gm3-mode-tile" data-rt-mode="practice" aria-pressed="${!isRank}" data-ripple>
              <div class="gm3-mode-tile__top">
                <span class="gm3-mode-tile__title">연습</span>
                ${icon('car', { size: 'xs' })}
              </div>
              <span class="gm3-mode-tile__rule">40미션 중 5곳 · 소리+자막 / 3D 입모양</span>
            </button>
            <button type="button" class="gm3-mode-tile" data-rt-mode="rank" aria-pressed="${isRank}" data-ripple>
              <div class="gm3-mode-tile__top">
                <span class="gm3-mode-tile__title">랭킹전</span>
                ${icon('chart', { size: 'xs' })}
              </div>
              <span class="gm3-mode-tile__rule">${esc(rankCfg.ruleLine)}</span>
            </button>
          </div>

          ${!isRank ? `
            <div class="gm2-mode-tabs" role="group" aria-label="안내 보기 방식">
              <button type="button" class="gm2-mode-tab" data-start-mode="caption" aria-pressed="${viewMode === 'caption'}" data-ripple>소리 + 자막</button>
              <button type="button" class="gm2-mode-tab" data-start-mode="lips" aria-pressed="${viewMode === 'lips'}" data-ripple>입모양 보기 (소리 끔)</button>
            </div>
          ` : `
            <div class="gm3-rank-rule-bar">
              ${icon('speaker-off', { size: 'xs' })}
              <span>동점 시 더 빠른 완료 시간이 상위</span>
            </div>
          `}

          <div class="gm2-start-meta">
            <div class="gm2-stat-box">
              <span class="gm2-stat-box__label">${isRank ? '이번 주 랭킹 최고' : '내 최고 기록'}</span>
              <span class="gm2-stat-box__val num" style="font-size:19px">${isRank ? esc(rankBestTxt) : `${best} / ${PRACTICE_LEN}곳`}</span>
            </div>
            <div class="gm2-stat-box">
              <span class="gm2-stat-box__label">${isRank ? '주간 고정 미션' : '준비된 미션'}</span>
              <span class="gm2-stat-box__val num" style="font-size:19px">${isRank ? `${RANK_LEN}미션` : `${WAYFINDING_ITEMS.length}개`}</span>
            </div>
          </div>

          <button type="button" class="btn btn-primary" id="gm2-route-start" data-ripple>
            ${icon('play', { size: 'sm', fill: true })}
            <span>${isRank ? '랭킹전 8미션 시작' : '미션 시작'}</span>
          </button>
          ${isRank ? `<a class="btn btn-secondary" href="#/rank/board?game=route" data-ripple><span>리더보드 보기</span></a>` : ''}
        </section>
      </div>
    `;

    root.querySelectorAll('[data-rt-mode]').forEach((b) => {
      b.addEventListener('click', () => {
        mode = b.dataset.rtMode === 'rank' ? 'rank' : 'practice';
        haptic('select');
        drawStart();
      });
    });
    root.querySelectorAll('[data-start-mode]').forEach((b) => {
      b.addEventListener('click', () => {
        viewMode = b.dataset.startMode;
        haptic('select');
        drawStart();
      });
    });
    root.querySelector('#gm2-route-start')?.addEventListener('click', () => {
      haptic('select');
      startSession();
    });
    staggerIn(root);
  };

  const startSession = () => {
    clearTimers();
    const isRank = mode === 'rank';
    idx = 0;
    score = 0;
    missedWords = [];
    startedAt = performance.now();
    elapsedSec = 0;
    items = isRank
      ? WEEKLY_ROUTE_SET.slice()
      : pickSessionItems(WAYFINDING_ITEMS, PRACTICE_LEN, sessionOffset);

    if (isRank) {
      tickTimer = window.setInterval(() => {
        if (disposed) return;
        elapsedSec = (performance.now() - startedAt) / 1000;
        const el = root.querySelector('#gm2-route-elapsed');
        if (el) el.textContent = `${elapsedSec.toFixed(1)}초`;
      }, 200);
    }
    drawPlay(true);
  };

  const drawPlay = (resetItemState = true) => {
    stopAudio();
    stopSpeak();
    disposeHead();
    clearTimeout(nextTimer);
    nextTimer = 0;

    const item = items[idx];
    const len = sessionLen();
    const isRank = mode === 'rank';
    const seed = isRank ? idx + 7 : idx + sessionOffset;
    const { opts, targetSlot } = buildMapOptions(item, seed);
    const landmark = extractLandmark(item);
    if (resetItemState) solved = false;
    ctx.setFocusProgress(idx + 1, len);

    const silent = isSilentLips();
    const stepperHtml = `<div class="gm2-stepper" aria-label="2단계 길 안내">
      <div class="gm2-step-item"><span class="gm2-step-num num">1</span><span>${esc(item.steps[0])}</span></div>
      <div class="gm2-step-item"><span class="gm2-step-num num">2</span><span>${esc(item.steps[1])}</span></div>
    </div>`;

    let cueBlock = '';
    if (silent) {
      cueBlock = `${!isFallback3D ? `<div class="gm3-3d-box" aria-label="3D 입모양 안내">
          <canvas id="gm2-route-3d"></canvas>
          <div class="gm3-3d-loading" id="gm2-route-3d-loading">3D 입모양 준비 중…</div>
        </div>` : ''}
        ${isRank ? stepperHtml : renderLipGuideHtml(currentSpeech(item), { id: 'gm2-route-lip', active: true })}`;
    } else {
      cueBlock = stepperHtml;
    }

    root.querySelector('#gm2-route-root').innerHTML = `
      <div class="gm2-grid">
        <section class="gm2-stage-card v4-wash" data-type="listen" aria-label="동네 지도 무대">
          <div class="gm2-stage-top">
            <span class="gm2-tag" data-type="listen">${isRank ? `소리 꺼짐 · ${idx + 1}/${len}미션` : esc(item.title)}</span>
            <span class="gm2-best-pill num">${isRank ? `도착 ${score}/${len} · <strong id="gm2-route-elapsed">${elapsedSec.toFixed(1)}초</strong>` : `도착 ${score} / ${len}`}</span>
          </div>
          <div id="gm2-route-map">${renderNeighborhoodMap(opts, { landmark, landmarkSlot: targetSlot })}</div>
          <div class="gm2-ctrl-bar${isRank ? ' is-single' : ''}">
            <button type="button" class="gm2-ctrl-btn" id="gm2-route-replay" data-ripple>
              ${icon(silent ? 'replay' : 'speaker', { size: 'sm', fill: true })}
              <span>${silent ? '입모양 다시 보기' : '안내 듣기'}</span>
            </button>
            ${!isRank ? `<button type="button" class="gm2-ctrl-btn" id="gm2-route-mode" aria-pressed="${viewMode === 'lips'}" data-ripple>
              ${icon(viewMode === 'lips' ? 'chat-text' : 'lips', { size: 'sm' })}
              <span>${viewMode === 'lips' ? '소리 + 자막' : '입모양 보기'}</span>
            </button>` : ''}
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

    const goNext = () => {
      if (idx + 1 < len) {
        idx += 1;
        drawPlay(true);
      } else {
        drawResult();
      }
    };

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
        nextTimer = window.setTimeout(goNext, isRank ? 650 : 900);
      } else {
        if (!missedWords.includes(item.destination)) missedWords.push(item.destination);
        if (isRank) {
          solved = true;
          root.querySelector('#gm2-route-map').innerHTML = renderNeighborhoodMap(opts, {
            pickedIdx: targetSlot, correctIdx: targetSlot, solved: true, landmark, landmarkSlot: targetSlot,
          });
          gentleRetry(tileEl);
          if (fb) {
            fb.hidden = false;
            fb.className = 'gm2-feedback is-retry';
            fb.textContent = `목적지는 ‘${item.destination}’였어요. 다음 미션으로 넘어가요.`;
          }
          nextTimer = window.setTimeout(goNext, 850);
        } else {
          root.querySelector('#gm2-route-map').innerHTML = renderNeighborhoodMap(opts, {
            pickedIdx: chosenIdx, correctIdx: targetSlot, solved: false, landmark, landmarkSlot: targetSlot,
          });
          bindMapClicks();
          gentleRetry(tileEl);
          if (fb) {
            fb.hidden = false;
            fb.className = 'gm2-feedback is-retry';
            fb.innerHTML = `<span>‘${esc(landmark)}’ 쪽 안내를 한 번 더 확인해 볼까요?</span><button type="button" class="btn btn-head-link" id="gm2-fb-again">${silent ? '다시 보기' : '다시 듣기'}</button>`;
            fb.querySelector('#gm2-fb-again')?.addEventListener('click', playCurrent);
          }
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
      drawPlay(false);
    });

    mount3DLipIfNeeded(currentSpeech(item));
    playCurrent();
  };

  const drawResult = () => {
    clearTimers();
    const len = sessionLen();
    ctx.setFocusProgress(len, len);
    const finalTime = Math.max(1, Number(((performance.now() - startedAt) / 1000).toFixed(1)));
    const hardWords = missedWords.length
      ? missedWords.slice(0, 3)
      : items.slice(0, 3).map((x) => x.destination);

    if (mode === 'rank') {
      const saved = saveGameRankResult('route', score, finalTime);
      const nb = renderRankNeighborsBlock('route');
      const savedSet = getSavedCardSet();
      const hardRows = hardWords.slice(0, 3).map((w, i) => {
        const isSaved = savedSet.has(w);
        return `<div class="gm1-hard-row">
          <span class="gm1-hard-row__txt">${esc(w)}</span>
          <button type="button" class="gm1-hard-btn${isSaved ? ' is-saved' : ''}" data-save-card="${esc(w)}" data-save-kind="길 찾기" id="rt-save-${i}">
            ${icon(isSaved ? 'check' : 'cards', { size: 'xs' })}
            <span>${isSaved ? '담았어요' : '카드에 담기'}</span>
          </button>
        </div>`;
      }).join('');

      root.querySelector('#gm2-route-root').innerHTML = `<div class="gm1-shell" data-gm1-result>
        <section class="gm1-hero-box" data-type="listen" data-stagger aria-label="길 찾기 랭킹전 결과">
          <span class="gm1-meta-line" data-tone="brand">길 찾기 랭킹전 · ${RANK_SEASON.daysLeft}일 남음</span>
          ${doka({ pose: score >= 6 ? 'cheer' : 'happy', size: 104, label: '도카' })}
          <h1 class="gm1-title">${score >= 6 ? '동네 길을 척척 찾아냈어요!' : '주간 미션 8개를 마쳤어요'}</h1>
          <div class="gm1-result-score">
            <span class="gm1-result-num num">${score}</span>
            <span class="gm1-result-unit">미션 · ${finalTime.toFixed(1)}초</span>
          </div>
          ${saved.isNewBest ? `<span class="gm1-new-badge">${icon('check-circle', { size: 'xs', fill: true })}<span>새 주간 최고 기록!</span></span>` : ''}
          <div class="gm1-stat-pair">
            <div class="gm1-stat-box">
              <span class="gm1-stat-box__k">내 주간 최고</span>
              <span class="gm1-stat-box__v num" style="font-size:19px">${esc(RANK_GAMES.route.formatScore(saved.bestScore, saved.bestTime))}</span>
            </div>
            <div class="gm1-stat-box">
              <span class="gm1-stat-box__k">이번 주 구역</span>
              <span class="gm1-stat-box__v num" style="font-size:19px">${esc(nb.zoneText)}</span>
            </div>
          </div>
        </section>

        <section class="gm1-card" data-stagger aria-label="내 리그 앞뒤 순위와 어려웠던 말">
          <div style="display:flex;flex-direction:column;gap:10px">
            <div style="display:flex;align-items:center;justify-content:space-between;gap:8px">
              <h2 class="t-section">내 리그 앞뒤 순위</h2>
              <a class="btn-head-link" style="font-size:15px;padding:8px 14px" href="#/rank/board?game=route">리더보드 ›</a>
            </div>
            ${nb.html}
          </div>

          <div style="display:flex;flex-direction:column;gap:8px">
            <h2 class="t-section">어려웠던 말 ${hardWords.slice(0, 3).length}개</h2>
            <div class="gm1-hard-list">${hardRows}</div>
          </div>

          <div class="gm1-actions">
            ${button({ label: '랭킹전 한 판 더', variant: 'primary', icon: 'replay', id: 'gm2-btn-replay', block: true })}
            <div class="gm1-actions-sub">
              ${button({ label: '리더보드', variant: 'secondary', icon: 'chart', href: '#/rank/board?game=route', block: true })}
              ${button({ label: '놀이로 돌아가기', variant: 'secondary', href: '#/play', block: true })}
            </div>
          </div>
        </section>
      </div>`;

      bindSaveCardButtons(root);
      root.querySelector('#gm2-btn-replay')?.addEventListener('click', () => {
        haptic('select');
        drawStart();
      });
      staggerIn(root);
      return;
    }

    const { best, isNew } = saveBest('route', score);
    root.querySelector('#gm2-route-root').innerHTML = renderResultScreen({
      title: '길 찾기 미션',
      score,
      unit: ` / ${PRACTICE_LEN}곳`,
      best,
      isNewBest: isNew,
      type: 'listen',
      hardWords,
    });

    bindResultScreen(root, {
      score,
      note: '길 찾기 미션',
      onReplay() {
        sessionOffset = (sessionOffset + PRACTICE_LEN) % WAYFINDING_ITEMS.length;
        startSession();
      },
    });
    staggerIn(root);
  };

  drawStart();
  return () => {
    disposed = true;
    clearTimers();
  };
}
