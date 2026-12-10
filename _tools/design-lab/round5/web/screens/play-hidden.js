// G7 · 소리 숨은그림 — 20개 생활 장면 2D 일러스트에서 들린 소리 찾아 누르기 + 소리 이름 자막 모드 (games.json)
import { icon, esc } from '../components.js';
import { haptic, staggerIn } from '../motion.js';
import { HIDDEN_SCENES } from './play-gm2-data.js';
import {
  ensureGm2Css, getBest, saveBest, speakKo, stopSpeak, playSceneSound,
  celebrateHit, gentleRetry, renderResultScreen, bindResultScreen, unlockNextDokaItem,
} from './play-gm2-common.js';

const SCENE_PALETTES = [
  { sky: '#FEF3C7', wall: '#FFFBEB', floor: '#FDE68A', accent: '#0F766E' }, // 따뜻한 실내
  { sky: '#E0F2FE', wall: '#F0F9FF', floor: '#BAE6FD', accent: '#155DFC' }, // 비·바다·겨울
  { sky: '#DCFCE7', wall: '#F0FDF4', floor: '#BBF7D0', accent: '#15803D' }, // 공원·산·캠핑
  { sky: '#FFEDD5', wall: '#FFF7ED', floor: '#FED7AA', accent: '#C93B0B' }, // 카페·빵집·시장
  { sky: '#E2E8F0', wall: '#F8FAFC', floor: '#CBD5E1', accent: '#334155' }, // 역·병원·도서관
];

function paletteForScene(scene) {
  const s = `${scene.title} ${scene.place}`;
  if (/공원|산|캠핑|운동장/.test(s)) return SCENE_PALETTES[2];
  if (/바닷가|비 오는|눈 오는|겨울/.test(s)) return SCENE_PALETTES[1];
  if (/카페|빵집|시장|마트/.test(s)) return SCENE_PALETTES[3];
  if (/역|병원|도서관|체육관|세탁|미용/.test(s)) return SCENE_PALETTES[4];
  return SCENE_PALETTES[0];
}

// 560x288 풀블리드 2D 장면 안 4개 숨은 소리 물체 좌표
const HOTSPOT_SLOTS = [
  { x: 112, y: 92 },
  { x: 446, y: 90 },
  { x: 144, y: 208 },
  { x: 414, y: 206 },
];

function drawObjectGlyph(label, x, y, accent, found) {
  const fill = found ? '#16A34A' : accent;
  const bg = found ? '#DCFCE7' : 'rgba(255,255,255,0.95)';
  let shape = `<circle cx="${x}" cy="${y - 6}" r="15" fill="${fill}" fill-opacity="0.2" stroke="${fill}" stroke-width="3.2" />`;

  if (/주전자|커피|에스프레소|머신|냄비|오븐|세탁기/.test(label)) {
    shape = `<rect x="${x - 18}" y="${y - 18}" width="34" height="26" rx="8" fill="${fill}" />
      <path d="M${x + 16} ${y - 11} q9 0 9 7.5 q0 7.5 -9 7.5" fill="none" stroke="${fill}" stroke-width="3.8" />
      <path d="M${x - 8} ${y - 24} q3 -5 6 0 M${x + 2} ${y - 24} q3 -5 6 0" fill="none" stroke="${fill}" stroke-width="2.4" stroke-linecap="round" opacity="0.65" />`;
  } else if (/토스터|빵|프린터|복사기|발권기|자판기|계산대/.test(label)) {
    shape = `<rect x="${x - 18}" y="${y - 14}" width="36" height="22" rx="7" fill="${fill}" />
      <rect x="${x - 11}" y="${y - 22}" width="22" height="10" rx="4" fill="#FDE68A" stroke="${fill}" stroke-width="2.4" />`;
  } else if (/시계|타이머|종|초인종|진동벨|알림/.test(label)) {
    shape = `<circle cx="${x}" cy="${y - 6}" r="17" fill="#FFFFFF" stroke="${fill}" stroke-width="4" />
      <path d="M${x} ${y - 15} V${y - 6} L${x + 7} ${y - 1}" fill="none" stroke="${fill}" stroke-width="3" stroke-linecap="round" />`;
  } else if (/창문|문|개찰구|자동문|냉장고/.test(label)) {
    shape = `<rect x="${x - 17}" y="${y - 20}" width="34" height="28" rx="6" fill="#E0F2FE" stroke="${fill}" stroke-width="3.5" />
      <line x1="${x}" y1="${y - 20}" x2="${x}" y2="${y + 8}" stroke="${fill}" stroke-width="2.5" />`;
  } else if (/새|참새|갈매기|고양이|강아지|딱따구리|귀뚜라미/.test(label)) {
    shape = `<circle cx="${x - 4}" cy="${y - 7}" r="13" fill="${fill}" />
      <circle cx="${x + 9}" cy="${y - 11}" r="7.5" fill="${fill}" />
      <circle cx="${x + 11}" cy="${y - 12}" r="2.2" fill="#FFFFFF" />`;
  } else if (/물|수도|분수|파도|계곡|빗물/.test(label)) {
    shape = `<path d="M${x - 19} ${y - 4} Q${x - 9} ${y - 14} ${x} ${y - 4} T${x + 19} ${y - 4}" fill="none" stroke="${fill}" stroke-width="4" stroke-linecap="round" />
      <path d="M${x - 15} ${y + 6} Q${x - 7} ${y - 2} ${x} ${y + 6} T${x + 15} ${y + 6}" fill="none" stroke="${fill}" stroke-width="3.5" stroke-linecap="round" />`;
  } else if (/버스|열차|자전거|카트|손수레/.test(label)) {
    shape = `<rect x="${x - 19}" y="${y - 16}" width="38" height="19" rx="6" fill="${fill}" />
      <circle cx="${x - 10}" cy="${y + 7}" r="5.5" fill="#101828" /><circle cx="${x + 10}" cy="${y + 7}" r="5.5" fill="#101828" />`;
  }

  return `<g>
    <rect x="${x - 56}" y="${y - 38}" width="112" height="76" rx="20" fill="${bg}" stroke="${found ? '#16A34A' : '#CBD5E1'}" stroke-width="${found ? 3.5 : 2}" />
    ${shape}
    <text x="${x}" y="${y + 27}" text-anchor="middle" font-size="14" font-weight="800" fill="#101828">${esc(label.length > 7 ? `${label.slice(0, 6)}…` : label)}</text>
    ${found ? `<circle cx="${x + 42}" cy="${y - 25}" r="11" fill="#16A34A"/><path d="M${x + 37} ${y - 25} l3.5 3.5 l6.5 -7" fill="none" stroke="#FFFFFF" stroke-width="2.5" stroke-linecap="round"/>` : ''}
  </g>`;
}

function renderSceneSvg(scene, { foundIds = new Set(), pulseIdx = -1 } = {}) {
  const pal = paletteForScene(scene);
  const targetsHtml = scene.targets.map((t, i) => {
    const pos = HOTSPOT_SLOTS[i % HOTSPOT_SLOTS.length];
    const found = foundIds.has(t.id);
    return `<g class="gm2-hotspot" data-scene-target="${esc(t.id)}" role="button" tabindex="0" aria-label="${esc(t.label)} (${esc(t.hint)})">
      ${pulseIdx === i && !found ? `<circle class="gm2-hs-ring" cx="${pos.x}" cy="${pos.y}" r="52" fill="none" stroke="${pal.accent}" stroke-width="3" stroke-dasharray="6 5" opacity="0.55" />` : ''}
      ${drawObjectGlyph(t.label, pos.x, pos.y, pal.accent, found)}
    </g>`;
  }).join('');

  return `<div class="gm2-scene-wrap">
    <svg class="gm2-scene-svg" viewBox="0 0 560 288" role="img" aria-label="${esc(scene.title)} 장면 그림">
      <rect x="0" y="0" width="560" height="168" fill="${pal.wall}" />
      <rect x="0" y="168" width="560" height="120" fill="${pal.floor}" fill-opacity="0.52" />
      <!-- 실내·외 건축 배경(창문·선반·테이블) -->
      <rect x="206" y="24" width="148" height="84" rx="16" fill="${pal.sky}" stroke="#FFFFFF" stroke-width="6" />
      <line x1="280" y1="24" x2="280" y2="108" stroke="#FFFFFF" stroke-width="5" />
      <line x1="206" y1="66" x2="354" y2="66" stroke="#FFFFFF" stroke-width="4" />
      <rect x="196" y="152" width="168" height="22" rx="11" fill="${pal.accent}" fill-opacity="0.16" />
      <rect x="220" y="122" width="120" height="24" rx="12" fill="#FFFFFF" fill-opacity="0.92" />
      <text x="280" y="139" text-anchor="middle" font-size="13" font-weight="800" fill="${pal.accent}">${esc(scene.place)}</text>
      ${targetsHtml}
    </svg>
  </div>`;
}

export function render() {
  ensureGm2Css();
  return `<div class="page gm2-page" id="gm2-hidden-root"></div>`;
}

export function mount(root, ctx) {
  let sceneIdx = 0;
  let subtitleMode = false; // 소리 이름 자막 모드
  let targetOrder = [0, 1, 2, 3];
  let stepIdx = 0;
  let foundIds = new Set();
  let firstTryHits = 0;
  let hadMissThisTarget = false;
  let missedWords = [];
  let nextTimer = 0;

  const clearTimers = () => {
    stopSpeak();
    clearTimeout(nextTimer);
    nextTimer = 0;
  };

  const currentScene = () => HIDDEN_SCENES[sceneIdx % HIDDEN_SCENES.length];
  const currentTarget = () => {
    const sc = currentScene();
    return sc.targets[targetOrder[stepIdx] % sc.targets.length];
  };

  const triggerSoundCue = () => {
    const t = currentTarget();
    if (!t) return;
    playSceneSound(t.label, t.cue, { subtitleOnly: subtitleMode });
    if (!subtitleMode) {
      speakKo(t.cue, { rate: 0.94 });
    }
  };

  const drawStart = () => {
    clearTimers();
    const sc = currentScene();
    ctx.setFocusProgress(0, sc.targets.length);
    const best = getBest('hidden', 0);

    root.querySelector('#gm2-hidden-root').innerHTML = `
      <div class="gm2-grid">
        <section class="gm2-start-hero v4-wash" data-type="talk" data-stagger aria-label="소리 숨은그림 미리보기">
          <span class="gm2-tag" data-type="talk">생활 소리 · ${HIDDEN_SCENES.length}장면</span>
          <h1 class="gm2-h1">소리 숨은그림</h1>
          <div class="gm2-start-art" style="width:100%;max-width:420px">${renderSceneSvg(sc)}</div>
          <span class="gm2-best-pill num">내 최고 기록 ${best} / 4소리</span>
        </section>

        <section class="gm2-start-panel" data-stagger aria-label="장면과 모드 고르기">
          <h2 class="gm2-h2">장면 고르기 (${HIDDEN_SCENES.length}개)</h2>
          <div class="gm2-scene-picker" role="group" aria-label="20개 장면 목록">
            ${HIDDEN_SCENES.map((s, i) => `
              <button type="button" class="gm2-scene-chip" data-pick-scene="${i}" aria-pressed="${i === sceneIdx}" data-ripple>
                <span>${esc(s.title)}</span>
              </button>
            `).join('')}
          </div>
          <div class="gm2-mode-tabs" role="group" aria-label="소리 모드 선택">
            <button type="button" class="gm2-mode-tab" data-sub-mode="0" aria-pressed="${!subtitleMode}" data-ripple>소리 듣고 찾기</button>
            <button type="button" class="gm2-mode-tab" data-sub-mode="1" aria-pressed="${subtitleMode}" data-ripple>소리 이름 자막</button>
          </div>
          <button type="button" class="btn btn-primary" id="gm2-hidden-start" data-ripple>
            ${icon('play', { size: 'sm', fill: true })}
            <span>${esc(sc.title)} 시작</span>
          </button>
        </section>
      </div>
    `;

    root.querySelectorAll('[data-pick-scene]').forEach((b) => {
      b.addEventListener('click', () => {
        sceneIdx = Number(b.dataset.pickScene);
        haptic('select');
        drawStart();
      });
    });
    root.querySelectorAll('[data-sub-mode]').forEach((b) => {
      b.addEventListener('click', () => {
        subtitleMode = b.dataset.subMode === '1';
        haptic('select');
        drawStart();
      });
    });
    root.querySelector('#gm2-hidden-start')?.addEventListener('click', () => {
      haptic('select');
      startScene();
    });
    staggerIn(root);
  };

  const startScene = () => {
    targetOrder = [0, 1, 2, 3];
    stepIdx = 0;
    foundIds = new Set();
    firstTryHits = 0;
    hadMissThisTarget = false;
    missedWords = [];
    drawPlay();
  };

  const drawPlay = () => {
    clearTimers();
    const sc = currentScene();
    const target = currentTarget();
    ctx.setFocusProgress(stepIdx + 1, sc.targets.length);

    const clueText = subtitleMode
      ? `자막 모드 · “${target.cue}”`
      : `들린 소리 · “${target.cue}”`;

    root.querySelector('#gm2-hidden-root').innerHTML = `
      <div class="gm2-grid">
        <section class="gm2-stage-card v4-wash" data-type="talk" aria-label="장면 그림과 들린 소리">
          <div class="gm2-stage-top">
            <span class="gm2-tag" data-type="talk">${esc(sc.title)}</span>
            <span class="gm2-best-pill num">찾음 ${foundIds.size} / ${sc.targets.length}</span>
          </div>
          <div id="gm2-hidden-svg">${renderSceneSvg(sc, { foundIds })}</div>
          <div class="gm2-caption" id="gm2-hidden-cue">${esc(clueText)}</div>
          <div class="gm2-ctrl-bar">
            <button type="button" class="gm2-ctrl-btn" id="gm2-hidden-replay" data-ripple>
              ${icon(subtitleMode ? 'chat-text' : 'speaker', { size: 'sm', fill: true })}
              <span>${subtitleMode ? '위치 힌트 보기' : '소리 다시 듣기'}</span>
            </button>
            <button type="button" class="gm2-ctrl-btn" id="gm2-hidden-sub" aria-pressed="${subtitleMode}" data-ripple>
              ${icon('ear', { size: 'sm' })}
              <span>${subtitleMode ? '소리로 전환' : '소리 이름 자막'}</span>
            </button>
          </div>
        </section>

        <section class="gm2-card" aria-label="숨은 소리 고르기">
          <h2 class="gm2-h2">어디서 난 소리일까요?</h2>
          <div class="gm2-tiles" role="group" aria-label="장면 속 물건 고르기">
            ${sc.targets.map((t, i) => {
              const found = foundIds.has(t.id);
              return `<button type="button" class="gm2-tile${found ? ' is-gm2-ok' : ''}" data-pick-target="${esc(t.id)}" ${found ? 'disabled' : ''} data-ripple>
                <span class="gm2-tile__num num">${found ? icon('check', { size: 'xs' }) : i + 1}</span>
                <span class="gm2-tile__txt">${esc(t.label)}</span>
              </button>`;
            }).join('')}
          </div>
          <div class="gm2-feedback" id="gm2-hidden-fb" role="status" aria-live="polite" hidden></div>
        </section>
      </div>
    `;

    const handlePick = (tid) => {
      if (foundIds.has(tid)) return;
      const tileEl = root.querySelector(`[data-pick-target="${tid}"]`);
      const fb = root.querySelector('#gm2-hidden-fb');

      if (tid === target.id) {
        foundIds.add(tid);
        if (!hadMissThisTarget) firstTryHits += 1;
        celebrateHit(tileEl);
        root.querySelector('#gm2-hidden-svg').innerHTML = renderSceneSvg(sc, { foundIds });
        if (fb) {
          fb.hidden = false;
          fb.className = 'gm2-feedback is-ok';
          fb.textContent = `찾았어요! ${target.label} (${target.hint})`;
        }
        nextTimer = window.setTimeout(() => {
          if (stepIdx + 1 < sc.targets.length) {
            stepIdx += 1;
            hadMissThisTarget = false;
            drawPlay();
          } else {
            drawResult();
          }
        }, 850);
      } else {
        hadMissThisTarget = true;
        if (!missedWords.includes(target.label)) missedWords.push(target.label);
        gentleRetry(tileEl);
        if (fb) {
          fb.hidden = false;
          fb.className = 'gm2-feedback is-retry';
          fb.innerHTML = `<span>힌트 · ${esc(target.hint)} 쪽을 살펴보세요</span><button type="button" class="btn btn-head-link" id="gm2-hs-again">다시 듣기</button>`;
          fb.querySelector('#gm2-hs-again')?.addEventListener('click', triggerSoundCue);
        }
      }
    };

    root.querySelectorAll('[data-scene-target]').forEach((g) => {
      g.addEventListener('click', () => handlePick(g.dataset.sceneTarget));
      g.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          handlePick(g.dataset.sceneTarget);
        }
      });
    });
    root.querySelectorAll('[data-pick-target]').forEach((b) => {
      b.addEventListener('click', () => handlePick(b.dataset.pickTarget));
    });
    root.querySelector('#gm2-hidden-replay')?.addEventListener('click', () => {
      haptic('select');
      if (subtitleMode) {
        const fb = root.querySelector('#gm2-hidden-fb');
        if (fb) {
          fb.hidden = false;
          fb.className = 'gm2-feedback is-retry';
          fb.textContent = `위치 힌트 · ${target.hint}`;
        }
      } else {
        triggerSoundCue();
      }
    });
    root.querySelector('#gm2-hidden-sub')?.addEventListener('click', () => {
      subtitleMode = !subtitleMode;
      haptic('select');
      drawPlay();
    });

    triggerSoundCue();
  };

  const drawResult = () => {
    clearTimers();
    const sc = currentScene();
    ctx.setFocusProgress(sc.targets.length, sc.targets.length);
    const { best, isNew } = saveBest('hidden', firstTryHits);
    const unlocked = unlockNextDokaItem();
    const hardWords = missedWords.length
      ? missedWords.slice(0, 3)
      : sc.targets.slice(0, 3).map((t) => `${t.label} · ${t.cue.split(' ')[0]}`);

    root.querySelector('#gm2-hidden-root').innerHTML = renderResultScreen({
      title: `소리 숨은그림 · ${sc.title}`,
      score: firstTryHits,
      unit: ` / ${sc.targets.length}소리`,
      best,
      isNewBest: isNew,
      type: 'talk',
      hardWords,
      unlockedItem: unlocked,
    });

    bindResultScreen(root, {
      score: firstTryHits,
      note: '소리 숨은그림',
      onReplay() {
        sceneIdx = (sceneIdx + 1) % HIDDEN_SCENES.length;
        startScene();
      },
    });
    staggerIn(root);
  };

  drawStart();
  return () => clearTimers();
}
