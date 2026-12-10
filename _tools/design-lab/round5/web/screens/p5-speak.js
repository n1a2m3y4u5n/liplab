// P5 · 말하기 연습 (단순화: 보기 설정 1개 + 말하기 시작 + 본보기 듣기 → 완료 후 1.5초 자동 진행)
import {
  button, getSavedSpeed,
  viewSettingsButton, openViewSettings, icon, doka, visIllust, enhance, esc,
} from '../components.js';
import { haptic, setRecording, staggerIn, reducedMotion } from '../motion.js';
import { ensurePracticeCSS, SPEAK_SESSION_ITEMS } from './practice-extra.js';
import { prefs } from './dc1-extra.js';
import { say, stop as stopTts, preload } from '../tts-play.js';

function renderNoMic() {
  return `
    <div class="prac-stack" style="max-width:520px;margin:24px auto;width:100%" data-stagger>
      <div class="lip-fallback" role="region" aria-label="마이크 권한 필요">
        ${doka({ pose: 'oops', size: 96, label: '마이크 권한이 필요한 도카' })}
        <h1 class="lip-fallback__title">마이크가 꺼져 있어요</h1>
        <p class="lip-fallback__text">주소창에서 마이크를 허용하면 바로 시작해요.</p>
      </div>
      <div class="prac-stack">
        ${button({ label: '마이크 다시 확인', variant: 'primary', id: 'btn-speak-retry-mic' })}
        ${button({ label: '듣기 연습으로', variant: 'secondary', block: true, href: '#/practice/listen' })}
      </div>
    </div>
  `;
}

function renderItem(item, { recording, hasAttempt, coachText, vol }) {
  const phraseHtml = item.parts.map((part, i) => (
    i === item.focusIdx ? `<span class="is-focus">${esc(part)}</span>` : esc(part)
  )).join(' ');
  const showUserTrace = recording || hasAttempt;
  const micLabel = recording ? '멈추기' : (hasAttempt ? '다시 말하기' : '말하기 시작');
  const micCls = `btn btn-mic${recording ? ' is-recording' : (hasAttempt ? ' is-done' : ' btn-primary')}`;

  const pitchSvg = `
    <div class="speak-chart-wrap" aria-label="음절 구간별 목표 높낮이와 내 목소리 비교">
      <div class="speak-yaxis" aria-hidden="true">
        <span>높음</span>
        <span>보통</span>
        <span>낮음</span>
      </div>
      <svg class="speak-pitch-svg" viewBox="60 36 652 246" fill="none" role="img" aria-label="목표 높낮이 띠와 내 목소리 높낮이 곡선">
        <defs>
          <linearGradient id="sp-band-grad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="var(--c-type-speak)" stop-opacity="0.28" />
            <stop offset="100%" stop-color="var(--c-type-speak)" stop-opacity="0.06" />
          </linearGradient>
        </defs>
        <line x1="60" y1="54" x2="708" y2="54" stroke="var(--c-line-soft)" stroke-width="1.5" />
        <line x1="60" y1="160" x2="708" y2="160" stroke="var(--c-subtle)" stroke-width="1.5" />
        <line x1="60" y1="266" x2="708" y2="266" stroke="var(--c-line-soft)" stroke-width="1.5" />

        <line x1="276" y1="40" x2="276" y2="276" stroke="var(--c-line-soft)" stroke-width="1.5" stroke-dasharray="4 4" />
        <line x1="492" y1="40" x2="492" y2="276" stroke="var(--c-line-soft)" stroke-width="1.5" stroke-dasharray="4 4" />

        <path d="${item.bandPath}" fill="url(#sp-band-grad)" />
        <path d="${item.targetPath}" stroke="var(--c-type-speak)" stroke-opacity="0.55" stroke-width="3.5" stroke-dasharray="9 9" stroke-linecap="round" />
        ${showUserTrace ? `<path id="speak-user-line" d="${item.userPath}" pathLength="1" stroke="var(--c-type-speak)" stroke-width="5.5" stroke-linecap="round" />` : ''}
        ${hasAttempt && !recording ? `<circle id="speak-user-dot" cx="696" cy="${item.endY}" r="9" fill="#FFFFFF" stroke="var(--c-type-speak)" stroke-width="4" />` : ''}
      </svg>
    </div>
    <div class="speak-xaxis" aria-hidden="true">
      <span class="${item.focusIdx === 0 ? 'is-focus' : ''}">${esc(item.parts[0] || '')}</span>
      <span class="${item.focusIdx === 1 ? 'is-focus' : ''}">${esc(item.parts[1] || '')}</span>
      <span class="${item.focusIdx === 2 ? 'is-focus' : ''}">${esc(item.parts[2] || '')}</span>
    </div>
  `;

  return `
    <div class="speak-body">
      <section class="speak-pitch-col vis-stacked" data-type="speak" data-stagger aria-label="따라 말하기와 높낮이 그래프">
        <h1 class="speak-phrase">${phraseHtml}</h1>

        <div class="speak-pitch-card">
          ${pitchSvg}

          <div class="speak-vol-row" aria-label="목소리 크기 구간">
            <span>작게</span>
            <div class="speak-vol-track">
              <span class="speak-vol-zone" aria-hidden="true"></span>
              <span class="speak-vol-fill" id="speak-vol-fill" style="--vol:${vol}"></span>
            </div>
            <span>크게</span>
          </div>
        </div>

        <div class="speak-coach" id="speak-coach" role="status" aria-live="polite">${esc(coachText)}</div>
      </section>

      <aside class="speak-panel" data-stagger aria-label="말하기 조작">
        <div class="speak-score-big only-pc">
          <div class="speak-score-hero">
            ${visIllust('intro-feat-speak', { decorative: true })}
            <p class="speak-shape-note">${hasAttempt ? '목표 높낮이 띠를 잘 따라갔어요' : '목표 띠를 보며 편하게 말해 보세요'}</p>
          </div>
          <div class="speak-guide-tips">
            <div class="speak-guide-row"><span>강조 말</span><strong>${esc(item.parts[item.focusIdx] || '')}</strong></div>
            <div class="speak-guide-row"><span>진동</span><strong>${recording ? '녹음 중 꺼짐' : '대기 중'}</strong></div>
          </div>
        </div>

        <div class="speak-mic-row only-mobile">
          <button type="button" class="${micCls}" id="btn-speak-mic-m" aria-pressed="${recording}">
            ${icon('mic', { size: 'sm', fill: true })}
            <span>${esc(micLabel)}</span>
          </button>
          ${button({ label: '본보기 듣기', variant: 'secondary', icon: 'speaker', block: true, id: 'btn-speak-sample-m' })}
        </div>

        <div class="speak-mic-wrap only-pc" style="padding:12px 0">
          <button type="button" class="${micCls}" id="btn-speak-mic-pc" aria-pressed="${recording}">
            ${icon('mic', { size: 'sm', fill: true })}
            <span>${esc(micLabel)}</span>
          </button>
        </div>

        <div class="only-pc">
          ${button({ label: '본보기 듣기', variant: 'secondary', icon: 'speaker', block: true, id: 'btn-speak-sample-pc' })}
        </div>
      </aside>
    </div>
  `;
}

const READY_COACH = '목표 높낮이 선을 보며 따라 말해 보세요.';

export function render(ctx) {
  ensurePracticeCSS();
  const nomic = ctx.query.get('nomic') === '1';
  const first = SPEAK_SESSION_ITEMS[0];
  return `<div class="page speak-page">
    <div id="speak-slot">
      ${nomic ? renderNoMic() : renderItem(first, { recording: false, hasAttempt: false, coachText: READY_COACH, vol: 0 })}
    </div>
  </div>`;
}

export function mount(root, ctx) {
  let idx = 0;
  let recording = false;
  let hasAttempt = false;
  let nomic = ctx.query.get('nomic') === '1';
  let speed = getSavedSpeed(prefs().slow ? '0.75' : '1');
  let coachText = READY_COACH;
  let vol = 0;
  let cleanSlot = null;
  let recTimer = 0;
  let autoTimer = 0;
  let volInterval = 0;
  preload(SPEAK_SESSION_ITEMS.map((x) => x.parts.join(' ')));

  const extra = ctx.setFocusExtra(viewSettingsButton({ id: 'btn-speak-vset' }));

  const openVset = () => {
    openViewSettings({
      title: '보기 설정',
      speed,
      onSpeed(v) {
        speed = v;
        haptic('select');
      },
      extraHtml: `
        <div class="vset-hint-box">
          <strong class="vset-label">입 거울</strong>
          <p class="t-body">카메라로 내 입모양을 보며 따라 말할 수 있어요.</p>
        </div>
        ${button({ label: '3D 입모양 비교 보기', variant: 'secondary', icon: 'lips', block: true, href: '#/practice/lipread/compare' })}
        ${button({ label: idx < SPEAK_SESSION_ITEMS.length - 1 ? '이 문장 건너뛰기' : '연습 마치기', variant: 'tertiary', block: true, id: 'btn-vset-skip' })}
      `,
      onMount(scrim, close) {
        scrim.querySelector('#btn-vset-skip')?.addEventListener('click', () => {
          close();
          goNext();
        });
      },
    });
  };
  extra?.querySelector('#btn-speak-vset')?.addEventListener('click', openVset);

  const stopRecording = (finish = false) => {
    if (!recording) return;
    recording = false;
    setRecording(false);
    clearTimeout(recTimer);
    clearInterval(volInterval);
    if (finish) {
      const item = SPEAK_SESSION_ITEMS[idx];
      hasAttempt = true;
      coachText = item.coach;
      vol = 0.64;
      autoTimer = window.setTimeout(goNext, 1500);
    }
    rerender();
  };

  const startRecording = () => {
    clearTimeout(autoTimer);
    if (recording) {
      stopRecording(true);
      return;
    }
    recording = true;
    setRecording(true);
    coachText = '듣는 중 · 진동 꺼짐';
    vol = 0.48;
    rerender();

    const line = root.querySelector('#speak-user-line');
    const volFill = root.querySelector('#speak-vol-fill');
    if (line && !reducedMotion()) {
      line.style.strokeDasharray = '1';
      line.style.strokeDashoffset = '1';
      line.animate([{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }], { duration: 1900, easing: 'cubic-bezier(0.22, 1, 0.36, 1)', fill: 'forwards' });
    }
    let step = 0;
    volInterval = window.setInterval(() => {
      step += 1;
      const v = 0.42 + 0.28 * Math.abs(Math.sin(step * 0.7));
      if (volFill) volFill.style.setProperty('--vol', v.toFixed(2));
    }, 180);
    recTimer = window.setTimeout(() => stopRecording(true), 2100);
  };

  const playSampleVisual = () => {
    const item = SPEAK_SESSION_ITEMS[idx];
    const rate = Number(speed) || 1;
    const speedTxt = speed === '1' ? '보통' : `${speed}배`;
    const coach = root.querySelector('#speak-coach');
    if (coach) coach.textContent = `본보기 재생 중 (${speedTxt})`;
    const line = root.querySelector('#speak-user-line');
    if (line && !reducedMotion()) {
      line.animate([{ opacity: 0.35 }, { opacity: 1 }], { duration: Math.round(600 / rate), easing: 'ease-out' });
    }
    if (item) {
      say(item.parts.join(' '), {
        rate,
        onEnd: () => {
          if (coach && coach.textContent.startsWith('본보기 재생 중')) coach.textContent = coachText;
        },
      });
    }
  };

  const goNext = () => {
    clearTimeout(autoTimer);
    stopRecording(false);
    if (idx < SPEAK_SESSION_ITEMS.length - 1) {
      idx += 1;
      hasAttempt = false;
      coachText = READY_COACH;
      vol = 0;
      haptic('select');
      rerender();
    } else {
      ctx.go('#/practice/complete?from=speak');
    }
  };

  function rerender() {
    const slot = root.querySelector('#speak-slot');
    if (!slot) return;
    if (cleanSlot) { cleanSlot(); cleanSlot = null; }
    const item = SPEAK_SESSION_ITEMS[idx];
    slot.innerHTML = nomic
      ? renderNoMic()
      : renderItem(item, { recording, hasAttempt, coachText, vol });
    cleanSlot = enhance(slot);
    bindCurrent();
  }

  function bindCurrent() {
    const item = SPEAK_SESSION_ITEMS[idx];
    ctx.setFocusFallback?.(nomic);
    ctx.setFocusProgress(item.n, item.total);

    if (nomic) {
      root.querySelector('#btn-speak-retry-mic')?.addEventListener('click', () => {
        nomic = false;
        haptic('select');
        rerender();
      });
      return;
    }

    root.querySelector('#btn-speak-mic-m')?.addEventListener('click', startRecording);
    root.querySelector('#btn-speak-mic-pc')?.addEventListener('click', startRecording);
    root.querySelector('#btn-speak-sample-m')?.addEventListener('click', playSampleVisual);
    root.querySelector('#btn-speak-sample-pc')?.addEventListener('click', playSampleVisual);
  }

  bindCurrent();
  staggerIn(root);
  if (ctx.query.get('mirror') === '1') openVset();

  const onKey = (e) => {
    if (nomic || document.querySelector('#overlay-root .scrim')) return;
    if (e.code === 'Space') { e.preventDefault(); startRecording(); }
    else if (e.key === 'Enter' && !recording) { e.preventDefault(); goNext(); }
  };
  document.addEventListener('keydown', onKey);

  return () => {
    stopTts();
    setRecording(false);
    clearTimeout(recTimer);
    clearTimeout(autoTimer);
    clearInterval(volInterval);
    document.removeEventListener('keydown', onKey);
    if (cleanSlot) cleanSlot();
  };
}
