// P5 · 말하기 연습 (단순화: 보기 설정 1개 + 말하기 시작 + 본보기 듣기 → 완료 후 1.5초 자동 진행)
import {
  button, getSavedSpeed, toast, openSheet,
  viewSettingsButton, openViewSettings, icon, doka, visIllust, enhance, esc,
} from '../components.js';
import { haptic, setRecording, staggerIn, reducedMotion } from '../motion.js';
import { ensurePracticeCSS, SPEAK_SESSION_ITEMS as BASE_SPEAK } from './practice-extra.js';
// 시안 번호가 2/6에서 시작해 5/6에서 끝나던 것을 1부터 센다(QA 12-10).
const SPEAK_SESSION_ITEMS = BASE_SPEAK.map((x, i) => ({ ...x, n: i + 1, total: BASE_SPEAK.length }));
import { prefs } from './dc1-extra.js';
import { say, stop as stopTts, preload } from '../tts-play.js';
import { openMic, startRecording, toWav16k, pitchPath, checkSentence, voiceSnapshot } from '../speak-rec.js';
import { beginSession, logAttempt, recordVoice } from '../learn-store.js';

let wireCss = false;
function ensureWireCSS() {
  if (wireCss || document.querySelector('link[href*="wire.css"]')) { wireCss = true; return; }
  wireCss = true;
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = './wire.css';
  document.head.appendChild(link);
}

const NOMIC_COPY = {
  denied: {
    title: '마이크가 막혀 있어요',
    text: '이 사이트에서 마이크를 허용하면 바로 시작해요.',
    steps: ['주소창 왼쪽의 자물쇠(또는 설정) 단추를 눌러요', '‘마이크’를 ‘허용’으로 바꿔요', '아래 ‘마이크 다시 확인’을 눌러요'],
  },
  nomic: { title: '마이크를 찾지 못했어요', text: '마이크가 연결돼 있는지 확인한 뒤 다시 눌러 주세요. 듣기 연습은 마이크 없이도 할 수 있어요.' },
  busy: { title: '마이크를 쓸 수 없어요', text: '다른 앱이 마이크를 쓰고 있을 수 있어요. 그 앱을 닫고 다시 눌러 주세요.' },
  unsupported: { title: '이 브라우저는 녹음이 안 돼요', text: '크롬·사파리·엣지 최신판에서 열면 녹음할 수 있어요. 듣기 연습은 그대로 할 수 있어요.' },
  error: { title: '마이크를 열지 못했어요', text: '잠시 뒤에 다시 눌러 주세요.' },
};

function renderNoMic(reason = 'denied') {
  const c = NOMIC_COPY[reason] || NOMIC_COPY.denied;
  return `
    <div class="prac-stack" style="max-width:520px;margin:24px auto;width:100%" data-stagger>
      <div class="lip-fallback" role="region" aria-label="마이크 권한 필요">
        ${doka({ pose: 'oops', size: 96, label: '마이크 권한이 필요한 도카' })}
        <h1 class="lip-fallback__title">${esc(c.title)}</h1>
        <p class="lip-fallback__text">${esc(c.text)}</p>
        ${c.steps ? `<ol class="wire-steps">${c.steps.map((x) => `<li>${esc(x)}</li>`).join('')}</ol>` : ''}
      </div>
      <div class="prac-stack">
        ${button({ label: '마이크 다시 확인', variant: 'primary', id: 'btn-speak-retry-mic' })}
        ${button({ label: '듣기 연습으로', variant: 'secondary', block: true, href: '#/practice/listen' })}
      </div>
    </div>
  `;
}

function attemptButtons(sfx, canPlay, isLast) {
  return `${canPlay ? button({ label: '내 녹음 듣기', variant: 'secondary', icon: 'play', block: true, id: `btn-speak-mine-${sfx}` }) : ''}
    ${button({ label: isLast ? '연습 마치기' : '다음 문장', variant: 'primary', icon: 'arrow-right', block: true, id: `btn-speak-next-${sfx}` })}`;
}

function resultBlock(r) {
  if (!r) return '';
  if (r.kind === 'checking') return `<div class="wire-result" role="status"><p class="wire-result__text"><span class="wire-spin" aria-hidden="true"></span>목소리를 살펴보고 있어요. 잠깐만 기다려 주세요.</p></div>`;
  const lv = r.level?.loud ? '소리가 너무 커서 조금 깨졌어요. 마이크에서 한 뼘 떨어져 말해 보세요.' : (r.level?.quiet ? '소리가 조금 작았어요. 마이크에 가까이서 말해 보세요.' : '');
  if (r.kind === 'band') {
    const lab = ['조금 달라요', '꽤 비슷해요', '아주 가까워요'];
    return `<div class="wire-result" role="status">
      <span class="wire-result__tag">참고 결과</span>
      <p class="wire-result__head">${esc(r.head)}</p>
      <div class="wire-band" role="img" aria-label="참고 띠 3칸 중 ${r.fill}칸">${[1, 2, 3].map((n) => `<span class="wire-band__tick${n <= r.fill ? ' is-on' : ''}"></span>`).join('')}</div>
      <div class="wire-band__labels" aria-hidden="true">${lab.map((x) => `<span>${x}</span>`).join('')}</div>
      <p class="wire-result__text">${esc(r.hint)}${r.focusHint ? ` ${esc(r.focusHint)}` : ''}</p>
      ${lv ? `<p class="wire-result__text">${esc(lv)}</p>` : ''}
    </div>`;
  }
  return `<div class="wire-result" role="status">
    <p class="wire-result__head wire-retry">${icon('replay', { size: 'sm' })} ${r.kind === 'login' ? '로그인하면 참고 결과를 볼 수 있어요' : '이번에는 참고 결과가 없어요'}</p>
    <p class="wire-result__text">${esc(r.text)}</p>
    ${lv ? `<p class="wire-result__text">${esc(lv)}</p>` : ''}
    ${r.kind === 'login' ? button({ label: '로그인하기', variant: 'secondary', block: true, href: '#/auth' }) : ''}
  </div>`;
}

function renderItem(item, { recording, hasAttempt, coachText, vol, checking = false, path = '', endY = 0, resultHtml = '', isLast = false, canPlay = false }) {
  const phraseHtml = item.parts.map((part, i) => (
    i === item.focusIdx ? `<span class="is-focus">${esc(part)}</span>` : esc(part)
  )).join(' ');
  const showUserTrace = hasAttempt && !!path;
  const micLabel = recording ? '멈추기' : (checking ? '살펴보는 중' : (hasAttempt ? '다시 말하기' : '말하기 시작'));
  const micCls = `btn btn-mic${recording ? ' is-recording' : (hasAttempt ? ' is-done' : ' btn-primary')}`;
  const micDis = checking ? ' disabled' : '';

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
        ${showUserTrace ? `<path id="speak-user-line" d="${path}" pathLength="1" stroke="var(--c-type-speak)" stroke-width="5.5" stroke-linecap="round" />` : ''}
        ${hasAttempt && !recording && path ? `<circle id="speak-user-dot" cx="696" cy="${endY}" r="9" fill="#FFFFFF" stroke="var(--c-type-speak)" stroke-width="4" />` : ''}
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
        <div id="speak-result" aria-live="polite">${resultHtml}</div>
      </section>

      <aside class="speak-panel" data-stagger aria-label="말하기 조작">
        <div class="speak-score-big only-pc">
          <div class="speak-score-hero">
            ${visIllust('intro-feat-speak', { decorative: true })}
            <p class="speak-shape-note">${hasAttempt ? '내 목소리 높낮이를 선으로 그렸어요' : '목표 띠를 보며 편하게 말해 보세요'}</p>
          </div>
          <div class="speak-guide-tips">
            <div class="speak-guide-row"><span>강조 말</span><strong>${esc(item.parts[item.focusIdx] || '')}</strong></div>
            <div class="speak-guide-row"><span>진동</span><strong>${recording ? '녹음 중 꺼짐' : '대기 중'}</strong></div>
          </div>
        </div>

        <div class="speak-mic-row only-mobile">
          <button type="button" class="${micCls}" id="btn-speak-mic-m" aria-pressed="${recording}"${micDis}>
            ${icon('mic', { size: 'sm', fill: true })}
            <span>${esc(micLabel)}</span>
          </button>
          ${button({ label: '본보기 듣기', variant: 'secondary', icon: 'speaker', block: true, id: 'btn-speak-sample-m' })}
          ${hasAttempt ? attemptButtons('m', canPlay, isLast) : ''}
        </div>

        <div class="speak-mic-wrap only-pc" style="padding:12px 0">
          <button type="button" class="${micCls}" id="btn-speak-mic-pc" aria-pressed="${recording}"${micDis}>
            ${icon('mic', { size: 'sm', fill: true })}
            <span>${esc(micLabel)}</span>
          </button>
        </div>

        <div class="only-pc wire-actions">
          ${button({ label: '본보기 듣기', variant: 'secondary', icon: 'speaker', block: true, id: 'btn-speak-sample-pc' })}
          ${hasAttempt ? attemptButtons('pc', canPlay, isLast) : ''}
        </div>
      </aside>
    </div>
  `;
}

/* 입 거울: 카메라 영상은 이 화면 안에서만 보이고 저장·전송하지 않는다 */
function openMirror() {
  let stream = null;
  let closed = false;
  const stop = () => { closed = true; stream?.getTracks().forEach((t) => t.stop()); stream = null; };
  openSheet({
    title: '입 거울',
    body: `<div class="wire-mirror">
      <video id="wire-mirror-video" autoplay playsinline muted aria-label="내 얼굴 거울"></video>
      <p class="t-body" id="wire-mirror-msg" role="status">카메라를 켜는 중이에요…</p>
    </div>`,
    actions: [{ label: '닫기', variant: 'secondary' }],
    onClose: stop,
  });
  const msg = () => document.getElementById('wire-mirror-msg');
  (async () => {
    if (!navigator.mediaDevices?.getUserMedia) { if (msg()) msg().textContent = '이 브라우저는 카메라를 쓸 수 없어요. 3D 입모양 비교로 대신 볼 수 있어요.'; return; }
    try {
      stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 720 } }, audio: false });
      if (closed) { stop(); return; }
      const v = document.getElementById('wire-mirror-video');
      if (v) { v.srcObject = stream; v.play?.().catch(() => {}); }
      if (msg()) msg().textContent = '내 입모양을 보며 따라 말해 보세요. 영상은 이 화면에서만 보이고, 저장하거나 보내지 않아요.';
    } catch (e) {
      const n = e?.name || '';
      if (!msg()) return;
      if (n === 'NotAllowedError' || n === 'SecurityError') msg().textContent = '카메라가 막혀 있어요. 주소창 왼쪽의 자물쇠에서 ‘카메라’를 허용한 뒤 다시 눌러 주세요.';
      else if (n === 'NotFoundError') msg().textContent = '카메라를 찾지 못했어요. 3D 입모양 비교로 대신 볼 수 있어요.';
      else msg().textContent = '카메라를 열지 못했어요. 다른 앱이 쓰고 있을 수 있어요.';
    }
  })();
}

const READY_COACH = '목표 높낮이 선을 보며 따라 말해 보세요.';

export function render(ctx) {
  ensurePracticeCSS();
  ensureWireCSS();
  const nomic = ctx.query.get('nomic') === '1';
  const first = SPEAK_SESSION_ITEMS[0];
  return `<div class="page speak-page">
    <div id="speak-slot">
      ${nomic ? renderNoMic('denied') : renderItem(first, { recording: false, hasAttempt: false, coachText: READY_COACH, vol: 0 })}
    </div>
  </div>`;
}

export function mount(root, ctx) {
  let idx = 0;
  let recording = false;
  let checking = false;
  let hasAttempt = false;
  let nomic = ctx.query.get('nomic') === '1' ? 'denied' : '';
  let speed = getSavedSpeed(prefs().slow ? '0.75' : '1');
  let coachText = READY_COACH;
  let vol = 0;
  let cleanSlot = null;
  let rec = null; // 녹음 중인 것
  let mine = null; // { url, path, endY, result }
  let audio = null;
  let gone = false;
  let seq = 0;
  preload(SPEAK_SESSION_ITEMS.map((x) => x.parts.join(' ')));
  beginSession('speak');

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
        ${button({ label: '입 거울 켜기', variant: 'primary', icon: 'eye', block: true, id: 'btn-vset-mirror' })}
        ${button({ label: '3D 입모양 비교 보기', variant: 'secondary', icon: 'lips', block: true, href: '#/practice/lipread/compare' })}
        ${button({ label: idx < SPEAK_SESSION_ITEMS.length - 1 ? '이 문장 건너뛰기' : '연습 마치기', variant: 'tertiary', block: true, id: 'btn-vset-skip' })}
      `,
      onMount(scrim, close) {
        scrim.querySelector('#btn-vset-mirror')?.addEventListener('click', () => { close(); openMirror(); });
        scrim.querySelector('#btn-vset-skip')?.addEventListener('click', () => {
          close();
          goNext();
        });
      },
    });
  };
  extra?.querySelector('#btn-speak-vset')?.addEventListener('click', openVset);

  const freeMine = () => {
    if (audio) { try { audio.pause(); } catch { /* ignore */ } audio = null; }
    if (mine?.url) URL.revokeObjectURL(mine.url);
    mine = null;
  };

  const startRecording_ = async () => {
    if (checking) return;
    if (recording) { await finishRecording(); return; }
    stopTts();
    if (audio) { audio.pause(); audio = null; }
    haptic('select');
    const mic = await openMic();
    if (gone) { mic.stream?.getTracks().forEach((t) => t.stop()); return; }
    if (mic.error) { nomic = mic.error; rerender(); return; }
    freeMine();
    hasAttempt = false;
    recording = true;
    setRecording(true);
    coachText = '듣고 있어요 · 다 말하면 ‘멈추기’를 눌러요';
    vol = 0.05;
    rec = startRecording(mic.stream, {
      onLevel(v) {
        vol = v;
        root.querySelector('#speak-vol-fill')?.style.setProperty('--vol', v.toFixed(2));
      },
      onAutoStop: () => { finishRecording(); },
    });
    rerender();
  };

  async function finishRecording() {
    if (!recording || !rec) return;
    const my = ++seq;
    const r = rec;
    rec = null;
    recording = false;
    setRecording(false);
    checking = true;
    coachText = '녹음을 마쳤어요';
    const item = SPEAK_SESSION_ITEMS[idx];
    const text = item.parts.join(' ');
    const got = await r.stop();
    if (gone || my !== seq) { URL.revokeObjectURL(got.url); return; }
    mine = { url: got.url, path: '', endY: 160, result: { kind: 'checking' } };
    hasAttempt = true;
    rerender();
    if (got.durationMs < 400) {
      checking = false;
      mine.result = { kind: 'abstain', text: '너무 짧게 녹음됐어요. 문장 끝까지 말해 볼까요?' };
      rerender();
      return;
    }
    let wav = null;
    try {
      wav = await toWav16k(got.blob);
    } catch {
      checking = false;
      mine.result = { kind: 'invalid', text: '녹음을 읽지 못했어요. 한 번 더 말해 볼까요?' };
      rerender();
      return;
    }
    const p = pitchPath(wav.samples);
    mine.path = p.d;
    mine.endY = p.endY;
    try { recordVoice(voiceSnapshot(wav.samples, text)); } catch { /* 목소리 기록은 덤 */ }
    rerender();
    const result = await checkSentence(wav.bytes, text);
    if (gone || my !== seq) return;
    checking = false;
    if (result.kind === 'band' && item.focusIdx != null && result.band !== 'high') {
      result.focusHint = `‘${item.parts[item.focusIdx]}’ 부분을 한 번 더 들어 보세요.`;
    }
    mine.result = result;
    coachText = result.kind === 'band' ? '녹음과 참고 결과예요' : '녹음은 들어 볼 수 있어요';
    logAttempt({ kind: 'speak', item: text, ok: result.kind === 'band' ? result.band !== 'low' : true, ms: got.durationMs, extra: result.kind === 'band' ? { band: result.band } : {} });
    haptic(result.kind === 'band' && result.band !== 'low' ? 'ok' : 'select');
    rerender();
  }

  const playMine = () => {
    if (!mine?.url) return;
    stopTts();
    if (audio) { audio.pause(); audio = null; }
    audio = new Audio(mine.url);
    const btns = [...root.querySelectorAll('[id^="btn-speak-mine-"]')];
    audio.onended = () => { btns.forEach((b) => b.querySelector('span')?.replaceChildren('내 녹음 듣기')); };
    audio.play().catch(() => { toast('녹음을 재생하지 못했어요'); });
    btns.forEach((b) => b.querySelector('span')?.replaceChildren('듣는 중…'));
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
    if (audio) { audio.pause(); audio = null; }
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
    if (recording && rec) { rec.cancel(); rec = null; recording = false; setRecording(false); }
    seq += 1;
    checking = false;
    freeMine();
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
      ? renderNoMic(nomic)
      : renderItem(item, {
        recording, checking, hasAttempt, coachText, vol,
        path: mine?.path || '', endY: mine?.endY || 160,
        resultHtml: hasAttempt ? resultBlock(mine?.result) : '',
        canPlay: !!mine?.url, isLast: idx >= SPEAK_SESSION_ITEMS.length - 1,
      });
    cleanSlot = enhance(slot);
    bindCurrent();
    const line = slot.querySelector('#speak-user-line');
    if (line && hasAttempt && mine?.path && !reducedMotion() && !mine.drawn) {
      mine.drawn = true;
      line.style.strokeDasharray = '1';
      line.animate([{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }], { duration: 900, easing: 'cubic-bezier(0.22, 1, 0.36, 1)', fill: 'forwards' });
    }
  }

  function bindCurrent() {
    const item = SPEAK_SESSION_ITEMS[idx];
    ctx.setFocusFallback?.(!!nomic);
    ctx.setFocusProgress(item.n, item.total);

    if (nomic) {
      root.querySelector('#btn-speak-retry-mic')?.addEventListener('click', async () => {
        haptic('select');
        const mic = await openMic();
        if (mic.stream) { mic.stream.getTracks().forEach((t) => t.stop()); nomic = ''; } else nomic = mic.error;
        rerender();
      });
      return;
    }

    root.querySelector('#btn-speak-mic-m')?.addEventListener('click', startRecording_);
    root.querySelector('#btn-speak-mic-pc')?.addEventListener('click', startRecording_);
    root.querySelector('#btn-speak-sample-m')?.addEventListener('click', playSampleVisual);
    root.querySelector('#btn-speak-sample-pc')?.addEventListener('click', playSampleVisual);
    ['m', 'pc'].forEach((k) => {
      root.querySelector(`#btn-speak-mine-${k}`)?.addEventListener('click', playMine);
      root.querySelector(`#btn-speak-next-${k}`)?.addEventListener('click', goNext);
    });
  }

  bindCurrent();
  staggerIn(root);
  if (ctx.query.get('mirror') === '1') openVset();

  const onKey = (e) => {
    if (nomic || document.querySelector('#overlay-root .scrim')) return;
    if (e.target?.closest?.('button, a, input, textarea')) return;
    if (e.code === 'Space') { e.preventDefault(); startRecording_(); }
    else if (e.key === 'Enter' && !recording && !checking && hasAttempt) { e.preventDefault(); goNext(); }
  };
  document.addEventListener('keydown', onKey);

  return () => {
    gone = true;
    stopTts();
    setRecording(false);
    try { rec?.cancel(); } catch { /* ignore */ }
    freeMine();
    document.removeEventListener('keydown', onKey);
    if (cleanSlot) cleanSlot();
  };
}
