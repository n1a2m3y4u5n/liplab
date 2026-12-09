/**
 * three.js side of the avatar lab: loads the dev rig (meshopt GLB), frames the four camera presets from the rig's own
 * bones, and applies a RigPose (morph weights + jaw/head/eye bones) every frame. Imported only by Stage.tsx, which is
 * loaded lazily, so three lands in its own vendor chunk.
 */
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { applyLook, bakeMouthDepth, CC_LOOK, MH_LOOK, setupStudio, skinUniforms } from '../../../avatar-real/look';
import { emptyParams, emptyPose, toArkit, type Params, type RigPose, type RigProfile } from '@liplab/avatar-motion';

export type CameraName = 'front' | 'side' | 'mouth' | 'tongue';
/** maxWidth: 칸이 넓어도 이 너비보다 옆을 보이지 않는다(입 구도에서 턱 바깥 빈 곳이 보이면 얼굴이 가면처럼 떠 보인다) */
/** minHeight: 아주 넓은 칸(오늘 PC 작은 칸, 가로 2.8배)에서도 위아래로 이만큼은 보인다(입술만 잘려 입술 사진처럼 읽혔다, 전문가 채점 2026-12-09) */
type Shot = { pos: THREE.Vector3; target: THREE.Vector3; height: number; width: number; maxWidth?: number; minHeight?: number };

/** x-ray opacity per material family for the tongue view; the tongue itself stays solid */
const XRAY: [RegExp, number][] = [
  [/^Std_Skin_/, 0.16],
  [/Teeth/, 0.38],
  [/Tongue/, 1],
  [/./, 0.04],
];

/** Rotate `bone` by a world-space rotation R about its own pivot: L' = P⁻¹ · R · P · L (P = rest parent world). */
class WorldRotor {
  private readonly p = new THREE.Quaternion();
  private readonly pInv = new THREE.Quaternion();
  private readonly rest = new THREE.Quaternion();
  private readonly tmp = new THREE.Quaternion();
  readonly bone: THREE.Object3D;
  constructor(bone: THREE.Object3D) {
    this.bone = bone;
    bone.parent?.getWorldQuaternion(this.p);
    this.pInv.copy(this.p).invert();
    this.rest.copy(bone.quaternion);
  }
  apply(r: THREE.Quaternion) {
    this.tmp.copy(this.pInv).multiply(r).multiply(this.p).multiply(this.rest);
    this.bone.quaternion.copy(this.tmp);
  }
}

type Binding = { infl: number[]; idx: number };

export interface LoadInfo {
  triangles: number;
  morphs: number;
  parseMs: number;
}

export class HeadScene {
  readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(20, 1, 0.01, 10);
  private readonly target = new THREE.Vector3(0, 1.66, 0.05);
  private readonly pose: RigPose = emptyPose();
  private face = new Map<string, Binding[]>();
  private tongue = new Map<string, Binding[]>();
  /** 보정 모프 "A__B", "A__B__C"(scripts/metahuman/bake_combos.py): 가중치 = 채널 가중치의 곱. 리그의 조합 보정(PSD)을 모프 합으로 흉내 낸다 */
  private combos: (Binding & { parts: string[] })[] = [];
  private jaw?: { bone: THREE.Object3D; rest: THREE.Quaternion; axis: THREE.Vector3 };
  private head?: WorldRotor;
  private eyes: WorldRotor[] = [];
  private chest?: { bone: THREE.Object3D; rest: THREE.Vector3; up: THREE.Vector3 };
  private xray: { m: THREE.Material; to: number; opacity: number; transparent: boolean; depthWrite: boolean }[] = [];
  private shots: Record<CameraName, Shot> | null = null;
  private tween: { from: Shot; to: Shot; t0: number; dur: number } | null = null;
  private current: Shot | null = null;
  private aspect = 1;
  private readonly q = new THREE.Quaternion();
  private readonly e = new THREE.Euler(0, 0, 0, 'YXZ');

  private readonly rig: RigProfile;
  private readonly studio: ReturnType<typeof setupStudio>;

  constructor(canvas: HTMLCanvasElement, rig: RigProfile) {
    this.rig = rig;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
    this.renderer.setClearColor(0x000000, 0);
    // 실사 조명·그림자·피부(avatar-real/look.ts, 결정 0014)
    this.studio = setupStudio(this.renderer, this.scene);
  }

  async load(buf: ArrayBuffer): Promise<LoadInfo> {
    const t0 = performance.now();
    const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
    const gltf = await loader.parseAsync(buf, '');
    const root = gltf.scene;
    this.scene.add(root);
    root.updateMatrixWorld(true);
    let triangles = 0;
    let morphs = 0;
    // bindings: run the mapping once so every morph key the rig can emit exists
    toArkit(emptyParams(), this.rig, this.pose);
    const faceKeys = Object.keys(this.pose.morphs);
    const tongueKeys = Object.keys(this.pose.tongue);
    root.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      mesh.frustumCulled = false; // skinned + bones moved by us: bounds are stale
      const g = mesh.geometry;
      triangles += (g.index ? g.index.count : g.attributes.position!.count) / 3;
      for (const m of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
        const to = XRAY.find(([re]) => re.test(m.name))![1];
        if (to < 1 && !this.xray.some((x) => x.m === m)) this.xray.push({ m, to, opacity: m.opacity, transparent: m.transparent, depthWrite: m.depthWrite });
      }
      const dict = mesh.morphTargetDictionary;
      const infl = mesh.morphTargetInfluences;
      if (!dict || !infl) return;
      morphs += Object.keys(dict).length;
      const isTongue = mesh.name === this.rig.tongue.mesh;
      const bind = (map: Map<string, Binding[]>, keys: string[]) => {
        for (const k of keys) {
          const idx = dict[k];
          if (idx === undefined) continue;
          const list = map.get(k) ?? [];
          list.push({ infl, idx });
          map.set(k, list);
        }
      };
      for (const [k, idx] of Object.entries(dict)) {
        const parts = k.split('__');
        if (parts.length > 1) this.combos.push({ infl, idx, parts });
      }
      if (isTongue) bind(this.tongue, tongueKeys);
      // MetaHuman: the tongue sits in the teeth mesh, which must follow the jaw and lips too
      if (!isTongue || this.rig.tongue.alsoFace) bind(this.face, faceKeys);
    });
    const bone = (n?: string) => (n ? root.getObjectByName(n) : undefined);
    const jawBone = bone(this.rig.jaw.bone);
    if (jawBone) this.jaw = { bone: jawBone, rest: jawBone.quaternion.clone(), axis: new THREE.Vector3(0, 0, 1) };
    const headBone = bone(this.rig.bones.head);
    if (headBone) this.head = new WorldRotor(headBone);
    this.eyes = [bone(this.rig.eyes.boneL), bone(this.rig.eyes.boneR)].filter((b): b is THREE.Object3D => !!b).map((b) => new WorldRotor(b));
    const chestBone = bone(this.rig.bones.chest);
    if (chestBone?.parent) {
      const p = chestBone.getWorldPosition(new THREE.Vector3());
      const a = chestBone.parent.worldToLocal(p.clone());
      const b = chestBone.parent.worldToLocal(p.clone().add(new THREE.Vector3(0, 0.0018, 0)));
      this.chest = { bone: chestBone, rest: chestBone.position.clone(), up: b.sub(a) };
    }
    applyLook(root, this.rig.id === 'metahuman' ? MH_LOOK : CC_LOOK);
    this.shots = this.frame(root);
    // 그림자 범위를 얼굴 크기에 맞춘다: 눈 높이 중심, 반지름 약 14cm
    this.studio.fitShadow(this.shots.front.target.clone(), 0.14);
    // dev QA hook (flow scripts measure morph ranges / poses); never shipped: the dev model only exists in dev
    if (import.meta.env.DEV) (window as unknown as { __avatarRoot?: THREE.Object3D }).__avatarRoot = root;
    return { triangles: Math.round(triangles), morphs, parseMs: performance.now() - t0 };
  }

  /** Camera shots from the rig's own landmarks (eyes, teeth), so another head of the same family frames itself. */
  private frame(root: THREE.Object3D): Record<CameraName, Shot> {
    const w = (n: string, fb: THREE.Vector3) => root.getObjectByName(n)?.getWorldPosition(new THREE.Vector3()) ?? fb;
    // a rig without bones names meshes instead: their bounding-box centres stand in (MetaHuman bake)
    const c = (n: string) => new THREE.Box3().setFromObject(root.getObjectByName(n)!).getCenter(new THREE.Vector3());
    const f = this.rig.frame;
    const eyeL = f ? c(f.eyeL) : w(this.rig.eyes.boneL ?? '', new THREE.Vector3(0.033, 1.71, 0.06));
    const eyeR = f ? c(f.eyeR) : w(this.rig.eyes.boneR ?? '', new THREE.Vector3(-0.033, 1.71, 0.06));
    const teeth = f ? c(f.teeth) : null;
    const upper = teeth ? teeth.clone().add(new THREE.Vector3(0, 0.006, 0)) : w('CC_Base_Teeth01', new THREE.Vector3(0, 1.667, 0.054));
    const lower = teeth ? teeth.clone().add(new THREE.Vector3(0, -0.012, 0)) : w('CC_Base_Teeth02', new THREE.Vector3(0, 1.642, 0.043));
    const headP = f ? c(f.head).setY(eyeL.y - 0.08) : w(this.rig.bones.head ?? '', new THREE.Vector3(0, 1.63, -0.013));
    const eyes = eyeL.clone().add(eyeR).multiplyScalar(0.5);
    const iod = eyeL.distanceTo(eyeR); // ≈ 6.7 cm; every distance below is in eye spacings
    const fwd = eyes.clone().sub(headP).setY(0).normalize();
    if (fwd.lengthSq() < 0.5) fwd.set(0, 0, 1);
    const side = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), fwd).normalize(); // avatar's left
    const mouth = upper.clone().add(lower).multiplyScalar(0.5).addScaledVector(fwd, 0.45 * iod);
    // 입안 그늘의 기준: 정점마다 앞니 앞면에서 얼마나 안쪽인지(look.ts bakeMouthDepth)
    bakeMouthDepth(root, fwd);
    // lip line: ~2.8 cm under the CC upper-teeth bone; on a baked head, just above the teeth box centre (the bite)
    mouth.y = teeth ? teeth.y + 0.002 : upper.y - 0.42 * iod;
    const oral = mouth.clone().addScaledVector(fwd, -0.55 * iod).add(new THREE.Vector3(0, 0.08 * iod, 0));
    const face = eyes.clone().lerp(mouth, 0.62).addScaledVector(fwd, -0.1 * iod);
    const at = (target: THREE.Vector3, dir: THREE.Vector3, dist: number, lift = 0) => target.clone().addScaledVector(dir, dist).add(new THREE.Vector3(0, lift, 0));
    const sideDir = fwd.clone().multiplyScalar(Math.cos((80 * Math.PI) / 180)).addScaledVector(side, Math.sin((80 * Math.PI) / 180));
    return {
      front: { pos: at(face, fwd, 9 * iod, 0.15 * iod), target: face, height: 3.5 * iod, width: 3.0 * iod },
      side: { pos: at(mouth.clone().addScaledVector(fwd, -0.4 * iod), sideDir, 8 * iod, 0.1 * iod), target: mouth.clone().addScaledVector(fwd, -0.4 * iod), height: 2.6 * iod, width: 2.6 * iod },
      mouth: { pos: at(mouth, fwd, 6 * iod, 0.05 * iod), target: mouth, height: 1.45 * iod, width: 1.6 * iod, maxWidth: 1.85 * iod, minHeight: 1.0 * iod },
      // three-quarter view from slightly below: tip-to-ridge contact reads through the clear upper teeth
      tongue: {
        pos: at(oral, fwd.clone().multiplyScalar(Math.cos(0.96)).addScaledVector(side, Math.sin(0.96)).add(new THREE.Vector3(0, -0.12, 0)).normalize(), 6 * iod),
        target: oral,
        height: 1.35 * iod,
        width: 1.5 * iod,
      },
    };
  }

  private place(s: Shot) {
    this.current = s;
    this.camera.position.copy(s.pos);
    this.target.copy(s.target);
    this.camera.lookAt(this.target);
    const d = s.pos.distanceTo(s.target);
    const vH = 2 * Math.atan(s.height / 2 / d);
    const vW = 2 * Math.atan(s.width / 2 / d / this.aspect);
    // 넓은 칸: 위아래(코·턱)를 덜 보이더라도 옆은 maxWidth까지만
    const vMax = s.maxWidth ? 2 * Math.atan(s.maxWidth / 2 / d / this.aspect) : Infinity;
    const vMin = s.minHeight ? 2 * Math.atan(s.minHeight / 2 / d) : 0;
    this.camera.fov = THREE.MathUtils.radToDeg(Math.max(vMin, Math.min(Math.max(vH, vW), Math.max(vW, vMax))));
    this.camera.updateProjectionMatrix();
  }

  setCamera(name: CameraName, animate: boolean) {
    if (!this.shots) return;
    const to = this.shots[name];
    if (animate && this.current) this.tween = { from: { ...this.current, pos: this.current.pos.clone(), target: this.current.target.clone() }, to, t0: performance.now(), dur: 360 };
    else {
      this.tween = null;
      this.place(to);
    }
    this.setXray(name === 'tongue');
  }

  /** advance a camera move; returns true while moving */
  step(now: number): boolean {
    if (!this.tween) return false;
    const { from, to, t0, dur } = this.tween;
    const x = Math.min(1, (now - t0) / dur);
    const k = 1 - (1 - x) ** 3;
    this.place({
      pos: from.pos.clone().lerp(to.pos, k),
      target: from.target.clone().lerp(to.target, k),
      height: from.height + (to.height - from.height) * k,
      width: from.width + (to.width - from.width) * k,
      ...(to.maxWidth ? { maxWidth: (from.maxWidth ?? to.maxWidth * 2) + (to.maxWidth - (from.maxWidth ?? to.maxWidth * 2)) * k } : {}),
      ...(to.minHeight || from.minHeight ? { minHeight: (from.minHeight ?? 0) + ((to.minHeight ?? 0) - (from.minHeight ?? 0)) * k } : {}),
    });
    if (x >= 1) this.tween = null;
    return x < 1;
  }

  setXray(on: boolean) {
    for (const s of this.xray) {
      s.m.transparent = on ? true : s.transparent;
      s.m.opacity = on ? s.to : s.opacity;
      s.m.depthWrite = on ? false : s.depthWrite;
      s.m.needsUpdate = true;
    }
  }

  setSize(w: number, h: number, dpr: number) {
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(w, h, false);
    this.aspect = w / Math.max(1, h);
    this.camera.aspect = this.aspect;
    if (this.current) this.place(this.current);
  }

  /** Map engine params through the rig profile onto morphs and bones. */
  apply(p: Params) {
    const pose = toArkit(p, this.rig, this.pose);
    for (const [k, list] of this.face) {
      const v = pose.morphs[k] ?? 0;
      for (const b of list) b.infl[b.idx] = v;
    }
    for (const [k, list] of this.tongue) {
      const v = pose.tongue[k] ?? 0;
      for (const b of list) b.infl[b.idx] = v;
    }
    for (const c of this.combos) {
      let w = 1;
      for (const k of c.parts) w *= Math.max(0, pose.morphs[k] ?? pose.tongue[k] ?? 0);
      c.infl[c.idx] = w;
    }
    // 입안 그늘: 입을 벌린 만큼 입안이 밝아진다
    skinUniforms.mouthOpen.value = Math.min(1, Math.max(pose.morphs.jawOpen ?? 0, pose.jawRad / 0.3));
    if (this.jaw) this.jaw.bone.quaternion.copy(this.jaw.rest).multiply(this.q.setFromAxisAngle(this.jaw.axis, pose.jawRad));
    if (this.head) {
      this.e.set(pose.head.pitch, pose.head.yaw, -pose.head.roll, 'YXZ');
      this.head.apply(this.q.setFromEuler(this.e));
    }
    if (this.eyes.length) {
      this.e.set(-pose.eyes.pitch, pose.eyes.yaw, 0, 'YXZ');
      this.q.setFromEuler(this.e);
      for (const r of this.eyes) r.apply(this.q);
    }
    if (this.chest) this.chest.bone.position.copy(this.chest.rest).addScaledVector(this.chest.up, pose.breath);
  }

  render() {
    this.renderer.render(this.scene, this.camera);
  }

  dispose() {
    this.scene.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      m.geometry.dispose();
      for (const mat of Array.isArray(m.material) ? m.material : [m.material]) {
        for (const v of Object.values(mat)) if (v instanceof THREE.Texture) v.dispose();
        mat.dispose();
      }
    });
    this.scene.environment?.dispose();
    this.renderer.dispose();
  }
}
