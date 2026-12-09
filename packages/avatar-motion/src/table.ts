/**
 * THE TABLE — every number that shapes the mouth lives here, so a speech-language pathologist can tune them without
 * reading the engine. Source: docs/01-strategy/07-ml-avatar.md 4.2–4.6. Status: PLACEHOLDER, NOT CALIBRATED.
 *
 * - Targets are written for 또박또박 (clear, natural, NOT exaggerated) speech. Each value is [target, lo, hi]: `lo..hi` is
 *   the plausible human range we believe in today. Calibration against LIPLAB-AV (front + side video + ARKit) and the 538
 *   trajectory aggregates must replace these numbers; SLP review signs them off (07 4.8).
 * - Scales: 0 = relaxed neutral, 1 = the largest value a speaking adult plausibly reaches. `jaw` 1.0 ≈ 22° jaw rotation on
 *   the dev rig (rig.ts), so ㅏ 0.45 ≈ 10°. `width` is deliberately modest: the old table spread ㅣ ~6× too wide.
 * - Dominance (Cohen–Massaro): D(τ) = α·exp(−3·(|τ|/reach)^c) outside a segment's hold, α inside it. `reach` (ms) is
 *   where D falls to 5 % of α: `pre` before the hold (anticipation), `post` after it (carry-over). α values are relative
 *   weights between neighbours, not probabilities.
 */
import type { ChannelGroup, MouthChannel, PhoneClass, PresetName } from './types.ts';

export type T3 = readonly [value: number, lo: number, hi: number];
export interface Dom {
  /** α: relative weight */
  a: number;
  /** anticipatory reach, ms */
  pre: number;
  /** carry-over reach, ms */
  post: number;
}

export interface ChannelInfo {
  ko: string;
  /** neutral value at rest */
  rest: number;
  /** hard bounds after scaling (no phone may exceed them) */
  min: number;
  max: number;
}

export const CHANNEL_INFO: Record<MouthChannel, ChannelInfo> = {
  jaw: { ko: '턱', rest: 0.02, min: 0, max: 0.6 },
  lipPart: { ko: '입술 틈', rest: 0, min: 0, max: 0.4 },
  width: { ko: '입술 폭', rest: 0, min: 0, max: 0.45 },
  round: { ko: '둥글림', rest: 0, min: 0, max: 0.9 },
  protrude: { ko: '돌출', rest: 0, min: 0, max: 0.85 },
  philtrum: { ko: '인중', rest: 0, min: 0, max: 0.7 },
  upperLip: { ko: '윗입술', rest: 0, min: 0, max: 0.35 },
  closure: { ko: '닫힘', rest: 1, min: 0, max: 1 },
  press: { ko: '누름', rest: 0.05, min: 0, max: 0.8 },
  tongueTip: { ko: '혀끝', rest: 0, min: 0, max: 1 },
  tongueBody: { ko: '혀 몸통', rest: 0.1, min: 0, max: 1 },
};

/** JALI time curve defaults (07 4.3): onset 120 ms before the peak, hold to 75 % of the phone, 120 ms decay. */
export const TIME_CURVE = { holdFraction: 0.75, onsetMs: 120, decayMs: 120, exponent: 1 } as const;

/** Default dominance per phone class and channel group. Rows below may override per phone. */
export const CLASS_DOMINANCE: Record<PhoneClass, Record<ChannelGroup, Dom>> = {
  // vowels own the jaw and lips; rounding/protrusion reach further ahead (07 4.3: ~150 ms anticipation)
  vowel: { jaw: { a: 1, pre: 120, post: 120 }, lips: { a: 0.9, pre: 120, post: 120 }, round: { a: 0.9, pre: 120, post: 120 }, seal: { a: 1, pre: 60, post: 60 }, tongue: { a: 0.5, pre: 120, post: 120 } },
  // glides are short and decisive on the lips (ㅠ must START spread), weak on the jaw
  glide: { jaw: { a: 0.3, pre: 60, post: 60 }, lips: { a: 2.4, pre: 35, post: 35 }, round: { a: 2.4, pre: 35, post: 35 }, seal: { a: 1, pre: 40, post: 40 }, tongue: { a: 0.6, pre: 60, post: 60 } },
  // lips seal hard and release fast; lip shape (round/spread) is borrowed from the neighbours
  bilabial: { jaw: { a: 0.7, pre: 100, post: 90 }, lips: { a: 0.12, pre: 100, post: 100 }, round: { a: 0.15, pre: 100, post: 100 }, seal: { a: 4, pre: 100, post: 40 }, tongue: { a: 0.1, pre: 100, post: 100 } },
  alveolar: { jaw: { a: 0.6, pre: 100, post: 90 }, lips: { a: 0.08, pre: 100, post: 100 }, round: { a: 0.08, pre: 100, post: 100 }, seal: { a: 0.6, pre: 60, post: 60 }, tongue: { a: 2, pre: 80, post: 80 } },
  // sibilants hold the teeth nearly together: strong jaw dominance
  sibilant: { jaw: { a: 1.4, pre: 100, post: 80 }, lips: { a: 0.5, pre: 90, post: 80 }, round: { a: 0.12, pre: 100, post: 100 }, seal: { a: 0.8, pre: 60, post: 60 }, tongue: { a: 1.5, pre: 80, post: 80 } },
  affricate: { jaw: { a: 1.3, pre: 100, post: 80 }, lips: { a: 0.5, pre: 90, post: 80 }, round: { a: 0.5, pre: 120, post: 100 }, seal: { a: 0.8, pre: 60, post: 60 }, tongue: { a: 1.5, pre: 80, post: 80 } },
  liquid: { jaw: { a: 0.3, pre: 80, post: 80 }, lips: { a: 0.06, pre: 100, post: 100 }, round: { a: 0.06, pre: 100, post: 100 }, seal: { a: 0.4, pre: 50, post: 50 }, tongue: { a: 2.5, pre: 40, post: 40 } },
  // velar/glottal: small lip α (07 4.3) — the lips follow the neighbouring vowels
  velar: { jaw: { a: 0.45, pre: 100, post: 90 }, lips: { a: 0.05, pre: 100, post: 100 }, round: { a: 0.05, pre: 100, post: 100 }, seal: { a: 0.5, pre: 60, post: 60 }, tongue: { a: 2, pre: 90, post: 90 } },
  glottal: { jaw: { a: 0.05, pre: 100, post: 100 }, lips: { a: 0.03, pre: 100, post: 100 }, round: { a: 0.03, pre: 100, post: 100 }, seal: { a: 0.3, pre: 60, post: 60 }, tongue: { a: 0.05, pre: 100, post: 100 } },
  aspiration: { jaw: { a: 0.3, pre: 60, post: 60 }, lips: { a: 0.15, pre: 60, post: 60 }, round: { a: 0.15, pre: 60, post: 60 }, seal: { a: 0.6, pre: 40, post: 40 }, tongue: { a: 0.8, pre: 40, post: 40 } },
  // a space between words: barely there, the mouth glides through
  pause: { jaw: { a: 0.15, pre: 100, post: 100 }, lips: { a: 0.15, pre: 100, post: 100 }, round: { a: 0.15, pre: 100, post: 100 }, seal: { a: 0.2, pre: 100, post: 100 }, tongue: { a: 0.15, pre: 100, post: 100 } },
  longpause: { jaw: { a: 0.6, pre: 150, post: 150 }, lips: { a: 0.6, pre: 150, post: 150 }, round: { a: 0.6, pre: 150, post: 150 }, seal: { a: 0.6, pre: 120, post: 120 }, tongue: { a: 0.4, pre: 150, post: 150 } },
  // 끝 자세의 둥글림 무리는 늦게 당긴다(70 ms): 150 ms이면 끝 모음(홀로 선 '오'·'우')의 둥글림이 모음 32 %에서 정점을 찍고 내려가,
  // 독화 수업이 멈추는 순간(모음 55 %, components/lips/tracks.ts momentOf)에 목표의 80 %만 보였다. 70 ms면 그 순간이 정점의 99 %다
  rest: { jaw: { a: 1.5, pre: 150, post: 150 }, lips: { a: 1.5, pre: 150, post: 150 }, round: { a: 1.5, pre: 70, post: 150 }, seal: { a: 2, pre: 120, post: 60 }, tongue: { a: 1, pre: 150, post: 150 } },
  inhale: { jaw: { a: 1, pre: 80, post: 80 }, lips: { a: 1.5, pre: 80, post: 80 }, round: { a: 0.5, pre: 80, post: 80 }, seal: { a: 2.5, pre: 60, post: 80 }, tongue: { a: 0.3, pre: 80, post: 80 } },
};

export interface VisemeRow {
  ko: string;
  cls: PhoneClass;
  /** channels not listed take the class default (see CLASS_TARGET) */
  target: Partial<Record<MouthChannel, T3>>;
  dom?: Partial<Record<ChannelGroup, Partial<Dom>>>;
}

/** Targets for channels a row does not list (per class). */
export const CLASS_TARGET: Record<PhoneClass, Partial<Record<MouthChannel, number>>> = {
  vowel: { closure: 0, press: 0, tongueTip: 0 },
  glide: { closure: 0, press: 0, tongueTip: 0 },
  bilabial: { closure: 1, lipPart: 0, upperLip: 0, tongueTip: 0, tongueBody: 0.2 },
  alveolar: { closure: 0, press: 0, tongueBody: 0.2 },
  sibilant: { closure: 0, press: 0, tongueBody: 0.25 },
  affricate: { closure: 0, press: 0 },
  liquid: { closure: 0, press: 0, tongueBody: 0.2 },
  velar: { closure: 0, press: 0, tongueTip: 0 },
  glottal: { closure: 0, press: 0, tongueTip: 0, tongueBody: 0.2 },
  aspiration: { closure: 0, press: 0, tongueTip: 0 },
  pause: { closure: 0, press: 0, tongueTip: 0, tongueBody: 0.15, jaw: 0.08, lipPart: 0.03 },
  longpause: { closure: 0.85, press: 0.05, tongueTip: 0, tongueBody: 0.1, jaw: 0.04 },
  rest: { closure: 1, press: 0.05, tongueTip: 0, tongueBody: 0.1, jaw: 0.02 },
  inhale: { closure: 0, press: 0, tongueTip: 0, tongueBody: 0.1 },
};

const r = (v: number, lo: number, hi: number): T3 => [v, lo, hi];

/**
 * One row per pronounced symbol. ㅐ shares ㅔ (merged in Seoul speech, 07 4.2). Glides: j (ㅣ-like), w (ㅜ-like), ɰ (ㅡ-like).
 * Aspiration releases (ㅍʰ ㅌʰ ㅋʰ ㅊʰ) are separate segments after the closure.
 */
export const VISEMES: Record<string, VisemeRow> = {
  // ── vowels ────────────────────────────────────────────────────────────────
  'ㅏ': { ko: '턱 크게(사람 분포 안), 입술 중립~약간 넓게', cls: 'vowel', target: { jaw: r(0.45, 0.36, 0.55), lipPart: r(0.06, 0, 0.12), width: r(0.1, 0.04, 0.18), upperLip: r(0.08, 0, 0.15), round: r(0, 0, 0.05), protrude: r(0.04, 0, 0.1), philtrum: r(0, 0, 0.05), tongueBody: r(0, 0, 0.15) } },
  'ㅓ': { ko: '턱 중간, 둥글림·돌출 없음(입꼬리가 모이지 않음)', cls: 'vowel', target: { jaw: r(0.32, 0.24, 0.4), lipPart: r(0.05, 0, 0.1), width: r(0.02, 0, 0.08), upperLip: r(0.04, 0, 0.1), round: r(0.06, 0, 0.12), protrude: r(0.1, 0.04, 0.18), philtrum: r(0, 0, 0.05), tongueBody: r(0.15, 0.05, 0.3) } },
  // 3D 얼굴에서 위아래 이가 다 보여 ㅓ처럼 읽혔다(인공와우 사용자 채점 2차·3차 2026-12-09). 원인은 턱이 아니라 돌출이었다:
  // 메타휴먼 깔때기(돌출)는 혼자서는 입술을 바깥으로 벌려 이를 드러낸다. 그래서 리그에서 오므림이 돌출 몫을 함께 받게 했고(rig.ts),
  // 입꼬리를 모은 입술 사이로 둥근 틈이 보이려면 턱은 중간(ㅓ보다 조금 작게)이어야 한다. 턱을 0.21로 줄이면 입술이 붙어 ㅜ와 같아진다
  'ㅗ': { ko: '턱 중간(ㅓ보다 조금 작게), 둥글림 중간, 돌출 큼(둥근 틈, 입술이 이를 덮음)', cls: 'vowel', target: { jaw: r(0.3, 0.22, 0.36), lipPart: r(0.04, 0, 0.08), width: r(0, 0, 0.03), upperLip: r(0, 0, 0.05), round: r(0.52, 0.4, 0.64), protrude: r(0.8, 0.65, 0.85), philtrum: r(0.2, 0.1, 0.35), tongueBody: r(0.3, 0.15, 0.45) }, dom: { round: { a: 1, pre: 170, post: 130 } } },
  'ㅜ': { ko: '턱 작게, 둥글림 큼(작고 둥근 틈), 인중 늘림', cls: 'vowel', target: { jaw: r(0.11, 0.05, 0.17), lipPart: r(0.06, 0.02, 0.1), width: r(0, 0, 0.03), upperLip: r(0, 0, 0.05), round: r(0.75, 0.6, 0.88), protrude: r(0.45, 0.32, 0.6), philtrum: r(0.55, 0.4, 0.7), tongueBody: r(0.55, 0.4, 0.7) }, dom: { round: { a: 1, pre: 170, post: 130 } } },
  'ㅡ': { ko: '턱 작게, 입술 평평(ㅣ보다 덜 넓음), 둥글림 0', cls: 'vowel', target: { jaw: r(0.12, 0.07, 0.18), lipPart: r(0.05, 0.02, 0.1), width: r(0.18, 0.1, 0.26), upperLip: r(0.06, 0, 0.12), round: r(0, 0, 0.03), protrude: r(0, 0, 0.05), philtrum: r(0, 0, 0.03), tongueBody: r(0.5, 0.35, 0.65) } },
  'ㅣ': { ko: '턱 작게, 옆으로(사람 90백분위 안), 윗니 보임', cls: 'vowel', target: { jaw: r(0.09, 0.04, 0.15), lipPart: r(0.06, 0.02, 0.1), width: r(0.32, 0.22, 0.42), upperLip: r(0.22, 0.12, 0.32), round: r(0, 0, 0.03), protrude: r(0, 0, 0.05), philtrum: r(0, 0, 0.03), tongueBody: r(0.45, 0.3, 0.6), tongueTip: r(0.1, 0, 0.2) }, dom: { lips: { a: 1.1, pre: 140, post: 120 } } },
  'ㅔ': { ko: '턱 중간, 약간 넓게(ㅐ와 하나)', cls: 'vowel', target: { jaw: r(0.28, 0.2, 0.36), lipPart: r(0.05, 0, 0.1), width: r(0.18, 0.1, 0.26), upperLip: r(0.12, 0.04, 0.2), round: r(0, 0, 0.03), protrude: r(0.02, 0, 0.06), philtrum: r(0, 0, 0.03), tongueBody: r(0.3, 0.15, 0.45) } },
  'ㅐ': { ko: 'ㅔ와 같은 입모양', cls: 'vowel', target: { jaw: r(0.28, 0.2, 0.36), lipPart: r(0.05, 0, 0.1), width: r(0.18, 0.1, 0.26), upperLip: r(0.12, 0.04, 0.2), round: r(0, 0, 0.03), protrude: r(0.02, 0, 0.06), philtrum: r(0, 0, 0.03), tongueBody: r(0.3, 0.15, 0.45) } },
  // ── glides (diphthong starts) ─────────────────────────────────────────────
  'j': { ko: 'ㅑㅕㅛㅠㅒㅖ 시작: 40~80ms 동안 ㅣ처럼 옆으로', cls: 'glide', target: { jaw: r(0.09, 0.04, 0.15), lipPart: r(0.05, 0.02, 0.1), width: r(0.3, 0.2, 0.4), upperLip: r(0.16, 0.08, 0.26), round: r(0, 0, 0.03), protrude: r(0, 0, 0.05), philtrum: r(0, 0, 0.03), tongueBody: r(0.5, 0.35, 0.65) } },
  'w': { ko: 'ㅘㅝㅙㅞㅚㅟ 시작: ㅜ처럼 둥글게', cls: 'glide', target: { jaw: r(0.1, 0.05, 0.16), lipPart: r(0.05, 0.02, 0.1), width: r(0, 0, 0.03), upperLip: r(0, 0, 0.05), round: r(0.7, 0.55, 0.85), protrude: r(0.42, 0.3, 0.55), philtrum: r(0.45, 0.3, 0.6), tongueBody: r(0.5, 0.35, 0.65) } },
  'ɰ': { ko: 'ㅢ 시작: ㅡ처럼 평평', cls: 'glide', target: { jaw: r(0.1, 0.06, 0.16), lipPart: r(0.05, 0.02, 0.1), width: r(0.18, 0.1, 0.26), upperLip: r(0.06, 0, 0.12), round: r(0, 0, 0.03), protrude: r(0, 0, 0.05), philtrum: r(0, 0, 0.03), tongueBody: r(0.5, 0.35, 0.65) } },
  // ── bilabials: full closure, no lip roll or bite (constraint in coart.ts) ───
  'ㅁ': { ko: '완전 닫힘, 길고 느슨, 터짐 없음', cls: 'bilabial', target: { jaw: r(0.07, 0.03, 0.12), press: r(0.15, 0.05, 0.25) } },
  'ㅂ': { ko: '완전 닫힘, 누름 보통', cls: 'bilabial', target: { jaw: r(0.06, 0.03, 0.12), press: r(0.35, 0.2, 0.5) } },
  'ㅃ': { ko: '완전 닫힘, 누름 강, 짧은 닫힘', cls: 'bilabial', target: { jaw: r(0.05, 0.02, 0.1), press: r(0.72, 0.55, 0.8) } },
  'ㅍ': { ko: '가볍게 붙였다 떼기, 누름 약', cls: 'bilabial', target: { jaw: r(0.06, 0.03, 0.12), press: r(0.2, 0.1, 0.3) } },
  // ── aspiration releases ───────────────────────────────────────────────────
  'ㅍʰ': { ko: 'ㅍ 개방 뒤 기식 60~90ms: 입술을 조금 벌린 채 모음이 늦게 옴', cls: 'aspiration', target: { jaw: r(0.09, 0.05, 0.14), lipPart: r(0.2, 0.14, 0.28), width: r(0.04, 0, 0.1), upperLip: r(0.06, 0, 0.12), round: r(0.05, 0, 0.1), protrude: r(0.05, 0, 0.1), tongueBody: r(0.2, 0.1, 0.3) }, dom: { seal: { a: 4, pre: 12, post: 60 }, lips: { a: 2, pre: 25, post: 30 }, jaw: { a: 2, pre: 30, post: 40 } } },
  'ㅌʰ': { ko: 'ㅌ 개방 뒤 기식: 혀끝이 떨어지고 모음으로', cls: 'aspiration', target: { jaw: r(0.14, 0.08, 0.2), lipPart: r(0.08, 0, 0.14), tongueTip: r(0.3, 0.1, 0.5), tongueBody: r(0.2, 0.1, 0.3) } },
  'ㅋʰ': { ko: 'ㅋ 개방 뒤 기식', cls: 'aspiration', target: { jaw: r(0.16, 0.1, 0.22), lipPart: r(0.08, 0, 0.14), tongueBody: r(0.6, 0.4, 0.8) } },
  'ㅊʰ': { ko: 'ㅊ 개방 뒤 기식: 약한 내밂 유지', cls: 'aspiration', target: { jaw: r(0.1, 0.05, 0.16), lipPart: r(0.1, 0.04, 0.16), protrude: r(0.15, 0.05, 0.25), tongueTip: r(0.2, 0.05, 0.35), tongueBody: r(0.4, 0.25, 0.55) } },
  // ── alveolars: jaw slightly closed, tongue tip on the ridge ───────────────
  'ㄴ': { ko: '턱 약간 닫힘, 혀끝 윗잇몸', cls: 'alveolar', target: { jaw: r(0.14, 0.08, 0.2), lipPart: r(0.05, 0, 0.1), tongueTip: r(1, 0.8, 1) } },
  'ㄷ': { ko: '턱 약간 닫힘, 혀끝 윗잇몸', cls: 'alveolar', target: { jaw: r(0.14, 0.08, 0.2), lipPart: r(0.05, 0, 0.1), tongueTip: r(1, 0.8, 1) } },
  'ㄸ': { ko: '턱 약간 닫힘, 혀끝 윗잇몸(긴장)', cls: 'alveolar', target: { jaw: r(0.12, 0.06, 0.18), lipPart: r(0.04, 0, 0.1), tongueTip: r(1, 0.8, 1) } },
  'ㅌ': { ko: '턱 약간 닫힘, 혀끝 윗잇몸', cls: 'alveolar', target: { jaw: r(0.14, 0.08, 0.2), lipPart: r(0.05, 0, 0.1), tongueTip: r(1, 0.8, 1) } },
  // ── sibilants / affricates: teeth nearly together, lips slightly apart ────
  'ㅅ': { ko: '이가 거의 맞닿고 입술 약간 벌림', cls: 'sibilant', target: { jaw: r(0.05, 0.02, 0.1), lipPart: r(0.12, 0.06, 0.18), upperLip: r(0.14, 0.06, 0.22), width: r(0.06, 0, 0.12), tongueTip: r(0.65, 0.5, 0.8) } },
  'ㅆ': { ko: '이가 거의 맞닿고 입술 약간 벌림(긴장)', cls: 'sibilant', target: { jaw: r(0.04, 0.02, 0.08), lipPart: r(0.12, 0.06, 0.18), upperLip: r(0.16, 0.08, 0.24), width: r(0.08, 0, 0.14), tongueTip: r(0.7, 0.5, 0.85) } },
  'ㅈ': { ko: '이가 거의 맞닿음, 약한 내밂(화자 차)', cls: 'affricate', target: { jaw: r(0.06, 0.03, 0.1), lipPart: r(0.1, 0.05, 0.16), upperLip: r(0.1, 0.04, 0.18), round: r(0.1, 0, 0.2), protrude: r(0.2, 0.05, 0.3), tongueTip: r(0.5, 0.3, 0.7), tongueBody: r(0.55, 0.4, 0.7) } },
  'ㅉ': { ko: '이가 거의 맞닿음, 약한 내밂(긴장)', cls: 'affricate', target: { jaw: r(0.05, 0.02, 0.09), lipPart: r(0.1, 0.05, 0.16), upperLip: r(0.1, 0.04, 0.18), round: r(0.1, 0, 0.2), protrude: r(0.22, 0.05, 0.3), tongueTip: r(0.55, 0.3, 0.7), tongueBody: r(0.55, 0.4, 0.7) } },
  'ㅊ': { ko: '이가 거의 맞닿음, 약한 내밂', cls: 'affricate', target: { jaw: r(0.06, 0.03, 0.1), lipPart: r(0.1, 0.05, 0.16), upperLip: r(0.1, 0.04, 0.18), round: r(0.1, 0, 0.2), protrude: r(0.2, 0.05, 0.3), tongueTip: r(0.5, 0.3, 0.7), tongueBody: r(0.55, 0.4, 0.7) } },
  // ── liquid: onset flaps briefly, coda holds the tip up (role handled in coart.ts) ─
  'ㄹ': { ko: '초성 혀끝 짧게 튕김, 받침 혀끝을 올린 채', cls: 'liquid', target: { jaw: r(0.18, 0.1, 0.26), lipPart: r(0.05, 0, 0.1), tongueTip: r(1, 0.8, 1) } },
  // ── velars / glottal: lips follow the neighbouring vowels ────────────────
  'ㄱ': { ko: '입술은 이웃 모음을 따름, 혀 뒤 올림', cls: 'velar', target: { jaw: r(0.16, 0.1, 0.22), lipPart: r(0.04, 0, 0.1), tongueBody: r(1, 0.8, 1) } },
  'ㄲ': { ko: '입술은 이웃 모음을 따름, 혀 뒤 올림(긴장)', cls: 'velar', target: { jaw: r(0.14, 0.08, 0.2), lipPart: r(0.04, 0, 0.1), tongueBody: r(1, 0.8, 1) } },
  'ㅋ': { ko: '입술은 이웃 모음을 따름, 혀 뒤 올림', cls: 'velar', target: { jaw: r(0.16, 0.1, 0.22), lipPart: r(0.04, 0, 0.1), tongueBody: r(1, 0.8, 1) } },
  'ㅇ': { ko: '받침 ㅇ: 혀 뒤 올림, 입술은 앞 모음을 유지', cls: 'velar', target: { jaw: r(0.16, 0.1, 0.22), lipPart: r(0.04, 0, 0.1), tongueBody: r(0.9, 0.7, 1) } },
  'ㅎ': { ko: '다음 모음을 미리 취함', cls: 'glottal', target: { jaw: r(0.2, 0.1, 0.3), lipPart: r(0.06, 0, 0.12) } },
  // ── pauses and poses ──────────────────────────────────────────────────────
  '_': { ko: '어절 사이: 살짝 벌린 이완 자세, 거의 지나감', cls: 'pause', target: {} },
  '#': { ko: '시작·끝 자세: 입 다문 중립', cls: 'rest', target: {} },
  '+': { ko: '말 시작 300ms 전 들숨: 입 살짝 벌림', cls: 'inhale', target: { jaw: r(0.07, 0.03, 0.12), lipPart: r(0.16, 0.08, 0.22) } },
};

/** ㄹ as an onset is a flap: shorter, sharper tongue dominance (07 4.2). */
export const LIQUID_ONSET_DOM: Partial<Record<ChannelGroup, Partial<Dom>>> = { tongue: { a: 2.5, pre: 30, post: 30 } };

/**
 * SYNTHETIC TIMING — PLACEHOLDER until forced alignment (07 4.4) exists. Milliseconds at 1× for 또박또박 (≈3.8 syllables/s).
 * Shaped after general Korean phonetics (aspirated/tense closures, final lengthening), not measured on our recordings.
 */
export const DURATIONS_MS = {
  onset: { 'ㅁ': 95, 'ㅂ': 75, 'ㅃ': 60, 'ㅍ': 70, 'ㄴ': 70, 'ㄷ': 65, 'ㄸ': 80, 'ㅌ': 65, 'ㅅ': 95, 'ㅆ': 115, 'ㅈ': 80, 'ㅉ': 85, 'ㅊ': 75, 'ㄹ': 35, 'ㄱ': 65, 'ㄲ': 80, 'ㅋ': 65, 'ㅎ': 70 } as Record<string, number>,
  /** aspiration release after the closure; ㅍ 60–90 ms (07 4.2) */
  aspiration: { 'ㅍ': 75, 'ㅌ': 65, 'ㅋ': 70, 'ㅊ': 55 } as Record<string, number>,
  /** the minimum aspiration, kept even in fast presets */
  aspirationMin: 60,
  /** extra closure for a word-initial onset after a pause */
  initialExtra: 20,
  /** word-initial ㄹ is not a flap */
  liquidInitial: 55,
  vowelOpen: 150,
  vowelClosed: 120,
  glide: 60,
  phraseFinal: 1.35,
  coda: { 'ㄱ': 75, 'ㄷ': 75, 'ㅂ': 80, 'ㅁ': 95, 'ㄴ': 85, 'ㅇ': 90, 'ㄹ': 80 } as Record<string, number>,
  codaFinal: 1.3,
  pause: { space: 110, comma: 280, stop: 420, question: 420 },
} as const;

/** Start/end poses (07 4.6): closed neutral 0.5 s + inhale 0.3 s → speech → neutral 0.6 s. */
export const POSES_S = { startHold: 0.5, inhale: 0.3, endHold: 0.6 } as const;

/** JALI presets (07 4.3): two axes, jaw (JA) and lip (LI), plus tempo. Exaggeration is never the default. */
export const PRESETS: Record<PresetName, { ko: string; jaw: number; lip: number; tempo: number }> = {
  clear: { ko: '또박또박', jaw: 1, lip: 1, tempo: 1 },
  normal: { ko: '보통', jaw: 0.85, lip: 0.85, tempo: 1.18 },
  fast: { ko: '빠른 일상', jaw: 0.7, lip: 0.72, tempo: 1.45 },
};
/** Which channels each JALI axis scales (around the channel's rest value). Closure, press and tongue are not scaled. */
export const JALI_AXIS: Partial<Record<MouthChannel, 'jaw' | 'lip'>> = {
  jaw: 'jaw',
  lipPart: 'lip',
  width: 'lip',
  round: 'lip',
  protrude: 'lip',
  philtrum: 'lip',
  upperLip: 'lip',
};

/** Bilabial closure constraint (07 4.3): weighted averages never fully close, so closure is forced inside windows. */
export const CLOSURE = {
  /** value forced inside a closure window */
  value: 1,
  /** guaranteed minimum (tests) */
  min: 0.95,
  /** ramp into the window so the lips arrive on time, ms at 1× */
  approachMs: 35,
  /** a word-final ㅂ/ㅁ stays closed into a following pause, up to this long (unreleased), ms at 1× */
  unreleasedHoldMs: 140,
  /** jaw ceiling inside a closure window (lips cannot seal over a wide jaw) */
  jawMax: 0.2,
} as const;

/** Secondary layers (07 4.5). Rates and amplitudes from the cited literature; mapping onto timing is ours. */
export const LAYERS = {
  blink: {
    perMinSpeaking: 23, // 20–26/min while speaking (Bentivoglio 1997)
    perMinResting: 17,
    closeMs: 70,
    holdMs: 30,
    openMs: 110,
    /** never within ±150 ms of a syllable nucleus */
    nucleusGuardMs: 150,
    /** blinks snap to a phrase boundary when one is this close */
    snapMs: 900,
    minGapMs: 700,
  },
  gaze: {
    /** micro-saccade amplitude range, degrees (Eyes Alive) */
    ampDeg: [1, 3] as const,
    /** saccade duration ≈ 2.4 ms/deg + 25 ms */
    msPerDeg: 2.4,
    baseMs: 25,
    /** fixation hold between saccades, ms */
    holdMs: [500, 1500] as const,
  },
  head: {
    capDeg: { lipreading: 1, normal: 3 },
    /** nod gain in degrees per unit of jaw opening (energy proxy) */
    nodGain: { lipreading: 1.4, normal: 3.6 },
    /** head follows the mouth 30–80 ms later (Munhall 2004) */
    lagMs: 55,
    smoothMs: 80,
    /** slow sway amplitude as a fraction of the cap */
    sway: 0.22,
  },
  brow: {
    phraseStart: 0.22,
    phraseEnd: 0.12,
    question: 0.42,
    widthMs: 380,
    /** peak sits slightly before the pitch peak (approximated by the nucleus) */
    leadMs: 80,
    lipreadingScale: 0.7,
  },
  breath: {
    perMinResting: [12, 18] as const,
    restLow: 0.2,
    restHigh: 0.6,
    speechEnd: 0.2,
  },
  expression: {
    /** resting warmth (lower face) — masked while speaking */
    smile: 0.12,
    maskRampMs: 150,
  },
} as const;
