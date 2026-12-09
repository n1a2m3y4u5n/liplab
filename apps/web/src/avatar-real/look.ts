/**
 * 실사 두상 렌더의 '빛과 재질' 한 벌(결정 0014). 두상 파일과 무관하게 쓰도록 이름 규칙만 받는다.
 * - 스튜디오 조명: 큰 소프트박스 키, 반대편 채움, 뒤 테두리, 부드러운 그림자(코·입술 아래·턱 밑)
 * - 피부: 빛이 피부 속으로 번지는 근사(채널별 감싸기 조명: 빨강이 가장 멀리), 잔털 광택(sheen), 기름층 반사(clearcoat 약하게)
 * - 입안: 이·혀·잇몸은 반사를 줄이고, 입이 닫힐수록 어둡게(입안 그늘)
 * three.js만 쓴다. 후처리(GTAO 등)는 render.ts가 맡는다.
 */
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

/** 재질 이름으로 부위를 가른다. 두상마다 이름이 다르므로 프로필로 받는다. */
export interface LookProfile {
  skin: RegExp;
  teeth: RegExp;
  mouthInside: RegExp; // 혀·잇몸·입안
  eyeWet: RegExp; // 각막·눈물막
  hair: RegExp;
  /** 피부 색(텍스처)에 곱할 보정. 없으면 두상 파일의 색을 그대로 쓴다 */
  skinTint?: readonly [number, number, number];
  /** 이 메시 색에 곱할 보정과 거칠기. 없으면 파일 색, 거칠기 0.32 */
  teethTint?: readonly [number, number, number];
  teethRoughness?: number;
}

export const CC_LOOK: LookProfile = {
  skin: /^Std_Skin_/,
  teeth: /Teeth/,
  mouthInside: /Tongue|Gum|Mouth/i,
  eyeWet: /Cornea|Eye_Occlusion|Tearline/i,
  hair: /Hair|Brow|Lash/i,
  skinTint: [0.93, 0.88, 0.86], // 대역 두상 텍스처의 주황기를 살짝 누른다
};

/**
 * 메타휴먼 굽기 GLB(build_glb.py)의 재질 이름. 이·혀·잇몸은 한 메시(MH_Teeth)에 들어 있다.
 * 피부·이·눈 색은 UE에서 꺼낸 텍스처를 그대로 쓴다(skinTint 없음, 2026-12-09).
 * MH_EyeShell은 눈가 그늘을 구운 조명 없는 겹(검정 + 알파)이라 손대지 않는다(build_glb.py eye_shadow_image).
 */
export const MH_LOOK: LookProfile = {
  skin: /^MH_Skin_/,
  teeth: /^MH_Teeth$/,
  mouthInside: /^MH_Saliva$/,
  eyeWet: /^MH_EyeEdge$/,
  hair: /^MH_Eyelash$/,
  // 이가 차가운 회색 플라스틱처럼 보였다(페르소나 검토 2026-12-09): 상아색 쪽으로 따뜻하게, 반사는 덜 매끈하게.
  // 이·잇몸·혀가 한 메시라 잇몸·혀도 조금 따뜻해진다(붉은 쪽이라 티가 거의 안 난다)
  teethTint: [1.08, 1.03, 0.92],
  teethRoughness: 0.46,
};

/** 스킨 셰이더가 받는 값. 화면 쪽에서 실시간으로 바꿀 수 있게 공유한다. */
export const skinUniforms = {
  skinScatter: { value: new THREE.Vector3(0.48, 0.2, 0.12) }, // 채널별 감싸기 폭: 빨강이 그림자 너머로 가장 멀리 번진다
  skinScatterTint: { value: new THREE.Color(1.0, 0.42, 0.32) }, // 번진 빛의 색(피 섞인 살빛)
  mouthOpen: { value: 0 }, // 0 닫힘 … 1 크게 벌림: 입안 그늘
};

const DIFFUSE_LINE = 'reflectedLight.directDiffuse += irradiance * diffuseBRDF * ( 1.0 - F );';

function patchSkin(m: THREE.MeshPhysicalMaterial) {
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { skinScatter: skinUniforms.skinScatter, skinScatterTint: skinUniforms.skinScatterTint });
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 skinScatter;\nuniform vec3 skinScatterTint;')
      .replace(
        '#include <lights_physical_pars_fragment>',
        THREE.ShaderChunk.lights_physical_pars_fragment.replace(
          DIFFUSE_LINE,
          `{
            // 감싸기 조명: 그림자 경계 너머로 빨강이 먼저, 초록·파랑은 덜 번진다(사전 적분 피부 근사)
            float ndlRaw = dot( geometryNormal, directLight.direction );
            vec3 wrapped = saturate( ( vec3( ndlRaw ) + skinScatter ) / ( 1.0 + skinScatter ) );
            wrapped *= wrapped;
            vec3 lit = saturate( vec3( ndlRaw ) );
            vec3 scatter = max( wrapped - lit, 0.0 ) * skinScatterTint;
            reflectedLight.directDiffuse += directLight.color * ( lit + scatter ) * diffuseBRDF * ( 1.0 - F );
          }`,
        ),
      );
  };
  m.customProgramCacheKey = () => 'liplab-skin-v1';
}

function toPhysical(src: THREE.Material): THREE.MeshPhysicalMaterial {
  if ((src as THREE.MeshPhysicalMaterial).isMeshPhysicalMaterial) return src as THREE.MeshPhysicalMaterial;
  const s = src as THREE.MeshStandardMaterial;
  const m = new THREE.MeshPhysicalMaterial();
  THREE.MeshStandardMaterial.prototype.copy.call(m, s);
  m.name = s.name;
  return m;
}

function patchMouthInside(m: THREE.MeshStandardMaterial) {
  m.onBeforeCompile = (shader) => {
    shader.uniforms.mouthOpen = skinUniforms.mouthOpen;
    // mouthDepth: 정점이 앞니 앞면에서 얼굴 안쪽으로 몇 m 들어가 있는지(0 앞니 … -0.08 목 쪽). bakeMouthDepth가 불러올 때 한 번 잰다
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float mouthDepth;\nvarying float vMouthDepth;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvMouthDepth = mouthDepth;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float mouthOpen;\nvarying float vMouthDepth;')
      .replace(
        '#include <opaque_fragment>',
        // 입안 그늘(2026-12-09 다시): 앞니 앞면은 입술 사이로 빛을 그대로 받고, 안쪽으로 3cm 들어갈수록 어두워진다.
        // 안쪽 밝기는 입이 닫힐수록 줄어든다(닫힘 0.15배 … 크게 벌림 0.6배). 예전에는 이 전체를 한 값으로 눌러 앞니가 회색으로 보였다.
        `{
          float front = smoothstep( -0.03, -0.004, vMouthDepth );
          float inner = mix( 0.15, 0.6, smoothstep( 0.0, 0.7, mouthOpen ) );
          outgoingLight *= mix( inner, 0.97, front );
        }
        #include <opaque_fragment>`,
      );
  };
  m.customProgramCacheKey = () => 'liplab-mouth-v3';
}

/**
 * 입안 메시(이·잇몸·혀·침)의 정점마다 앞니 앞면에서의 깊이를 재서 mouthDepth 속성으로 넣는다. 쉬는 자세에서 한 번만.
 * 셰이더에서 월드 좌표로 바로 재면 압축 GLB(정수 좌표 + 노드 변환)와 스킨 변환이 섞여 기준이 어긋났다(2026-12-09).
 */
export function bakeMouthDepth(root: THREE.Object3D, fwd: THREE.Vector3) {
  const meshes: THREE.Mesh[] = [];
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.isMesh && m.userData.mouthInside) meshes.push(m);
  });
  if (!meshes.length) return;
  const v = new THREE.Vector3();
  let front = -Infinity;
  let any = -Infinity;
  const per = meshes.map((m) => {
    const n = m.geometry.attributes.position!.count;
    const d = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      m.getVertexPosition(i, v).applyMatrix4(m.matrixWorld);
      const x = v.dot(fwd);
      d[i] = x;
      if (x > any) any = x;
      if (m.userData.teeth && x > front) front = x;
    }
    return d;
  });
  if (!Number.isFinite(front)) front = any;
  meshes.forEach((m, k) => {
    const d = per[k]!;
    for (let i = 0; i < d.length; i++) d[i] = d[i]! - front;
    m.geometry.setAttribute('mouthDepth', new THREE.BufferAttribute(d, 1));
  });
}

/** 두상의 재질을 실사용으로 바꾸고, 그림자를 켠다. */
export function applyLook(root: THREE.Object3D, p: LookProfile) {
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    const next = mats.map((src) => {
      if (p.skin.test(src.name)) {
        const m = toPhysical(src);
        m.sheen = 0.35;
        m.sheenRoughness = 0.55;
        m.sheenColor = new THREE.Color(1.0, 0.86, 0.8);
        m.clearcoat = 0.07; // 얇은 기름층: 두 번째 반사(코·이마에 살짝)
        m.clearcoatRoughness = 0.32;
        m.specularIntensity = 0.8;
        m.roughness = m.roughnessMap ? 1 : 0.5; // 거칠기 텍스처(메타휴먼 굽기 GLB)가 있으면 그 값을 그대로
        if (p.skinTint) m.color.multiply(new THREE.Color(...p.skinTint));
        patchSkin(m);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        return m;
      }
      if (p.teeth.test(src.name)) {
        const m = src as THREE.MeshStandardMaterial;
        m.roughness = p.teethRoughness ?? 0.32;
        if (p.teethTint) m.color.multiply(new THREE.Color(...p.teethTint));
        mesh.userData.mouthInside = true;
        mesh.userData.teeth = true;
        patchMouthInside(m);
        mesh.receiveShadow = true;
        return m;
      }
      if (p.mouthInside.test(src.name)) {
        const m = src as THREE.MeshStandardMaterial;
        m.roughness = 0.42;
        mesh.userData.mouthInside = true;
        patchMouthInside(m);
        mesh.receiveShadow = true;
        return m;
      }
      if (p.eyeWet.test(src.name)) {
        const m = src as THREE.MeshStandardMaterial;
        m.roughness = 0.02; // 젖은 눈: 또렷한 캐치라이트
        return m;
      }
      if (p.hair.test(src.name)) {
        // 머리카락·눈썹은 그림자를 만든다. 속눈썹 카드는 뺨에 줄무늬를 남겨서 뺀다
        mesh.castShadow = !/Lash/i.test(src.name);
        return src;
      }
      mesh.receiveShadow = true;
      return src;
    });
    mesh.material = Array.isArray(mesh.material) ? next : next[0]!;
  });
}

/** 스튜디오 조명 한 벌. 키 빛만 그림자를 만든다. 반환값은 머리 중심에 맞춰 그림자 범위를 좁힐 때 쓴다. */
export function setupStudio(renderer: THREE.WebGLRenderer, scene: THREE.Scene) {
  // Neutral: 피부색을 그대로 둔다(AgX는 회색으로 바래 보여 버림, 2026-12-09 비교)
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 1.06;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;

  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.03).texture;
  scene.environmentIntensity = 0.22;
  pmrem.dispose();

  // 큰 소프트박스: 앞 위 오른쪽 45도. 따뜻한 5,600K 근처
  const key = new THREE.DirectionalLight(0xfff1e6, 3.4);
  key.position.set(0.55, 2.25, 1.25);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.radius = 10; // 부드러운 경계(소프트박스 크기)
  key.shadow.blurSamples = 16;
  key.shadow.bias = -0.00035;
  key.shadow.normalBias = 0.0025;
  // 채움: 반대편, 약하고 차갑게(그림자 쪽을 살짝 살림)
  const fill = new THREE.DirectionalLight(0xe6edff, 0.55);
  fill.position.set(-1.3, 1.75, 1.1);
  // 테두리: 뒤 위. 머리카락·귀 윤곽
  const rim = new THREE.DirectionalLight(0xffffff, 1.1);
  rim.position.set(-0.4, 2.2, -1.6);
  // 바닥 반사: 아래에서 오는 아주 약한 빛(턱 밑이 새까맣지 않게)
  const bounce = new THREE.HemisphereLight(0xfff8f2, 0x6b5a50, 0.2);
  scene.add(key, key.target, fill, rim, bounce);

  return {
    key,
    /** 그림자 범위를 두상 크기에 맞춘다(좁을수록 선명) */
    fitShadow(center: THREE.Vector3, radius: number) {
      key.target.position.copy(center);
      // 루프 조명: 위 40도·옆 35도. 코 그림자가 입꼬리 쪽 뺨으로 짧게 떨어진다
      const dir = new THREE.Vector3(0.62, 0.95, 1.05).normalize();
      key.position.copy(center).addScaledVector(dir, 2);
      const cam = key.shadow.camera;
      cam.left = -radius;
      cam.right = radius;
      cam.top = radius;
      cam.bottom = -radius;
      cam.near = 0.5;
      cam.far = 3.5;
      cam.updateProjectionMatrix();
    },
  };
}
