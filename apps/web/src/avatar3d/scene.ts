/**
 * three.js side of the procedural head: wraps the plain mesh data (model.ts) in geometry, gives it soft studio light
 * and calm materials, and applies engine parameters every frame (morph influences + a handful of rigid transforms; no
 * geometry is rebuilt). Imported only through the lazy Head3D chunk, so three stays in its own vendor chunk.
 */
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type { Params } from '@liplab/avatar-motion';
import { headModel, type HeadModel } from './model';
import type { MeshData } from './mesh';
import { emptyLayers, faceInfluences, jawAngle, layers, tongueInfluences } from './pose';
import { EYE, JAW_PIVOT, LID_R } from './sdf';
import { LID } from './parts';

export type Camera3D = 'front' | 'side' | 'mouth';
type Shot = { pos: THREE.Vector3; target: THREE.Vector3; height: number; width: number };

const DEG = Math.PI / 180;
/** neck pivot for the head layer (nod, turn, tilt) */
const NECK = new THREE.Vector3(0, -6.5, -1.2);

function geometry(m: MeshData): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(m.position, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(m.normal, 3));
  g.setAttribute('color', new THREE.BufferAttribute(m.color, 3));
  if (m.uv) g.setAttribute('uv', new THREE.BufferAttribute(m.uv, 2));
  if (m.lip) g.setAttribute('lip', new THREE.BufferAttribute(m.lip, 1));
  g.setIndex(new THREE.BufferAttribute(m.index, 1));
  if (m.morphs) {
    g.morphAttributes.position = m.morphs.position.map((a) => new THREE.BufferAttribute(a, 3));
    g.morphAttributes.normal = m.morphs.normal.map((a) => new THREE.BufferAttribute(a, 3));
    g.morphTargetsRelative = true;
  }
  g.computeBoundingSphere();
  // morphs move the lips well past the rest bounds
  if (g.boundingSphere) g.boundingSphere.radius += 3;
  return g;
}

/** Shared by the face material and the scene: blink (0…1) and the lids' follow of the gaze (degrees). */
type EyeUniforms = { uLid: { value: THREE.Vector2 } };

const f1 = (v: number) => v.toFixed(3);
/**
 * The open eye, cut out of the lid dome per fragment (no geometry moves in a blink): eye-space angles of the fragment
 * against the lid margins (parts.ts LID), the upper margin lowered by the blink. Along the margins: the lash line,
 * fuller toward the outer corner, a softer line under the lower lid, and the upper lid's crease.
 */
const EYE_CUT = `
{
  vec3 d = vec3( abs( vHead.x ) - ${f1(EYE.x)}, vHead.y - ${f1(EYE.y)}, vHead.z - ${f1(EYE.z)} );
  float r = length( d );
  if ( r < ${f1(LID_R + 0.35)} && d.z > 0.0 ) {
    float beta = degrees( asin( clamp( d.x / r, -1.0, 1.0 ) ) );
    float alpha = degrees( atan( d.y, d.z ) );
    float bb = clamp( beta, -${f1(LID.span)}, ${f1(LID.span)} ) / ${f1(LID.span)};
    float q = max( 0.0, 1.0 - bb * bb );
    float over = max( 0.0, abs( beta ) - ${f1(LID.span)} );
    float mu0 = ${f1(LID.upper)} * sqrt( q ) + ${f1(LID.tilt)} * bb - over * 1.6 + uLid.y;
    float ml = ${f1(LID.lower)} * pow( q, 0.62 ) + ${f1(LID.tilt)} * bb + over * 1.6 + 0.5 * uLid.y;
    float mu = mix( mu0, ml - 0.6, uLid.x );
    if ( alpha < mu && alpha > ml ) discard;
    float side = 1.0 - smoothstep( ${f1(LID.span - 3)}, ${f1(LID.span + 9)}, abs( beta ) );
    float up = alpha - mu, low = ml - alpha;
    float lash = ( 1.0 - smoothstep( 3.5, 12.0 + 8.0 * max( 0.0, bb ), up ) ) * step( 0.0, up ) * side;
    float lline = ( 1.0 - smoothstep( 1.0, 6.0, low ) ) * step( 0.0, low ) * side * 0.4;
    float crease = exp( -pow( ( alpha - mu0 - 30.0 ) / 5.0, 2.0 ) ) * side * ( 1.0 - uLid.x ) * 0.2;
    lidShade = clamp( 1.0 - 0.9 * lash - lline - crease, 0.0, 1.0 );
  }
}`;

/**
 * Skin shading: a light that wraps further round the form in red than in blue (cheap subsurface warmth at the
 * terminator). The face also gets a smoother, wetter surface on the lips (the `lip` vertex attribute) and the eye cut.
 */
function skinMaterial(face: EyeUniforms | null): THREE.MeshPhysicalMaterial {
  const m = new THREE.MeshPhysicalMaterial({
    vertexColors: true,
    roughness: 0.6,
    metalness: 0,
    specularIntensity: 0.42,
    sheen: 0.32,
    sheenRoughness: 0.62,
    sheenColor: new THREE.Color(0xff9478),
  });
  m.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace(
      '#include <lights_physical_pars_fragment>',
      THREE.ShaderChunk.lights_physical_pars_fragment.replace(
        'reflectedLight.directDiffuse += irradiance * diffuseBRDF * ( 1.0 - F );',
        `vec3 wrapW = vec3( 0.46, 0.24, 0.17 );
	vec3 wrapNL = clamp( ( dot( geometryNormal, directLight.direction ) + wrapW ) / ( 1.0 + wrapW ), 0.0, 1.0 );
	reflectedLight.directDiffuse += wrapNL * wrapNL * ( 1.0 + wrapW ) * 0.82 * directLight.color * diffuseBRDF * ( 1.0 - F );`,
      ),
    );
    if (face) {
      sh.uniforms.uLid = face.uLid;
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', 'attribute float lip;\nvarying float vLip;\nvarying vec3 vHead;\n#include <common>')
        .replace('#include <begin_vertex>', 'vLip = lip;\n#include <begin_vertex>')
        .replace('#include <morphtarget_vertex>', '#include <morphtarget_vertex>\nvHead = transformed;');
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', 'uniform vec2 uLid;\nvarying float vLip;\nvarying vec3 vHead;\n#include <common>')
        .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>\nfloat lidShade = 1.0;\n${EYE_CUT}`)
        .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= lidShade;')
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix( roughnessFactor, 0.34, vLip );');
    }
  };
  m.customProgramCacheKey = () => (face ? 'liplab-skin-face' : 'liplab-skin');
  return m;
}

function frames(): Record<Camera3D, Shot> {
  const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  // side: from the avatar's right, 80° round, so the face looks to the viewer's right like the 2D side view
  const a = 80 * DEG;
  const sideT = v(0, -3.4, 5.2);
  return {
    front: { pos: v(0, 1.2, 96), target: v(0, -0.4, 4), height: 27.5, width: 23 },
    side: { pos: sideT.clone().add(v(-Math.sin(a) * 90, 2.5, Math.cos(a) * 90)), target: sideT, height: 17.5, width: 17 },
    mouth: { pos: v(0, -7.7, 62), target: v(0, -6.25, 9.4), height: 8.2, width: 9.6 },
  };
}

export class HeadScene {
  readonly renderer: THREE.WebGLRenderer;
  readonly model: HeadModel;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(20, 1, 10, 400);
  private readonly head = new THREE.Group();
  private readonly jaw = new THREE.Group();
  private readonly brows: THREE.Mesh;
  private readonly skin: THREE.Mesh;
  private readonly tongue: THREE.Mesh;
  private readonly eyes: THREE.Mesh[] = [];
  private readonly eyeU: EyeUniforms = { uLid: { value: new THREE.Vector2() } };
  private readonly rim: THREE.DirectionalLight;
  private readonly hemi: THREE.HemisphereLight;
  private readonly shots = frames();
  private current: Shot | null = null;
  private tween: { from: Shot; to: Shot; t0: number; dur: number } | null = null;
  private aspect = 1;
  private readonly lay = emptyLayers();
  private readonly owned: { dispose(): void }[] = [];

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    this.renderer.toneMappingExposure = 1.0;
    this.model = headModel();
    const m = this.model;

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const env = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();
    this.scene.environment = env;
    this.scene.environmentIntensity = 0.42;
    this.owned.push(env);

    // soft portrait light: warm key from the viewer's upper left, cool fill, a rim that separates hair from the backdrop
    const key = new THREE.DirectionalLight(0xfff0e2, 2.3);
    key.position.set(-40, 48, 70);
    const fill = new THREE.DirectionalLight(0xe2e8ff, 0.5);
    fill.position.set(70, 5, 45);
    this.rim = new THREE.DirectionalLight(0xfff6ee, 1.0);
    this.rim.position.set(30, 40, -70);
    this.hemi = new THREE.HemisphereLight(0xfff4ea, 0x3e302b, 0.32);
    this.scene.add(key, fill, this.rim, this.hemi);

    const mat = <T extends THREE.Material>(x: T): T => (this.owned.push(x), x);
    const mesh = (d: MeshData, material: THREE.Material) => {
      const g = geometry(d);
      this.owned.push(g);
      const me = new THREE.Mesh(g, material);
      me.frustumCulled = false;
      return me;
    };
    const skinMat = mat(skinMaterial(this.eyeU));
    const plainSkin = mat(skinMaterial(null));

    // head group pivots at the neck; its children are in head space
    this.head.position.copy(NECK);
    const inner = new THREE.Group();
    inner.position.copy(NECK).multiplyScalar(-1);
    this.head.add(inner);
    this.scene.add(this.head);

    this.skin = mesh(m.skin, skinMat);
    inner.add(this.skin);
    inner.add(mesh(m.ears, plainSkin));
    inner.add(mesh(m.hair, mat(new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.52, specularIntensity: 0.3, sheen: 1, sheenRoughness: 0.38, sheenColor: new THREE.Color(0x7a5a46) }))));
    this.brows = mesh(m.brows, mat(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.88 })));
    inner.add(this.brows);
    inner.add(mesh(m.cavity, mat(new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide }))));
    const teethMat = mat(new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.3, specularIntensity: 0.55, clearcoat: 0.35, clearcoatRoughness: 0.2 }));
    const gumMat = mat(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.45 }));
    inner.add(mesh(m.teethUpper, teethMat), mesh(m.gumUpper, gumMat));

    // jaw: lower teeth, gum and tongue rotate about the jaw pivot
    this.jaw.position.set(0, JAW_PIVOT.y, JAW_PIVOT.z);
    const jawInner = new THREE.Group();
    jawInner.position.set(0, -JAW_PIVOT.y, -JAW_PIVOT.z);
    this.jaw.add(jawInner);
    inner.add(this.jaw);
    this.tongue = mesh(m.tongue, mat(new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.46, sheen: 0.5, sheenRoughness: 0.5, sheenColor: new THREE.Color(0xffb4a6), specularIntensity: 0.5 })));
    jawInner.add(mesh(m.teethLower, teethMat), mesh(m.gumLower, gumMat), this.tongue);

    // eyes, each about its own centre, inside the lid dome
    const tex = new THREE.DataTexture(m.eyeTexture.data, m.eyeTexture.width, m.eyeTexture.height, THREE.RGBAFormat);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.magFilter = THREE.LinearFilter;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.generateMipmaps = true;
    tex.needsUpdate = true;
    this.owned.push(tex);
    const eyeMat = mat(new THREE.MeshPhysicalMaterial({ map: tex, vertexColors: true, roughness: 0.32, specularIntensity: 0.3, clearcoat: 1, clearcoatRoughness: 0.035 }));
    // behind the eyeball, the inside of the dome is dark (what shows in the hairline gap at the lid margins)
    const backing = new THREE.SphereGeometry(LID_R - 0.03, 32, 20);
    const backingMat = mat(new THREE.MeshBasicMaterial({ color: 0x2a1613, side: THREE.BackSide }));
    this.owned.push(backing);
    ([1, -1] as const).forEach((s) => {
      const g = new THREE.Group();
      g.position.set(s * m.eyes.x, m.eyes.y, m.eyes.z);
      const ball = mesh(m.eyeball, eyeMat);
      g.add(ball, new THREE.Mesh(backing, backingMat));
      inner.add(g);
      this.eyes.push(ball);
    });
  }

  /** Light and backdrop for the page theme: a stronger rim on dark paper so dark hair keeps its outline. */
  setTheme(dark: boolean) {
    this.rim.intensity = dark ? 2.2 : 1.0;
    this.hemi.intensity = dark ? 0.26 : 0.32;
    this.scene.environmentIntensity = dark ? 0.36 : 0.42;
  }

  /** Engine parameters → morph influences and transforms. `calm` stills the idle layers (pose.ts). */
  apply(p: Params, calm: boolean) {
    faceInfluences(p, this.skin.morphTargetInfluences!);
    tongueInfluences(p, this.tongue.morphTargetInfluences!);
    this.jaw.rotation.x = jawAngle(p);
    const L = layers(p, calm, this.lay);
    for (const e of this.eyes) e.rotation.set(-L.eyePitch, L.eyeYaw, 0, 'YXZ');
    this.eyeU.uLid.value.set(L.blink, L.lidFollow);
    this.brows.position.set(0, L.brow, -0.35 * L.brow);
    this.head.rotation.set(L.head.pitch, L.head.yaw, -L.head.roll, 'YXZ');
    this.head.position.set(NECK.x, NECK.y + L.breath, NECK.z);
  }

  private place(s: Shot) {
    this.current = s;
    this.camera.position.copy(s.pos);
    this.camera.lookAt(s.target);
    const d = s.pos.distanceTo(s.target);
    const vH = 2 * Math.atan(s.height / 2 / d);
    const vW = 2 * Math.atan(s.width / 2 / d / this.aspect);
    this.camera.fov = THREE.MathUtils.radToDeg(Math.max(vH, vW));
    this.camera.aspect = this.aspect;
    this.camera.updateProjectionMatrix();
  }

  setCamera(name: Camera3D, animate: boolean) {
    const to = this.shots[name];
    if (animate && this.current) this.tween = { from: { ...this.current, pos: this.current.pos.clone(), target: this.current.target.clone() }, to, t0: performance.now(), dur: 420 };
    else {
      this.tween = null;
      this.place(to);
    }
  }

  /** advance a camera move; true while still moving */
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
    });
    if (x >= 1) this.tween = null;
    return x < 1;
  }

  setSize(w: number, h: number, dpr: number) {
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(w, h, false);
    this.aspect = w / Math.max(1, h);
    if (this.current) this.place(this.current);
  }

  render() {
    this.renderer.render(this.scene, this.camera);
  }

  dispose() {
    for (const o of this.owned) o.dispose();
    this.renderer.dispose();
  }
}
