// 상황 대화 3단계 '시끄러운 곳 대화'의 소음 섞기
// - 소음 원음: 듣기 6단계(@소음/*)와 같은 웅성거림(옛 립랩 data/sound/noise/babble — 우리 합성 음성 여러 명을 겹쳐 만든 것이라 남의 저작물이 아니다).
//   /dev-tts/<keyOf('@소음바탕/웅성거림')>.(m4a|ogg) 로 합성 음성과 같은 길로 내준다.
// - 장소마다 바탕을 바꾼다: 지하철·버스는 웅성거림 + 낮게 울리는 차 소리(gen3.py 의 rumble 과 같은 30~220Hz 띠 잡음), 나머지는 웅성거림.
// - 소음 크기(SNR)는 듣기 6단계와 같은 정의·같은 단계: 약하게 10dB · 보통 5dB · 세게 0dB.
//   상대 말(합성 음성)의 말하는 구간 RMS 를 SPEECH_RMS(재는 법: content/noise/calibrate.mjs)로 두고, 소음 RMS 가 그보다 SNR 만큼 작게 소리를 줄인다.
// - 들을 차례에만 소음이 깔리고(장소에 들어가 있는 느낌), 말할 차례에는 마이크 인식을 위해 조용해진다.
// - 소리를 못 내는 경우(오프라인·파일 없음·소리 장치 없음)에는 화면을 멈추지 않고 state 를 'fail' 로 알린다. 대화는 소음 없이 이어진다.
import { keyOf } from './tts-play.js';

export const NOISE_TEXT = '@소음바탕/웅성거림';
/** 합성 음성(상대 말) 말하는 구간 RMS — content/noise/calibrate.mjs 로 잰 값(상황 대화 짧은 대화 22개 중앙값 0.194, 범위 0.174~0.206) */
export const SPEECH_RMS = 0.194;
export const LEVELS = [
  { value: 'low', label: '약하게', snr: 10 },
  { value: 'mid', label: '보통', snr: 5 },
  { value: 'high', label: '세게', snr: 0 },
];
const PLACE_BED = { transit: 'transit' };
const PLACE_NAME = { cafe: '카페', restaurant: '식당', mart: '마트', transit: '지하철', hospital: '병원 대기실', pharmacy: '약국', bank: '은행', office: '주민센터', parcel: '우체국', meeting: '회의실', phone: '전화 너머' };
/** 장소 → 소음 이름표("카페 소음")와 바탕 종류 */
export function placeNoise(placeId) {
  return { bed: PLACE_BED[placeId] || 'crowd', name: `${PLACE_NAME[placeId] || '사람 많은 곳'} 소음` };
}
export const levelOf = (v) => LEVELS.find((l) => l.value === v) || LEVELS[0];
/** 소음 소리 크기(곱할 값): 소음 RMS 를 말소리 RMS / 10^(SNR/20) 로 맞춘다 */
export function gainFor(snr, noiseRms, speechRms = SPEECH_RMS) {
  if (!(noiseRms > 0)) return 0;
  return speechRms / noiseRms / 10 ** (snr / 20);
}
/** 두 바탕을 섞을 때: 차 소리는 웅성거림보다 3dB 작게(합친 RMS 가 1 이 되게 나눈다) */
export const MIX = { crowd: { babble: 1, rumble: 0 }, transit: { babble: 0.82, rumble: 0.58 } };

/* 마지막에 고른 소음 크기(기기에만) */
const KEY = 'liplab.talk.noise';
export function readLevel() { try { const v = localStorage.getItem(KEY); return levelOf(v).value; } catch { return LEVELS[0].value; } }
export function saveLevel(v) { try { localStorage.setItem(KEY, levelOf(v).value); } catch { /* 못 적어도 계속 */ } }

/** 브라우저 소음 재생기. onState('ready'|'fail'|'blocked') */
export function createTalkNoise({ bed = 'crowd', onState } = {}) {
  let ac = null; let out = null; let parts = null; let want = 0; let dead = false; let state = 'idle'; let loading = null;
  const set = (s) => { if (state === s) return; state = s; onState?.(s); };
  const urlOf = (ext) => `/dev-tts/${keyOf(NOISE_TEXT)}.${ext}`;
  const rmsOf = (buf) => { const x = buf.getChannelData(0); let s = 0; for (let i = 0; i < x.length; i += 4) s += x[i] * x[i]; return Math.sqrt(s / Math.ceil(x.length / 4)); };
  async function fetchBuf() {
    const mp4 = typeof Audio !== 'undefined' && new Audio().canPlayType('audio/mp4; codecs="mp4a.40.2"');
    for (const ext of mp4 ? ['m4a', 'ogg'] : ['ogg', 'm4a']) {
      try {
        const r = await fetch(urlOf(ext)); if (!r.ok) continue;
        return await ac.decodeAudioData(await r.arrayBuffer());
      } catch { /* 다른 형식으로 */ }
    }
    return null;
  }
  function rumble() { // 30~220Hz 띠 잡음 2초(돌려 쓴다). RMS 1 로 맞춘다
    const n = ac.sampleRate * 2; const buf = ac.createBuffer(1, n, ac.sampleRate); const x = buf.getChannelData(0);
    let a = 0; let b = 0; for (let i = 0; i < n; i++) { const w = Math.random() * 2 - 1; a += (w - a) * (2 * Math.PI * 220 / ac.sampleRate); b += (a - b) * (2 * Math.PI * 30 / ac.sampleRate); x[i] = a - b; }
    const r = rmsOf(buf) || 1; for (let i = 0; i < n; i++) x[i] /= r;
    return buf;
  }
  async function load() {
    const AC = globalThis.AudioContext || globalThis.webkitAudioContext;
    if (!AC) { set('fail'); return false; }
    try { ac = new AC(); } catch { set('fail'); return false; }
    const babble = await fetchBuf();
    if (dead) return false;
    if (!babble) { set('fail'); return false; }
    out = ac.createGain(); out.gain.value = 0; out.connect(ac.destination);
    const m = MIX[bed] || MIX.crowd;
    const loop = (buf, g) => { const s = ac.createBufferSource(); s.buffer = buf; s.loop = true; const gn = ac.createGain(); gn.gain.value = g; s.connect(gn); gn.connect(out); s.start(0, Math.random() * Math.max(0, buf.duration - 1)); return s; };
    const nb = rmsOf(babble) || 1;
    parts = [loop(babble, m.babble / nb)];
    if (m.rumble) parts.push(loop(rumble(), m.rumble));
    set(ac.state === 'running' ? 'ready' : 'blocked');
    apply();
    return true;
  }
  function apply(fast = false) {
    if (!out) return;
    try { out.gain.setTargetAtTime(want, ac.currentTime, fast ? 0.03 : 0.25); } catch { out.gain.value = want; }
  }
  return {
    get state() { return state; },
    /** snr(dB)로 소음을 켠다. null 이면 끈다(말할 차례·화면을 떠날 때) */
    async level(snr) {
      want = snr == null ? 0 : gainFor(snr, 1);
      if (snr != null && !ac && !loading) loading = load();
      if (loading) await loading;
      if (dead) return;
      apply(snr == null);
    },
    /** 사용자가 누른 뒤 다시 깨운다(자동 재생이 막혔을 때) */
    async wake() {
      if (!ac || ac.state === 'running') return;
      try { await ac.resume(); if (ac.state === 'running') set('ready'); } catch { /* 그대로 */ }
    },
    destroy() {
      dead = true; want = 0;
      try { parts?.forEach((s) => s.stop()); } catch { /* 이미 멈춤 */ }
      try { ac?.close(); } catch { /* 이미 닫힘 */ }
      ac = null; out = null; parts = null;
    },
  };
}
