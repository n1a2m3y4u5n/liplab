// LP6 · 소개 4판 첫 화면(B안) 전용 3D 스튜디오 인물 무대
// - practice-3d.js와 동일한 최신 흑갈색 머리·니트 의상 모델(/dev-model/mh_outfit_web.glb → hq)과
//   경량→고품질 2단계 로딩, 입술 윤곽 로더, Kajiya-Kay 헤어 셰이더, 한글 음절 입모양 엔진을 사용한다.
// - 첫 화면 전용 3/4 측면 구도(입모양 가독성 최우선) · 투명 캔버스 + 밝은 스튜디오 조명 ·
//   데스크톱 오른쪽 55~60% 시프트 프레이밍(setViewOffset)을 제공한다.

import { buildMouthTrack, hasWebGL } from '../web/screens/practice-3d.js';

const HEAD_LITE_URL = '/dev-model/mh_head_lite.glb';
const HEAD_HQ_URL = '/dev-model/mh_head_hq.glb';
const HEAD_FALLBACK_URL = '/dev-model/mh_head_web.glb';
const OUTFIT_LITE_URL = '/dev-model/mh_outfit_web.glb';
const OUTFIT_HQ_URL = '/dev-model/mh_outfit_hq.glb';

const REST = {
  jaw: 0.02, lipPart: 0, width: 0, round: 0, protrude: 0,
  philtrum: 0, upperLip: 0, closure: 1, press: 0.05, tongueTip: 0, tongueBody: 0.1,
};
const KEYS = Object.keys(REST);
const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);

function isDesktopHQ() {
  try {
    const ua = navigator.userAgent || '';
    const isMobile = /Android|iPhone|iPad|iPod|Mobile/i.test(ua)
      || (window.matchMedia?.('(pointer: coarse)')?.matches && Math.min(window.innerWidth, window.innerHeight) < 768);
    const cores = navigator.hardwareConcurrency || 4;
    return !isMobile && cores >= 4;
  } catch {
    return false;
  }
}

function evalTrack(track, t) {
  const { segs } = track;
  let i = 0;
  while (i < segs.length - 1 && segs[i].t1 < t) i += 1;
  const cur = segs[i];
  const prev = segs[Math.max(0, i - 1)];
  const next = segs[Math.min(segs.length - 1, i + 1)];
  const mid = (cur.t0 + cur.t1) * 0.5;
  const out = {};
  if (t < mid && prev !== cur) {
    const span = Math.max(0.04, mid - (prev.t0 + prev.t1) * 0.5);
    const u = clamp01((t - (prev.t0 + prev.t1) * 0.5) / span);
    const e = 0.5 - 0.5 * Math.cos(Math.PI * u);
    for (const k of KEYS) out[k] = prev.p[k] + (cur.p[k] - prev.p[k]) * e;
  } else if (t >= mid && next !== cur) {
    const span = Math.max(0.04, (next.t0 + next.t1) * 0.5 - mid);
    const u = clamp01((t - mid) / span);
    const e = 0.5 - 0.5 * Math.cos(Math.PI * u);
    for (const k of KEYS) out[k] = cur.p[k] + (next.p[k] - cur.p[k]) * e;
  } else {
    for (const k of KEYS) out[k] = cur.p[k];
  }
  const isRestSeg = cur.syl < 0 && out.closure > 0.92 && out.jaw < 0.05 && out.round < 0.02 && out.width < 0.02;
  const restWeight = isRestSeg ? 1 : 0;
  return { params: out, syl: cur.syl, restWeight };
}

function toMetaHumanMorphs(p, { blink = 0, restWeight = 0, gazeX = 0, gazeY = 0 } = {}) {
  const open = 1 - clamp01(p.closure);
  const lipPartOpen = p.lipPart * open;
  const upperLipOpen = p.upperLip * open;
  const jawOpenLips = p.jaw * open;
  const tipReach = p.tongueTip * Math.max(0, p.jaw);
  const jaw = clamp01(p.jaw);

  const rw = clamp01(restWeight);
  const baseSmile = clamp01(p.width * 0.2);
  const smileVal = clamp01(baseSmile + rw * 0.22);
  const dimpleVal = rw * 0.08;
  const cheekWarm = rw * 0.12;
  const eyeWarm = rw * 0.06;
  const browSoft = 0.04 + rw * 0.05;

  const gxPos = Math.max(0, gazeX);
  const gxNeg = Math.max(0, -gazeX);
  const gyPos = Math.max(0, gazeY);
  const gyNeg = Math.max(0, -gazeY);

  return {
    jawOpen: jaw,
    mouthClose: clamp01(clamp01(p.closure) * jaw),
    mouthPressLeft: clamp01(p.press * 0.6),
    mouthPressRight: clamp01(p.press * 0.6),
    mouthStretchLeft: clamp01(p.width * 0.5),
    mouthStretchRight: clamp01(p.width * 0.5),
    mouthSmileLeft: smileVal,
    mouthSmileRight: smileVal,
    mouthDimpleLeft: dimpleVal,
    mouthDimpleRight: dimpleVal,
    mouthPucker: clamp01(p.round * 1.45 + p.protrude * 0.45),
    mouthFunnel: clamp01(p.protrude * 1.25),
    mouthShrugUpper: clamp01(p.protrude * 0.1 + p.philtrum * 0.12),
    mouthUpperUpLeft: clamp01(upperLipOpen * 0.55 + lipPartOpen * 0.3),
    mouthUpperUpRight: clamp01(upperLipOpen * 0.55 + lipPartOpen * 0.3),
    mouthLowerDownLeft: clamp01(lipPartOpen * 0.8 + jawOpenLips * 0.25),
    mouthLowerDownRight: clamp01(lipPartOpen * 0.8 + jawOpenLips * 0.25),
    tongueAlveolar: clamp01(p.tongueTip * 0.8 + tipReach * 0.6),
    tongueVelar: clamp01(p.tongueBody * 0.9),
    cheekSquintLeft: cheekWarm,
    cheekSquintRight: cheekWarm,
    eyeSquintLeft: eyeWarm,
    eyeSquintRight: eyeWarm,
    browInnerUp: browSoft,
    browOuterUpLeft: browSoft * 0.7,
    browOuterUpRight: browSoft * 0.7,
    eyeBlinkLeft: clamp01(blink),
    eyeBlinkRight: clamp01(blink),
    eyeLookOutLeft: gxPos,
    eyeLookInRight: gxPos,
    eyeLookInLeft: gxNeg,
    eyeLookOutRight: gxNeg,
    eyeLookUpLeft: gyPos,
    eyeLookUpRight: gyPos,
    eyeLookDownLeft: gyNeg,
    eyeLookDownRight: gyNeg,
  };
}

const glbCache = new Map();
const glbProgress = new Map();

function trackProgress(url, fn) {
  let entry = glbProgress.get(url);
  if (!entry) {
    entry = { loaded: 0, total: 0, done: false, listeners: new Set() };
    glbProgress.set(url, entry);
  }
  entry.listeners.add(fn);
  fn(entry.loaded, entry.total, entry.done);
  return () => entry.listeners.delete(fn);
}

function fetchGlb(url, { priority = 'high' } = {}) {
  if (location.protocol === 'file:') return Promise.resolve({ ok: false, reason: 'missing' });
  if (glbCache.has(url)) return glbCache.get(url);

  let prog = glbProgress.get(url);
  if (!prog) {
    prog = { loaded: 0, total: 0, done: false, listeners: new Set() };
    glbProgress.set(url, prog);
  }
  const emit = () => {
    for (const fn of prog.listeners) fn(prog.loaded, prog.total, prog.done);
  };

  const p = (async () => {
    try {
      const opts = { credentials: 'same-origin' };
      try { opts.priority = priority; } catch {}
      const res = await fetch(url, opts);
      if (!res.ok) return { ok: false, reason: 'missing' };
      const total = Number(res.headers.get('content-length') || 0);
      prog.total = total;
      emit();

      let buf;
      if (res.body && typeof res.body.getReader === 'function') {
        const reader = res.body.getReader();
        const chunks = [];
        let loaded = 0;
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          chunks.push(value);
          loaded += value.byteLength;
          prog.loaded = loaded;
          emit();
        }
        const merged = new Uint8Array(loaded);
        let offset = 0;
        for (const c of chunks) {
          merged.set(c, offset);
          offset += c.byteLength;
        }
        buf = merged.buffer;
      } else {
        buf = await res.arrayBuffer();
        prog.loaded = buf.byteLength;
        if (!prog.total) prog.total = buf.byteLength;
      }
      prog.done = true;
      emit();

      const magic = buf.byteLength >= 4 ? new DataView(buf).getUint32(0, true) : 0;
      if (magic !== 0x46546c67) return { ok: false, reason: 'missing' };
      return { ok: true, buf };
    } catch {
      glbCache.delete(url);
      return { ok: false, reason: 'offline' };
    }
  })();

  glbCache.set(url, p);
  return p;
}

let threePromise = null;
function loadThree() {
  if (!threePromise) {
    threePromise = Promise.all([
      import('../web/screens/lib/three/three.module.js'),
      import('../web/screens/lib/three/GLTFLoader.js'),
      import('../web/screens/lib/three/RoomEnvironment.js'),
      import('../web/screens/lib/three/meshopt_decoder.module.js'),
    ]).then(([THREE, { GLTFLoader }, { RoomEnvironment }, { MeshoptDecoder }]) => ({
      THREE, GLTFLoader, RoomEnvironment, MeshoptDecoder,
    }));
  }
  return threePromise;
}

/** AV4 최신 자연 흑갈색 Kajiya-Kay 헤어 재질 (은발 반짝임 방지) */
function makeHairPhysicalMaterial(THREE, srcMat, tanMap, { softPass = false } = {}) {
  const mat = new THREE.MeshPhysicalMaterial({
    map: srcMat.map || null,
    normalMap: srcMat.normalMap || null,
    normalScale: new THREE.Vector2(0.55, 0.55),
    vertexColors: true,
    roughness: softPass ? 0.62 : 0.56,
    metalness: 0.0,
    specularIntensity: 0.16,
    specularColor: new THREE.Color(0x52392b),
    anisotropy: 0.32,
    anisotropyRotation: Math.PI * 0.5,
    sheen: 0.0,
    envMapIntensity: 0.07,
    side: THREE.DoubleSide,
    transparent: softPass,
    depthWrite: !softPass,
    alphaTest: softPass ? 0.02 : 0.34,
    opacity: softPass ? 0.92 : 1.0,
  });

  mat.customProgramCacheKey = () => `liplab-hero-kajiya-hair-${softPass ? 'soft' : 'core'}-${tanMap ? 1 : 0}`;
  mat.onBeforeCompile = (shader) => {
    if (tanMap) shader.uniforms.uHairTanMap = { value: tanMap };
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <common>',
      `#include <common>
      ${tanMap ? 'uniform sampler2D uHairTanMap;' : ''}`,
    );
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <lights_fragment_end>',
      `#include <lights_fragment_end>
      #if NUM_DIR_LIGHTS > 0
      {
        vec3 tanTex = ${tanMap ? 'texture2D(uHairTanMap, vMapUv).rgb * 2.0 - 1.0' : 'vec3(0.0, 0.0, 0.0)'};
        vec3 upV = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);
        vec3 rightV = cross(upV, geometryNormal);
        float rLen = length(rightV);
        rightV = rLen > 0.001 ? rightV / rLen : vec3(1.0, 0.0, 0.0);
        vec3 bitanV = normalize(cross(geometryNormal, rightV));
        vec3 T = normalize(bitanV + rightV * (tanTex.r * 0.55) + geometryNormal * (tanTex.b * 0.14));
        vec3 V = normalize(geometryViewDir);
        vec3 L0 = normalize(directionalLights[0].direction);
        vec3 H0 = normalize(L0 + V);
        vec3 T1 = normalize(T + geometryNormal * (-0.08 + tanTex.g * 0.16));
        float d1 = clamp(dot(T1, H0), -1.0, 1.0);
        float s1 = pow(sqrt(max(0.0, 1.0 - d1 * d1)), 96.0);
        vec3 T2 = normalize(T + geometryNormal * (0.14 + tanTex.g * 0.14));
        float d2 = clamp(dot(T2, H0), -1.0, 1.0);
        float s2 = pow(sqrt(max(0.0, 1.0 - d2 * d2)), 28.0);
        float ndotl = smoothstep(-0.18, 0.55, dot(geometryNormal, L0));
        #ifdef USE_COLOR
          float hairAO = clamp(vColor.r, 0.25, 1.05);
        #else
          float hairAO = 0.85;
        #endif
        reflectedLight.directSpecular += (vec3(0.042, 0.032, 0.024) * s1 + vec3(0.056, 0.032, 0.018) * s2) * ndotl * hairAO;
        float fres = pow(1.0 - max(0.0, dot(geometryNormal, V)), 3.8);
        reflectedLight.indirectSpecular += vec3(0.018, 0.012, 0.008) * fres * hairAO;
      }
      #endif`,
    );
  };
  return mat;
}

function tuneOutfitMaterials(outfitRoot, THREE) {
  const toAdd = [];
  outfitRoot.traverse((o) => {
    if (!o.isMesh) return;
    o.frustumCulled = false;
    const src = o.material;
    if (!src) return;

    if (o.name === 'hair_cards') {
      const tanMap = src.emissiveMap || null;
      const coreMat = makeHairPhysicalMaterial(THREE, src, tanMap, { softPass: false });
      const softMat = makeHairPhysicalMaterial(THREE, src, tanMap, { softPass: true });
      o.material = coreMat;
      o.renderOrder = 3;
      const softMesh = new THREE.Mesh(o.geometry, softMat);
      softMesh.name = 'hair_cards_soft';
      softMesh.frustumCulled = false;
      softMesh.renderOrder = 5;
      toAdd.push({ parent: o.parent, mesh: softMesh });
      src.dispose?.();
    } else if (o.name === 'hair_scalp_shell') {
      const makeScalpMat = (soft) => new THREE.MeshPhysicalMaterial({
        map: src.map || null,
        normalMap: src.normalMap || null,
        normalScale: new THREE.Vector2(0.45, 0.45),
        vertexColors: !!o.geometry?.attributes?.color,
        roughness: 0.86,
        metalness: 0.0,
        specularIntensity: 0.10,
        specularColor: new THREE.Color(0x3a261b),
        sheen: 0.0,
        envMapIntensity: 0.05,
        side: THREE.FrontSide,
        transparent: soft,
        depthWrite: !soft,
        alphaTest: soft ? 0.01 : 0.84,
      });
      o.material = makeScalpMat(false);
      o.renderOrder = 1;
      const softScalp = new THREE.Mesh(o.geometry, makeScalpMat(true));
      softScalp.name = 'hair_scalp_shell_soft';
      softScalp.frustumCulled = false;
      softScalp.renderOrder = 2;
      toAdd.push({ parent: o.parent, mesh: softScalp });
      src.dispose?.();
    } else if (o.name === 'hair_helmet') {
      src.transparent = true;
      src.depthWrite = false;
      src.side = THREE.DoubleSide;
      src.roughness = 0.82;
      src.envMapIntensity = 0.32;
      o.renderOrder = 1;
      src.needsUpdate = true;
    } else if (o.name === 'eyebrows_cards') {
      src.transparent = true;
      src.depthWrite = false;
      src.alphaTest = 0.03;
      src.side = THREE.DoubleSide;
      src.roughness = 0.78;
      src.envMapIntensity = 0.35;
      src.polygonOffset = true;
      src.polygonOffsetFactor = -1;
      o.renderOrder = 4;
      src.needsUpdate = true;
    } else if (o.name === 'sweater_knit') {
      const clothMat = new THREE.MeshPhysicalMaterial({
        map: src.map || null,
        normalMap: src.normalMap || null,
        normalScale: new THREE.Vector2(0.92, 0.92),
        roughnessMap: src.roughnessMap || null,
        aoMap: src.aoMap || null,
        aoMapIntensity: 0.78,
        vertexColors: !!o.geometry?.attributes?.color,
        roughness: 1.0,
        metalness: 0.0,
        sheen: 0.54,
        sheenRoughness: 0.72,
        sheenColor: new THREE.Color(0x7d8fa6),
        envMapIntensity: 0.36,
        side: THREE.DoubleSide,
      });
      o.material = clothMat;
      src.dispose?.();
    } else if (o.name.endsWith('_contact_ao')) {
      const aoMat = new THREE.MeshBasicMaterial({
        vertexColors: true,
        transparent: true,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        side: THREE.FrontSide,
      });
      o.material = aoMat;
      o.renderOrder = 1;
      src.dispose?.();
    }
  });
  for (const item of toAdd) {
    if (item.parent) item.parent.add(item.mesh);
  }
}

let heroLoaderStyleInjected = false;
function mountHeroLipLoader(canvas) {
  const parent = canvas?.parentElement;
  if (!parent || typeof document === 'undefined') return { setProgress() {}, done() {}, destroy() {} };

  if (!heroLoaderStyleInjected) {
    heroLoaderStyleInjected = true;
    const st = document.createElement('style');
    st.textContent = `
      .hero-3d-loader{position:absolute;inset:0;z-index:5;display:flex;align-items:center;justify-content:center;pointer-events:none;transition:opacity .28s ease;}
      .hero-3d-loader.is-done{opacity:0;}
      .hero-3d-loader__box{display:flex;flex-direction:column;align-items:center;gap:14px;transform:translateY(56px);}
      @media (min-width:1024px){
        .hero-3d-loader__box{transform:translate(20vw,-12px);}
      }
      .hero-3d-loader svg{width:136px;height:88px;overflow:visible;}
      .hero-3d-loader .lip-breath{transform-origin:80px 44px;animation:heroLipBreath 2.1s ease-in-out infinite;}
      .hero-3d-loader .lip-ring{stroke-dasharray:264;stroke-dashoffset:264;transition:stroke-dashoffset .18s ease-out;}
      .hero-3d-loader__bar{width:128px;height:4px;border-radius:999px;background:rgba(16,24,40,.10);overflow:hidden;}
      .hero-3d-loader__fill{height:100%;width:6%;border-radius:999px;background:var(--c-brand,#155DFC);transition:width .16s ease-out;}
      .hero-3d-loader__txt{font:600 13px/1.3 var(--font-sans);color:var(--c-ink-2,#4A5565);letter-spacing:-0.01em;}
      @keyframes heroLipBreath{0%,100%{transform:scaleY(1);}50%{transform:scaleY(1.13);}}
      @media (prefers-reduced-motion:reduce){.hero-3d-loader .lip-breath{animation:none;}}
    `;
    document.head.appendChild(st);
  }

  const el = document.createElement('div');
  el.className = 'hero-3d-loader';
  el.setAttribute('aria-live', 'polite');
  el.innerHTML = `
    <div class="hero-3d-loader__box">
      <svg viewBox="0 0 160 88" fill="none" aria-hidden="true">
        <ellipse cx="80" cy="44" rx="64" ry="34" stroke="rgba(21,93,252,0.14)" stroke-width="2" />
        <ellipse class="lip-ring" cx="80" cy="44" rx="64" ry="34" stroke="var(--c-brand,#155DFC)" stroke-width="2.4" stroke-linecap="round" />
        <g class="lip-breath">
          <path d="M34 44 C46 31, 64 29, 73 35 C77 37.5, 83 37.5, 87 35 C96 29, 114 31, 126 44" stroke="var(--c-brand,#155DFC)" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" />
          <path d="M34 44 C48 59, 66 63, 80 63 C94 63, 112 59, 126 44" stroke="var(--c-brand,#155DFC)" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" />
          <path d="M40 44 C56 47.5, 104 47.5, 120 44" stroke="var(--c-ink,#101828)" stroke-opacity="0.45" stroke-width="1.8" stroke-linecap="round" />
        </g>
      </svg>
      <div class="hero-3d-loader__bar"><div class="hero-3d-loader__fill"></div></div>
      <div class="hero-3d-loader__txt">3D 입모양 준비 중 · 0%</div>
    </div>
  `;
  parent.appendChild(el);
  const ring = el.querySelector('.lip-ring');
  const fill = el.querySelector('.hero-3d-loader__fill');
  const txt = el.querySelector('.hero-3d-loader__txt');
  let removed = false;

  return {
    setProgress(pct) {
      if (removed) return;
      const p = Math.max(0, Math.min(100, Math.round(pct)));
      if (ring) ring.style.strokeDashoffset = String(264 - (264 * p) / 100);
      if (fill) fill.style.width = `${Math.max(6, p)}%`;
      if (txt) txt.textContent = p >= 99 ? '3D 얼굴 그리는 중…' : `3D 입모양 준비 중 · ${p}%`;
    },
    done() {
      if (removed) return;
      this.setProgress(100);
      el.classList.add('is-done');
      setTimeout(() => {
        if (!removed) {
          removed = true;
          el.remove();
        }
      }, 280);
    },
    destroy() {
      if (!removed) {
        removed = true;
        el.remove();
      }
    },
  };
}

/**
 * 첫 화면 B안 전용 3D 인물 무대를 마운트한다.
 * - 투명 배경(alpha: true, scene.background = null)으로 CSS 스튜디오 배경·후광과 이음새 없이 결합
 * - 3/4 측면(약 18도) 각도: 입모양이 정면처럼 또렷하면서 입체감이 살아 있는 초상 구도
 * - PC(≥1024px): 얼굴을 오른쪽 55~60% 영역에, 화면 높이의 75~82% 크기로 배치
 * - 모바일(<1024px): 상단 제목·단추 아래 중앙에 얼굴·입·어깨가 균형 있게 채워지도록 배치
 */
export function mountHeroPortrait3D(canvas, {
  text = '안녕하세요, 오늘 날씨가 참 좋네요.',
  onState,
  onProgress,
} = {}) {
  let disposed = false;
  let renderer = null;
  let scene = null;
  let cam = null;
  let shotInfo = null;
  let bindings = new Map();
  let combos = [];
  let headRig = null;
  let torsoRig = null;
  let track = buildMouthTrack(text);
  let raf = 0;
  let ro = null;
  let loaded = false;
  let playing = false;
  let playSpeed = 0.88;
  let playT = track.stillT;
  let playStartNow = 0;
  let lastNow = 0;
  let lastRenderNow = 0;

  const reduceMotion = typeof window !== 'undefined'
    && window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
  let idleTime = 0;
  let nextBlinkAt = 3.0 + Math.random() * 2.4;
  let blinkActiveT = -1;
  const BLINK_DUR = 0.19;
  let gazeX = 0;
  let gazeY = 0;
  let gazeTargetX = 0;
  let gazeTargetY = 0;
  let nextGazeAt = 2.0 + Math.random() * 2.2;

  const qs = new URLSearchParams(location.search);
  const forceNo3d = qs.get('no3d') === '1';

  const applyPoseAt = (tSec, { blink = 0, gx = 0, gy = 0 } = {}) => {
    if (!loaded) return;
    const { params, syl, restWeight } = evalTrack(track, tSec);
    const morphs = toMetaHumanMorphs(params, { blink, restWeight, gazeX: gx, gazeY: gy });
    for (const [k, list] of bindings) {
      const v = morphs[k] ?? 0;
      for (const b of list) b.infl[b.idx] = v;
    }
    for (const c of combos) {
      let w = 1;
      for (const part of c.parts) w *= Math.max(0, morphs[part] ?? 0);
      c.infl[c.idx] = w;
    }
    const u = track.duration > 0 ? clamp01(tSec / track.duration) : 0;
    onProgress?.({ u, t: tSec, duration: track.duration, syl, playing });
  };

  const applyIdleTransform = (t) => {
    if (!headRig || reduceMotion) return;
    const damp = playing ? 0.55 : 0.9;
    const breath = Math.sin(t * 1.32);
    headRig.rotation.x = (breath * 0.006 + Math.sin(t * 0.58) * 0.003) * damp;
    headRig.rotation.y = Math.sin(t * 0.78 + 0.6) * 0.012 * damp;
    headRig.rotation.z = Math.sin(t * 0.52 + 1.2) * 0.005 * damp;
    if (torsoRig) {
      torsoRig.position.y = breath * 0.0012 * damp;
    }
  };

  const renderOnce = () => {
    if (!loaded || disposed || !renderer || !scene || !cam) return;
    renderer.render(scene, cam);
  };

  const startLoop = () => {
    if (disposed || raf || reduceMotion) return;
    lastNow = 0;
    raf = requestAnimationFrame(loop);
  };

  const loop = (now) => {
    if (disposed) { raf = 0; return; }
    if (document.hidden || canvas.offsetParent === null) {
      lastNow = 0;
      raf = requestAnimationFrame(loop);
      return;
    }
    if (!playing && now - lastRenderNow < 33) {
      raf = requestAnimationFrame(loop);
      return;
    }
    lastRenderNow = now;
    if (!lastNow) lastNow = now;
    const dt = Math.min(0.05, (now - lastNow) / 1000);
    lastNow = now;
    idleTime += dt;

    let blink = 0;
    if (blinkActiveT >= 0) {
      blinkActiveT += dt;
      if (blinkActiveT >= BLINK_DUR) {
        blinkActiveT = -1;
        nextBlinkAt = idleTime + 3.0 + Math.random() * 2.8;
      } else {
        const u = blinkActiveT / BLINK_DUR;
        blink = u < 0.38
          ? Math.sin((u / 0.38) * Math.PI * 0.5)
          : Math.cos(((u - 0.38) / 0.62) * Math.PI * 0.5);
      }
    } else if (idleTime >= nextBlinkAt) {
      blinkActiveT = 0;
    }

    if (idleTime >= nextGazeAt) {
      // 제목 쪽(약간 왼쪽)을 자연스럽게 바라보는 미세 시선
      gazeTargetX = -0.04 + (Math.random() - 0.5) * 0.09;
      gazeTargetY = (Math.random() - 0.5) * 0.06;
      nextGazeAt = idleTime + 2.4 + Math.random() * 2.6;
    }
    const gLerp = Math.min(1, dt * 4.2);
    gazeX += (gazeTargetX - gazeX) * gLerp;
    gazeY += (gazeTargetY - gazeY) * gLerp;

    if (playing) {
      if (!playStartNow) playStartNow = now - (playT / Math.max(0.05, playSpeed)) * 1000;
      playT = Math.max(playT, ((now - playStartNow) / 1000) * playSpeed);
      if (playT >= track.duration) {
        playT = track.duration;
        playing = false;
        playStartNow = 0;
        applyPoseAt(playT, { blink, gx: gazeX, gy: gazeY });
        applyIdleTransform(idleTime);
        renderOnce();
        onProgress?.({ u: 1, t: track.duration, duration: track.duration, syl: -1, playing: false, ended: true });
        raf = requestAnimationFrame(loop);
        return;
      }
    }

    applyPoseAt(playT, { blink, gx: gazeX, gy: gazeY });
    applyIdleTransform(idleTime);
    renderOnce();
    raf = requestAnimationFrame(loop);
  };

  const placeHeroCamera = (w, h) => {
    if (!shotInfo || !cam) return;
    const isPC = w >= 1024;
    const { iod, target, camPos } = shotInfo;

    cam.position.copy(camPos);
    cam.lookAt(target);
    const d = camPos.distanceTo(target);

    // 화면 높이 기준 뷰포트 내 실제 인물 프레임 높이 (iod 단위)
    // 머리(정수리~턱)가 약 3.35 * iod → frustumHeight 4.78 * iod면 상단 여백이 여유롭고
    // 얼굴+머리가 화면 높이의 약 72~78%를 안정적으로 차지하며 니트 어깨가 하단에 자연스럽게 안착
    const frustumH = isPC ? 5.05 * iod : 6.15 * iod;
    const vFovRad = 2 * Math.atan((frustumH * 0.5) / d);
    cam.fov = (vFovRad * 180) / Math.PI;
    cam.aspect = w / h;

    // 틸트-시프트 렌즈 방식 오프셋 (왜곡 0%, 네이티브 해상도 유지)
    // - PC: 인물을 오른쪽 55~60% 영역(중심 x ≈ 71.5%)에 배치해 우측 끝까지 어깨가 자연스럽게 닿고 좌측 자막과 겹치지 않게 함
    // - 모바일: 상단 제목+단추 아래 중앙으로 자연스럽게 내림
    const offsetX = isPC ? -Math.round(w * 0.215) : 0;
    const offsetY = isPC ? -Math.round(h * 0.042) : -Math.round(h * 0.162);
    cam.setViewOffset(w, h, offsetX, offsetY, w, h);
    cam.updateProjectionMatrix();
    renderOnce();
  };

  const resize = () => {
    if (!renderer || !cam || disposed) return;
    const rect = canvas.getBoundingClientRect();
    const w = Math.max(1, Math.round(rect.width));
    const h = Math.max(1, Math.round(rect.height));
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(w, h, false);
    placeHeroCamera(w, h);
  };

  const onContextLost = (e) => {
    e.preventDefault();
    if (!disposed) onState?.('fail', 'webgl-lost');
  };
  canvas.addEventListener('webglcontextlost', onContextLost);

  const lipLoader = mountHeroLipLoader(canvas);

  const readyPromise = (async () => {
    if (forceNo3d || !hasWebGL()) {
      lipLoader.destroy();
      onState?.('fail', 'no-webgl');
      return false;
    }

    const progState = { hL: 0, hT: 1980000, oL: 0, oT: 1324000 };
    const updatePct = () => {
      const tot = Math.max(1, progState.hT + progState.oT);
      const cur = Math.min(tot, progState.hL + progState.oL);
      lipLoader.setProgress((cur / tot) * 96);
    };
    const unsubH = trackProgress(HEAD_LITE_URL, (l, t) => {
      progState.hL = l;
      if (t > 0) progState.hT = t;
      updatePct();
    });
    const unsubO = trackProgress(OUTFIT_LITE_URL, (l, t) => {
      progState.oL = l;
      if (t > 0) progState.oT = t;
      updatePct();
    });

    const [headRes, outfitRes, threeMods] = await Promise.all([
      fetchGlb(HEAD_LITE_URL, { priority: 'high' }).then((r) => (r.ok ? r : fetchGlb(HEAD_FALLBACK_URL, { priority: 'high' }))),
      fetchGlb(OUTFIT_LITE_URL, { priority: 'high' }),
      loadThree(),
    ]);
    unsubH();
    unsubO();

    if (disposed) {
      lipLoader.destroy();
      return false;
    }
    if (!headRes.ok) {
      lipLoader.destroy();
      onState?.('fail', headRes.reason);
      return false;
    }

    try {
      const { THREE, GLTFLoader, RoomEnvironment, MeshoptDecoder } = threeMods;
      if (disposed) {
        lipLoader.destroy();
        return false;
      }

      renderer = new THREE.WebGLRenderer({
        canvas,
        antialias: true,
        alpha: true,
        powerPreference: 'high-performance',
      });
      renderer.setClearColor(0x000000, 0);
      renderer.toneMapping = THREE.NeutralToneMapping;
      renderer.toneMappingExposure = 1.07;

      scene = new THREE.Scene();
      scene.background = null; // 투명 배경: CSS 스튜디오 그라데이션·후광과 완벽 결합

      cam = new THREE.PerspectiveCamera(22, 1, 0.01, 10);

      const pmrem = new THREE.PMREMGenerator(renderer);
      scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
      scene.environmentIntensity = 0.36;
      pmrem.dispose();

      // 밝은 영화 포스터풍 스튜디오 조명
      // - 따뜻한 소프트박스 키(전면 우측 상단→입·광대 입체감)
      // - 맑은 하늘빛 필(좌측 그늘을 부드럽게 열어 화사한 스튜디오 톤 유지)
      // - 반사판 뷰티 필(눈밑·턱선 그늘 완화)
      // - 시네마 림 라이트(배경 후광과 호응해 흑갈색 머리·어깨 윤곽 분리)
      const key = new THREE.DirectionalLight(0xfff5ea, 2.55);
      key.position.set(0.85, 2.02, 1.50);
      const fill = new THREE.DirectionalLight(0xedf5ff, 1.24);
      fill.position.set(-1.30, 1.68, 1.38);
      const beauty = new THREE.DirectionalLight(0xfff6ee, 0.48);
      beauty.position.set(0.08, 1.15, 1.42);
      const rim = new THREE.DirectionalLight(0xf6faff, 1.85);
      rim.position.set(-0.75, 2.18, -1.28);
      const bounce = new THREE.HemisphereLight(0xffffff, 0xdfe4ec, 0.72);
      scene.add(key, fill, beauty, rim, bounce);

      const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
      const gltf = await loader.parseAsync(headRes.buf.slice(0), '');
      if (disposed) {
        lipLoader.destroy();
        return false;
      }

      const pivotY = 1.45;
      headRig = new THREE.Group();
      headRig.position.set(0, pivotY, 0);
      scene.add(headRig);

      torsoRig = new THREE.Group();
      scene.add(torsoRig);

      const disposeSubtree = (obj) => {
        if (!obj) return;
        obj.parent?.remove(obj);
        obj.traverse((o) => {
          if (!o.isMesh) return;
          o.geometry?.dispose?.();
          const mats = Array.isArray(o.material) ? o.material : [o.material];
          mats.forEach((m) => {
            if (!m) return;
            for (const v of Object.values(m)) {
              if (v && typeof v.dispose === 'function') v.dispose();
            }
            m.dispose?.();
          });
        });
      };

      const morphKeys = Object.keys(toMetaHumanMorphs(REST));
      const bindHeadMorphs = (headRoot) => {
        bindings = new Map();
        combos = [];
        headRoot.traverse((o) => {
          if (!o.isMesh) return;
          o.frustumCulled = false;
          const dict = o.morphTargetDictionary;
          const infl = o.morphTargetInfluences;
          if (dict && infl) {
            for (const k of morphKeys) {
              const idx = dict[k];
              if (idx === undefined) continue;
              const list = bindings.get(k) ?? [];
              list.push({ infl, idx });
              bindings.set(k, list);
            }
            for (const [k, idx] of Object.entries(dict)) {
              const parts = k.split('__');
              if (parts.length > 1) combos.push({ infl, idx, parts });
            }
          }
        });
      };

      let curHeadRoot = gltf.scene;
      curHeadRoot.position.set(0, -pivotY, 0);
      headRig.add(curHeadRoot);
      bindHeadMorphs(curHeadRoot);

      let curOutfitHead = null;
      let curOutfitTorso = null;
      const attachOutfitScene = (oScene) => {
        tuneOutfitMaterials(oScene, THREE);
        const headAttach = oScene.getObjectByName('HeadAttach');
        const torsoAttach = oScene.getObjectByName('TorsoAttach');
        if (headAttach) {
          headAttach.position.y -= pivotY;
          headRig.add(headAttach);
          curOutfitHead = headAttach;
        }
        if (torsoAttach) {
          torsoRig.add(torsoAttach);
          curOutfitTorso = torsoAttach;
        }
        if (!headAttach && !torsoAttach) {
          oScene.position.y -= pivotY;
          headRig.add(oScene);
          curOutfitHead = oScene;
        }
      };

      if (outfitRes.ok) {
        try {
          const outfitGltf = await loader.parseAsync(outfitRes.buf.slice(0), '');
          if (!disposed) attachOutfitScene(outfitGltf.scene);
        } catch {
          // 의상·헤어 보조 파일 로드 실패 시 두상만으로 정상 계속
        }
      }

      scene.updateMatrixWorld(true);
      const centerOf = (name, fb) => {
        const obj = curHeadRoot.getObjectByName(name);
        if (!obj) return fb.clone();
        return new THREE.Box3().setFromObject(obj).getCenter(new THREE.Vector3());
      };

      const eyeL = centerOf('eyeLeft_lod0_mesh', new THREE.Vector3(0.032, 1.609, 0.097));
      const eyeR = centerOf('eyeRight_lod0_mesh', new THREE.Vector3(-0.032, 1.609, 0.097));
      const teeth = centerOf('teeth_lod0_mesh', new THREE.Vector3(0, 1.534, 0.08));
      const headCenter = centerOf('head_lod0_mesh', new THREE.Vector3(0, 1.53, 0.02));
      headCenter.y = eyeL.y - 0.08;

      const eyes = eyeL.clone().add(eyeR).multiplyScalar(0.5);
      const iod = Math.max(0.05, eyeL.distanceTo(eyeR));
      const fwd = eyes.clone().sub(headCenter).setY(0).normalize();
      if (fwd.lengthSq() < 0.5) fwd.set(0, 0, 1);
      const side = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), fwd).normalize();
      const mouth = teeth.clone().addScaledVector(fwd, 0.45 * iod);
      mouth.y = teeth.y + 0.002;

      // 3/4 초상 각도 (19도): 정면에 가까워 입모양·양쪽 입꼬리가 100% 선명하고,
      // 인물이 왼쪽 제목 쪽을 자연스럽게 바라보는 깊이 있는 시선 구도
      const yawRad = (19 * Math.PI) / 180;
      const portraitDir = fwd.clone()
        .multiplyScalar(Math.cos(yawRad))
        .addScaledVector(side, Math.sin(yawRad))
        .normalize();
      const target = eyes.clone().lerp(mouth, 0.68).addScaledVector(fwd, -0.06 * iod);
      const camPos = target.clone()
        .addScaledVector(portraitDir, 8.6 * iod)
        .add(new THREE.Vector3(0, 0.04 * iod, 0));

      shotInfo = { iod, target, camPos };

      loaded = true;
      ro = new ResizeObserver(resize);
      ro.observe(canvas);
      resize();
      applyPoseAt(track.stillT);
      renderOnce();
      lipLoader.done();
      startLoop();
      onState?.('ready');

      // 2단계(PC 고품질판): 경량판 표시 직후 백그라운드에서 HQ 두상·흑갈색 헤어·니트 교체
      if (isDesktopHQ() && !disposed) {
        (async () => {
          try {
            const [hqHeadRes, hqOutfitRes] = await Promise.all([
              fetchGlb(HEAD_HQ_URL, { priority: 'low' }),
              fetchGlb(OUTFIT_HQ_URL, { priority: 'low' }),
            ]);
            if (disposed) return;
            if (hqHeadRes.ok) {
              const hqHeadGltf = await loader.parseAsync(hqHeadRes.buf.slice(0), '');
              if (disposed) return;
              const nextHead = hqHeadGltf.scene;
              nextHead.position.set(0, -pivotY, 0);
              disposeSubtree(curHeadRoot);
              curHeadRoot = nextHead;
              headRig.add(curHeadRoot);
              bindHeadMorphs(curHeadRoot);
            }
            if (hqOutfitRes.ok) {
              const hqOutfitGltf = await loader.parseAsync(hqOutfitRes.buf.slice(0), '');
              if (disposed) return;
              disposeSubtree(curOutfitHead);
              disposeSubtree(curOutfitTorso);
              curOutfitHead = null;
              curOutfitTorso = null;
              attachOutfitScene(hqOutfitGltf.scene);
            }
            applyPoseAt(playT, { gx: gazeX, gy: gazeY });
            renderOnce();
          } catch {
            // HQ 교체 실패 시 경량판 유지
          }
        })();
      }
      return true;
    } catch {
      lipLoader.destroy();
      if (!disposed) onState?.('fail', 'load-error');
      return false;
    }
  })();

  return {
    readyPromise,
    setText(nextText) {
      playing = false;
      track = buildMouthTrack(nextText);
      playT = track.stillT;
      applyPoseAt(playT);
      renderOnce();
      return track;
    },
    play(speed = 0.88) {
      if (!loaded || disposed) return;
      playSpeed = speed;
      playT = 0;
      playStartNow = 0;
      lastNow = 0;
      playing = true;
      startLoop();
    },
    stop() {
      playing = false;
      playStartNow = 0;
    },
    dispose() {
      disposed = true;
      playing = false;
      lipLoader.destroy();
      if (raf) { cancelAnimationFrame(raf); raf = 0; }
      ro?.disconnect();
      canvas.removeEventListener('webglcontextlost', onContextLost);
      if (scene) {
        scene.traverse((o) => {
          if (!o.isMesh) return;
          o.geometry?.dispose?.();
          const mats = Array.isArray(o.material) ? o.material : [o.material];
          mats.forEach((m) => {
            if (!m) return;
            for (const v of Object.values(m)) {
              if (v && typeof v.dispose === 'function') v.dispose();
            }
            m.dispose?.();
          });
        });
        scene.environment?.dispose?.();
      }
      renderer?.dispose?.();
      renderer = null;
      scene = null;
    },
  };
}
