// G7 · 소리 숨은그림 — 밀도 높은 2D 생활 장면 일러스트 탐색 + 발견 도감 + 자막/입모양 모드 · 20장면 (games.json)
import { icon, esc } from '../components.js';
import { haptic, staggerIn } from '../motion.js';
import { HIDDEN_SCENES } from './play-gm2-data.js';
import {
  ensureGm2Css, clearStaleToasts, getBest, saveBest, speakKo, stopSpeak, playSceneSound,
  renderLipGuideHtml, updateLipGuide, celebrateHit, gentleRetry,
  renderResultScreen, bindResultScreen, unlockNextDokaItem,
} from './play-gm2-common.js';

function sceneTheme(scene) {
  const s = `${scene.title} ${scene.place}`;
  if (/부엌|빵집/.test(s)) return { kind: 'kitchen', wall: '#FFFBF0', lower: '#F4E5C8', sky: '#BAE6FD', accent: '#0F766E' };
  if (/거실|세탁/.test(s)) return { kind: 'room', wall: '#F8FAFC', lower: '#E2E8F0', sky: '#CBD5E1', accent: '#155DFC' };
  if (/카페|시장|마트|미용/.test(s)) return { kind: 'shop', wall: '#FFF7ED', lower: '#FED7AA', sky: '#FEF3C7', accent: '#C93B0B' };
  if (/공원|산|캠핑|운동장/.test(s)) return { kind: 'outdoor', wall: '#E0F2FE', lower: '#BBF7D0', sky: '#7DD3FC', accent: '#15803D' };
  if (/바닷가|겨울|버스/.test(s)) return { kind: 'weather', wall: '#E0F2FE', lower: '#DBEAFE', sky: '#93C5FD', accent: '#0369A1' };
  return { kind: 'station', wall: '#F1F5F9', lower: '#CBD5E1', sky: '#E2E8F0', accent: '#334155' };
}

const OBJECT_COORDS = [
  { x: 108, y: 170 }, // 왼쪽 조리대·가스레인지
  { x: 438, y: 172 }, // 오른쪽 조리대·카운터
  { x: 132, y: 74 },  // 왼쪽 위 벽·하늘
  { x: 304, y: 214 }, // 중앙 싱크대·바닥
];

function drawNaturalObject(label, x, y, accent, found, hinted) {
  const c = found ? '#16A34A' : accent;
  let art = '';

  if (/주전자|냄비/.test(label)) {
    art = `<ellipse cx="${x}" cy="${y + 18}" rx="28" ry="6" fill="#101828" fill-opacity="0.16"/>
      <path d="M${x - 24} ${y + 14} C${x - 24} ${y - 16} ${x + 24} ${y - 16} ${x + 24} ${y + 14} Z" fill="${c}"/>
      <ellipse cx="${x}" cy="${y - 10}" rx="12" ry="4" fill="#0F172A" fill-opacity="0.24"/>
      <path d="M${x - 10} ${y - 12} Q${x} ${y - 26} ${x + 10} ${y - 12}" fill="none" stroke="#1E293B" stroke-width="4" stroke-linecap="round"/>
      <path d="M${x + 22} ${y - 2} L${x + 36} ${y - 12}" stroke="${c}" stroke-width="6" stroke-linecap="round"/>
      <path d="M${x + 38} ${y - 20} q4 -6 0 -12 M${x + 45} ${y - 18} q4 -6 0 -10" fill="none" stroke="#64748B" stroke-width="2.4" stroke-linecap="round"/>`;
  } else if (/토스터|오븐|세탁기|프린터|복사기|발권기|자판기|계산대|스캐너/.test(label)) {
    art = `<ellipse cx="${x}" cy="${y + 20}" rx="30" ry="6" fill="#101828" fill-opacity="0.14"/>
      <rect x="${x - 16}" y="${y - 25}" width="32" height="18" rx="6" fill="#F59E0B" stroke="#B45309" stroke-width="2"/>
      <rect x="${x - 26}" y="${y - 12}" width="52" height="30" rx="10" fill="#FFFFFF" stroke="${c}" stroke-width="3.5"/>
      <line x1="${x - 16}" y1="${y + 4}" x2="${x + 2}" y2="${y + 4}" stroke="#CBD5E1" stroke-width="3" stroke-linecap="round"/>
      <rect x="${x + 12}" y="${y - 2}" width="8" height="10" rx="3" fill="${c}"/>`;
  } else if (/시계|타이머|종|초인종|진동벨|알림|전광판|신호등/.test(label)) {
    art = `<circle cx="${x}" cy="${y + 2}" r="27" fill="#101828" fill-opacity="0.08"/>
      <circle cx="${x}" cy="${y}" r="26" fill="#FFFFFF" stroke="${c}" stroke-width="4.5"/>
      <circle cx="${x}" cy="${y - 19}" r="2" fill="#94A3B8"/><circle cx="${x + 19}" cy="${y}" r="2" fill="#94A3B8"/>
      <circle cx="${x}" cy="${y + 19}" r="2" fill="#94A3B8"/><circle cx="${x - 19}" cy="${y}" r="2" fill="#94A3B8"/>
      <circle cx="${x}" cy="${y}" r="3.5" fill="#101828"/>
      <line x1="${x}" y1="${y}" x2="${x}" y2="${y - 14}" stroke="#101828" stroke-width="3.5" stroke-linecap="round"/>
      <line x1="${x}" y1="${y}" x2="${x + 11}" y2="${y + 5}" stroke="${c}" stroke-width="3" stroke-linecap="round"/>`;
  } else if (/수도|물|분수|파도|계곡|빗물/.test(label)) {
    art = `<rect x="${x - 42}" y="${y - 2}" width="84" height="24" rx="9" fill="#E2E8F0" stroke="#94A3B8" stroke-width="2.5"/>
      <rect x="${x - 32}" y="${y + 4}" width="64" height="12" rx="6" fill="#CBD5E1"/>
      <path d="M${x} ${y - 2} V${y - 24} Q${x} ${y - 34} ${x + 12} ${y - 34} Q${x + 22} ${y - 34} ${x + 22} ${y - 22}" fill="none" stroke="${c}" stroke-width="5.5" stroke-linecap="round"/>
      <path d="M${x + 22} ${y - 12} Q${x + 26} ${y - 4} ${x + 22} ${y + 3}" fill="none" stroke="#0284C7" stroke-width="4" stroke-linecap="round"/>
      <circle cx="${x + 15}" cy="${y + 6}" r="2.5" fill="#38BDF8"/><circle cx="${x + 27}" cy="${y + 7}" r="2" fill="#38BDF8"/>`;
  } else if (/새|참새|갈매기|고양이|강아지|딱따구리|귀뚜라미/.test(label)) {
    art = `<ellipse cx="${x}" cy="${y + 16}" rx="24" ry="6" fill="#101828" fill-opacity="0.1"/>
      <ellipse cx="${x - 2}" cy="${y}" rx="20" ry="14" fill="${c}"/>
      <circle cx="${x + 14}" cy="${y - 10}" r="11" fill="${c}"/>
      <circle cx="${x + 17}" cy="${y - 12}" r="2.5" fill="#FFFFFF"/>
      <polygon points="${x + 24},${y - 10} ${x + 32},${y - 7} ${x + 24},${y - 4}" fill="#F59E0B"/>`;
  } else if (/창문|문|개찰구|자동문|냉장고|책장|텐트/.test(label)) {
    art = `<rect x="${x - 24}" y="${y - 26}" width="48" height="50" rx="8" fill="#E0F2FE" stroke="${c}" stroke-width="3.5"/>
      <line x1="${x}" y1="${y - 26}" x2="${x}" y2="${y + 24}" stroke="${c}" stroke-width="2.5"/>
      <circle cx="${x + 14}" cy="${y + 2}" r="3.5" fill="${c}"/>`;
  } else if (/버스|열차|자전거|카트|손수레/.test(label)) {
    art = `<rect x="${x - 30}" y="${y - 16}" width="60" height="28" rx="9" fill="${c}"/>
      <rect x="${x - 22}" y="${y - 10}" width="18" height="12" rx="3" fill="#E0F2FE"/>
      <rect x="${x + 4}" y="${y - 10}" width="18" height="12" rx="3" fill="#E0F2FE"/>
      <circle cx="${x - 16}" cy="${y + 15}" r="7" fill="#101828"/>
      <circle cx="${x + 16}" cy="${y + 15}" r="7" fill="#101828"/>`;
  } else {
    art = `<circle cx="${x}" cy="${y}" r="22" fill="#FFFFFF" stroke="${c}" stroke-width="4"/>
      <circle cx="${x}" cy="${y}" r="9" fill="${c}"/>`;
  }

  return `<g>
    <circle class="gm2-hs-halo" cx="${x}" cy="${y}" r="40" fill="${found ? 'rgba(22,163,74,0.16)' : hinted ? 'rgba(21,93,252,0.16)' : 'rgba(21,93,252,0.08)'}" stroke="${found ? '#16A34A' : hinted ? '#155DFC' : 'transparent'}" stroke-width="3" stroke-dasharray="${hinted && !found ? '6 5' : '0'}" opacity="${found || hinted ? 1 : 0}" />
    ${art}
    ${found ? `
      <rect x="${x - 38}" y="${y + 24}" width="76" height="24" rx="12" fill="#16A34A" />
      <text x="${x}" y="${y + 40}" text-anchor="middle" font-size="12" font-weight="800" fill="#FFFFFF">${esc(label.slice(0, 6))}</text>
    ` : ''}
  </g>`;
}

function renderBackdrop(theme, place) {
  if (theme.kind === 'kitchen') {
    return `
      <!-- 벽면 + 타일 줄눈 -->
      <rect x="0" y="0" width="560" height="184" fill="${theme.wall}" />
      <line x1="0" y1="128" x2="560" y2="128" stroke="#EFE4CC" stroke-width="1.5" />
      <line x1="0" y1="154" x2="560" y2="154" stroke="#EFE4CC" stroke-width="1.5" />
      <rect x="0" y="184" width="560" height="136" fill="${theme.lower}" />
      <!-- 레인지 후드 & 걸이 도구 -->
      <path d="M58 0 H156 L172 34 H42 Z" fill="#CBD5E1" />
      <rect x="42" y="34" width="130" height="8" rx="4" fill="#94A3B8" />
      <line x1="178" y1="138" x2="224" y2="138" stroke="#B45309" stroke-width="3" stroke-linecap="round" />
      <rect x="186" y="138" width="6" height="22" rx="3" fill="#D97706" />
      <circle cx="206" cy="156" r="6" fill="#94A3B8" /><line x1="206" y1="138" x2="206" y2="152" stroke="#64748B" stroke-width="3" />
      <!-- 햇살 창문 + 커튼 + 바깥 나무 -->
      <rect x="234" y="18" width="148" height="102" rx="14" fill="${theme.sky}" stroke="#FFFFFF" stroke-width="7" />
      <circle cx="348" cy="44" r="14" fill="#FEF08A" />
      <circle cx="268" cy="96" r="22" fill="#86EFAC" />
      <circle cx="294" cy="102" r="18" fill="#4ADE80" />
      <line x1="308" y1="18" x2="308" y2="120" stroke="#FFFFFF" stroke-width="5" />
      <line x1="234" y1="69" x2="382" y2="69" stroke="#FFFFFF" stroke-width="4" />
      <!-- 상부장 + 선반 양념병 & 허브 화분 -->
      <rect x="404" y="16" width="132" height="72" rx="12" fill="#E3D0B1" />
      <line x1="470" y1="16" x2="470" y2="88" stroke="#FFFFFF" stroke-width="3" />
      <circle cx="458" cy="56" r="3" fill="#92400E" /><circle cx="482" cy="56" r="3" fill="#92400E" />
      <rect x="404" y="114" width="132" height="8" rx="4" fill="#C4A97E" />
      <rect x="416" y="96" width="14" height="18" rx="4" fill="#FCA5A5" />
      <rect x="436" y="99" width="14" height="15" rx="4" fill="#FDE047" />
      <rect x="496" y="98" width="22" height="16" rx="5" fill="#B45309" />
      <circle cx="502" cy="92" r="8" fill="#22C55E" /><circle cx="512" cy="91" r="7" fill="#16A34A" />
      <!-- 조리대 카운터 + 하부장 문 + 과일 그릇 + 주방 매트 -->
      <rect x="20" y="176" width="520" height="22" rx="8" fill="#CBB38E" />
      <rect x="28" y="198" width="504" height="96" rx="12" fill="#FFFFFF" fill-opacity="0.82" />
      <rect x="44" y="212" width="110" height="68" rx="10" fill="#F8FAFC" stroke="#E2E8F0" stroke-width="2" />
      <rect x="394" y="212" width="122" height="68" rx="10" fill="#F8FAFC" stroke="#E2E8F0" stroke-width="2" />
      <rect x="50" y="174" width="118" height="10" rx="4" fill="#334155" />
      <!-- 작은 머그컵·과일 장식(탐색 밀도) -->
      <path d="M214 176 Q226 164 238 176 Z" fill="#F97316" />
      <circle cx="222" cy="168" r="5" fill="#EF4444" /><circle cx="231" cy="168" r="5" fill="#22C55E" />
      <rect x="190" y="294" width="180" height="18" rx="9" fill="#0F766E" fill-opacity="0.16" />
    `;
  }
  if (theme.kind === 'outdoor' || theme.kind === 'weather') {
    return `
      <rect x="0" y="0" width="560" height="178" fill="${theme.wall}" />
      <circle cx="468" cy="52" r="24" fill="#FDE68A" />
      <ellipse cx="188" cy="48" rx="34" ry="14" fill="#FFFFFF" fill-opacity="0.85" />
      <ellipse cx="212" cy="42" rx="22" ry="12" fill="#FFFFFF" fill-opacity="0.85" />
      <path d="M0 162 Q130 112 280 154 T560 144 L560 320 L0 320 Z" fill="#86EFAC" fill-opacity="0.45" />
      <path d="M0 184 Q140 138 290 176 T560 168 L560 320 L0 320 Z" fill="${theme.lower}" />
      <path d="M204 320 Q280 236 336 168" fill="none" stroke="#FFFFFF" stroke-width="38" stroke-linecap="round" opacity="0.6" />
      <rect x="52" y="138" width="10" height="44" rx="4" fill="#92400E" />
      <circle cx="57" cy="122" r="30" fill="#22C55E" fill-opacity="0.72" />
      <rect x="492" y="134" width="10" height="46" rx="4" fill="#92400E" />
      <circle cx="497" cy="116" r="32" fill="#16A34A" fill-opacity="0.65" />
      <rect x="352" y="148" width="56" height="14" rx="5" fill="#B45309" />
    `;
  }
  return `
    <rect x="0" y="0" width="560" height="184" fill="${theme.wall}" />
    <rect x="0" y="184" width="560" height="136" fill="${theme.lower}" fill-opacity="0.65" />
    <rect x="206" y="20" width="164" height="96" rx="16" fill="${theme.sky}" stroke="#FFFFFF" stroke-width="6" />
    <line x1="288" y1="20" x2="288" y2="116" stroke="#FFFFFF" stroke-width="4" />
    <rect x="408" y="28" width="116" height="62" rx="12" fill="#FFFFFF" fill-opacity="0.82" stroke="#CBD5E1" stroke-width="2" />
    <rect x="26" y="178" width="508" height="22" rx="10" fill="#FFFFFF" fill-opacity="0.9" />
    <rect x="220" y="130" width="120" height="26" rx="13" fill="#FFFFFF" fill-opacity="0.94" />
    <text x="280" y="148" text-anchor="middle" font-size="13" font-weight="800" fill="${theme.accent}">${esc(place)}</text>
    <rect x="174" y="288" width="212" height="18" rx="9" fill="${theme.accent}" fill-opacity="0.14" />
  `;
}

function renderSceneSvg(scene, { foundIds = new Set(), hintTargetId = '' } = {}) {
  const theme = sceneTheme(scene);
  const targetsHtml = scene.targets.map((t, i) => {
    const pos = OBJECT_COORDS[i % OBJECT_COORDS.length];
    const found = foundIds.has(t.id);
    const hinted = hintTargetId === t.id;
    return `<g class="gm2-hotspot" data-scene-target="${esc(t.id)}" role="button" tabindex="0" aria-label="${esc(t.label)} (${esc(t.hint)})">
      ${drawNaturalObject(t.label, pos.x, pos.y, theme.accent, found, hinted)}
    </g>`;
  }).join('');

  return `<div class="gm2-scene-wrap">
    <svg class="gm2-scene-svg" viewBox="0 0 560 320" role="img" aria-label="${esc(scene.title)} 숨은그림 장면">
      ${renderBackdrop(theme, scene.place)}
      ${targetsHtml}
    </svg>
  </div>`;
}

export function render() {
  ensureGm2Css();
  return `<div class="page gm2-page" id="gm2-hidden-root"></div>`;
}

export function mount(root, ctx) {
  clearStaleToasts();
  let sceneIdx = 0;
  let subtitleMode = false;
  let showLipCue = false;
  let stepIdx = 0;
  let foundIds = new Set();
  let hintTargetId = '';
  let firstTryHits = 0;
  let hadMissThisTarget = false;
  let missedWords = [];
  let stopAudio = () => {};
  let nextTimer = 0;

  const clearTimers = () => {
    stopAudio();
    stopSpeak();
    clearTimeout(nextTimer);
    nextTimer = 0;
  };

  const currentScene = () => HIDDEN_SCENES[sceneIdx % HIDDEN_SCENES.length];
  const currentTarget = () => {
    const sc = currentScene();
    return sc.targets[stepIdx % sc.targets.length];
  };

  const triggerSoundCue = () => {
    const t = currentTarget();
    if (!t) return;
    stopAudio();
    playSceneSound(t.label, t.cue, { subtitleOnly: subtitleMode });
    const lipBox = root.querySelector('#gm2-hidden-lip');
    stopAudio = speakKo(t.cue, {
      rate: 0.94,
      silentAudio: subtitleMode,
      onFrame: (f) => updateLipGuide(lipBox, f),
      onSyllable: (s) => updateLipGuide(lipBox, null, s),
    });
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
          <div class="gm2-start-art">${renderSceneSvg(sc)}</div>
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
    stepIdx = 0;
    foundIds = new Set();
    hintTargetId = '';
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

    const clueBlock = showLipCue
      ? renderLipGuideHtml(target.cue, { id: 'gm2-hidden-lip', active: true })
      : `<div class="gm2-prompt-card" id="gm2-hidden-cue">“${esc(target.cue)}”</div>`;

    root.querySelector('#gm2-hidden-root').innerHTML = `
      <div class="gm2-grid">
        <section class="gm2-stage-card v4-wash" data-type="talk" aria-label="숨은그림 장면">
          <div class="gm2-stage-top">
            <span class="gm2-tag" data-type="talk">${esc(sc.title)} · 그림 속 사물을 눌러 보세요</span>
            <span class="gm2-best-pill num">찾음 ${foundIds.size} / ${sc.targets.length}</span>
          </div>
          <div id="gm2-hidden-svg">${renderSceneSvg(sc, { foundIds, hintTargetId })}</div>
          <div class="gm2-ctrl-bar">
            <button type="button" class="gm2-ctrl-btn" id="gm2-hidden-replay" data-ripple>
              ${icon(subtitleMode ? 'search' : 'speaker', { size: 'sm', fill: true })}
              <span>${subtitleMode ? '위치 힌트 표시' : '소리 다시 듣기'}</span>
            </button>
            <button type="button" class="gm2-ctrl-btn" id="gm2-hidden-sub" aria-pressed="${subtitleMode || showLipCue}" data-ripple>
              ${icon(showLipCue ? 'lips' : 'chat-text', { size: 'sm' })}
              <span>${showLipCue ? '자막 카드로 보기' : '자막 · 입모양'}</span>
            </button>
          </div>
        </section>

        <section class="gm2-card" aria-label="들린 소리 단서와 수집 도감">
          <h2 class="gm2-h2">${subtitleMode ? '소리 이름 자막 모드' : '방금 들린 소리의 주인공을 찾아보세요'}</h2>
          ${clueBlock}
          <div class="gm2-hw-box__head">
            <span class="gm2-stat-box__label">발견한 소리 도감</span>
            <span class="gm2-stat-box__label num">${foundIds.size} / ${sc.targets.length}</span>
          </div>
          <div class="gm2-found-grid" role="list" aria-label="발견한 소리 도감">
            ${sc.targets.map((t, i) => {
              const found = foundIds.has(t.id);
              const shortCue = t.cue.split(' ')[0];
              return `<div class="gm2-found-slot${found ? ' is-found' : ' is-empty'}" role="listitem">
                <span class="gm2-tile__num num">${found ? icon('check', { size: 'xs' }) : icon('waveform', { size: 'xs' })}</span>
                <span>${found ? `${esc(t.label)} · ${esc(shortCue)}` : `${i + 1}번 소리`}</span>
              </div>`;
            }).join('')}
          </div>
          <div class="gm2-feedback" id="gm2-hidden-fb" role="status" aria-live="polite" hidden></div>
        </section>
      </div>
    `;

    const handlePick = (tid) => {
      if (foundIds.has(tid)) return;
      const fb = root.querySelector('#gm2-hidden-fb');
      const stageEl = root.querySelector('.gm2-stage-card');

      if (tid === target.id) {
        foundIds.add(tid);
        hintTargetId = '';
        if (!hadMissThisTarget) firstTryHits += 1;
        celebrateHit(stageEl);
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
        hintTargetId = target.id;
        if (!missedWords.includes(target.label)) missedWords.push(target.label);
        gentleRetry(stageEl);
        root.querySelector('#gm2-hidden-svg').innerHTML = renderSceneSvg(sc, { foundIds, hintTargetId });
        bindHotspots();
        if (fb) {
          fb.hidden = false;
          fb.className = 'gm2-feedback is-retry';
          fb.innerHTML = `<span>힌트 · ${esc(target.hint)} 쪽 점선 원을 눌러 보세요</span><button type="button" class="btn btn-head-link" id="gm2-hs-again">다시 듣기</button>`;
          fb.querySelector('#gm2-hs-again')?.addEventListener('click', triggerSoundCue);
        }
      }
    };

    const bindHotspots = () => {
      root.querySelectorAll('[data-scene-target]').forEach((g) => {
        g.addEventListener('click', () => handlePick(g.dataset.sceneTarget));
        g.addEventListener('keydown', (e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            handlePick(g.dataset.sceneTarget);
          }
        });
      });
    };

    bindHotspots();
    root.querySelector('#gm2-hidden-replay')?.addEventListener('click', () => {
      haptic('select');
      if (subtitleMode) {
        hintTargetId = target.id;
        root.querySelector('#gm2-hidden-svg').innerHTML = renderSceneSvg(sc, { foundIds, hintTargetId });
        bindHotspots();
        const fb = root.querySelector('#gm2-hidden-fb');
        if (fb) {
          fb.hidden = false;
          fb.className = 'gm2-feedback is-retry';
          fb.textContent = `위치 힌트 · ${target.hint}에 점선 원을 표시했어요`;
        }
      } else {
        triggerSoundCue();
      }
    });
    root.querySelector('#gm2-hidden-sub')?.addEventListener('click', () => {
      showLipCue = !showLipCue;
      subtitleMode = showLipCue;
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
