// ST3 · 스토리 이야기 진행 — 3D 얼굴/소리 + 답 고르기·되묻기 분기 + 틀려도 막히지 않고 상대가 천천히 다시 말함
import { progress, facePlayerBar, icon, esc } from '../components.js';
import { STORY_TURNS } from '../data.js';
import { haptic, staggerIn } from '../motion.js';
import { mountHead3D } from './practice-3d.js';
import { ensurePracticeCSS } from './practice-extra.js';
import { say, stop as stopTts, preload, getKnownDuration, syncSpeed } from '../tts-play.js';

function renderTurn(idx, { replyText, isRetry }) {
  const turn = STORY_TURNS[idx];
  const speech = isRetry ? turn.retrySpeech : turn.speech;

  const optsHtml = turn.options.map((o, i) => `
    <button type="button" class="v4-story-opt${o.kind === 'repair' ? ' is-repair' : ''}" data-sopt="${i}" data-ripple>
      <span>${o.kind === 'repair' ? '되묻기 · ' : ''}${esc(o.label)}</span>
      ${icon('caret-right', { size: 'xs' })}
    </button>
  `).join('');

  return `<div class="p9-play-layout">
    <section class="p9-face-col" data-stagger aria-label="상대 3D 얼굴">
      <div class="p9-face-head">
        <span class="v4-kicker" data-type="story">${esc(turn.speaker)}</span>
      </div>
      <div class="lip-canvas-wrap" id="st-3d-stage">
        <canvas class="lip-canvas" id="st-3d-canvas"></canvas>
        <div class="lip-loading-state" id="st-3d-loading">
          <div class="lip-loading-bar">${progress({ value: 0.65, max: 1, size: 'tank', label: '3D 얼굴 준비 중' })}</div>
        </div>
      </div>
      <div class="face-progress-thin">${progress({ value: 0, max: 1, size: 'thin', id: 'st-time-bar', label: '대사 재생 진행' })}</div>
      ${facePlayerBar({ slowOn: isRetry, zoomOn: false, idPrefix: 'st-fp' })}
    </section>

    <section class="v4-surface" style="padding:24px;display:flex;flex-direction:column;gap:16px;justify-content:center" data-stagger aria-label="대화 선택">
      <div class="p9-caption-box" style="background:linear-gradient(145deg,#FFF7EE 0%,#FFEAD5 100%) !important">
        <span>“${esc(speech)}”</span>
      </div>
      ${replyText ? `<div class="feedback ${isRetry ? 'is-err' : 'is-ok'}" role="status" aria-live="polite">
        ${icon(isRetry ? 'replay' : 'check-circle', { size: 'sm', fill: true })}
        <span>${esc(replyText)}</span>
      </div>` : ''}
      <div style="display:flex;flex-direction:column;gap:10px" role="group" aria-label="답 고르기 및 되묻기">
        ${optsHtml}
      </div>
    </section>
  </div>`;
}

export function render() {
  ensurePracticeCSS();
  return `<div class="page p9-play-page"><div id="st-slot">${renderTurn(0, { replyText: '', isRetry: false })}</div></div>`;
}

export function mount(root, ctx) {
  let idx = 0;
  let isRetry = false;
  let replyText = '';
  let headCtl = null;
  let speed = '1';
  let cam = 'front';
  let timer = 0;
  let disposed = false;

  const epNum = Number(ctx?.query?.get('ep')) || 3;
  const slot = root.querySelector('#st-slot');
  preload(STORY_TURNS.flatMap((t) => [t.speech, t.retrySpeech].filter(Boolean)));

  const playTurnVoice = (rateOverride) => {
    const turn = STORY_TURNS[idx];
    const speech = isRetry ? turn.retrySpeech : turn.speech;
    const rate = rateOverride ?? (isRetry ? 0.75 : Number(speed) || 1);
    const tr = headCtl?.getTrack?.();
    const known = getKnownDuration(speech);
    if (headCtl?.play) headCtl.play((tr && known > 0) ? syncSpeed(tr.duration, known, rate) : rate);
    say(speech, { rate });
  };

  const mount3D = () => {
    if (headCtl) { try { headCtl.dispose(); } catch { /* ignore */ } headCtl = null; }
    const canvas = root.querySelector('#st-3d-canvas');
    const loading = root.querySelector('#st-3d-loading');
    const bar = root.querySelector('#st-time-bar');
    if (!canvas) return;
    const turn = STORY_TURNS[idx];
    headCtl = mountHead3D(canvas, {
      text: turn.mouthText,
      camera: cam,
      onState(st) {
        if (disposed) return;
        if (st === 'ready') {
          if (loading) loading.hidden = true;
          playTurnVoice();
        } else if (st === 'fail') {
          if (loading) loading.hidden = true;
          playTurnVoice();
        }
      },
      onProgress({ u }) { if (bar) bar.style.setProperty('--p', u); },
    });
  };

  const bind = () => {
    ctx.setFocusProgress(idx + 1, STORY_TURNS.length);
    mount3D();
    root.querySelector('#st-fp-replay')?.addEventListener('click', () => {
      playTurnVoice(Number(speed) || 1);
      haptic('select');
    });
    root.querySelector('#st-fp-slow')?.addEventListener('click', (e) => {
      speed = speed === '0.75' ? '1' : '0.75';
      e.currentTarget.classList.toggle('is-on', speed === '0.75');
      playTurnVoice(Number(speed) || 1);
      haptic('select');
    });
    root.querySelector('#st-fp-zoom')?.addEventListener('click', (e) => {
      cam = cam === 'mouth' ? 'front' : 'mouth';
      e.currentTarget.classList.toggle('is-on', cam === 'mouth');
      headCtl?.setCamera(cam);
      haptic('select');
    });
    root.querySelectorAll('[data-sopt]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const opt = STORY_TURNS[idx].options[Number(btn.dataset.sopt)];
        if (!opt) return;
        if (!opt.ok) {
          // 틀려도 막히지 않는다: 상대가 천천히 다시 말해 준다
          haptic('select');
          isRetry = true;
          replyText = opt.reply;
          slot.innerHTML = renderTurn(idx, { replyText, isRetry });
          bind();
          return;
        }
        haptic('ok');
        replyText = opt.reply;
        btn.classList.add('is-ok');
        timer = setTimeout(() => {
          if (idx + 1 < STORY_TURNS.length) {
            idx += 1; isRetry = false; replyText = '';
            slot.innerHTML = renderTurn(idx, { replyText, isRetry });
            bind();
          } else {
            ctx.go(`#/story/done?ep=${epNum}`);
          }
        }, 900);
      });
    });
    staggerIn(slot);
  };

  bind();
  return () => {
    disposed = true;
    stopTts();
    clearTimeout(timer);
    if (headCtl) { try { headCtl.dispose(); } catch { /* ignore */ } }
  };
}
