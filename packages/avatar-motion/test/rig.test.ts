import { describe, expect, it } from 'vitest';
import { ARKIT_GENERIC, CC_DEV_RIG, buildTrack, emptyParams, emptyPose, evaluate, toArkit } from '../src/index.ts';
import { scan } from './helpers.ts';

describe('toArkit (rig mapping)', () => {
  it('never drives lip roll / bite morphs, and every weight is 0..1', () => {
    for (const text of ['아빠 엄마 바보', '감사합니다', '우유']) {
      const tr = buildTrack(text);
      const pose = emptyPose();
      scan(tr, 0, tr.duration, 0.005, (p) => {
        toArkit(p, CC_DEV_RIG, pose);
        expect(pose.morphs.mouthRollLower ?? 0).toBe(0);
        expect(pose.morphs.mouthRollUpper ?? 0).toBe(0);
        for (const w of [...Object.values(pose.morphs), ...Object.values(pose.tongue)]) {
          expect(w).toBeGreaterThanOrEqual(0);
          expect(w).toBeLessThanOrEqual(1);
        }
      });
    }
  });

  it('jaw is a bone on the CC dev rig (its jawOpen morph does not move the skin)', () => {
    const p = emptyParams();
    p.jaw = 0.45;
    const pose = toArkit(p, CC_DEV_RIG);
    expect(pose.jawDeg).toBeCloseTo(0.45 * 22, 6);
    expect(pose.jawRad).toBeCloseTo((0.45 * 22 * Math.PI) / 180, 6);
    expect(pose.morphs.jawOpen ?? 0).toBe(0);
    const g = toArkit(p, ARKIT_GENERIC);
    expect(g.morphs.jawOpen).toBeGreaterThan(0.3);
  });

  it('inside a closure window the seal morph grows with the jaw (mouthClose ≈ jaw/30° seals the CC lips)', () => {
    const tr = buildTrack('아빠');
    const pose = emptyPose();
    for (const [ws, we] of tr.closures) {
      scan(tr, ws, we, 0.002, (p) => {
        toArkit(p, CC_DEV_RIG, pose);
        expect(pose.morphs.mouthClose).toBeGreaterThanOrEqual(0.95 * (pose.jawDeg / 30));
        expect(pose.morphs.mouthLowerDownLeft).toBeLessThan(0.05 * 0.8 + 0.25 * 0.05 * 0.2);
      });
    }
  });

  it('tongue morphs are mesh-scoped and follow the tongue parameters', () => {
    const tr = buildTrack('나');
    const n = tr.segments.find((s) => s.sym === 'ㄴ')!;
    const pose = toArkit(evaluate(tr, (n.start + n.end) / 2), CC_DEV_RIG);
    expect(pose.tongue.T06_Tongue_Tip_Up).toBeGreaterThan(0.5);
    expect(pose.tongue.V_Tongue_Raise).toBeLessThan(0.3);
    expect('T06_Tongue_Tip_Up' in pose.morphs).toBe(false);
    const g = buildTrack('가').segments.find((s) => s.sym === 'ㄱ')!;
    expect(toArkit(evaluate(buildTrack('가'), (g.start + g.end) / 2), CC_DEV_RIG).tongue.V_Tongue_Raise).toBeGreaterThan(0.4);
    expect(CC_DEV_RIG.tongue.mesh).toBe('CC_Base_Tongue');
  });

  it('gaze and head come out in radians; eye look morphs mirror left/right', () => {
    const p = emptyParams();
    p.gazeX = 2;
    p.headPitch = 1;
    const pose = toArkit(p, CC_DEV_RIG);
    expect(pose.eyes.yaw).toBeCloseTo((2 * Math.PI) / 180, 8);
    expect(pose.head.pitch).toBeCloseTo(Math.PI / 180, 8);
    expect(pose.morphs.eyeLookOutLeft).toBeCloseTo(pose.morphs.eyeLookInRight!, 8);
    expect(pose.morphs.eyeLookInLeft).toBe(0);
  });
});
