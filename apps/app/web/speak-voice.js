// 말하기 한 문장 직후 '목소리' 카드(RESULT2 12-17): 크기·높낮이·빠르기 막대와 오른쪽 한마디.
// 모두 브라우저가 녹음에서 직접 잰 값으로만 셈한다(채점기 값이 아니다). 잴 수 없으면 그 줄은 null → 화면에서 숨긴다.
//
// 문턱의 근거(지금 앱의 말하기 단계 기준을 그대로 쓴다. 새 숫자를 만들지 않았다)
// - 크기: 녹음 중 소리 크기 막대(speak-rec.js onLevel, 0~1)의 '알맞은 띠' 0.35~0.75 (nd-speak.css .nspk-vol__ok, speak-feedback.js loudOf).
//   서버가 잰 찌그러짐(clipped)·작음(activeLevelDbfs < -38 dBFS, speak-rec.js)이 있으면 그것이 먼저다.
// - 높낮이: 이 문장 목표 띠 표의 본보기 선(practice-extra.js targetPath)이 오르내리는 폭(반음)을 기준으로 내 높낮이 폭(반음)을 견준다.
//   표는 1반음 = 12px(p5-speak.js SEMI). 내 폭이 본보기의 0.6배 미만이면 '조금 평평', 1.7배 넘으면 '많이 오르내려요'.
//   0.6배는 목표 띠(본보기 선 ±띠) 안에 들기 어려운 정도로, 띠 표의 위아래 칸(VSPAN 84px = 7반음) 기준 눈대중이다(문헌 값 아님, 보고서에 적음).
// - 빠르기: 본보기(합성 음성) 길이 대비 내가 말한 길이(앞뒤 조용한 곳 뺌). FEEDAUD 의 paceOf 문턱 그대로(1.45배 넘으면 느림, 0.7배 미만이면 빠름).
//   막대에는 초당 글자 수(음절/초)를 같이 적는다. 본보기 길이를 모르면 빠르기 줄을 숨긴다.

export const LOUD_OK = [0.35, 0.75];
export const PITCH_FLAT = 0.6;
export const PITCH_WIDE = 1.7;
export const PACE_SLOW = 1.45;
export const PACE_FAST = 0.7;

const clamp01 = (v) => Math.max(0, Math.min(1, v));

/** 크기: avg(0~1, 말한 동안 평균), level {loud, quiet}(서버). {fill 0~1, word, key} | null */
export function loudBar(avg, level = {}) {
  if (avg == null && !level.loud && !level.quiet) return null;
  const fill = avg == null ? (level.loud ? 1 : 0.2) : clamp01(avg);
  if (level.loud) return { key: 'loud', fill, word: '너무 커서 깨졌어요' };
  if (level.quiet || avg < LOUD_OK[0]) return { key: 'quiet', fill, word: '조금 작아요' };
  if (avg > LOUD_OK[1]) return { key: 'loud', fill, word: '조금 커요' };
  return { key: 'ok', fill, word: '알맞아요' };
}

/** 내 높낮이 선(표 좌표의 y 값들) → 오르내린 폭(반음, 10~90 백분위라 튀는 점 하나에 흔들리지 않음). 점이 8개 미만이면 null */
export function ysSpanSemis(ys, semiPx = 12) {
  const xs = (ys || []).filter(Number.isFinite).sort((a, b) => a - b);
  if (xs.length < 8) return null;
  const q = (p) => xs[Math.min(xs.length - 1, Math.max(0, Math.round(p * (xs.length - 1))))];
  return (q(0.9) - q(0.1)) / semiPx;
}

/** SVG 경로(M/L/Q 좌표)의 세로 폭(px) → 반음(1반음 = semiPx) */
export function pathSpanSemis(d, semiPx = 12) {
  // 'x y' 쌍의 y 를 모두 모은다(C·Q 의 조절점 포함: 본보기 선이 그 안에서 움직이므로 폭을 조금 넉넉히 잡는다)
  const list = [...String(d || '').matchAll(/(-?[\d.]+)[ ,]\s*(-?[\d.]+)/g)].map((m) => Number(m[2]));
  if (list.length < 2) return null;
  return (Math.max(...list) - Math.min(...list)) / semiPx;
}

/** 높낮이: 내 폭 ÷ 본보기 폭. {fill, word, key, mine, goal} | null */
export function pitchBar(mineSemis, goalSemis) {
  if (typeof mineSemis !== 'number' || !(mineSemis >= 0) || !(goalSemis > 0)) return null;
  const r = mineSemis / goalSemis;
  const fill = clamp01(r / 2); // 본보기와 같으면 막대 절반
  if (r < PITCH_FLAT) return { key: 'flat', fill, word: '조금 평평', mine: mineSemis, goal: goalSemis };
  if (r > PITCH_WIDE) return { key: 'wide', fill, word: '많이 오르내려요', mine: mineSemis, goal: goalSemis };
  return { key: 'ok', fill, word: '알맞아요', mine: mineSemis, goal: goalSemis };
}

/** 빠르기: 내가 말한 길이·본보기 길이(초)·글자 수. {fill, word, key, sps} | null */
export function paceBar(mineSec, modelSec, syllables = 0) {
  if (typeof mineSec !== 'number' || !(mineSec > 0) || !(modelSec > 0)) return null;
  const r = mineSec / modelSec; // 1보다 크면 느림
  const sps = syllables > 0 ? syllables / mineSec : null;
  const fill = clamp01((1 / r) / 2); // 본보기와 같으면 막대 절반, 빠를수록 길다
  if (r > PACE_SLOW) return { key: 'slow', fill, word: '조금 느려요', sps };
  if (r < PACE_FAST) return { key: 'fast', fill, word: '조금 빨라요', sps };
  return { key: 'ok', fill, word: '알맞아요', sps };
}

/** 문장 속 한글 글자 수 */
export const sylCount = (text) => [...String(text || '')].filter((c) => c >= '가' && c <= '힣').length;
