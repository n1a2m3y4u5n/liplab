// P9-4 · 내 상황 대화 연습 (P6 대화 포함)
// - 3D 아래 늘 보이는 플레이어 조작 줄: 다시 보기(R) · 천천히 0.75배(S) · 입 크게(Z)
// - 얇은 진행선(중복 시간 표시 제거) · 답하기 전 자막 핵심 낱말/전체 가림 → 답한 뒤 전체 공개
import {
  card, button, progress, facePlayerBar,
  getSavedSpeed, setSavedSpeed, getSavedCam, setSavedCam,
  getSavedCaption, setSavedCaption, getAutoplayEnabled,
  viewSettingsButton, openViewSettings, icon, toast, enhance, esc,
} from '../components.js';
import { bubbles, waterWave, haptic, setRecording, staggerIn, reducedMotion } from '../motion.js';
import { illust } from './dc2-illust.js';
import { ensurePracticeCSS } from './practice-extra.js';
import { prefs } from './dc1-extra.js';
import { mountHead3D } from './practice-3d.js';
import {
  ensureP9CSS, p9State, getActiveTurns, toInitialHint, toggleHardWord,
} from './p9-data.js';
import { say, stop as stopTts, preload, getKnownDuration, syncSpeed } from '../tts-play.js';
import { beginSession, logAttempt } from '../learn-store.js';

function renderHardWordCaption(text, hardWords = []) {
  if (!hardWords.length) return esc(text);
  let html = esc(text);
  hardWords.forEach((word) => {
    const ew = esc(word);
    if (!html.includes(ew)) return;
    const saved = p9State.bookmarked.has(word);
    html = html.replace(
      ew,
      `<button type="button" class="p9-hard-word${saved ? ' is-saved' : ''}" data-hard-word="${ew}" aria-pressed="${saved}">${ew}</button>`,
    );
  });
  return html;
}

/** 답하기 전 자막 스포일러 방지: 핵심 낱말을 ○○○로 가린다 */
function renderMaskedCaption(turn, captionStep) {
  if (captionStep === 'hide') {
    return '자막 가림 · 답한 뒤 열려요';
  }
  const text = String(turn.text || '');
  const targets = [...(turn.hardWords || [])];
  const bestOpt = turn.quiz?.options?.[turn.quiz?.best];
  if (!targets.length && bestOpt && text.includes(bestOpt)) {
    targets.push(bestOpt);
  }
  if (!targets.length) {
    return esc(toInitialHint(text));
  }
  let html = esc(text);
  let masked = false;
  targets.forEach((word) => {
    const ew = esc(word);
    if (!ew || !html.includes(ew)) return;
    const circles = '○'.repeat(Math.max(2, [...word.replace(/\s+/g, '')].length));
    html = html.split(ew).join(`<span class="p9-mask-blank" aria-label="가려진 핵심 낱말">${circles}</span>`);
    masked = true;
  });
  return masked ? html : esc(toInitialHint(text));
}

function renderFacePanel(turn, { fallback, speed, camView }) {
  const isOther = turn.speaker === 'other';
  const stageBody = fallback
    ? `
      <div class="lip-fallback" role="region" aria-label="3D 얼굴 미지원 안내">
        <div class="lip-fallback__stage">
          ${illust('app-empty-3d')}
        </div>
        <p class="lip-fallback__title">3D 얼굴을 열 수 없어요</p>
      </div>
    `
    : `
      <div class="lip-canvas-wrap" id="p9-3d-stage" aria-label="실시간 3D 얼굴 무대">
        <canvas class="lip-canvas" id="p9-3d-canvas"></canvas>
        <div class="lip-loading-state" id="p9-3d-loading" role="status" aria-live="polite">
          <div class="lip-loading-bar">${progress({ value: 0.65, max: 1, size: 'tank', label: '3D 얼굴 준비 중' })}</div>
        </div>
      </div>

      <div class="face-progress-thin" aria-label="대화 재생 진행">
        ${progress({ value: 0, max: 1, size: 'thin', label: '대화 재생 진행', id: 'p9-time-bar' })}
      </div>

      ${facePlayerBar({ slowOn: speed === '0.75', zoomOn: camView === 'mouth', idPrefix: 'p9-fp' })}
    `;

  return `
    <section class="p9-face-col" data-stagger aria-label="상대 3D 얼굴과 음성 재생">
      <div class="p9-face-head">
        <span class="p9-turn-pill ${isOther ? 'is-other' : 'is-me'}">
          ${icon(isOther ? 'ear' : 'mic', { size: 'xs' })}
          <span>${esc(isOther ? `${p9State.role || turn.speakerName} · ${turn.stage}` : `내 차례 · ${turn.stage}`)}</span>
        </span>
      </div>
      ${stageBody}
    </section>
  `;
}

function renderOtherTurn(turn, { captionStep, selectedOpt, judged }) {
  const capContent = judged
    ? renderHardWordCaption(turn.text, turn.hardWords)
    : renderMaskedCaption(turn, captionStep);
  const isHiddenStyle = !judged && captionStep === 'hide';

  const quizHtml = turn.quiz.options.map((opt, i) => {
    let cls = '';
    if (!judged && selectedOpt === i) cls = ' is-selected';
    else if (judged && i === turn.quiz.best && selectedOpt === i) cls = ' is-correct';
    else if (judged && i === selectedOpt && i !== turn.quiz.best) cls = ' is-wrong';
    else if (judged && i === turn.quiz.best) cls = ' is-reveal';
    return `
      <button type="button" class="p9-quiz-opt${cls}" data-qopt="${i}" ${judged ? 'disabled' : ''} aria-pressed="${selectedOpt === i}" data-ripple>
        <span>${esc(opt)}</span>
        ${judged && i === turn.quiz.best ? icon('check-circle', { size: 'sm', fill: true }) : ''}
      </button>
    `;
  }).join('');

  const ok = judged && selectedOpt === turn.quiz.best;

  return `
    <section class="p9-play-col" data-stagger aria-label="상대 차례 이해 확인">
      ${card({
        body: `
          <div class="prac-card-body">
            <div class="p9-caption-box${isHiddenStyle ? ' is-hidden' : ''}" role="region" aria-live="polite" aria-label="상대 말 자막">
              <span>${capContent}</span>
            </div>
            <div>
              <h2 class="card-title is-md" style="margin-bottom:10px">${esc(turn.quiz.question)}</h2>
              <div class="p9-quiz-opts" role="group" aria-label="이해 확인 보기">${quizHtml}</div>
            </div>
            ${judged ? `
              <div class="feedback ${ok ? 'is-ok' : 'is-err'}" role="status" aria-live="polite">
                ${icon(ok ? 'check-circle' : 'info', { size: 'sm', fill: true })}
                <span>${esc(turn.quiz.note)}</span>
              </div>
            ` : ''}
            <button type="button" class="v4-repair-btn" id="btn-p9-repair" data-ripple>
              ${icon('replay', { size: 'sm' })}
              <span>못 들었어요 · 다시 말해 주세요</span>
            </button>
          </div>
        `,
        label: '상대 차례',
      })}
    </section>
  `;
}

function renderMyTurn(turn, { recording, hasAttempt }) {
  const showUserTrace = recording || hasAttempt;
  const micLabel = recording ? '멈추기' : (hasAttempt ? '다시 말하기' : '말하기 시작');
  const micCls = `btn btn-mic${recording ? ' is-recording' : (hasAttempt ? ' is-done' : ' btn-primary')}`;
  const cardHref = `#/cards/show?text=${encodeURIComponent(turn.text)}`;

  const pitchSvg = `
    <div class="speak-pitch-card" aria-label="참고 높낮이 선">
      <div class="speak-chart-wrap">
        <div class="speak-yaxis" aria-hidden="true">
          <span>높음</span>
          <span>보통</span>
          <span>낮음</span>
        </div>
        <svg class="speak-pitch-svg" viewBox="60 36 652 246" fill="none" role="img" aria-label="참고 높낮이 띠와 내 목소리 높낮이 선">
          <line x1="60" y1="54" x2="708" y2="54" stroke="var(--c-line-soft)" stroke-width="1.5" />
          <line x1="60" y1="160" x2="708" y2="160" stroke="var(--c-subtle)" stroke-width="1.5" />
          <line x1="60" y1="266" x2="708" y2="266" stroke="var(--c-line-soft)" stroke-width="1.5" />
          <path d="${turn.bandPath}" fill="var(--c-accent-fill)" />
          <path d="${turn.targetPath}" stroke="var(--c-line)" stroke-width="3.5" stroke-dasharray="9 9" stroke-linecap="round" />
          ${showUserTrace ? `<path id="p9-user-pitch" d="${turn.userPath}" pathLength="1" stroke="var(--c-accent)" stroke-width="5" stroke-linecap="round" />` : ''}
        </svg>
      </div>
      <div class="speak-xaxis" aria-hidden="true">
        <span>${esc(turn.pitchParts?.[0] || '')}</span>
        <span>${esc(turn.pitchParts?.[1] || '')}</span>
        <span>${esc(turn.pitchParts?.[2] || '')}</span>
      </div>
    </div>
  `;

  return `
    <section class="p9-play-col" data-stagger aria-label="내 차례 말하기">
      ${card({
        body: `
          <div class="prac-card-body">
            <div class="p9-my-sentence" lang="ko">${esc(turn.text)}</div>
            ${pitchSvg}
            <div class="p9-my-actions">
              <div class="p9-my-subrow">
                <button type="button" class="${micCls}" id="btn-p9-mic" aria-pressed="${recording}">
                  ${icon('mic', { size: 'sm', fill: true })}
                  <span>${esc(micLabel)}</span>
                </button>
                ${button({ label: '대화 카드로 보기', variant: 'secondary', icon: 'cards', href: cardHref, id: 'btn-p9-card' })}
              </div>
            </div>
          </div>
        `,
        label: '내 차례 말하기',
      })}
    </section>
  `;
}

function renderPlaySlot(turn, state) {
  const right = turn.speaker === 'other'
    ? renderOtherTurn(turn, state)
    : renderMyTurn(turn, state);
  return `<div class="p9-play-grid">${renderFacePanel(turn, state)}${right}</div>`;
}

export function render(ctx) {
  ensurePracticeCSS();
  ensureP9CSS();
  const turns = getActiveTurns();
  const fromSrc = ctx?.query?.get('from');
  const fromPlace = ctx?.query?.get('place');
  const exitEl = document.getElementById('focus-exit');
  if (exitEl) {
    exitEl.setAttribute('href', fromSrc === 'p6'
      ? (fromPlace ? `#/practice/situation?place=${encodeURIComponent(fromPlace)}` : '#/practice/situation')
      : '#/practice/my-situation?made=1');
  }
  const reqTurn = Number(ctx?.query?.get('turn'));
  const startIdx = Number.isInteger(reqTurn) && reqTurn >= 1 && reqTurn <= turns.length ? reqTurn - 1 : 0;
  const turn = turns[startIdx] ?? turns[0];
  const initCap = getSavedCaption(p9State.captionStart || (p9State.mode === 'listen' ? 'hide' : 'initial'));
  const initSpeed = getSavedSpeed(prefs().slow ? '0.75' : '1');
  const initCam = getSavedCam(p9State.mode === 'lips' ? 'mouth' : 'front');
  return `<div class="page p9-play-page">
    <div id="p9-play-slot">${renderPlaySlot(turn, {
      fallback: false,
      speed: initSpeed,
      camView: initCam,
      captionStep: initCap,
      selectedOpt: -1,
      judged: false,
      recording: false,
      hasAttempt: false,
    })}</div>
  </div>`;
}

export function mount(root, ctx) {
  const turns = getActiveTurns();
  beginSession('talk');
  preload(turns.map((t) => t.text));
  const fromSrc = ctx?.query?.get('from');
  const fromPlace = ctx?.query?.get('place');
  const exitEl = document.getElementById('focus-exit');
  if (exitEl) {
    exitEl.setAttribute('href', fromSrc === 'p6'
      ? (fromPlace ? `#/practice/situation?place=${encodeURIComponent(fromPlace)}` : '#/practice/situation')
      : '#/practice/my-situation?made=1');
  }
  const reqTurn = Number(ctx?.query?.get('turn'));
  let idx = Number.isInteger(reqTurn) && reqTurn >= 1 && reqTurn <= turns.length ? reqTurn - 1 : 0;
  let speed = getSavedSpeed(prefs().slow ? '0.75' : '1');
  let camView = getSavedCam(p9State.mode === 'lips' ? 'mouth' : 'front');
  let captionStep = getSavedCaption(p9State.captionStart || (p9State.mode === 'listen' ? 'hide' : 'initial'));
  let selectedOpt = -1;
  let judged = false;
  let recording = false;
  let hasAttempt = false;
  let isFallback = ctx.query.get('no3d') === '1';
  let cleanSlot = null;
  let headCtl = null;
  let recTimer = 0;
  let autoTimer = 0;
  let disposed = false;

  const syncPlayerBarUI = () => {
    const slowBtn = root.querySelector('#p9-fp-slow');
    const zoomBtn = root.querySelector('#p9-fp-zoom');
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

  const advanceNext = () => {
    clearTimeout(autoTimer);
    autoTimer = 0;
    stopRec(false);
    if (idx < turns.length - 1) {
      idx += 1;
      selectedOpt = -1;
      judged = false;
      hasAttempt = false;
      captionStep = getSavedCaption(p9State.captionStart || (p9State.mode === 'listen' ? 'hide' : 'initial'));
      haptic('select');
      rerender();
    } else {
      p9State.completedOnce = true;
      ctx.go('#/practice/my-situation/done');
    }
  };

  const extra = ctx.setFocusExtra(viewSettingsButton({ id: 'btn-p9-vset' }));
  extra?.querySelector('#btn-p9-vset')?.addEventListener('click', () => {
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
      caption: captionStep,
      onCaption(v) {
        captionStep = v;
        haptic('select');
        rerender();
      },
      extraHtml: button({
        label: idx < turns.length - 1 ? '다음 차례로 건너뛰기' : '연습 마치기',
        variant: 'tertiary',
        block: true,
        id: 'btn-p9-vset-skip',
      }),
      onMount(scrim, close) {
        scrim.querySelector('#btn-p9-vset-skip')?.addEventListener('click', () => {
          close();
          advanceNext();
        });
      },
    });
  });

  const disposeHead = () => {
    if (headCtl) {
      headCtl.dispose();
      headCtl = null;
    }
  };

  const stopRec = (finish = false) => {
    if (!recording) return;
    recording = false;
    setRecording(false);
    clearTimeout(recTimer);
    if (finish) {
      hasAttempt = true;
      autoTimer = window.setTimeout(advanceNext, 1500);
    }
    rerender();
  };

  function rerender() {
    disposeHead();
    const slot = root.querySelector('#p9-play-slot');
    if (!slot) return;
    if (cleanSlot) { cleanSlot(); cleanSlot = null; }
    const turn = turns[idx] ?? turns[0];
    slot.innerHTML = renderPlaySlot(turn, {
      fallback: isFallback,
      speed,
      camView,
      captionStep,
      selectedOpt,
      judged,
      recording,
      hasAttempt,
    });
    cleanSlot = enhance(slot);
    bindCurrent();
  }

  function bindCurrent() {
    const turn = turns[idx] ?? turns[0];
    ctx.setFocusProgress(idx + 1, turns.length);

    const canvas = root.querySelector('#p9-3d-canvas');
    const loadingEl = root.querySelector('#p9-3d-loading');
    const timeBar = root.querySelector('#p9-time-bar');

    const playNow = () => {
      if (timeBar) timeBar.style.setProperty('--p', 0);
      const rate = Number(speed) || 1;
      const tr = headCtl?.getTrack?.();
      const known = getKnownDuration(turn.text);
      if (headCtl) headCtl.play((tr && known > 0) ? syncSpeed(tr.duration, known, rate) : rate);
      say(turn.text, { rate });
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
        text: turn.text.slice(0, 18),
        camera: camView,
        onState(st) {
          if (disposed) return;
          if (st === 'ready') {
            if (loadingEl) loadingEl.hidden = true;
            if (turn.speaker === 'other' && getAutoplayEnabled()) playNow();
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

    root.querySelector('#p9-3d-stage')?.addEventListener('click', playNow);
    root.querySelector('#p9-fp-replay')?.addEventListener('click', () => { haptic('select'); playNow(); });
    root.querySelector('#p9-fp-slow')?.addEventListener('click', toggleSlow);
    root.querySelector('#p9-fp-zoom')?.addEventListener('click', toggleZoom);

    root.querySelector('#btn-p9-repair')?.addEventListener('click', () => {
      haptic('select');
      if (captionStep === 'hide') {
        captionStep = 'initial';
        setSavedCaption(captionStep);
      }
      toast('“죄송한데, 천천히 한 번 더 말씀해 주세요.”', { icon: 'chat', duration: 2200 });
      playNow();
      rerender();
    });

    root.querySelectorAll('[data-hard-word]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const word = btn.dataset.hardWord;
        const added = toggleHardWord(word, p9State.prompt || '내 상황 대화');
        haptic('select');
        toast(added ? `‘${word}’ 담았어요` : `‘${word}’ 뺐어요`, { duration: 1600 });
        rerender();
      });
    });

    root.querySelectorAll('[data-qopt]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (judged) return;
        selectedOpt = Number(btn.dataset.qopt);
        judged = true;
        const ok = selectedOpt === turn.quiz.best;
        logAttempt({ kind: 'talk', item: String(turn.text || '').slice(0, 40), ok });
        haptic(ok ? 'ok' : 'select');
        rerender();
        const picked = root.querySelector(`[data-qopt="${selectedOpt}"]`);
        if (picked) {
          if (ok) bubbles(picked, { count: 10 });
          else waterWave(picked);
        }
        autoTimer = window.setTimeout(advanceNext, 1500);
      });
    });

    root.querySelector('#btn-p9-mic')?.addEventListener('click', () => {
      clearTimeout(autoTimer);
      if (recording) {
        stopRec(true);
        return;
      }
      recording = true;
      setRecording(true);
      rerender();
      const line = root.querySelector('#p9-user-pitch');
      if (line && !reducedMotion()) {
        line.style.strokeDasharray = '1';
        line.style.strokeDashoffset = '1';
        line.animate([{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }], {
          duration: 1800,
          easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
          fill: 'forwards',
        });
      }
      recTimer = window.setTimeout(() => stopRec(true), 2000);
    });

    root._p9Key = (e) => {
      if (document.querySelector('#overlay-root .scrim')) return;
      const tag = document.activeElement?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      const k = e.key.toLowerCase();
      if (k === 'r') { e.preventDefault(); playNow(); }
      else if (k === 's') { e.preventDefault(); toggleSlow(); }
      else if (k === 'z') { e.preventDefault(); toggleZoom(); }
    };
  }

  const onKey = (e) => root._p9Key?.(e);
  document.addEventListener('keydown', onKey);

  bindCurrent();
  staggerIn(root);

  return () => {
    disposed = true;
    stopTts();
    setRecording(false);
    clearTimeout(recTimer);
    clearTimeout(autoTimer);
    disposeHead();
    document.removeEventListener('keydown', onKey);
    if (cleanSlot) cleanSlot();
  };
}
