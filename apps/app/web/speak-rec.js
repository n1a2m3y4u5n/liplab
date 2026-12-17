// 말하기 녹음 · 변환 · 발음 참고 호출 (작업 WIRE)
// 마이크(MediaRecorder) → 소리 크기(AnalyserNode) → 16kHz 모노 WAV → API speaking/check → '참고' 결과(점수 숫자 없음)
import { api, ensureLearner } from './api-client.js';
import { keepAwake, haptic } from './native/native.js'; // 앱에서만 동작(웹은 조용히 무시)
import { scoreOf } from './speak-quant.js';

/** 채점을 못 받았을 때: 인터넷 끊김과 서버 오류를 다른 말로(SPEAKSHOT: 둘이 같은 문구였다). 끊겼으면 다시 묻지 않는다 */
export const OFFLINE_TEXT = '인터넷이 끊겨서 보내지 못했어요. 녹음은 그대로 들어 볼 수 있어요.';
export const SERVER_DOWN_TEXT = '서버가 지금 답하지 않아요. 잠시 뒤 다시 말해 봐요. 녹음은 그대로 들어 볼 수 있어요.';
export function downResult(retry = false) {
  const off = typeof navigator !== 'undefined' && navigator.onLine === false;
  return off ? { kind: 'offline', text: OFFLINE_TEXT } : { kind: 'down', retry, text: SERVER_DOWN_TEXT };
}
const MAX_MS = 12000; // 서버 제한 15초보다 짧게 끊는다

export function micSupported() {
  return !!(navigator.mediaDevices?.getUserMedia && window.MediaRecorder);
}

/** 마이크를 연다. 실패 이유: denied(허용 안 함) · nomic(마이크 없음) · busy(다른 앱이 씀) · unsupported · error */
export async function openMic() {
  if (!micSupported()) return { error: 'unsupported' };
  try {
    // 브라우저 소리 처리(메아리·잡음 줄이기·자동 음량)는 모두 끈다(SCORERPATH 12-17, 예전 웹 useMic 와 같음).
    // 자동 음량은 보통 크기(-22dBFS)도 +7dB 올려 꼭대기가 깨져(clipped) '너무 커서 깨졌어요'를 냈고,
    // 잡음 줄이기를 켠 채 자동 음량만 끄면 운영 검수 녹음(speak2 '전전히')에서 ㅊ 을 못 짚었다. 모두 끄면 API 로 바로 보낸 것과 같다.
    const stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
    return { stream };
  } catch (e) {
    const n = e?.name || '';
    if (n === 'NotAllowedError' || n === 'SecurityError' || n === 'PermissionDeniedError') return { error: 'denied' };
    if (n === 'NotFoundError' || n === 'DevicesNotFoundError' || n === 'OverconstrainedError') return { error: 'nomic' };
    if (n === 'NotReadableError' || n === 'AbortError' || n === 'TrackStartError') return { error: 'busy' };
    return { error: 'error' };
  }
}

/** 녹음 시작. onLevel(0~1) 은 소리 크기(약 60ms마다). stop() 은 { blob, url, durationMs } */
export function startRecording(stream, { onLevel, onAutoStop } = {}) {
  const mime = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus'].find((m) => window.MediaRecorder.isTypeSupported?.(m)) || '';
  const rec = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
  const chunks = [];
  rec.ondataavailable = (e) => { if (e.data && e.data.size) chunks.push(e.data); };
  let ctx = null;
  let raf = 0;
  let peak = 0;
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    ctx = new AC();
    const src = ctx.createMediaStreamSource(stream);
    const an = ctx.createAnalyser();
    an.fftSize = 1024;
    src.connect(an);
    const buf = new Float32Array(an.fftSize);
    let last = 0;
    const tick = (t) => {
      an.getFloatTimeDomainData(buf);
      if (t - last > 55) {
        last = t;
        let sq = 0;
        for (let i = 0; i < buf.length; i++) sq += buf[i] * buf[i];
        const db = 20 * Math.log10(Math.sqrt(sq / buf.length) || 1e-6);
        const v = Math.min(1, Math.max(0, (db + 60) / 50)); // -60dB → 0, -10dB → 1
        peak = Math.max(peak, v);
        onLevel?.(v);
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
  } catch { /* 크기 막대만 못 그린다 */ }
  const t0 = performance.now();
  rec.start(250);
  keepAwake(true); haptic('tap');
  let stopped = false;
  const timer = setTimeout(() => { if (!stopped) onAutoStop?.(); }, MAX_MS);
  const cleanup = () => {
    stopped = true;
    clearTimeout(timer);
    cancelAnimationFrame(raf);
    try { ctx?.close(); } catch { /* ignore */ }
    stream.getTracks().forEach((t) => t.stop());
    keepAwake(false);
  };
  return {
    stop() {
      return new Promise((resolve) => {
        const finish = () => {
          const durationMs = Math.round(performance.now() - t0);
          cleanup();
          const blob = new Blob(chunks, { type: rec.mimeType || mime || 'audio/webm' });
          resolve({ blob, url: URL.createObjectURL(blob), durationMs, peak });
        };
        if (rec.state === 'inactive') { finish(); return; }
        rec.onstop = finish;
        try { rec.stop(); } catch { finish(); }
      });
    },
    cancel() { try { rec.state !== 'inactive' && rec.stop(); } catch { /* ignore */ } cleanup(); },
  };
}

/* ───────── 16kHz 모노 WAV ───────── */
export async function toWav16k(blob) {
  const AC = window.AudioContext || window.webkitAudioContext;
  const ctx = new AC();
  let decoded;
  try {
    decoded = await ctx.decodeAudioData(await blob.arrayBuffer());
  } finally { try { ctx.close(); } catch { /* ignore */ } }
  const len = Math.max(1, Math.ceil(decoded.duration * 16000));
  const off = new OfflineAudioContext(1, len, 16000);
  const src = off.createBufferSource();
  src.buffer = decoded;
  src.connect(off.destination);
  src.start();
  const out = await off.startRendering();
  const f32 = out.getChannelData(0);
  const pcm = new Int16Array(f32.length);
  for (let i = 0; i < f32.length; i++) {
    const v = Math.max(-1, Math.min(1, f32[i]));
    pcm[i] = v < 0 ? v * 0x8000 : v * 0x7fff;
  }
  const bytes = new Uint8Array(44 + pcm.length * 2);
  const dv = new DataView(bytes.buffer);
  const w = (o, s) => { for (let i = 0; i < s.length; i++) dv.setUint8(o + i, s.charCodeAt(i)); };
  w(0, 'RIFF'); dv.setUint32(4, 36 + pcm.length * 2, true); w(8, 'WAVE'); w(12, 'fmt ');
  dv.setUint32(16, 16, true); dv.setUint16(20, 1, true); dv.setUint16(22, 1, true);
  dv.setUint32(24, 16000, true); dv.setUint32(28, 32000, true); dv.setUint16(32, 2, true); dv.setUint16(34, 16, true);
  w(36, 'data'); dv.setUint32(40, pcm.length * 2, true);
  new Int16Array(bytes.buffer, 44, pcm.length).set(pcm);
  return { bytes, samples: f32, durationMs: Math.round(decoded.duration * 1000) };
}

/* ───────── 내 목소리 높낮이 (자기상관) → 그래프 곡선 ───────── */
export function pitchPath(samples, { x0 = 76, x1 = 696, yMid = 160, semitonePx = 12, ySpan = 84 } = {}) {
  const sr = 16000;
  const win = 640; // 40ms
  const hop = 320;
  const pts = [];
  for (let s = 0; s + win <= samples.length; s += hop) {
    let e = 0;
    for (let i = 0; i < win; i++) e += samples[s + i] * samples[s + i];
    if (e / win < 1e-4) { pts.push(null); continue; }
    let best = 0;
    let bestLag = 0;
    const minLag = Math.floor(sr / 400);
    const maxLag = Math.floor(sr / 70);
    let r0 = e;
    for (let lag = minLag; lag <= maxLag; lag++) {
      let r = 0;
      for (let i = 0; i + lag < win; i++) r += samples[s + i] * samples[s + i + lag];
      if (r > best) { best = r; bestLag = lag; }
    }
    pts.push(best / r0 > 0.45 && bestLag ? sr / bestLag : null);
  }
  const voiced = pts.filter(Boolean).sort((a, b) => a - b);
  if (voiced.length < 4) return { d: '', endY: yMid, voiced: voiced.length };
  const med = voiced[Math.floor(voiced.length / 2)];
  const first = pts.findIndex(Boolean);
  const last = pts.length - 1 - [...pts].reverse().findIndex(Boolean);
  const coords = [];
  pts.forEach((f, i) => {
    if (!f) return;
    const x = x0 + (x1 - x0) * ((i - first) / Math.max(1, last - first));
    const st = 12 * Math.log2(f / med);
    const y = Math.max(yMid - ySpan, Math.min(yMid + ySpan, yMid - st * semitonePx));
    coords.push([x, y]);
  });
  // 앞뒤 2개씩 평균으로 매끄럽게
  const sm = coords.map((c, i) => {
    let sum = 0; let n = 0;
    for (let k = -2; k <= 2; k++) { const q = coords[i + k]; if (q) { sum += q[1]; n += 1; } }
    return [c[0], sum / n];
  });
  let d = '';
  sm.forEach(([x, y], i) => {
    const prev = sm[i - 1];
    d += !prev || x - prev[0] > (x1 - x0) / 10 ? `M ${x.toFixed(1)} ${y.toFixed(1)} ` : `L ${x.toFixed(1)} ${y.toFixed(1)} `;
  });
  return { d: d.trim(), endY: sm[sm.length - 1][1], voiced: voiced.length };
}

/* ───────── 발음 참고 호출 ───────── */
const ABSTAIN_TEXT = {
  no_speech: '목소리가 잘 들리지 않았어요. 마이크에 조금 가까이서 다시 말해 볼까요?',
  low_snr: '주변 소리가 커서 참고 결과를 만들기 어려웠어요. 조용한 곳에서 다시 해 보세요.',
  too_short: '너무 짧게 녹음됐어요. 문장 끝까지 말해 볼까요?',
  too_long: '녹음이 너무 길었어요. 화면의 문장만 말해 볼까요?',
  alignment: '문장과 소리를 맞춰 보기 어려웠어요. 화면의 문장을 보며 다시 말해 볼까요?',
  mismatch: '화면의 문장과 다르게 들렸어요. 문장을 보며 다시 말해 볼까요?',
  unsupported_text: '이 문장은 아직 참고 결과를 낼 수 없어요. 녹음은 그대로 들어 볼 수 있어요.',
  bad_audio: '녹음이 고르지 않았어요. 한 번 더 해 볼까요?',
  busy: '지금 채점기가 바빠요. 잠시 뒤에 다시 해 보세요.',
  unavailable: '발음 참고 기능이 아직 준비 중이에요. 녹음은 그대로 들어 볼 수 있어요.',
};

/** 채점기가 바쁘거나 막 켜지는 중일 때(busy·unavailable·5xx·연결 안 됨) 같은 녹음으로 다시 묻는 간격과 횟수 */
export const RETRY_WAIT_MS = 6000;
export const RETRY_MAX = 2;

export const BAND_TEXT = {
  low: { head: '목표와 조금 달라요', hint: '본보기를 한 번 더 들어 보고, 천천히 다시 말해 볼까요?', fill: 1 },
  mid: { head: '목표와 꽤 비슷해요', hint: '거의 다 왔어요. 한 번 더 하면 더 또렷해져요.', fill: 2 },
  high: { head: '목표와 아주 가까워요', hint: '또박또박 잘 말했어요.', fill: 3 },
};

/** 결과를 화면에서 쓰기 쉬운 모양으로. kind: band | abstain | login | down | rate | invalid | off */
export async function checkSentence(wav, text) {
  const who = await ensureLearner();
  if (!who.id) {
    if (who.reason === 'down') return downResult();
    return { kind: 'login', text: '로그인하면 발음 참고 결과를 받을 수 있어요. 녹음은 지금도 들어 볼 수 있어요.' };
  }
  const ctl = new AbortController();
  const to = setTimeout(() => ctl.abort(), 40000);
  const clean = text.replace(/[?!.,~…]/g, '').replace(/\s+/g, ' ').trim().slice(0, 80);
  const res = await api(`/learners/${who.id}/speaking/check?text=${encodeURIComponent(clean)}`, {
    method: 'POST', rawBody: wav, contentType: 'audio/wav', signal: ctl.signal,
  });
  clearTimeout(to);
  if (res.code === 'ABORTED') return { kind: 'abstain', reason: 'busy', text: ABSTAIN_TEXT.busy };
  if (res.down) return downResult(true);
  if (res.status === 401) return { kind: 'login', text: '로그인하면 발음 참고 결과를 받을 수 있어요. 녹음은 지금도 들어 볼 수 있어요.' };
  if (res.status === 429) return { kind: 'rate', text: '오늘은 참고 결과를 많이 받았어요. 잠시 뒤에 다시 해 보세요.' };
  if (res.status === 422) return { kind: 'invalid', text: '녹음을 읽지 못했어요. 한 번 더 말해 볼까요?' };
  if (!res.ok) return { kind: 'abstain', reason: 'unavailable', retry: res.status >= 500, text: ABSTAIN_TEXT.unavailable };
  const d = res.data || {};
  const sc = d.scorer;
  // db: 서버가 잰 활성 구간 평균 dBFS(SPEAKQ 크기 숫자). 못 받으면 화면이 같은 식으로 기기에서 잰다
  const level = { loud: !!d.clipped, quiet: typeof d.activeLevelDbfs === 'number' && d.activeLevelDbfs < -38, ...(typeof d.activeLevelDbfs === 'number' ? { db: d.activeLevelDbfs } : {}) };
  if (!sc) return { kind: 'off', level, text: ABSTAIN_TEXT.unavailable };
  // '다시 들어 볼 소리'(결정 0030): 점수 없이 글자 하나. 서버가 안 주면 빈 목록
  // alt: 그 자리에서 대신 들린 같은 종류의 소리(예: o:ㅅ 대신 o:ㄷ). 예전 채점기는 안 준다
  const recheck = Array.isArray(sc.recheck) ? sc.recheck.filter((x) => Number.isInteger(x?.syllable) && typeof x.token === 'string').slice(0, 1)
    .map((x) => ({ syllable: x.syllable, token: x.token, alt: typeof x.alt === 'string' && x.alt[0] === x.token[0] && x.alt !== x.token ? x.alt : null, t0: typeof x.t0 === 'number' ? x.t0 : null, t1: typeof x.t1 === 'number' ? x.t1 : null })) : [];
  const noisy = sc.quality?.noisy === true;
  // score: 0~100 참고 점수(SPEAKQ, 사장님 결정 12-17). BAND 탭의 새 점수가 오면 그것, 아니면 therapist.display. 없으면 null(만들지 않음)
  if (sc.status === 'scored' && BAND_TEXT[sc.band]) return { kind: 'band', band: sc.band, score: scoreOf(sc), banded: typeof sc.score === 'number', level, recheck, noisy, ...BAND_TEXT[sc.band] };
  const reason = sc.abstain || 'unavailable';
  // 채점기가 바쁘거나 막 켜지는 중이면 잠시 뒤 같은 녹음으로 다시 물어볼 수 있다(화면이 이어서 시도)
  return { kind: 'abstain', reason, level, retry: reason === 'busy' || reason === 'unavailable', text: ABSTAIN_TEXT[reason] || ABSTAIN_TEXT.unavailable };
}

/** 내 목소리 변화 화면(R2)에 쓰는 작은 그림과 말 속도 */
export function voiceSnapshot(samples, text) {
  const box = pitchPath(samples, { x0: 8, x1: 208, yMid: 32, semitonePx: 3, ySpan: 22 });
  if (!box.d) return null;
  // 말한 구간(소리가 있는 처음~끝)
  const win = 320;
  let first = -1; let last = -1;
  for (let s0 = 0; s0 + win <= samples.length; s0 += win) {
    let e = 0;
    for (let i = 0; i < win; i++) e += samples[s0 + i] * samples[s0 + i];
    if (e / win > 4e-4) { if (first < 0) first = s0; last = s0 + win; }
  }
  const spanSec = first >= 0 ? (last - first) / 16000 : 0;
  const syl = (text.match(/[가-힣]/g) || []).length;
  return { t: Date.now(), path: box.d, endY: Math.round(box.endY * 10) / 10, sps: spanSec > 0.4 ? Math.round((syl / spanSec) * 10) / 10 : null };
}
