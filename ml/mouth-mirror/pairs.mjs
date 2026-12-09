// Utterance pairs for the temporal check: the avatar says `say`, the learner's target is `target`; `expect` lists the
// cue keys (per target syllable) that would be right. Matched pairs expect 'similar'; a mismatch expects the fix.
// Several keys are allowed where two different cues are both sound advice (이 said for 우: round more or spread less).
// Closures are checked only inside a word (see analyseAttempt): 바다 said as 아다 is a known blind spot, not listed.
// These pairs were also used while tuning the cue rules (2026-12-09), so they are a development check, not a held-out test.
const M = (t) => [
  { target: t, say: t, speed: 1, cond: 'base', expect: null },
  { target: t, say: t, speed: 0.6, cond: 'base', expect: null },
  { target: t, say: t, speed: 1, cond: 'yaw+15', expect: null },
  { target: t, say: t, speed: 1, cond: 'light-dim', expect: null },
];
const X = (target, say, expect) => [
  { target, say, speed: 1, cond: 'base', expect },
  { target, say, speed: 1, cond: 'yaw+15', expect },
];
export const PAIRS = [
  ...['아', '어', '오', '우', '으', '이', '아마', '아바', '아파', '엄마', '바다', '오이', '우유'].flatMap(M),
  ...X('아', '어', [['open-more']]),
  ...X('어', '아', [['open-less']]),
  ...X('어', '오', [['round-less']]),
  ...X('오', '어', [['round-more']]),
  ...X('오', '아', [['round-more']]),
  ...X('우', '오', [['open-less', 'round-more']]),
  ...X('우', '이', [['round-more']]),
  ...X('이', '우', [['round-less', 'spread-more']]),
  ...X('이', '으', [['spread-more']]),
  ...X('으', '이', [['spread-less']]),
  ...X('으', '오', [['round-less']]),
  ...X('아마', '아아', [['similar'], ['close-lips']]),
  ...X('아바', '아다', [['similar'], ['close-lips']]),
  ...X('아파', '아하', [['similar'], ['close-lips']]),
  ...X('엄마', '어아', [['close-lips'], ['close-lips']]),
  ...X('오이', '어이', [['round-more'], ['similar']]),
  ...X('우유', '이유', [['round-more'], ['similar']]),
];
