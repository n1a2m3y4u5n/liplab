// P4 · 독화 비교 · 아무 말 입모양 (3D 아래 늘 보이는 플레이어 조작 줄: 다시 보기 · 천천히 · 입 크게 + 보기 설정 시트)
import {
  appHeader, card, button, field, segmented, facePlayerBar,
  getSavedSpeed, setSavedSpeed, getSavedCam, setSavedCam, getAutoplayEnabled,
  viewSettingsButton, openViewSettings, progress, enhance, esc,
} from '../components.js';
import { staggerIn, haptic } from '../motion.js';
import { illust } from './dc2-illust.js';
import { ensurePracticeCSS, LIP_COMPARE_PAIRS, LIP_QUICK_PHRASES } from './practice-extra.js';
import { prefs } from './dc1-extra.js';
import { mountHead3D, buildMouthTrack } from './practice-3d.js';
import { say, stop as stopTts, getKnownDuration, syncSpeed } from '../tts-play.js';

const MODE_OPTS = [
  { value: 'compare', label: '나란히 비교' },
  { value: 'say', label: '아무 말 입모양' },
];
const CAM_OPTS = [
  { value: 'mouth', label: '입 크게' },
  { value: 'front', label: '정면' },
  { value: 'side', label: '옆모습' },
];

function shortNote(note) {
  const first = String(note || '').split('.')[0].trim();
  return first ? `${first}.` : '';
}

function renderCompareView(pair, { speed, cam, fallback }) {
  const pairBtns = LIP_COMPARE_PAIRS.map((p) => `
    <button type="button" class="p4-pair-btn" data-pair="${esc(p.id)}" aria-pressed="${p.id === pair.id}">
      <span>${esc(p.a)} · ${esc(p.b)}</span>
    </button>
  `).join('');

  const leftPanel = card({
    body: `<div class="p4-pair-grid" role="group" aria-label="비교할 소리 짝 고르기">${pairBtns}</div>`,
    label: '비교할 소리 선택',
  });

  const rightStage = fallback
    ? `
      <div class="lip-fallback" role="region" aria-label="3D 얼굴 미지원 안내">
        ${illust('app-empty-3d')}
        <h2 class="lip-fallback__title">3D 얼굴을 열 수 없어요</h2>
        <p class="lip-fallback__text">${esc(shortNote(pair.note))}</p>
        <div class="lip-fallback__actions">
          ${button({ label: '소리 듣기', variant: 'primary', href: '#/practice/listen' })}
        </div>
      </div>
    `
    : `
      <div class="p4-dual-stage">
        <div class="p4-stage-card" id="p4-card-a">
          <p class="p4-syll-title">${esc(pair.a)}</p>
          <div class="lip-canvas-wrap">
            <canvas class="lip-canvas" id="p4-canvas-a"></canvas>
            <div class="lip-loading-state" id="p4-load-a">
              <div class="lip-loading-bar">${progress({ value: 0.65, max: 1, size: 'tank', label: '3D 얼굴 준비 중' })}</div>
            </div>
          </div>
        </div>
        <div class="p4-stage-card" id="p4-card-b">
          <p class="p4-syll-title">${esc(pair.b)}</p>
          <div class="lip-canvas-wrap">
            <canvas class="lip-canvas" id="p4-canvas-b"></canvas>
            <div class="lip-loading-state" id="p4-load-b">
              <div class="lip-loading-bar">${progress({ value: 0.65, max: 1, size: 'tank', label: '3D 얼굴 준비 중' })}</div>
            </div>
          </div>
        </div>
      </div>
      ${facePlayerBar({ slowOn: speed === '0.75', zoomOn: cam === 'mouth', idPrefix: 'p4-fp' })}
      <p class="p4-note-pill">${esc(shortNote(pair.note))}</p>
    `;

  return `
    <div class="p4-layout">
      <div class="prac-stack" data-stagger>
        ${rightStage}
      </div>
      <div data-stagger>${leftPanel}</div>
    </div>
  `;
}

function renderSayView({ sayText, speed, cam, fallback }) {
  const track = buildMouthTrack(sayText);
  const chars = track.syllables.map((s, i) => `<span class="p4-syll-char" data-syl="${i}">${esc(s.text)}</span>`).join('');

  const leftPanel = card({
    body: `
      <div class="prac-card-body">
        ${field({ label: '문장 또는 낱말', placeholder: '예: 처방전은 어디서 받나요?', value: sayText, id: 'p4-say-input' })}
        ${button({ label: '입모양 보기', variant: 'primary', icon: 'play', id: 'btn-p4-say-go' })}
      </div>
    `,
    label: '아무 말 입력',
  });

  const rightPanel = fallback
    ? `
      <div class="lip-fallback" role="region" aria-label="3D 얼굴 미지원 안내">
        ${illust('app-empty-3d')}
        <h2 class="lip-fallback__title">3D 얼굴을 열 수 없어요</h2>
        <p class="lip-fallback__text">큰 글씨 카드로 바로 보여 줄 수 있어요.</p>
        <div class="lip-fallback__actions">
          ${button({ label: '큰 글씨 카드', variant: 'primary', href: `#/cards/show?text=${encodeURIComponent(sayText)}` })}
        </div>
      </div>
    `
    : card({
      body: `
        <div class="prac-card-body">
          <div class="lip-canvas-wrap" style="height:260px" id="p4-say-stage">
            <canvas class="lip-canvas" id="p4-canvas-say"></canvas>
            <div class="lip-loading-state" id="p4-load-say">
              <div class="lip-loading-bar">${progress({ value: 0.65, max: 1, size: 'tank', label: '3D 얼굴 준비 중' })}</div>
            </div>
          </div>
          <div class="face-progress-thin" aria-label="입모양 재생 진행">
            ${progress({ value: 0, max: 1, size: 'thin', label: '입모양 재생 진행', id: 'p4-say-bar' })}
          </div>
          ${facePlayerBar({ slowOn: speed === '0.75', zoomOn: cam === 'mouth', idPrefix: 'p4-say-fp' })}
          <div class="p4-syll-strip" id="p4-syll-strip" aria-label="현재 말하는 음절">${chars || '<span class="p4-syll-char is-now">말을 입력해 보세요</span>'}</div>
        </div>
      `,
      label: '아무 말 3D 입모양 무대',
    });

  return `
    <div class="p4-layout">
      <div data-stagger>${leftPanel}</div>
      <div data-stagger>${rightPanel}</div>
    </div>
  `;
}

export function render(ctx) {
  ensurePracticeCSS();
  const mode = ctx.query.get('mode') === 'say' ? 'say' : 'compare';
  const pair = LIP_COMPARE_PAIRS[0];
  const speed = getSavedSpeed(prefs().slow ? '0.75' : '1');
  const cam = getSavedCam('mouth');
  return `<div class="page">
    ${appHeader({
      title: mode === 'say' ? '아무 말 입모양' : '독화 비교',
      back: '#/practice',
      settings: false,
      actions: viewSettingsButton({ id: 'btn-p4-vset' }),
    })}

    <div id="p4-slot">
      ${mode === 'say'
        ? renderSayView({ sayText: '천천히 말해 주세요', speed, cam, fallback: false })
        : renderCompareView(pair, { speed, cam, fallback: false })}
    </div>
  </div>`;
}

export function mount(root, ctx) {
  let mode = ctx.query.get('mode') === 'say' ? 'say' : 'compare';
  let pairId = LIP_COMPARE_PAIRS[0].id;
  let cam = getSavedCam('mouth');
  let speed = getSavedSpeed(prefs().slow ? '0.75' : '1');
  let sayText = '천천히 말해 주세요';
  let fallback = ctx.query.get('no3d') === '1';
  let cleanSlot = null;
  let ctls = [];
  let disposed = false;

  const slot = root.querySelector('#p4-slot');
  const titleEl = root.querySelector('.app-header__title');

  const disposeCtls = () => {
    ctls.forEach((c) => c?.dispose?.());
    ctls = [];
  };

  const syncPlayerBarUI = () => {
    const prefix = mode === 'say' ? 'p4-say-fp' : 'p4-fp';
    const slowBtn = root.querySelector(`#${prefix}-slow`);
    const zoomBtn = root.querySelector(`#${prefix}-zoom`);
    if (slowBtn) {
      const on = speed === '0.75';
      slowBtn.classList.toggle('is-on', on);
      slowBtn.setAttribute('aria-pressed', String(on));
    }
    if (zoomBtn) {
      const on = cam === 'mouth';
      zoomBtn.classList.toggle('is-on', on);
      zoomBtn.setAttribute('aria-pressed', String(on));
    }
  };

  function openVset() {
    const quickHtml = mode === 'say'
      ? `<div class="vset-group"><span class="vset-label">자주 보는 말</span><div class="p4-quick-row">${LIP_QUICK_PHRASES.map((q) => `<button type="button" class="btn btn-secondary" data-vset-quick="${esc(q)}">${esc(q)}</button>`).join('')}</div></div>`
      : '';
    openViewSettings({
      title: '보기 설정',
      speed,
      onSpeed(v) {
        speed = v;
        syncPlayerBarUI();
        haptic('select');
      },
      cam,
      camOpts: CAM_OPTS,
      onCam(v) {
        cam = v;
        setSavedCam(cam);
        syncPlayerBarUI();
        haptic('select');
        ctls.forEach((c) => c?.setCamera(cam));
      },
      extraHtml: `
        <div class="vset-group">
          <span class="vset-label">도구 방식</span>
          ${segmented({ options: MODE_OPTS, value: mode, label: '독화 도구 선택', block: true, id: 'vset-p4-mode' })}
        </div>
        ${quickHtml}
      `,
      onMount(scrim, close) {
        scrim.querySelector('#vset-p4-mode')?.addEventListener('seg:change', (e) => {
          mode = e.detail.value === 'say' ? 'say' : 'compare';
          haptic('select');
          if (titleEl) titleEl.textContent = mode === 'say' ? '아무 말 입모양' : '독화 비교';
          close();
          rerender();
        });
        scrim.querySelectorAll('[data-vset-quick]').forEach((b) => {
          b.addEventListener('click', () => {
            sayText = b.dataset.vsetQuick;
            haptic('select');
            close();
            rerender();
          });
        });
      },
    });
  }

  root.querySelector('#btn-p4-vset')?.addEventListener('click', openVset);

  function rerender() {
    disposeCtls();
    if (cleanSlot) { cleanSlot(); cleanSlot = null; }
    const pair = LIP_COMPARE_PAIRS.find((p) => p.id === pairId) ?? LIP_COMPARE_PAIRS[0];
    slot.innerHTML = mode === 'say'
      ? renderSayView({ sayText, speed, cam, fallback })
      : renderCompareView(pair, { speed, cam, fallback });
    cleanSlot = enhance(slot);
    bindSlot();
  }

  function bindSlot() {
    const pair = LIP_COMPARE_PAIRS.find((p) => p.id === pairId) ?? LIP_COMPARE_PAIRS[0];
    const playRate = () => Number(speed) || 1;

    const replayAll = () => {
      ctls.forEach((c) => c?.play(playRate()));
    };
    const toggleSlow = () => {
      speed = speed === '0.75' ? '1' : '0.75';
      setSavedSpeed(speed);
      syncPlayerBarUI();
      haptic('select');
      replayAll();
    };
    const toggleZoom = () => {
      cam = cam === 'mouth' ? 'front' : 'mouth';
      setSavedCam(cam);
      syncPlayerBarUI();
      haptic('select');
      ctls.forEach((c) => c?.setCamera(cam));
    };

    root._p4Key = (e) => {
      if (document.querySelector('#overlay-root .scrim')) return;
      const tag = document.activeElement?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      const k = e.key.toLowerCase();
      if (k === 'r') { e.preventDefault(); replayAll(); }
      else if (k === 's') { e.preventDefault(); toggleSlow(); }
      else if (k === 'z') { e.preventDefault(); toggleZoom(); }
    };

    if (mode === 'compare') {
      root.querySelectorAll('.p4-pair-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
          pairId = btn.dataset.pair;
          haptic('select');
          rerender();
        });
      });

      if (!fallback) {
        const cvA = root.querySelector('#p4-canvas-a');
        const cvB = root.querySelector('#p4-canvas-b');
        const ldA = root.querySelector('#p4-load-a');
        const ldB = root.querySelector('#p4-load-b');

        const onFail = () => {
          if (disposed || fallback) return;
          fallback = true;
          rerender();
        };

        let readyA = false;
        let readyB = false;
        let didAuto = false;
        let cA = null;
        let cB = null;
        const maybeAutoPlay = () => {
          if (!disposed && !didAuto && readyA && readyB && getAutoplayEnabled()) {
            didAuto = true;
            cA?.play(playRate());
            cB?.play(playRate());
          }
        };

        cA = cvA ? mountHead3D(cvA, {
          text: pair.a, camera: cam,
          onState(s) {
            if (s === 'ready') { if (ldA) ldA.hidden = true; readyA = true; maybeAutoPlay(); }
            else if (s === 'fail') onFail();
          },
        }) : null;
        cB = cvB ? mountHead3D(cvB, {
          text: pair.b, camera: cam,
          onState(s) {
            if (s === 'ready') { if (ldB) ldB.hidden = true; readyB = true; maybeAutoPlay(); }
            else if (s === 'fail') onFail();
          },
        }) : null;
        ctls = [cA, cB];

        const playSide = (ctl, text) => {
          const rate = playRate();
          const tr = ctl?.getTrack?.();
          const known = getKnownDuration(text);
          ctl?.play((tr && known > 0) ? syncSpeed(tr.duration, known, rate) : rate);
          say(text, { rate });
        };

        root.querySelector('#p4-card-a')?.addEventListener('click', () => playSide(cA, pair.a));
        root.querySelector('#p4-card-b')?.addEventListener('click', () => playSide(cB, pair.b));
        root.querySelector('#p4-fp-replay')?.addEventListener('click', () => { haptic('select'); replayAll(); });
        root.querySelector('#p4-fp-slow')?.addEventListener('click', toggleSlow);
        root.querySelector('#p4-fp-zoom')?.addEventListener('click', toggleZoom);
      }
    } else {
      const input = root.querySelector('#p4-say-input');
      const bar = root.querySelector('#p4-say-bar');
      const strip = root.querySelector('#p4-syll-strip');
      const cvSay = root.querySelector('#p4-canvas-say');
      const ldSay = root.querySelector('#p4-load-say');

      let ctlSay = null;
      if (!fallback && cvSay) {
        ctlSay = mountHead3D(cvSay, {
          text: sayText,
          camera: cam,
          onState(s) {
            if (disposed) return;
            if (s === 'ready') {
              if (ldSay) ldSay.hidden = true;
              if (getAutoplayEnabled()) ctlSay?.play(playRate());
            } else if (s === 'fail') {
              fallback = true;
              rerender();
            }
          },
          onProgress({ u, syl }) {
            if (bar) bar.style.setProperty('--p', u);
            strip?.querySelectorAll('[data-syl]').forEach((el) => {
              el.classList.toggle('is-now', Number(el.dataset.syl) === syl);
            });
          },
        });
        ctls = [ctlSay];
      }

      const playSayAudio = (txt) => {
        const rate = playRate();
        const tr = ctlSay?.getTrack?.();
        const known = getKnownDuration(txt);
        ctlSay?.play((tr && known > 0) ? syncSpeed(tr.duration, known, rate) : rate);
        say(txt, { rate });
      };

      const runSay = (txt) => {
        sayText = (txt || '').trim() || '천천히 말해 주세요';
        if (input) input.value = sayText;
        if (ctlSay) {
          const tr = ctlSay.setText(sayText);
          if (strip) {
            strip.innerHTML = tr.syllables.map((s, i) => `<span class="p4-syll-char" data-syl="${i}">${esc(s.text)}</span>`).join('');
          }
          if (bar) bar.style.setProperty('--p', 0);
          playSayAudio(sayText);
        } else {
          rerender();
        }
      };

      root.querySelector('#btn-p4-say-go')?.addEventListener('click', () => runSay(input?.value));
      root.querySelector('#p4-say-stage')?.addEventListener('click', () => { if (bar) bar.style.setProperty('--p', 0); playSayAudio(sayText); });
      root.querySelector('#p4-say-fp-replay')?.addEventListener('click', () => { haptic('select'); if (bar) bar.style.setProperty('--p', 0); playSayAudio(sayText); });
      root.querySelector('#p4-say-fp-slow')?.addEventListener('click', toggleSlow);
      root.querySelector('#p4-say-fp-zoom')?.addEventListener('click', toggleZoom);
    }
  }

  const onKey = (e) => root._p4Key?.(e);
  document.addEventListener('keydown', onKey);

  if (fallback) rerender();
  else bindSlot();
  staggerIn(root);

  return () => {
    disposed = true;
    stopTts();
    disposeCtls();
    document.removeEventListener('keydown', onKey);
    if (cleanSlot) cleanSlot();
  };
}
