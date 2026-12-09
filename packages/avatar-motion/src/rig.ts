/**
 * Rig mapping: engine parameters → morph weights + bone angles for one particular head. The engine stays rig-agnostic;
 * a new head (the commissioned custom head, MetaHuman, Rocketbox) only needs a new RigProfile object.
 *
 * Each morph is a linear combination of sources, clamped to 0..1. Besides the raw parameters, sources include
 *   lipPartOpen  = lipPart · (1 − closure)      lips can only part when not sealed
 *   upperLipOpen = upperLip · (1 − closure)
 *   jawOpenLips  = jaw · (1 − closure)          lets a rig with a jaw "dead zone" drop the lower lip with the jaw
 *   tipReach     = tongueTip · jaw               the tongue rides on the jaw: an open jaw needs more tip lift to reach the ridge
 *   seal         = closure · jawDeg · perDeg · gain   (a lip-closing morph that must grow with jaw opening)
 */
import type { Params } from './types.ts';

type Derived = 'lipPartOpen' | 'upperLipOpen' | 'jawOpenLips' | 'tipReach';
export type Source = keyof Params | Derived;
export type MorphMap = Record<string, Partial<Record<Source, number>>>;

export interface RigProfile {
  id: string;
  label: string;
  /** jaw opening: a bone rotation (degrees at jaw = 1) and/or a morph */
  jaw: { bone?: string; maxDeg: number; morph?: string; morphPerDeg?: number };
  /** lip-seal morph that cancels the jaw's opening at the lips (closure constraint) */
  seal?: { morph: string; perDeg: number; gain: number };
  morphs: MorphMap;
  /** tongue morphs are applied to the tongue mesh only (some rigs carry same-named morphs on the face) */
  tongue: { mesh?: string; morphs: MorphMap; /** the tongue mesh also carries face morphs (MetaHuman: teeth + gums + tongue move with jawOpen) */ alsoFace?: boolean };
  eyes: { boneL?: string; boneR?: string; lookMorphDeg?: number };
  bones: { head?: string; chest?: string };
  /** framing without bones: object names whose bounding-box centres stand for the eyes, the mouth's teeth and the head */
  frame?: { eyeL: string; eyeR: string; teeth: string; head: string };
  /** morphs the engine must never drive: lip roll / bite (07 4.2) and rig-specific dead ends */
  banned: readonly string[];
}

export interface RigPose {
  morphs: Record<string, number>;
  tongue: Record<string, number>;
  jawDeg: number;
  jawRad: number;
  /** radians */
  head: { pitch: number; yaw: number; roll: number };
  /** radians, + yaw = avatar's left, + pitch = up */
  eyes: { yaw: number; pitch: number };
  breath: number;
}

const DEG = Math.PI / 180;
const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);

export function emptyPose(): RigPose {
  return { morphs: {}, tongue: {}, jawDeg: 0, jawRad: 0, head: { pitch: 0, yaw: 0, roll: 0 }, eyes: { yaw: 0, pitch: 0 }, breath: 0 };
}

const DERIVED = new Set<string>(['lipPartOpen', 'upperLipOpen', 'jawOpenLips', 'tipReach']);

function sum(terms: Partial<Record<Source, number>>, p: Params, d: Record<Derived, number>): number {
  let w = 0;
  for (const k in terms) {
    const c = terms[k as Source]!;
    const v = DERIVED.has(k) ? d[k as Derived] : p[k as keyof Params];
    w += c * v;
  }
  return w;
}

/** Map parameters to ARKit-style morph weights and bone angles for `rig`. Pass `out` to reuse objects per frame. */
export function toArkit(p: Params, rig: RigProfile, out: RigPose = emptyPose()): RigPose {
  const open = 1 - clamp01(p.closure);
  const d = { lipPartOpen: p.lipPart * open, upperLipOpen: p.upperLip * open, jawOpenLips: p.jaw * open, tipReach: p.tongueTip * Math.max(0, p.jaw) };
  const jawDeg = Math.max(0, p.jaw) * rig.jaw.maxDeg;
  for (const name in rig.morphs) out.morphs[name] = clamp01(sum(rig.morphs[name]!, p, d));
  if (rig.jaw.morph) out.morphs[rig.jaw.morph] = clamp01(jawDeg * (rig.jaw.morphPerDeg ?? 1 / rig.jaw.maxDeg));
  if (rig.seal) out.morphs[rig.seal.morph] = clamp01(clamp01(p.closure) * jawDeg * rig.seal.perDeg * rig.seal.gain);
  const look = rig.eyes.lookMorphDeg;
  if (look) {
    const gx = p.gazeX / look;
    const gy = p.gazeY / look;
    out.morphs.eyeLookOutLeft = clamp01(gx);
    out.morphs.eyeLookInRight = clamp01(gx);
    out.morphs.eyeLookInLeft = clamp01(-gx);
    out.morphs.eyeLookOutRight = clamp01(-gx);
    out.morphs.eyeLookUpLeft = clamp01(gy);
    out.morphs.eyeLookUpRight = clamp01(gy);
    out.morphs.eyeLookDownLeft = clamp01(-gy);
    out.morphs.eyeLookDownRight = clamp01(-gy);
  }
  for (const name of rig.banned) if (name in out.morphs) out.morphs[name] = 0;
  for (const name in rig.tongue.morphs) out.tongue[name] = clamp01(sum(rig.tongue.morphs[name]!, p, d));
  out.jawDeg = jawDeg;
  out.jawRad = jawDeg * DEG;
  out.head.pitch = p.headPitch * DEG;
  out.head.yaw = p.headYaw * DEG;
  out.head.roll = p.headRoll * DEG;
  out.eyes.yaw = p.gazeX * DEG;
  out.eyes.pitch = p.gazeY * DEG;
  out.breath = p.breath;
  return out;
}

/**
 * DEV STAND-IN ONLY: the old app's Character Creator head (frozen, 07 4.1). Measured quirks (old docs/viseme-calibration):
 * its jawOpen morph barely moves the skin, so the jaw is the CC_Base_JawRoot bone (local +Z opens); lips stay touching
 * up to ~3° of jaw, so small gaps come from mouthLowerDown/UpperUp; mouthClose seals the lips when its weight ≈ jaw
 * angle / 30°. No philtrumStretch morph exists, so philtrum leans on pucker/shrug (the custom head adds it).
 */
export const CC_DEV_RIG: RigProfile = {
  id: 'cc-dev',
  label: 'CC 개발 대역 두상',
  jaw: { bone: 'CC_Base_JawRoot', maxDeg: 22 },
  seal: { morph: 'mouthClose', perDeg: 1 / 30, gain: 1.1 },
  morphs: {
    mouthPressLeft: { press: 0.6 },
    mouthPressRight: { press: 0.6 },
    mouthStretchLeft: { width: 0.5 },
    mouthStretchRight: { width: 0.5 },
    mouthSmileLeft: { width: 0.2, smile: 1 },
    mouthSmileRight: { width: 0.2, smile: 1 },
    mouthPucker: { round: 0.85, philtrum: 0.15 },
    mouthFunnel: { round: 0.2, protrude: 0.55 },
    mouthShrugUpper: { protrude: 0.1, philtrum: 0.12 },
    mouthUpperUpLeft: { upperLipOpen: 0.55, lipPartOpen: 0.3 },
    mouthUpperUpRight: { upperLipOpen: 0.55, lipPartOpen: 0.3 },
    mouthLowerDownLeft: { lipPartOpen: 0.8, jawOpenLips: 0.25 },
    mouthLowerDownRight: { lipPartOpen: 0.8, jawOpenLips: 0.25 },
    eyeBlinkLeft: { blink: 1 },
    eyeBlinkRight: { blink: 1 },
    browInnerUp: { brow: 0.6 },
    browOuterUpLeft: { brow: 0.35 },
    browOuterUpRight: { brow: 0.35 },
    cheekSquintLeft: { smile: 0.25 },
    cheekSquintRight: { smile: 0.25 },
  },
  tongue: {
    mesh: 'CC_Base_Tongue',
    // Measured in the GLB (max vertex travel): T06 tip-up 30 mm (tip +10 mm), T01 body-up 19 mm (+16 mm),
    // V_Tongue_Raise dorsum 13 mm, V_Tongue_up only 2 mm (useless here). T10/T11 are cheek bulges, not used.
    morphs: {
      T06_Tongue_Tip_Up: { tongueTip: 0.7, tipReach: 0.9 },
      T01_Tongue_Up: { tongueTip: 0.2, tongueBody: 0.15 },
      V_Tongue_Raise: { tongueBody: 0.8 },
    },
  },
  eyes: { boneL: 'CC_Base_L_Eye', boneR: 'CC_Base_R_Eye', lookMorphDeg: 30 },
  bones: { head: 'CC_Base_Head', chest: 'CC_Base_Spine02' },
  banned: ['mouthRollLower', 'mouthRollUpper', 'jawOpen'],
};

/** A plain ARKit-52 head whose jawOpen morph does open the mouth (no jaw bone). Example of a second profile. */
export const ARKIT_GENERIC: RigProfile = {
  ...CC_DEV_RIG,
  id: 'arkit-generic',
  label: 'ARKit 52 일반',
  jaw: { maxDeg: 22, morph: 'jawOpen', morphPerDeg: 1 / 25 },
  seal: { morph: 'mouthClose', perDeg: 1 / 25, gain: 1 },
  tongue: { morphs: { tongueOut: { tongueTip: 0 } } },
  banned: ['mouthRollLower', 'mouthRollUpper'],
};

/**
 * MetaHuman head baked by scripts/metahuman (DNA → RigLogic → morph targets, no skeleton). jawOpen = 1 is the rig's
 * own 22.2° jaw with lips, teeth and tongue following (measured on the UE 5.8 archetype). The tongue lives in the teeth
 * mesh, which also carries the jaw and lip morphs. Tongue poses are LIPLAB's own: alveolar (ㄴㄷㄹ tip to the ridge),
 * velar (ㄱㅇ back raised), behind lower teeth (ㅅ).
 */
export const METAHUMAN_RIG: RigProfile = {
  ...CC_DEV_RIG,
  id: 'metahuman',
  label: 'MetaHuman',
  jaw: { maxDeg: 22.2, morph: 'jawOpen', morphPerDeg: 1 / 22.2 },
  seal: { morph: 'mouthClose', perDeg: 1 / 22.2, gain: 1 },
  // 메타휴먼 굽기(scripts/metahuman/arkit_poses.json)에서 pucker = 오므리기 + 입꼬리 좁히기(둥글림), funnel = 깔때기 +
  // 입술 앞으로(돌출). 메시에서 잰 값(2026-12-09, 보정 모프 포함): ㅜ 입꼬리 너비 73%·열림 0.39 cm·내밀기 5.4 mm, ㅗ 80%·1.02 cm·5.7 mm.
  // 다만 이 머리의 funnel은 혼자 켜면 입술을 바깥으로 뒤집어 위아래 이를 다 드러낸다(이를 보이는 깔때기). 그래서 ㅗ(돌출 큼)가
  // 가로로 긴 틈에 이가 다 보여 ㅓ처럼 읽혔다(인공와우 사용자 채점 3차, 2026-12-09). 사람의 내민 입술은 입꼬리도 모이므로
  // pucker가 돌출 몫(0.45)을 함께 받는다: ㅗ는 입꼬리가 모인 둥근 틈, 이는 입술 뒤로 숨는다(멈춘 ㅗ: 입술 너비 ㅓ의 약 74 %, 보이는 이 0)
  morphs: {
    ...CC_DEV_RIG.morphs,
    mouthPucker: { round: 1.45, protrude: 0.45 },
    mouthFunnel: { protrude: 1.25 },
  },
  tongue: {
    mesh: 'teeth_lod0_mesh',
    alsoFace: true,
    morphs: {
      tongueAlveolar: { tongueTip: 0.8, tipReach: 0.6 },
      tongueVelar: { tongueBody: 0.9 },
    },
  },
  eyes: { lookMorphDeg: 30 },
  bones: {},
  frame: { eyeL: 'eyeLeft_lod0_mesh', eyeR: 'eyeRight_lod0_mesh', teeth: 'teeth_lod0_mesh', head: 'head_lod0_mesh' },
  banned: ['mouthRollLower', 'mouthRollUpper'],
};
