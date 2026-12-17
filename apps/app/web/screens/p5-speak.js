// P5 · 말하기 (피그마 '연습' 페이지, 나. 본보기 얼굴을 보며)
// 왼쪽(위): 문장과 본보기 얼굴 / 오른쪽(아래): 목표 띠 표와 말하기 자리
// 말하기 자리: 말하기 전(마이크 단추) → 말하는 중(멈추기, 내 높낮이 선이 바로 그려짐) → 말한 뒤(RESULT2: 화면 전체가 '한 문장 직후' 모양으로 바뀜.
//   위·왼쪽: 큰 참고 결과 + 글자 칸(앱이 짚은 글자는 연한 빨강) / 아래·오른쪽: 들린 대로 카드 · 목소리(크기·높낮이·빠르기) · 문장별 · 다시 말하기/다음 문장)
// 마이크가 안 되면 건너뛰기 / 마이크 켜기. 예시로 볼 때: ?nomic=1 마이크 없음, ?show=rec 말하는 중, ?show=done 말한 뒤
import { nQuit, nProgress, setNProgress, nRound, nButton, nIcon, appear, esc } from '../nd.js';
import { nFacePlayer, bindFace } from '../nd-face.js';
import { toast } from '../components.js';
import { haptic, setRecording, countUp } from '../motion.js';
import { stepTo, stepBusy } from './nd-step.js';
import { SPEAK_SESSION_ITEMS } from './practice-extra.js';
import { stop as stopTts, preload, getKnownDuration, say } from '../tts-play.js';
import { openMic, startRecording, toWav16k, pitchPath, checkSentence, voiceSnapshot, RETRY_WAIT_MS, RETRY_MAX, downResult } from '../speak-rec.js';
import { beginSession, logAttempt, recordVoice } from '../learn-store.js';
import { mountReportCorner } from '../feedback-ui.js';
import { questionId } from '../feedback-plan.js';
import { speakLog, speakRound, BAND_LABEL } from './p8-complete.js';
import { recheckView, noMarkLine } from '../speak-feedback.js';
import { ysSpanSemis, pathSpanSemis, sylCount } from '../speak-voice.js';
import { activeDbfs, loudQ, pitchQ, paceQ, chipOf } from '../speak-quant.js';
import { logRound, readRounds, worstListenPair } from '../curriculum.js';
import { pickBoard, boardItems, wordNote, WORD_STAGE } from '../speak-words.js';

export const nd = true;

let ITEMS = SPEAK_SESSION_ITEMS;
/* 낱말 말해 보기(SPEAK34): ?w=3 자음 짝 낱말 판(&pair=L3-4 로 짝 고르기), ?w=4 생활 낱말 판(&b=w4-2). 없으면 문장 읽기 그대로 */
let BOARD = null;
function pickItems(q) {
  const w = Number(q?.get?.('w'));
  BOARD = w === 3 || w === 4 ? pickBoard(w, { want: q.get('pair') || q.get('b') || '', worst: w === 3 ? worstListenPair(3) : '', rounds: readRounds() }) : null;
  ITEMS = BOARD ? boardItems(BOARD) : SPEAK_SESSION_ITEMS;
}
const textOf = (it) => it.parts.join(' ');
const MIC_HELP = {
  denied: '주소창에서 마이크를 허용해 주세요',
  nomic: '마이크가 연결돼 있는지 확인해 주세요',
  busy: '마이크를 쓰는 다른 앱을 닫아 주세요',
  unsupported: '크롬·사파리·엣지 최신판에서 열어 주세요',
  error: '잠시 뒤에 다시 눌러 주세요',
};

/* ───────── 목표 띠 표 ─────────
   예시 문장의 선은 가로 60~708, 세로 54(높음)~266(낮음) 칸에 그려져 있다. 그 칸을 그대로 늘려 쓴다 */
const X0 = 60; const PLOT_W = 648; const Y0 = 54; const PLOT_H = 212;
const VX0 = 76; const VX1 = 696; // 목소리가 시작하고 끝나는 자리
const VMID = 160; const SEMI = 12; const VSPAN = 84; // pitchPath 와 같은 값

/** 점들을 부드러운 선으로. 소리가 끊긴 데서는 선도 끊는다 */
function curve(pts) {
  let d = ''; let run = [];
  const flush = () => {
    if (run.length < 2) { run = []; return; }
    d += `M${run[0][0].toFixed(1)} ${run[0][1].toFixed(1)}`;
    for (let i = 1; i < run.length - 1; i += 1) {
      const [x, y] = run[i]; const [nx, ny] = run[i + 1];
      d += `Q${x.toFixed(1)} ${y.toFixed(1)} ${((x + nx) / 2).toFixed(1)} ${((y + ny) / 2).toFixed(1)}`;
    }
    const l = run[run.length - 1]; d += `L${l[0].toFixed(1)} ${l[1].toFixed(1)}`; run = [];
  };
  pts.forEach((p, i) => { if (i && p[0] - pts[i - 1][0] > (VX1 - VX0) / 10) flush(); run.push(p); });
  flush();
  return d;
}
const pointsOf = (d) => [...String(d).matchAll(/[ML] ([\d.-]+) ([\d.-]+)/g)].map((m) => [Number(m[1]), Number(m[2])]);

function chartHTML(it) {
  const row = (y) => `<line x1="${X0}" x2="${X0 + PLOT_W}" y1="${y}" y2="${y}"/>`;
  const cut = (x) => `<line x1="${x}" x2="${x}" y1="${Y0 - 9}" y2="${Y0 + PLOT_H + 9}"/>`;
  return `<div class="nspk-chart">
    <div class="nspk-y" aria-hidden="true"><span>높음</span><span>보통</span><span>낮음</span></div>
    <div class="nspk-plot" role="img" aria-label="목표 높낮이 띠와 내 목소리 높낮이"><svg viewBox="${X0} ${Y0} ${PLOT_W} ${PLOT_H}" preserveAspectRatio="none" aria-hidden="true"><g class="nspk-rows">${row(54)}${row(160)}${row(266)}</g><path class="nspk-band" d="${it.bandPath}"/><g class="nspk-cuts">${cut(276)}${cut(492)}</g><path class="nspk-goal" d="${it.targetPath}"/><path class="nspk-mine" id="nspk-mine" d=""/></svg><i class="nspk-now" id="nspk-now" hidden></i></div>
    <div class="nspk-words" aria-hidden="true">${it.parts.map((p, i) => `<span${i === it.focusIdx ? ' class="is-key"' : ''}>${esc(p.replace(/[?!.]+$/, ''))}</span>`).join('')}</div>
    <div class="nspk-vol" role="img" aria-label="목소리 크기"><span>작게</span><span class="nspk-vol__bar"><i class="nspk-vol__ok"></i><i class="nspk-vol__now" id="nspk-vol" hidden></i></span><span>크게</span></div>
  </div>`;
}
/** 문장: 강조할 낱말만 연한 파랑 칸 */
function lineHTML(it) {
  const before = it.parts.slice(0, it.focusIdx).join(' '); const after = it.parts.slice(it.focusIdx + 1).join(' ');
  return `${before ? `<span>${esc(before)}</span> ` : ''}<span class="nspk-key">${esc(it.parts[it.focusIdx])}</span>${after ? ` <span>${esc(after)}</span>` : ''}`;
}

/* ───────── 말하기 자리 ───────── */
const LOWER = { high: 'mid', mid: 'low' }; // 글자를 짚었을 때 머리글 띠
/* 한 문장 직후(SPEAKQ 12-17, 피그마 10:8 speak-after-num): 큰 숫자 'NN점 참고' + 띠 이름은 옆 작은 칩.
   점수는 채점 응답에서만(speak-quant.js scoreOf). 점수가 없고 띠만 있으면(예전 채점기) 띠 이름을 크게 */
const chipLabel = (r) => (typeof r?.score === 'number' ? chipOf(r) : BAND_LABEL[r?.band] || '');
function scoreHTML(r) {
  if (!r) return '';
  if (r.kind === 'checking') return '<span class="nspk-big__v">살펴보는 중</span><span class="nspk-wait" role="img" aria-label="살펴보는 중"><i></i><i></i><i></i></span>';
  // 칩: 점수가 있으면 점수 구간에서(80/65/50, speak-quant scoreLabel). 짚으면 한 단계 낮춤은 display 옛 경로만(chipOf). 점수가 없으면 채점기 띠
  const label = chipLabel(r);
  const chip = label ? `<span class="nspk-big__chip" aria-hidden="true">${label}</span>` : '';
  if (typeof r.score === 'number') return `<span class="nspk-big__v n-num" aria-hidden="true"><b class="nspk-big__n">${r.score}</b><span class="nspk-big__u">점</span></span><span class="nspk-big__tag" aria-hidden="true">참고</span>${chip}<span class="sr-only">참고 점수 ${r.score}점${label ? `, ${label}` : ''}</span>`;
  if (BAND_LABEL[r.band]) return `<span class="nspk-big__v">${BAND_LABEL[r.band]}</span><span class="nspk-big__tag">참고</span>`;
  return '';
}
/* 점수가 안 나왔을 때: 큰 자리에는 점수 대신 이유 한 줄(SPEAKQ), 할 일은 아래 카드에 그대로 */
const WHY = {
  no_speech: '목소리가 잘 안 들렸어요', too_short: '너무 짧게 녹음됐어요', too_long: '녹음이 너무 길었어요', low_snr: '주변 소리가 커요',
  alignment: '문장과 소리를 맞추기 어려웠어요', mismatch: '문장과 다르게 들렸어요', unsupported_text: '이 문장은 점수를 낼 수 없어요', bad_audio: '녹음이 고르지 않았어요',
  unclear: '또렷하게 듣기 어려웠어요', busy: '지금은 점수를 낼 수 없어요', unavailable: '지금은 점수를 낼 수 없어요',
};
const WHY_KIND = { login: '로그인하면 점수가 나와요', rate: '오늘 받을 수 있는 점수를 다 받았어요', invalid: '녹음을 읽지 못했어요', offline: '인터넷이 끊겨서 점수를 못 냈어요', down: '서버가 답하지 않아 점수를 못 냈어요', off: '지금은 점수를 낼 수 없어요' };
const whyLine = (r) => WHY[r?.reason] || WHY_KIND[r?.kind] || '점수를 내지 못했어요';
function noteHTML(r) {
  if (!r?.text) return '';
  return `<span class="nspk-big__v">${esc(whyLine(r))}</span>`;
}
/** 글자 칸: 어절마다 묶고, 앱이 짚은 글자(n번째 한글 음절)는 연한 빨강 */
function glyphsHTML(text, re = -1) {
  let k = 0;
  return text.split(' ').filter(Boolean).map((w) => `<li>${[...w].filter((c) => /[가-힣]/.test(c)).map((c) => {
    const on = k === re; k += 1;
    return `<span class="nspk-glyph${on ? ' is-re' : ''}" style="--k:${k - 1}"${on ? ` aria-label="앱이 짚은 글자 ${esc(c)}"` : ''}>${esc(c)}</span>`;
  }).join('')}</li>`).join('');
}
/* '다시 들어 볼 소리'(결정 0030, FEEDAUD 12-17): 서버가 가리킨 글자 하나를 글자 칸에서 연한 빨강으로, 아래 카드에 '앱에는 ㅅ이 ㄷ처럼 들렸어요' 한 줄과
   그 부분 내 소리·본보기·입 모양 견주기. 글자가 없으면 아무 글자도 짚지 않는다(거짓 표시를 줄이는 채점기 문턱 그대로). 맞다 틀리다는 말하지 않는다 */
function clearRecheck() {
  const line = document.getElementById('nspk-line');
  line?.querySelectorAll('.nspk-re').forEach((el) => el.replaceWith(document.createTextNode(el.textContent)));
  line?.normalize();
}
/** 문장 줄에서 n번째 한글 음절에 밑줄(말하기 전 화면으로 돌아갔을 때도 남게). 찾으면 true */
export function markRecheck(res) {
  clearRecheck();
  const hit = res?.recheck?.[0];
  const line = document.getElementById('nspk-line');
  if (!hit || !line) return false;
  let n = 0; let found = null;
  const walker = document.createTreeWalker(line, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node && !found; node = walker.nextNode()) {
    const txt = node.nodeValue;
    for (let i = 0; i < txt.length; i += 1) {
      if (/[가-힣]/.test(txt[i])) { if (n === hit.syllable) { found = { node, i }; break; } n += 1; }
    }
  }
  if (!found) return false;
  const { node, i } = found; const ch = node.nodeValue[i];
  const after = node.splitText(i + 1); node.splitText(i);
  const mark = document.createElement('span'); mark.className = 'nspk-re'; mark.textContent = ch;
  after.parentNode.insertBefore(mark, after); node.nextSibling?.remove?.();
  return true;
}
const TTS_TAG = '<p class="nspk-tts"><span class="nk-tag n-t-sub n-c-sub">기계 생성 음성</span></p>'; // 본보기 소리 근처 표기(QAA11Y 17)
const chipPlay = (id, label, aria, cls = '') => `<button type="button" class="nspk-chip${cls}" id="${id}" aria-label="${esc(aria)}">${nIcon('start', { cls: 'n-round__go' })}${nIcon('stop', { cls: 'n-round__stop' })}<span>${esc(label)}</span></button>`;
/** 들린 대로 카드: 앱이 짚은 글자 한 줄(참고) + [내 '천' 듣기](채점기가 글자 구간 t0·t1 을 줬을 때만) [본보기] [입 모양](대신 들린 소리가 있을 때만).
    글자를 못 짚었으면 그 사정 한 줄 + [본보기 듣기] */
function fbHTML(view, note, part) {
  if (view) {
    return `<p class="nspk-c__line n-t-body-b">${esc(view.line)}</p><div class="nspk-chips">${
      part ? chipPlay('nspk-fb-mine', `내 ‘${view.ch}’ 듣기`, `‘${view.ch}’ 부분 내 목소리 듣기`) : ''}${
      chipPlay('nspk-fb-model', '본보기', `본보기 ‘${view.word}’ 듣기, 기계 생성 음성`)}${
      view.altCh ? `<a class="nspk-chip" href="#/practice/lipread/compare?a=${encodeURIComponent(view.ch)}&amp;b=${encodeURIComponent(view.altCh)}" aria-label="${esc(`${view.ch}, ${view.altCh} 입 모양 견주기`)}">${nIcon('lips')}<span>입 모양</span></a>` : ''}</div>${TTS_TAG}`;
  }
  if (!note) return '';
  return `<p class="nspk-c__line n-t-body-b">${esc(note)}</p><div class="nspk-chips">${chipPlay('nspk-fb-model', '본보기 듣기', '본보기 문장 듣기, 기계 생성 음성')}</div>${TTS_TAG}`;
}
/* 목소리 줄(SPEAKQ): 이름 · 막대(연한 칸 = 기준 범위, 파랑 = 내 값) · '−30dB · 알맞아요'. ok: 막대 눈금으로 옮긴 기준 범위 [시작, 끝](0~1) */
const pc = (v) => `${Math.round(Math.max(0, Math.min(1, v)) * 1000) / 10}%`;
const meterRow = (name, b, val, ok, aria) => (b ? `<li class="nspk-m${b.key === 'ok' ? '' : ' is-off'}"><span class="n-t-body-b">${name}</span><span class="nr-meter__bar" role="img" aria-label="${esc(aria)}">${ok ? `<b class="nspk-m__ok" style="left:${pc(ok[0])};width:${pc(ok[1] - ok[0])}"></b>` : ''}<i style="width:${pc(b.fill)}"></i></span><span class="n-t-body-b n-num">${val ? `<span class="nspk-m__v">${esc(val)}</span> · ${esc(b.word)}` : `<span class="nspk-m__v">${esc(b.word)}</span>`}</span></li>` : '');
/** 목소리 카드: 크기 dB·높낮이 반음·빠르기 자/초(잴 수 있는 줄만, speak-quant.js). 머리에 [내 목소리] 전체 듣기 */
function voiceHTML(v = {}) {
  const { loud, pitch, pace } = v;
  const rows = [
    // 크기: 음수 dBFS 는 보이지 않고 기준 범위와의 차이만(메인 검수). 막대의 기준 칸은 그대로
    meterRow('크기', loud, '', loud && [(loud.lo + 60) / 50, (loud.hi + 60) / 50], loud && `크기 ${loud.word}`),
    meterRow('높낮이', pitch, pitch && `반음 ${pitch.semi.toFixed(1)}`, pitch && [0.6 / 2, 1.7 / 2],
      pitch && `높낮이 ${pitch.word}, 오르내린 폭 ${pitch.semi.toFixed(1)}반음, 본보기 ${pitch.goal.toFixed(1)}반음, 알맞은 범위 ${pitch.lo}에서 ${pitch.hi}반음`),
    meterRow('빠르기', pace, pace && `초당 ${pace.sps.toFixed(1)}자`, pace && [(1 / 1.45) / 2, (1 / 0.7) / 2],
      pace && `빠르기 ${pace.word}, 초당 ${pace.sps.toFixed(1)}글자, 알맞은 범위 ${pace.lo}에서 ${pace.hi}글자`),
  ].join('');
  return `<div class="nspk-c__h"><h2 class="n-t-body-b">목소리</h2>${chipPlay('nspk-hear', '내 목소리', '내 목소리 듣기', ' nspk-chip--sm')}</div>${rows ? `<ul class="nr-meter">${rows}</ul>` : ''}`;
}
/** 문장별 점수(SPEAKQ): 말한 문장은 참고 점수 숫자, 지금 문장은 파랑, 아직 안 말한 문장은 회색 –, 점수를 못 낸 문장은 흰 칸 –.
    said[i]: null(아직) | {score, band}(말함. score 가 없으면 띠 막대, 둘 다 없으면 –) */
const FILL = { low: 1, mid: 2, high: 3 };
function sentsHTML(said, now) {
  return `<h2 class="n-t-body-b">${BOARD ? '낱말별 점수' : '문장별 점수'}</h2><ol class="nspk-sents" style="--n:${said.length}">${said.map((x, i) => {
    const cls = i === now ? ' is-now' : x == null ? ' is-todo' : '';
    const sc = typeof x?.score === 'number' ? x.score : null; const f = FILL[x?.band] || 0;
    const v = sc != null ? `<b class="n-num">${sc}</b>` : f ? [1, 2, 3].map((k) => `<i${k <= f ? ' class="is-on"' : ''}></i>`).join('') : '–';
    const what = sc != null ? `참고 ${sc}점` : BAND_LABEL[x?.band] ? `참고 ${BAND_LABEL[x.band]}` : x == null ? '아직 안 말함' : '점수 없음';
    return `<li class="nspk-sent${cls}" aria-label="${i + 1}번째${i === now ? ', 지금' : ''}, ${what}"><span class="nspk-sent__v" aria-hidden="true">${v}</span><span class="nspk-sent__n" aria-hidden="true">${i + 1}</span></li>`;
  }).join('')}</ol>`;
}
function actHTML(st, last = false) {
  if (st === 'nomic') return `<h2 class="n-t-card">마이크를 쓸 수 없어요</h2><div class="n-btns">${nButton({ label: '건너뛰기', id: 'nspk-skip' })}${nButton({ label: '마이크 켜기', kind: 'main', id: 'nspk-mic-on' })}</div>`;
  if (st === 'rec') return `<div class="nspk-mic">${nRound({ id: 'nspk-stop', label: '녹음 멈추기', icon: 'stop', kind: 'recording' })}</div>`;
  if (st === 'after') {
    return `<h2 class="nspk-res__h n-t-card">들린 대로</h2>
      <section class="nspk-c is-said is-wait" id="nspk-fb" aria-label="들린 대로" aria-busy="true"></section>
      <section class="nspk-c" id="nspk-voice" aria-label="목소리"></section>
      <section class="nspk-c" id="nspk-sents" aria-label="${BOARD ? '낱말별 점수' : '문장별 점수'}"></section>
      <div class="n-btns">${nButton({ label: '다시 말하기', id: 'nspk-again' })}${nButton({ label: last ? '결과 보기' : '다음 문장', kind: 'main', id: 'nspk-next' })}</div>`;
  }
  return `<div class="nspk-mic">${nRound({ id: 'nspk-start', label: '말하기 시작', icon: 'mic' })}</div>`;
}

export function render(ctx) {
  pickItems(ctx?.query);
  const it = ITEMS[0];
  return `<div class="n-focus nspk">
    <section class="n-stage" aria-label="본보기">
      <div class="n-topbar">${nQuit({ href: '#/practice' })}${nProgress({ value: 1, max: ITEMS.length, id: 'nspk-progress' })}</div>
      <h1 class="n-stage__q n-t-title nspk-line" id="nspk-line">${lineHTML(it)}</h1>
      <div class="nspk-res" id="nspk-res"><p class="nspk-big" id="nspk-score" aria-live="polite"></p><ul class="nspk-glyphs" id="nspk-glyphs" aria-label="문장 글자">${glyphsHTML(textOf(it))}</ul></div>
      <div class="n-stage__mid">${nFacePlayer({ id: 'nspk-face', playLabel: '본보기 보고 듣기' }).replace('class="n-round"', 'class="n-round is-white"')}</div>
    </section>
    <section class="n-choose" aria-label="내 목소리">
      <div class="nspk-board" id="nspk-board">${chartHTML(it)}</div>
      <div class="nspk-act" id="nspk-act">${actHTML('ready')}</div>
    </section>
    <p class="sr-only" id="nspk-say" role="status"></p>
  </div>`;
}

/* ───────── 말하는 동안의 높낮이 ───────── */
/** 마이크 소리에서 40ms 마다 높낮이를 찾아 onPitch(초, Hz) 로 알려 준다. 돌려주는 함수를 부르면 멈춘다 */
function watchPitch(stream, onPitch) {
  let ac; let timer = 0;
  try {
    ac = new (window.AudioContext || window.webkitAudioContext)();
    const an = ac.createAnalyser(); an.fftSize = 2048;
    ac.createMediaStreamSource(stream).connect(an);
    const buf = new Float32Array(an.fftSize);
    const step = Math.max(1, Math.round(ac.sampleRate / 16000)); const sr = ac.sampleRate / step;
    const n = Math.floor(an.fftSize / step); const win = Math.min(n, 640); const s = new Float32Array(win);
    const lo = Math.floor(sr / 400); const hi = Math.min(win - 1, Math.floor(sr / 70));
    const tick = () => {
      an.getFloatTimeDomainData(buf);
      let e = 0;
      for (let i = 0; i < win; i += 1) { s[i] = buf[(n - win + i) * step]; e += s[i] * s[i]; }
      if (e / win < 1e-4) return;
      let best = 0; let lag = 0;
      for (let l = lo; l <= hi; l += 1) { let r = 0; for (let i = 0; i + l < win; i += 1) r += s[i] * s[i + l]; if (r > best) { best = r; lag = l; } }
      if (lag && best / e > 0.45) onPitch(performance.now() / 1000, sr / lag);
    };
    timer = setInterval(tick, 40);
  } catch { /* 선은 다 말한 뒤에 그린다 */ }
  return () => { clearInterval(timer); try { ac?.close(); } catch { /* 이미 닫힘 */ } };
}
/** 앞뒤의 조용한 곳을 빼고 말한 데만 */
function trimQuiet(samples) {
  const f = 320; let a = -1; let b = 0;
  for (let i = 0; i + f <= samples.length; i += f) {
    let e = 0;
    for (let k = 0; k < f; k += 1) e += samples[i + k] * samples[i + k];
    if (e / f > 1e-4) { if (a < 0) a = i; b = i + f; }
  }
  return a < 0 ? samples : samples.slice(a, b);
}

export function mount(root, ctx) {
  const $ = (s) => root.querySelector(s);
  let idx = 0; let st = 'ready'; let gone = false; let seq = 0; let opening = false; let step = () => {};
  let rec = null; let offPitch = null; let levels = [];
  let take = null; // 지금 문장에서 마지막으로 말한 것 { entry, ms, result, logged }
  const said = ITEMS.map(() => null); // 문장별 {score, band}(점수·띠가 없으면 null 값), 아직이면 null
  let audio = null;
  speakLog.forEach((x) => x.url && URL.revokeObjectURL(x.url));
  speakLog.length = 0;
  speakRound.key = BOARD ? `speak:${BOARD.id}` : 'speak:sent'; // 판 끝 '지난번 대비'는 같은 판끼리(문장 읽기 / 낱말 판마다)
  beginSession('speak');
  preload(ITEMS.map(textOf));
  const face = bindFace($('#nspk-face'), { text: () => textOf(ITEMS[idx]), sound: true, autoplay: false });
  const offReport = mountReportCorner(root, () => ({ kind: 'speak', id: questionId('speak', textOf(ITEMS[idx])) })); // 구석 '이 문제 알리기'
  const modelBtn = $('#nspk-face [data-n-play]');
  const tell = (t) => { $('#nspk-say').textContent = t; };

  /* 표 */
  const drawMine = (pts) => {
    $('#nspk-mine').setAttribute('d', curve(pts));
    const dot = $('#nspk-now'); const l = pts[pts.length - 1];
    dot.hidden = !l;
    if (l) { dot.style.left = `${((l[0] - X0) / PLOT_W) * 100}%`; dot.style.top = `${((l[1] - Y0) / PLOT_H) * 100}%`; }
  };
  const drawVol = (v) => { const m = $('#nspk-vol'); m.hidden = v == null; if (v != null) m.style.left = `${Math.max(0, Math.min(1, v)) * 100}%`; };
  const clearChart = () => { drawMine([]); drawVol(null); };

  /* 말하기 자리 */
  const setAct = (next, r) => {
    const had = $('#nspk-act').contains(document.activeElement);
    st = next;
    $('#nspk-act').innerHTML = actHTML(next, idx >= ITEMS.length - 1);
    root.querySelector('.nspk').classList.toggle('is-after', next === 'after');
    if (next === 'after') paintAfter(r);
    modelBtn.disabled = next === 'rec'; // 본보기 소리가 녹음에 들어가지 않게
    if (had) $('#nspk-act button')?.focus({ preventScroll: true });
    if (next === 'after' || next === 'nomic') appear($('#nspk-act'), { y: 0, ms: 180 });
  };
  /* 한 문장 직후 화면 채우기(RESULT2) */
  const paintScore = (r) => {
    const box = $('#nspk-score'); const html = scoreHTML(r);
    box.innerHTML = html || noteHTML(r);
    box.classList.toggle('is-note', !html);
    box.dataset.kind = r?.kind || '';
  };
  const paintSents = () => { const el = $('#nspk-sents'); if (el) el.innerHTML = sentsHTML(said, idx); };
  // 다시 그릴 때(높낮이·빠르기가 뒤늦게 채워질 때)는 이미 차오른 막대를 또 움직이지 않는다
  const paintVoice = (t) => { const el = $('#nspk-voice'); if (!el) return; const had = !!el.querySelector('.nr-meter'); el.innerHTML = voiceHTML(t?.voice); if (had) el.querySelector('.nr-meter')?.classList.add('is-still'); };
  const paintAfter = (r) => {
    paintScore(r);
    $('#nspk-glyphs').innerHTML = glyphsHTML(textOf(ITEMS[idx]));
    $('#nspk-glyphs').classList.remove('is-still');
    paintSents(); paintVoice(take);
  };
  const stopMine = () => { if (audio) { audio.pause(); audio = null; } $('#nspk-hear')?.classList.remove('is-playing'); };
  let seg = null; // 글자 부분 재생 { ac, src }
  const stopSeg = () => { if (seg) { const x = seg; seg = null; try { x.src.stop(); } catch { /* 이미 멈춤 */ } try { x.ac.close(); } catch { /* 이미 닫힘 */ } } $('#nspk-fb-mine')?.classList.remove('is-playing'); };
  const quiet = () => { if (face.isPlaying()) face.stop(); else stopTts(); stopMine(); stopSeg(); };

  /* 말한 것을 기록에 한 번만 남긴다. 참고 점수가 나오기 전에 넘어가도 빠지지 않게 */
  const commit = (t) => {
    if (!t || t.logged) return;
    t.logged = true;
    const band = t.result?.band;
    const wx = BOARD ? { sk: BOARD.stage === 3 ? 'cons' : 'word', x: BOARD.id } : {}; // 낱말 판 답은 문장 읽기(5단계 ④)로 세지 않는다
    // 정량 기록(SPEAKQ, 이 기기의 events 에만): 참고 점수·짚은 소리·크기 dB·높낮이 반음·빠르기 자/초. 기록 탭 7일 추이·약한 소리에 쓴다
    const q = {};
    if (typeof t.result?.score === 'number') q.score = t.result.score;
    if (typeof t.result?.recheck?.[0]?.token === 'string') q.tok = t.result.recheck[0].token;
    if (t.voice?.loud) q.db = t.voice.loud.db;
    if (t.voice?.pitch) q.semi = t.voice.pitch.semi;
    if (t.voice?.pace) q.sps = t.voice.pace.sps;
    if (t.result?.kind === 'abstain') q.hold = 1; // 보류(다른 문장·무음 등): 기록 탭 '문장 N개를 말했어요' 셈에서 뺀다
    logAttempt({ kind: 'speak', item: t.entry.text, ok: band ? band !== 'low' : true, ms: t.ms, extra: { ...(band ? { band } : {}), ...wx, ...q }, heard: typeof t.result?.heard === 'string' ? t.result.heard : '' });
  };

  async function start() {
    if (st === 'rec' || st === 'wait' || opening) return;
    opening = true;
    quiet(); haptic('select');
    const mic = await openMic();
    opening = false;
    if (gone) { mic.stream?.getTracks().forEach((t) => t.stop()); return; }
    if (mic.error) { setAct('nomic'); tell('마이크를 쓸 수 없어요'); return; }
    commit(take); take = null; seq += 1;
    clearChart(); clearRecheck(); levels = [];
    const text = textOf(ITEMS[idx]);
    const guess = Math.max(1.2, (getKnownDuration(text) || text.length * 0.2) * 1.2);
    const heard = []; let t0 = 0;
    setRecording(true);
    rec = startRecording(mic.stream, {
      onLevel(v) { if (st !== 'rec') return; if (v > 0.2) levels.push(v); drawVol(v); },
      onAutoStop: () => finish(),
    });
    offPitch = watchPitch(mic.stream, (t, hz) => {
      if (st !== 'rec') return;
      if (!t0) t0 = t;
      heard.push([t - t0, hz]);
      const mid = heard.map((h) => h[1]).sort((a, b) => a - b)[Math.floor(heard.length / 2)];
      const span = Math.max(guess, t - t0);
      const y = heard.map(([, f]) => Math.max(VMID - VSPAN, Math.min(VMID + VSPAN, VMID - 12 * Math.log2(f / mid) * SEMI)));
      drawMine(heard.map(([s], i) => [VX0 + (VX1 - VX0) * (s / span), (y[Math.max(0, i - 1)] + y[i] + y[Math.min(y.length - 1, i + 1)]) / 3]));
    });
    setAct('rec'); tell('녹음하고 있어요');
  }

  async function finish() {
    if (st !== 'rec' || !rec) return;
    seq += 1; const my = seq; const r = rec; const text = textOf(ITEMS[idx]);
    rec = null; offPitch?.(); offPitch = null;
    st = 'wait';
    const got = await r.stop();
    setRecording(false);
    if (gone || my !== seq) { URL.revokeObjectURL(got.url); return; }
    if (got.durationMs < 400) {
      URL.revokeObjectURL(got.url); clearChart(); setAct('ready'); toast('너무 짧게 녹음됐어요. 한 번 더 말해 볼까요?', { icon: 'info' });
      return;
    }
    let entry = speakLog.find((x) => x.text === text);
    if (entry) { URL.revokeObjectURL(entry.url); delete entry.score; delete entry.band; delete entry.re; delete entry.note; delete entry.tok; delete entry.alt; delete entry.voice; delete entry.hold; entry.url = got.url; } else { entry = { text, url: got.url }; speakLog.push(entry); }
    // 목소리 카드(speak-quant.js): 크기 dB·높낮이 반음·빠르기 자/초는 녹음을 풀어 본 뒤에 채운다. 서버가 잰 dB 가 오면 그 값으로 바꾼다
    const mine = { entry, ms: got.durationMs, result: { kind: 'checking' }, logged: false, samples: null, view: null, voice: {}, localDb: null };
    entry.voice = mine.voice; // 판 끝 목소리 평균(SPEAKQ)
    take = mine;
    drawVol(levels.length ? levels.reduce((a, b) => a + b, 0) / levels.length : got.peak || null);
    setAct('after', mine.result); tell('녹음을 마쳤어요');
    const put = (res) => {
      mine.result = res;
      if (take === mine || entry.url === got.url) { if (res.band) entry.band = res.band; if (typeof res.score === 'number') entry.score = res.score; entry.hold = res.kind === 'abstain'; } // 보류 문장은 목소리 평균에서 뺀다
      if (gone) return;
      commit(mine);
      if (take === mine) said[idx] = { score: typeof res.score === 'number' ? res.score : null, band: BAND_LABEL[res.band] ? res.band : null };
      if (take !== mine || st !== 'after') return;
      // 어느 글자·어느 소리(참고): 문장에서 그 글자를 찾았을 때만 말한다
      const view = recheckView(text, res.recheck?.[0]);
      const shownView = view && markRecheck(res) ? view : null;
      // 앱이 글자를 짚었으면 머리글을 한 단계 낮춘다('아주 가까워요'와 빨간 글자가 같이 나오지 않게, MERGE-scorer·QAPROD). 기록(logAttempt)은 채점기 띠 그대로
      const shown = shownView ? { ...res, band: LOWER[res.band] || res.band, marked: true } : res;
      if (shown !== res && (take === mine || entry.url === got.url)) entry.band = shown.band;
      if (take === mine) said[idx] = { score: typeof res.score === 'number' ? res.score : null, band: BAND_LABEL[shown.band] ? shown.band : null };
      const html = scoreHTML(shown);
      paintScore(shown);
      // 모션(SPEAKQ): 큰 점수 0→값 세기 300ms(움직임 줄이기면 countUp 이 바로 끝 값)
      const nEl = $('#nspk-score .nspk-big__n'); if (nEl && typeof shown.score === 'number') countUp(nEl, shown.score, { duration: 300 });
      const note = shownView ? '' : (noMarkLine(res) || res.text || '');
      mine.view = shownView;
      if (take === mine || entry.url === got.url) { entry.re = shownView ? shownView.line : ''; entry.note = note; entry.tok = shownView ? res.recheck[0].token : ''; entry.alt = shownView && typeof res.recheck[0].alt === 'string' ? res.recheck[0].alt : ''; } // tok·alt: 판 끝 계열 카드(RESULT3)
      $('#nspk-glyphs').innerHTML = glyphsHTML(text, shownView ? res.recheck[0].syllable : -1);
      $('#nspk-glyphs').classList.add('is-still'); // 글자 칸은 처음 한 번만 뒤집히듯 등장, 짚은 글자는 빨강 번짐만
      if (res.level) { const db = typeof res.level.db === 'number' ? res.level.db : mine.localDb; mine.voice.loud = loudQ(db, { clipped: !!res.level.loud }); }
      paintVoice(mine); paintSents();
      const hit = res.recheck?.[0];
      const part = !!shownView && typeof hit?.t0 === 'number' && typeof hit?.t1 === 'number' && hit.t1 > hit.t0; // 글자 구간을 알 때만 '내 ‘천’ 듣기'
      const fb = $('#nspk-fb');
      if (fb) {
        fb.classList.remove('is-wait'); fb.removeAttribute('aria-busy');
        fb.innerHTML = fbHTML(shownView, note, part); fb.hidden = !fb.innerHTML.trim();
        if (!fb.hidden) {
          appear(fb, { y: 0, ms: 180 });
          // 휴대폰: 아래 칸이 생겨 '다음' 단추가 화면 밖으로 밀리면 거기까지만 살짝 내린다
          const nb = $('#nspk-next');
          if (nb && nb.getBoundingClientRect().bottom > innerHeight) nb.scrollIntoView({ block: 'nearest', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
        }
      }
      const reMsg = shownView?.line || note;
      if (html) { haptic(shown.band === 'low' ? 'select' : 'ok'); tell(`참고 결과 ${typeof shown.score === 'number' ? `${shown.score}점, ` : ''}${chipLabel(shown)}${reMsg ? `. ${reMsg}` : ''}`); return; }
      tell(res.text || '');
      // 이유와 할 일은 '들린 대로' 카드에 그대로 남는다(RESULT2). 카드가 없을 때만 알림으로
      if (res.text && fb?.hidden) toast(res.text, { icon: 'info' });
    };
    let wav = null;
    try { wav = await toWav16k(got.blob); } catch { put({ kind: 'invalid', text: '녹음을 읽지 못했어요. 한 번 더 말해 볼까요?' }); return; }
    try { recordVoice(voiceSnapshot(wav.samples, text)); } catch { /* 목소리 기록(첫 녹음·최근 녹음)은 덤 */ }
    mine.samples = wav.samples; // 밑줄 친 글자 부분만 다시 들을 때 쓴다(이 화면에서만, 남기지 않는다)
    const spoken = trimQuiet(wav.samples);
    const pts = pointsOf(pitchPath(spoken).d);
    if (pts.length && !gone && take === mine && st === 'after') drawMine(pts);
    // 높낮이: 내 선의 세로 폭(10~90 백분위, 1반음 = SEMI px) ÷ 본보기 선의 폭. 빠르기: 본보기 길이 대비 말한 길이
    mine.voice.pitch = pitchQ(ysSpanSemis(pts.map((q) => q[1]), SEMI), pathSpanSemis(ITEMS[idx].targetPath, SEMI));
    // 낱말은 1초도 안 돼 빠르기 비율이 흔들린다(같은 본보기 소리를 넣어도 '빠르게'로 나옴): 낱말 판(BOARD)에서는 빠르기 줄을 빼기(SPEAK34)
    // 아무 소리도 안 잡힌 녹음은 말한 길이를 잴 수 없다: 빠르기 줄을 숨긴다(SPEAKSHOT 065: 무음인데 '조금 느려요')
    mine.voice.pace = BOARD || spoken === wav.samples ? null : paceQ(spoken.length / 16000, getKnownDuration(text), sylCount(text));
    // 크기: 서버와 같은 식(활성 구간 평균 dBFS)을 기기에서. 서버 값이 먼저 와 있으면 그대로 둔다
    mine.localDb = activeDbfs(wav.samples);
    if (!mine.voice.loud) mine.voice.loud = loudQ(mine.localDb);
    if (!gone && take === mine && st === 'after') paintVoice(mine);
    const ask = async () => { try { return await checkSentence(wav.bytes, text); } catch { return downResult(); } };
    let res = await ask();
    // 채점기가 막 켜지는 중이거나 바쁠 때: 같은 녹음으로 잠시 뒤 다시 물어본다(점수 자리에는 '살펴보는 중'이 이어진다)
    for (let n = 0; n < RETRY_MAX && res.retry; n += 1) {
      await new Promise((ok) => { setTimeout(ok, RETRY_WAIT_MS); });
      if (gone || take !== mine || st !== 'after') return;
      res = await ask(); // eslint-disable-line no-await-in-loop
    }
    put(BOARD ? wordNote(res) : res);
  }

  const hear = () => {
    if (audio) { stopMine(); return; }
    quiet();
    if (!take?.entry.url) return;
    const btn = $('#nspk-hear');
    const a = new Audio(take.entry.url);
    audio = a;
    btn.classList.add('is-playing');
    const done = () => { if (audio === a) { audio = null; btn.classList.remove('is-playing'); } };
    a.onended = done;
    a.play().catch(() => { if (audio === a) toast('녹음을 재생하지 못했어요', { icon: 'info' }); done(); });
  };

  /* 밑줄 친 글자 부분만 내 목소리로: 채점기가 준 구간(t0~t1) 앞뒤를 조금 넉넉히 */
  const hearPart = () => {
    if (seg) { stopSeg(); return; }
    quiet();
    const s = take?.samples; const hit = take?.result?.recheck?.[0];
    if (!s || !hit) return;
    const sr = 16000; const pad = 0.3;
    if (typeof hit.t0 !== 'number' || typeof hit.t1 !== 'number') return; // 글자 구간을 모르면 단추도 없다
    const a = Math.max(0, Math.floor((hit.t0 - pad) * sr));
    const b = Math.min(s.length, Math.ceil((hit.t1 + pad) * sr));
    if (b - a < 800) return;
    try {
      const ac = new (window.AudioContext || window.webkitAudioContext)();
      const buf = ac.createBuffer(1, b - a, sr); buf.copyToChannel(s.subarray(a, b), 0);
      const src = ac.createBufferSource(); src.buffer = buf; src.connect(ac.destination);
      const me = { ac, src }; seg = me;
      $('#nspk-fb-mine')?.classList.add('is-playing');
      src.onended = () => { if (seg === me) stopSeg(); };
      src.start();
    } catch { toast('녹음을 재생하지 못했어요', { icon: 'info' }); stopSeg(); }
  };
  const hearModel = () => { quiet(); say(take?.view ? take.view.word : textOf(ITEMS[idx])); }; // 짚은 글자가 있으면 그 낱말, 없으면 문장

  const next = () => {
    if (stepBusy()) return;
    quiet(); commit(take); take = null; seq += 1;
    haptic('select');
    // 문장 사이 전환 화면(nd-step.js): 덮인 동안 다음 문장을 그린다
    if (idx >= ITEMS.length - 1) {
      if (BOARD && speakLog.length) logRound({ k: 'speak', s: WORD_STAGE[BOARD.stage], n: speakLog.length, ok: speakLog.filter((x) => x.band !== 'low').length, x: BOARD.id }); // 3·4단계 ④ 한 판
      step = stepTo({ last: true, swap: () => ctx.go(speakLog.length ? `#/practice/complete?from=speak${BOARD ? `&w=${BOARD.stage}` : ''}` : '#/practice') }); return;
    }
    step = stepTo({
      n: idx + 2, total: ITEMS.length,
      swap: () => {
        if (gone) return;
        idx += 1;
        const it = ITEMS[idx];
        setNProgress($('#nspk-progress'), idx + 1, ITEMS.length);
        $('#nspk-line').innerHTML = lineHTML(it);
        $('#nspk-glyphs').innerHTML = glyphsHTML(textOf(it));
        $('#nspk-board').innerHTML = chartHTML(it);
        face.setText(textOf(it));
        setAct(st === 'nomic' ? 'nomic' : 'ready');
      },
    });
  };
  const micOn = async () => {
    haptic('select');
    const mic = await openMic();
    if (gone) { mic.stream?.getTracks().forEach((t) => t.stop()); return; }
    if (mic.error) { // 무엇을 하면 되는지 제목 자리에 바로 알려 준다
      const help = MIC_HELP[mic.error] ?? MIC_HELP.error;
      $('#nspk-act h2').textContent = help; tell(help); return;
    }
    mic.stream.getTracks().forEach((t) => t.stop());
    setAct('ready');
  };

  const ACT = { 'nspk-start': start, 'nspk-stop': finish, 'nspk-again': start, 'nspk-next': next, 'nspk-skip': next, 'nspk-mic-on': micOn, 'nspk-hear': hear, 'nspk-fb-mine': hearPart, 'nspk-fb-model': hearModel };
  const onClick = (e) => { const b = e.target.closest('#nspk-act button'); if (b) ACT[b.id]?.(); };
  const onKey = (e) => {
    if (document.querySelector('#overlay-root .n-over, #overlay-root .scrim') || e.target.closest?.('button, a, input, textarea')) return;
    if (e.code === 'Space') { e.preventDefault(); if (st === 'rec') finish(); else if (st === 'ready' || st === 'after') start(); }
    else if (e.key === 'Enter' && st === 'after') { e.preventDefault(); next(); }
  };
  root.addEventListener('click', onClick);
  modelBtn.addEventListener('click', stopMine); // 본보기를 누르면 듣던 내 목소리는 멈춘다
  document.addEventListener('keydown', onKey);

  if (ctx.query.get('nomic') === '1') setAct('nomic');
  const show = ctx.query.get('show');
  if (show === 'rec' || show === 'done') { // 마이크 없이 모양만 볼 때: 피그마에 있는 예시 선과 점수
    const p = $('#nspk-mine'); p.setAttribute('d', ITEMS[0].userPath);
    const len = p.getTotalLength() * (show === 'rec' ? 0.6 : 1);
    drawMine(Array.from({ length: 41 }, (_, i) => { const q = p.getPointAtLength(len * (i / 40)); return [q.x, q.y]; }));
    drawVol(0.57);
    setAct(show === 'rec' ? 'rec' : 'after', { kind: 'band', band: 'mid' }); // 예시: 숫자 점수는 만들지 않는다
  }

  return () => {
    gone = true; seq += 1; step(); offReport();
    commit(take);
    setRecording(false);
    offPitch?.();
    try { rec?.cancel(); } catch { /* 이미 멈춤 */ }
    stopMine(); stopSeg(); face.destroy(); stopTts();
    root.removeEventListener('click', onClick);
    document.removeEventListener('keydown', onKey);
  };
}
