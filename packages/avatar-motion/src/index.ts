/**
 * @liplab/avatar-motion — rig-agnostic Korean lip-motion engine (docs/01-strategy/07-ml-avatar.md 4.2–4.7).
 *
 *   const track = buildTrack('감사합니다', { preset: 'clear', speed: 1, seed: 7 });   // once per item (or on the server)
 *   const p = evaluate(track, t, out);                                               // every frame, ~µs
 *   const pose = toArkit(p, CC_DEV_RIG, poseOut);                                    // morph weights + bone angles
 *
 * Pure TypeScript: no DOM, no clock, no Math.random (inject `seed` or `rng`).
 */
export * from './types.ts';
export { buildTrack, evaluate, emptyParams, lipGap, syllableAt, segmentAt, segmentTargets, resolveSettings, simplify, DEFAULT_LAYERS, type BuildDebug } from './track.ts';
export { toArkit, emptyPose, CC_DEV_RIG, ARKIT_GENERIC, METAHUMAN_RIG, type RigProfile, type RigPose, type MorphMap, type Source } from './rig.ts';
export { g2p, tokenize, decompose, compose, VOWEL_PARTS, CONSONANT_CLASS, type G2P, type Phone, type PronSyllable } from './hangul.ts';
export { CHANNEL_INFO, VISEMES, CLASS_DOMINANCE, CLASS_TARGET, DURATIONS_MS, POSES_S, PRESETS, JALI_AXIS, CLOSURE, LAYERS, TIME_CURVE, type T3, type Dom, type VisemeRow, type ChannelInfo } from './table.ts';
export { placeBlinks } from './layers.ts';
export { mulberry32 } from './rng.ts';
