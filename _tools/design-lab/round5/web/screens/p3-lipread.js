// P3 · 독화 문제 (3D 아래 늘 보이는 플레이어 조작 줄: 다시 보기 · 천천히 · 입 크게 + 보기 설정 시트 + 1.5초 자동 진행)
import {
  button, progress, optionGrid, facePlayerBar,
  getSavedSpeed, setSavedSpeed, getSavedCam, setSavedCam,
  getSavedCaptionOn, getSavedSoundOn, getAutoplayEnabled,
  viewSettingsButton, openViewSettings, icon, enhance, esc,
} from '../components.js';
import { bubbles, waterWave, haptic, shake, staggerIn } from '../motion.js';
import { illust } from './dc2-illust.js';
import { ensurePracticeCSS, LIP_QUESTIONS as BASE_LIP } from './practice-extra.js';
// 시안 문항이 6개라 8문제 한 판으로 이어 붙이고 번호는 1부터 매긴다(안내 문구 '8문제'와 맞춤).
const LIP_QUESTIONS = Array.from({ length: 8 }, (_, i) => ({ ...BASE_LIP[i % BASE_LIP.length], n: i + 1, total: 8 }));
import { prefs } from './dc1-extra.js';
import { beginSession, logAttempt } from '../learn-store.js';
import { mountHead3D } from './practice-3d.js';
import { say, stop as stopTts, preload, getKnownDuration, syncSpeed } from '../tts-play.js';

function renderFallbackStage(item, textGuideMode) {
  if (textGuideMode) {
    return `
      <div class="lip-text-guide" aria-label="입모양 글 안내">
        <p class="t-body">${esc(item.textCue)}</p>
      </div>
    `;
  }
  return `
    <div class="lip-fallback is-wide vis-stacked" role="region" aria-label="3D 얼굴 미지원 안내">
      <div class="lip-fallback__stage">
        ${illust('app-empty-3d')}
      </div>
      <div class="lip-fallback__body">
        <h2 class="lip-fallback__title">3D 얼굴을 열 수 없어요</h2>
        <p class="lip-fallback__text">입모양 글 안내나 소리 듣기로 이어갈 수 있어요.</p>
        <div class="lip-fallback__actions">
          ${button({ label: '입모양 글 안내', variant: 'secondary', id: 'btn-lip-text-guide' })}
          ${button({ label: '소리 듣기', variant: 'primary', href: '#/practice/listen' })}
        </div>
      </div>
    </div>
  `;
}

function renderQuestion(item, { selected, captionOn, speed, camView, fallback, textGuideMode }) {
  if (fallback && !textGuideMode) {
    return `
      <div class="lip-fallback-wrap" data-stagger>
        ${renderFallbackStage(item, false)}
      </div>
    `;
  }

  const shortCap = item.captionHint.split(' · ')[0];
  const stageBlock = fallback
    ? renderFallbackStage(item, true)
    : `
      <div class="lip-canvas-wrap" aria-label="실시간 3D 얼굴 표시 영역">
        <canvas class="lip-canvas" id="lip-3d-canvas"></canvas>
        <div class="lip-loading-state" id="lip-3d-loading" role="status" aria-live="polite">
          <div class="lip-loading-bar">${progress({ value: 0.65, max: 1, size: 'tank', label: '3D 얼굴 준비 중' })}</div>
        </div>
      </div>

      <div class="face-progress-thin" aria-label="입모양 재생 진행">
        ${progress({ value: 0, max: 1, size: 'thin', label: '입모양 재생 진행', id: 'lip-time-bar' })}
      </div>

      ${facePlayerBar({ slowOn: speed === '0.75', zoomOn: camView === 'mouth', idPrefix: 'lip-fp' })}

      ${captionOn ? `<div class="lip-ext-caption" role="region" aria-label="자막 힌트"><span id="lip-caption-text">힌트 · ${esc(shortCap)}</span></div>` : ''}
    `;

  return `
    <div class="lip-body">
      <section class="lip-stage-col" data-stagger aria-label="실시간 3D 입모양">
        <h1 class="listen-q only-mobile">입모양을 보고 골라 보세요</h1>
        ${stageBlock}
      </section>

      <section class="lip-answer-col" data-stagger aria-label="낱말 보기 선택">
        <h1 class="listen-q only-pc" style="text-align:left">입모양을 보고 골라 보세요</h1>
        ${optionGrid(item.options, { numbered: true, selected, label: '낱말 보기 선택' })}
        <div id="lip-feedback" class="feedback" role="status" aria-live="polite" hidden></div>
      </section>
    </div>
  `;
}

export function render() {
  ensurePracticeCSS();
  const first = LIP_QUESTIONS[0];
  return `<div class="page lip-page">
    <div id="lip-slot">${renderQuestion(first, {
      selected: '',
      captionOn: getSavedCaptionOn(true),
      speed: getSavedSpeed(prefs().slow ? '0.75' : '1'),
      camView: getSavedCam('mouth'),
      fallback: false,
      textGuideMode: false,
    })}</div>
  </div>`;
}

export function mount(root, ctx) {
  beginSession('lips');
  let idx = 0;
  let speed = getSavedSpeed(prefs().slow ? '0.75' : '1');
  let camView = getSavedCam('mouth');
  let captionOn = getSavedCaptionOn(true);
  let soundOn = getSavedSoundOn(false);
  let selected = '';
  let judged = false;
  let isFallback = ctx.query.get('no3d') === '1';
  let textGuideMode = false;
  let cleanSlot = null;
  let headCtl = null;
  let autoTimer = 0;
  let disposed = false;
  preload(LIP_QUESTIONS.map((x) => x.answer));

  const syncPlayerBarUI = () => {
    const slowBtn = root.querySelector('#lip-fp-slow');
    const zoomBtn = root.querySelector('#lip-fp-zoom');
    if (slowBtn) {
      const on = speed === '0.75';
      slowBtn.classList.toggle('is-on', on);
      slowBtn.setAttribute('aria-pressed', String(on));
    }
    if (zoomBtn) {
      const on = camView === 'mouth';
      zoomBtn.classList.toggle('is-on', on);
      zoomBtn.setAttribute('aria-pressed', String(on));
    }
  };

  const openVset = () => {
    openViewSettings({
      title: '보기 설정',
      speed,
      onSpeed(v) {
        speed = v;
        syncPlayerBarUI();
        haptic('select');
      },
      cam: camView,
      onCam(v) {
        camView = v;
        syncPlayerBarUI();
        haptic('select');
        headCtl?.setCamera(camView);
      },
      captionOn,
      onCaptionOn(on) {
        captionOn = on;
        haptic('select');
        rerender();
      },
      soundOn,
      onSoundOn(on) {
        soundOn = on;
        haptic('select');
      },
    });
  };

  let vsetBound = false;
  const syncFocusChrome = () => {
    const showFallbackChrome = isFallback && !textGuideMode;
    ctx.setFocusFallback?.(showFallbackChrome);
    if (isFallback) {
      ctx.setFocusExtra('');
      vsetBound = false;
    } else if (!vsetBound) {
      const ex = ctx.setFocusExtra(viewSettingsButton({ id: 'btn-lip-vset' }));
      ex?.querySelector('#btn-lip-vset')?.addEventListener('click', openVset);
      vsetBound = true;
    }
  };

  const disposeHead = () => {
    if (headCtl) {
      headCtl.dispose();
      headCtl = null;
    }
  };

  const advanceNext = () => {
    clearTimeout(autoTimer);
    autoTimer = 0;
    if (idx < LIP_QUESTIONS.length - 1) {
      idx += 1;
      judged = false;
      selected = '';
      rerender();
    } else {
      ctx.go('#/practice/complete?from=lipread');
    }
  };

  function rerender() {
    const item = LIP_QUESTIONS[idx];
    disposeHead();
    const slot = root.querySelector('#lip-slot');
    if (!slot) return;
    if (cleanSlot) { cleanSlot(); cleanSlot = null; }
    slot.innerHTML = renderQuestion(item, {
      selected, captionOn, speed, camView, fallback: isFallback, textGuideMode,
    });
    cleanSlot = enhance(slot);
    bindCurrent();
  }

  function bindCurrent() {
    const item = LIP_QUESTIONS[idx];
    syncFocusChrome();
    ctx.setFocusProgress(item.n, item.total);

    const canvas = root.querySelector('#lip-3d-canvas');
    const loadingEl = root.querySelector('#lip-3d-loading');
    const timeBar = root.querySelector('#lip-time-bar');
    const fb = root.querySelector('#lip-feedback');
    const tiles = [...root.querySelectorAll('.opt')];

    const playNow = () => {
      if (timeBar) timeBar.style.setProperty('--p', 0);
      const rate = Number(speed) || 1;
      const tr = headCtl?.getTrack?.();
      if (soundOn) {
        const known = getKnownDuration(item.answer);
        const effSpeed = (tr && known > 0) ? syncSpeed(tr.duration, known, rate) : rate;
        if (headCtl) headCtl.play(effSpeed);
        say(item.answer, { rate });
      } else if (headCtl) {
        headCtl.play(rate);
      }
    };

    const toggleSlow = () => {
      speed = speed === '0.75' ? '1' : '0.75';
      setSavedSpeed(speed);
      syncPlayerBarUI();
      haptic('select');
      playNow();
    };

    const toggleZoom = () => {
      camView = camView === 'mouth' ? 'front' : 'mouth';
      setSavedCam(camView);
      syncPlayerBarUI();
      haptic('select');
      headCtl?.setCamera(camView);
    };

    if (!isFallback && canvas) {
      headCtl = mountHead3D(canvas, {
        text: item.answer,
        camera: camView,
        onState(st) {
          if (disposed) return;
          if (st === 'ready') {
            if (loadingEl) loadingEl.hidden = true;
            if (getAutoplayEnabled()) playNow();
          } else if (st === 'fail') {
            isFallback = true;
            rerender();
          }
        },
        onProgress({ u }) {
          if (timeBar) timeBar.style.setProperty('--p', u);
        },
      });
    }

    root.querySelector('#lip-fp-replay')?.addEventListener('click', () => { haptic('select'); playNow(); });
    root.querySelector('#lip-fp-slow')?.addEventListener('click', toggleSlow);
    root.querySelector('#lip-fp-zoom')?.addEventListener('click', toggleZoom);

    root.querySelector('#btn-lip-text-guide')?.addEventListener('click', () => {
      textGuideMode = true;
      rerender();
    });

    const pickAndJudge = (tile) => {
      if (judged || !tile) return;
      selected = tile.dataset.opt;
      judged = true;
      const ok = selected === item.answer;
      logAttempt({ kind: 'lips', item: item.answer, chosen: selected, ok, options: item.options, extra: { speed: Number(speed) || 1 } });
      tiles.forEach((t) => {
        t.disabled = true;
        t.classList.remove('is-selected');
        const v = t.dataset.opt;
        if (ok && v === item.answer) {
          t.classList.add('is-correct');
          bubbles(t, { count: 10 });
        } else if (!ok && v === selected) {
          t.classList.add('is-wrong');
          const m = t.querySelector('.opt__mark');
          if (m) m.innerHTML = icon('x', { size: 'xs' });
          waterWave(t);
          shake(t);
        } else if (!ok && v === item.answer) {
          t.classList.add('is-reveal');
        }
      });
      haptic(ok ? 'ok' : 'err');
      if (fb) {
        fb.hidden = false;
        fb.className = `feedback ${ok ? 'is-ok' : 'is-err'}`;
        fb.innerHTML = `${icon(ok ? 'check-circle' : 'x-circle', { size: 'sm', fill: true })}<span>${esc(ok ? `맞았어요! ${item.tip}` : `정답은 '${item.answer}'예요.`)}</span>`;
      }
      autoTimer = window.setTimeout(advanceNext, 1500);
    };

    tiles.forEach((t) => t.addEventListener('click', () => pickAndJudge(t)));

    root._lipKey = (e) => {
      if (document.querySelector('#overlay-root .scrim')) return;
      const tag = document.activeElement?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      const k = e.key.toLowerCase();
      if (e.code === 'Space' || k === 'r') { e.preventDefault(); playNow(); }
      else if (k === 's') { e.preventDefault(); toggleSlow(); }
      else if (k === 'z') { e.preventDefault(); toggleZoom(); }
      else if (e.key >= '1' && e.key <= '4') { pickAndJudge(tiles[Number(e.key) - 1]); }
      else if (e.key === 'Enter' && judged) { e.preventDefault(); advanceNext(); }
    };
  }

  if (isFallback) rerender();
  else bindCurrent();
  staggerIn(root);

  const onKey = (e) => root._lipKey?.(e);
  document.addEventListener('keydown', onKey);

  return () => {
    disposed = true;
    stopTts();
    clearTimeout(autoTimer);
    disposeHead();
    document.removeEventListener('keydown', onKey);
    if (cleanSlot) cleanSlot();
  };
}
