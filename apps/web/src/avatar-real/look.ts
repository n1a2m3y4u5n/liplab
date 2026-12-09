/**
 * 실사 두상 렌더의 '빛과 재질' 한 벌(결정 0014). 두상 파일과 무관하게 쓰도록 이름 규칙만 받는다.
 * - 스튜디오 조명: 큰 소프트박스 키, 반대편 채움, 뒤 테두리, 부드러운 그림자(코·입술 아래·턱 밑)
 * - 피부: 빛이 피부 속으로 번지는 근사(채널별 감싸기 조명: 빨강이 가장 멀리), 잔털 광택(sheen), 기름층 반사(clearcoat 약하게)
 * - 입안: 메타휴먼 입안 텍스처 한 장을 부위(법랑질·잇몸·혀)로 갈라 재질을 따로 준다. 입술 틈으로 드는 빛만 받게 하고(깊이·방향),
 *   이 사이·잇몸 경계·윗입술 처마 그늘, 앞니 끝 반투명, 부드러운 그림자 경계(patchMouthAtlas)
 * - 피부 붉은 얼룩: 바탕보다 붉은 몫만 덜어 낸다(입술 제외, skinEvenRed)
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
  /** 이 메시 색에 곱할 보정과 거칠기. 없으면 파일 색, 거칠기 0.32 (mouthAtlas이면 쓰지 않는다) */
  teethTint?: readonly [number, number, number];
  teethRoughness?: number;
  /** 이·잇몸·혀·입천장이 메타휴먼 입안 텍스처 한 장(정해진 UV 구역)에 있다: 부위마다 재질을 따로 준다(patchMouthAtlas) */
  mouthAtlas?: boolean;
  /**
   * 피부 붉은 얼룩 고르게: 붉은 정도((R−G)/밝기, 선형)가 바탕(base)보다 큰 만큼을 skinUniforms.skinRedCut만큼 덜어 낸다.
   * 입술은 그대로 둔다(lips: 얼굴 텍스처 UV 상자 [x0, y0, x1, y1], 그리고 아주 붉은 픽셀). 독화에서 입술 윤곽이 주인공이라서
   */
  skinEvenRed?: { base: number; lips: readonly [number, number, number, number] };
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
  // 이·잇몸·혀가 한 메시·한 장 텍스처라 예전에는 색 보정과 거칠기 0.46을 통째로 줬다. 그래서 이는 무광 두부처럼,
  // 혀는 주황빛 갈색에 오톨도톨한 반짝임으로 보였다(2026-12-09). 이제 부위마다 따로 준다(mouthUniforms)
  mouthAtlas: true,
  // 콧방울·볼·입가의 붉은 얼룩이 눈에 띈다(전문가 검토 2026-12-09). 바탕 0.93은 이 얼굴 텍스처 피부의 중앙값
  // (콧방울 1.22, 턱 1.06, 입술 2.4). 입술 상자는 텍스처에서 입술이 있는 곳
  skinEvenRed: { base: 0.93, lips: [0.405, 0.545, 0.595, 0.632] },
};

/** 스킨 셰이더가 받는 값. 화면 쪽에서 실시간으로 바꿀 수 있게 공유한다. */
export const skinUniforms = {
  skinScatter: { value: new THREE.Vector3(0.48, 0.2, 0.12) }, // 채널별 감싸기 폭: 빨강이 그림자 너머로 가장 멀리 번진다
  skinScatterTint: { value: new THREE.Color(1.0, 0.5, 0.4) }, // 번진 빛의 색(피 섞인 살빛). 0.42·0.32는 콧방울·입가 그늘 경계가 붉은 얼룩처럼 보였다(2026-12-09)
  mouthOpen: { value: 0 }, // 0 닫힘 … 1 크게 벌림: 입안 그늘
  skinRedCut: { value: 0.85 }, // 바탕보다 붉은 몫을 덜어 내는 비율(LookProfile.skinEvenRed). 0.7은 콧방울 옆·볼에 붉은 얼룩이 남았다(디자이너 채점 2026-12-09)
};

/**
 * 메타휴먼 입안(이·잇몸·혀·입천장 한 장 텍스처) 재질 값. 색 보정은 선형 색에 곱한다.
 * 기준: 실제 사람 입 사진. 이는 살짝 상아색에 젖은 작은 반사, 끝은 반투명해 뒤의 어두운 입안이 비친다.
 * 혀·잇몸은 침 때문에 촉촉하지만 혀 돌기가 빛을 흩어서 넓고 약한 반사만 남는다. 깊은 곳은 검붉다.
 */
export const mouthUniforms = {
  // 법랑질: 따뜻한 상아색. 색 비율(1 : 0.92 : 0.81)은 그대로 두고 밝기만 1.4배: 윗입술 그늘 속 이가 회녹색(#A29689 안팎)으로 가라앉았다
  // (디자이너 채점 3차 2026-12-09, 목표 #EDE6DA 쪽). 지금 앞니 밝은 쪽 #BEB2A4 안팎. 더 밝히면 틀니처럼 고르게 하얘진다
  mouthEnamelTint: { value: new THREE.Color(1.4, 1.29, 1.14) },
  mouthGumTint: { value: new THREE.Color(1.0, 0.96, 1.0) },
  mouthTongueTint: { value: new THREE.Color(1.1, 1.02, 1.12) }, // 그림의 갈색기를 분홍 쪽으로(더 하면 그늘에서 새빨갛다)
  mouthRough: { value: new THREE.Vector3(0.2, 0.42, 0.52) }, // 거칠기: 법랑질, 잇몸·입천장, 혀
  mouthSpec: { value: new THREE.Vector3(1.4, 0.75, 0.6) }, // 반사 세기(F0 0.04 기준 배율): 법랑질, 잇몸, 혀(침막 물 F0≈0.02)
  mouthNormal: { value: new THREE.Vector2(0.55, 0.4) }, // 노멀 세기(법랑질, 혀): 1이면 이 윗면이 구멍 뚫린 듯 오톨도톨, 혀는 반짝이가 너무 크다
  mouthTipColor: { value: new THREE.Color(0.7, 0.72, 0.77) }, // 이 끝 반투명: 어두운 입안이 비쳐 살짝 푸른 회색
  mouthTip: { value: new THREE.Vector2(0.35, 0.0015) }, // (세기, 끝에서 폭 m). 앞니만(뒤 어금니 윗면은 깊이 그늘이 맡는다)
  mouthWrap: { value: new THREE.Vector2(0.25, 0.1) }, // 빛 번짐(그림자 경계를 부드럽게): 살, 법랑질. 이에 크게 주면 둥근 면 명암이 사라져 납작한 상자가 된다
  // 이 사이·잇몸 경계 그늘: (둘레 반지름 UV, 이 가장자리 세기, 이 옆 잇몸 골 세기)와 이 가장자리 색(어둡고 누렇게)
  mouthGap: { value: new THREE.Vector3(0.009, 0.8, 0.5) },
  mouthGapTint: { value: new THREE.Color(0.64, 0.55, 0.47) },
  // 깊이 그늘: (안쪽 끝 m, 앞쪽 끝 m, 닫힘 밝기, 크게 벌림 밝기). 앞니 앞면 0, 얼굴 안쪽이 음수
  // 크게 벌림 밝기 0.42는 입안이 고른 분홍 면으로 보였다(디자이너 채점 3차). 앞쪽 끝을 더 안으로(-0.022) 당기면 ㄹ·ㄴ·ㄷ에서 들어 올린 혀가 안 보인다
  mouthShade: { value: new THREE.Vector4(-0.03, -0.003, 0.1, 0.34) },
  // 깊은 곳 채도 덜기: 화면 톤매핑(Neutral)이 어두운 색에서 가장 작은 채널을 빼서 입안이 새빨개진다. 어두울수록 이만큼 회색 쪽으로
  mouthDeepDesat: { value: 0.6 },
  // 깊은 곳 바닥 색(톤매핑 앞 선형 값): 검은 구멍 대신 짙은 자주 갈색. 잰 입안 평균 #2F0E0F~#351213(목표 #3A1F22보다 조금 어둡다).
  // 0.1까지 올리면 입 구석이 탁한 회보라 면으로 떠 보였다(2026-12-09 탐침)
  mouthDeepColor: { value: new THREE.Vector3(0.065, 0.041, 0.043) },
  // 윗입술 처마 그늘: (가장 어두운 몫, 이 끝에서 그만큼 어두워지는 높이 m). 윗니를 내린 만큼 잇몸 쪽을 더 어둡게(윗잇몸 그늘)
  mouthLipOcc: { value: new THREE.Vector2(0.32, 0.005) },
  mouthFwd: { value: new THREE.Vector3(0, 0, 1) }, // 얼굴 앞 방향(월드). bakeMouthDepth가 두상에 맞춘다
  // 윗니 줄(이·잇몸)을 아래로 내리는 거리(월드 m). 앞니가 윗입술 밑에 얇은 판처럼 떠 보였다(디자이너 채점 3차 2026-12-09)
  mouthUpperDrop: { value: 0.0009 },
  mouthDown: { value: new THREE.Vector3(0, -1, 0) }, // 월드 아래 1 m를 이 메시 좌표로(bakeMouthDepth가 맞춘다)
};

const DIFFUSE_LINE = 'reflectedLight.directDiffuse += irradiance * diffuseBRDF * ( 1.0 - F );';

function patchSkin(m: THREE.MeshPhysicalMaterial, even?: LookProfile['skinEvenRed']) {
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { skinScatter: skinUniforms.skinScatter, skinScatterTint: skinUniforms.skinScatterTint, skinRedCut: skinUniforms.skinRedCut });
    let frag = shader.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec3 skinScatter;\nuniform vec3 skinScatterTint;\nuniform float skinRedCut;');
    if (even && m.map) {
      const [x0, y0, x1, y1] = even.lips.map((v) => v.toFixed(4));
      frag = frag.replace(
        '#include <map_fragment>',
        `#include <map_fragment>
        {
          // 붉은 얼룩 고르게: 바탕보다 붉은 만큼(R−G)을 덜고, 덜어 낸 밝기는 초록에 돌려준다(밝기 그대로)
          vec3 c = diffuseColor.rgb;
          float lum = max( dot( c, vec3( 0.2126, 0.7152, 0.0722 ) ), 1e-4 );
          float q = ( c.r - c.g ) / lum;
          vec2 uv = vMapUv;
          float lipBox = smoothstep( ${x0} - 0.012, ${x0}, uv.x ) * ( 1.0 - smoothstep( ${x1}, ${x1} + 0.012, uv.x ) )
            * smoothstep( ${y0} - 0.01, ${y0}, uv.y ) * ( 1.0 - smoothstep( ${y1}, ${y1} + 0.01, uv.y ) );
          float w = ( 1.0 - lipBox ) * ( 1.0 - smoothstep( 1.9, 2.3, q ) ); // 콧방울 골(1.6 안팎)은 덜고, 입술만큼 붉은 곳은 그대로
          float dr = max( q - ${even.base.toFixed(3)}, 0.0 ) * skinRedCut * w * lum;
          c.r -= dr;
          c.g += dr * 0.2126 / 0.7152;
          diffuseColor.rgb = c;
        }`,
      );
    }
    shader.fragmentShader = frag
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
  m.customProgramCacheKey = () => (even ? 'liplab-skin-v2-even' : 'liplab-skin-v1');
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
 * 부드러운 그림자 경계(입안 전용). three의 PCF는 표본 5개를 화소마다 잡음으로 돌려서, 입술 그늘이 걸친 이 윗면에
 * 바둑판 점무늬(구멍 뚫린 두부처럼)가 생겼다. 입안은 화면에서 작으니 표본 16개를 고정 배치로 쓴다.
 */
const SMOOTH_SHADOW = THREE.ShaderChunk.shadowmap_pars_fragment.replace(
  /float phi = interleavedGradientNoise\( gl_FragCoord\.xy \) \* PI2;[\s\S]*?\) \* 0\.2;/,
  `shadow = 0.0;
				for ( int k = 0; k < 16; k ++ ) {
					shadow += texture( shadowMap, vec3( shadowCoord.xy + vogelDiskSample( k, 16, 0.0 ) * radius, shadowCoord.z ) );
				}
				shadow /= 16.0;`,
);

/**
 * 메타휴먼 입안 한 장 텍스처(MH_Teeth)의 부위별 재질. 부위는 텍스처에서 가른다.
 * - 법랑질: 밝고 채도 낮은 픽셀(build_glb.py teeth_image가 고른 곳과 같은 기준). 윗줄 이·잇몸은 UV y<0.2, 아랫줄은 0.2~0.37
 * - 혀: UV 왼쪽 아래(x<0.45, y>0.39). 나머지(오른쪽 아래)는 입천장·입바닥, 위쪽 띠의 붉은 곳은 잇몸
 * 정점 속성 mouthDepth(입안 깊이)와 toothEdge(이 끝까지 높이, bakeMouthDepth)를 쓴다.
 */
function patchMouthAtlas(m: THREE.MeshStandardMaterial) {
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, mouthUniforms, { mouthOpen: skinUniforms.mouthOpen });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float mouthDepth;\nattribute float toothEdge;\nvarying float vMouthDepth;\nvarying float vToothEdge;\nuniform float mouthUpperDrop;\nuniform vec3 mouthDown;')
      // 윗줄(toothEdge > 0)만 통째로 조금 내린다: 윗입술 아래로 앞니가 2~3px 더 보인다
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvMouthDepth = mouthDepth;\nvToothEdge = toothEdge;\ntransformed += mouthDown * ( mouthUpperDrop * step( 1e-6, toothEdge ) );')
      // 그림자 노멀 오프셋(피부의 그림자 줄무늬 막이, 2.5mm)이 입술과 이 사이 틈보다 커서 입술 그늘이 이에 덜 닿는다: 입안은 1/4로
      .replace(
        '#include <shadowmap_vertex>',
        THREE.ShaderChunk.shadowmap_vertex.replaceAll('directionalLightShadows[ i ].shadowNormalBias', 'directionalLightShadows[ i ].shadowNormalBias * 0.25'),
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float mouthOpen;
        uniform vec3 mouthEnamelTint, mouthGumTint, mouthTongueTint, mouthTipColor, mouthFwd;
        uniform float mouthDeepDesat;
        uniform vec3 mouthDeepColor;
        uniform vec3 mouthRough, mouthSpec;
        uniform vec2 mouthNormal;
        uniform vec2 mouthTip, mouthWrap;
        uniform vec3 mouthGap, mouthGapTint;
        uniform vec4 mouthShade;
        uniform vec2 mouthLipOcc;
        varying float vMouthDepth;
        varying float vToothEdge;
        // main에서 부위마다 정해 조명 함수가 읽는 값: 빛 번짐 폭, 입안 밝기(0 깊은 곳 … 1 입술 사이), 얼굴 앞 방향(보기 좌표)
        float mouthWrapNow = 0.0;
        float mouthVisNow = 1.0;
        float mouthFrontNow = 1.0;
        vec3 mouthFwdView = vec3( 0.0, 0.0, 1.0 );
        // 그림자를 만들지 않는 빛(채움·테두리)이 입안 이 점에 닿는 몫: 입술 틈(얼굴 앞쪽)으로 들어오는 빛만, 그것도 깊을수록 덜.
        // 깊은 곳(옆 어금니·혀 뒤)에는 거의 정면에서 오는 빛만 닿는다. 뒤 위에서 오는 테두리 빛은 머리가 가린다.
        // 예전에는 이 빛이 위를 보는 혀·어금니 윗면을 그대로 밝혀 혀가 덩어리처럼 떴다
        float mouthAperture( const in vec3 L ) {
          float lo = mix( 0.7, 0.05, mouthFrontNow );
          float hi = mix( 0.97, 0.7, mouthFrontNow );
          return mouthVisNow * smoothstep( lo, hi, dot( L, mouthFwdView ) );
        }`,
      )
      .replace('#include <shadowmap_pars_fragment>', SMOOTH_SHADOW)
      .replace(
        '#include <map_pars_fragment>',
        `#include <map_pars_fragment>
        // 법랑질 가리기: 밝고 채도 낮은 픽셀(대략 sRGB = 선형의 제곱근에서 잰다)
        float mouthEnamelOf( const in vec3 lin ) {
          vec3 g = sqrt( max( lin, 0.0 ) );
          float hi = max( g.r, max( g.g, g.b ) );
          float sat = ( hi - min( g.r, min( g.g, g.b ) ) ) / max( hi, 1e-3 );
          return smoothstep( 0.62, 0.74, hi ) * ( 1.0 - smoothstep( 0.22, 0.34, sat ) );
        }
        // 이 둘레 그늘: 텍스처에서 이 하나하나가 따로 떨어진 섬이라, 둘레(UV 반지름 r) 법랑질 평균이 낮으면 이 사이·잇몸 경계다
        float mouthCrownCore( const in vec2 uv, const in float r ) {
          float s = 0.0;
          for ( int k = 0; k < 8; k ++ ) {
            float a = float( k ) * 0.7853982;
            s += mouthEnamelOf( texture2D( map, uv + r * vec2( cos( a ), sin( a ) ) ).rgb );
          }
          return s / 8.0;
        }`,
      )
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
        // 부위 가르기: 법랑질(밝고 채도 낮음, 위쪽 이 띠 안), 혀(UV 왼쪽 아래), 나머지는 잇몸·입천장
        float mRow = 1.0 - smoothstep( 0.36, 0.39, vMapUv.y );
        // 둘레에도 법랑질이 있어야 이다(잇몸의 희끗한 반점이 이로 잡히지 않게)
        // (분기 없이 늘 잰다: 갈래 안에서 텍스처를 읽으면 경계에서 밉맵 고르기가 흔들린다)
        float mCore = mouthCrownCore( vMapUv, mouthGap.x ) * mRow;
        float enamel = mouthEnamelOf( diffuseColor.rgb ) * mRow * smoothstep( 0.12, 0.3, mCore );
        float tongue = ( 1.0 - smoothstep( 0.44, 0.47, vMapUv.x ) ) * smoothstep( 0.38, 0.41, vMapUv.y ) * ( 1.0 - enamel );
        diffuseColor.rgb *= mix( mix( mouthGumTint, mouthTongueTint, tongue ), mouthEnamelTint, enamel );
        // 이 사이·잇몸 경계 그늘(틀니처럼 고르고 하얗게 보이지 않게): 이 가장자리는 어둡고 조금 누렇게(상아질), 이 옆 잇몸 골도 어둡게
        float mEdge = enamel * ( 1.0 - smoothstep( 0.35, 0.92, mCore ) );
        float mGumLine = ( 1.0 - enamel ) * mRow * smoothstep( 0.05, 0.45, mCore );
        diffuseColor.rgb *= mix( vec3( 1.0 ), mouthGapTint, mEdge * mouthGap.y ) * ( 1.0 - mGumLine * mouthGap.z );
        // 입안 깊이 그늘: 앞니 앞면은 입술 사이로 빛을 받고, 안쪽으로 들어갈수록 입이 닫힐수록 어둡다
        // 앞쪽으로 갈수록 가파르게 밝아진다(제곱): 혀 앞쪽 1cm는 밝고, 2cm 넘으면 거의 안쪽 밝기
        float mFront = smoothstep( mouthShade.x, mouthShade.y, vMouthDepth );
        mFront *= mFront;
        float mVis = mix( mix( mouthShade.z, mouthShade.w, smoothstep( 0.0, 0.7, mouthOpen ) ), 0.97, mFront );
        // 윗니·윗잇몸은 윗입술이 처마처럼 덮어 위에서 오는 빛이 가린다: 이 끝은 밝고 입술 쪽으로 올라갈수록 어둡다
        mVis *= mix( 1.0, mouthLipOcc.x, smoothstep( 0.0004, mouthLipOcc.y, vToothEdge ) );
        mouthVisNow = mVis;
        mouthFrontNow = mFront;
        mouthFwdView = normalize( ( viewMatrix * vec4( mouthFwd, 0.0 ) ).xyz );
        // 앞니 끝(아랫니는 위 끝, 윗니는 아래 끝)은 얇아 반투명: 뒤의 어두운 입안이 비쳐 푸른 회색
        float mTip = enamel * mFront * ( 1.0 - smoothstep( 0.0002, mouthTip.y, abs( vToothEdge ) ) );
        diffuseColor.rgb = mix( diffuseColor.rgb, mouthTipColor * dot( diffuseColor.rgb, vec3( 0.2126, 0.7152, 0.0722 ) ), mTip * mouthTip.x );
        mouthWrapNow = mix( mouthWrap.x, mouthWrap.y, enamel );`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        roughnessFactor = mix( mix( mouthRough.y, mouthRough.z, tongue ), mouthRough.x, enamel );`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        THREE.ShaderChunk.normal_fragment_maps.replace('mapN.xy *= normalScale;', 'mapN.xy *= normalScale * mix( mix( 1.0, mouthNormal.y, tongue ), mouthNormal.x, enamel );'),
      )
      .replace(
        '#include <lights_physical_fragment>',
        `#include <lights_physical_fragment>
        {
          float mSpec = mix( mix( mouthSpec.y, mouthSpec.z, tongue ), mouthSpec.x, enamel );
          material.specularColor *= mSpec;
          material.specularColorBlended *= mSpec;
        }`,
      )
      .replace(
        '#include <lights_physical_pars_fragment>',
        THREE.ShaderChunk.lights_physical_pars_fragment.replace(
          DIFFUSE_LINE,
          `{
            // 이·살은 빛이 속으로 번져 그림자 경계가 부드럽다(감싸기 조명). 이 사이 틈이 먹선처럼 보이지 않게
            float ndlW = saturate( ( dot( geometryNormal, directLight.direction ) + mouthWrapNow ) / ( 1.0 + mouthWrapNow ) );
            reflectedLight.directDiffuse += directLight.color * ndlW * diffuseBRDF * ( 1.0 - F );
          }`,
        ),
      )
      .replace(
        '#include <lights_fragment_begin>',
        // 키 빛은 그림자 지도가 입술·볼 그늘을 만든다. 그림자 없는 빛에만 입술 틈 몫을 곱한다
        THREE.ShaderChunk.lights_fragment_begin.replace(
          'vDirectionalShadowCoord[ i ] ) : 1.0;\n\t\t#endif',
          `vDirectionalShadowCoord[ i ] ) : 1.0;
          #else
          directLight.color *= mouthAperture( directLight.direction );
          #endif`,
        ),
      )
      .replace(
        '#include <aomap_fragment>',
        `#include <aomap_fragment>
        // 환경광(방 반사·하늘빛)도 입술 틈으로만 든다. 반사는 더 많이 가린다
        reflectedLight.indirectDiffuse *= mVis;
        reflectedLight.indirectSpecular *= mVis * mVis;`,
      )
      .replace(
        '#include <opaque_fragment>',
        `{
          float mDeep = 1.0 - mVis;
          outgoingLight = mix( outgoingLight, vec3( dot( outgoingLight, vec3( 0.2126, 0.7152, 0.0722 ) ) ), mouthDeepDesat * mDeep );
          // 깊은 곳의 바닥: 검은 구멍이 아니라 짙은 자주 갈색까지만 어두워진다
          outgoingLight = max( outgoingLight, mouthDeepColor * smoothstep( 0.35, 0.85, mDeep ) );
        }
        #include <opaque_fragment>`,
      );
  };
  m.customProgramCacheKey = () => 'liplab-mouth-atlas-v4';
  m.userData.look = mouthUniforms; // 개발 중 값 맞추기(실험 스크립트가 바꿔 본다)
}

/**
 * 이 끝까지 높이(m): 윗줄 이는 둘레(수평 반지름 2.5mm) 가장 낮은 점에서 얼마나 위인지(+), 아랫줄은 가장 높은 점에서 얼마나 아래인지(−).
 * 혀·입천장은 0.
 * 이·잇몸이 한 덩어리 메시라 이마다 나눌 수 없어서 둘레 극값으로 잰다. 잇몸은 값이 커서 셰이더가 법랑질 가리기로 걸러 낸다.
 */
function toothEdgeOf(world: Float32Array, uv: THREE.BufferAttribute | THREE.InterleavedBufferAttribute): Float32Array {
  const n = uv.count;
  const out = new Float32Array(n); // 0: 이 줄 밖(혀·입천장)
  const R = 0.0025;
  const row = new Int8Array(n); // 1 윗줄, -1 아랫줄, 0 나머지(혀·입천장)
  const cells = new Map<string, number[]>();
  const key = (x: number, z: number) => `${Math.floor(x / R)},${Math.floor(z / R)}`;
  for (let i = 0; i < n; i++) {
    const v = uv.getY(i);
    row[i] = v < 0.2 ? 1 : v < 0.37 ? -1 : 0;
    if (!row[i]) continue;
    const k = key(world[i * 3]!, world[i * 3 + 2]!);
    const list = cells.get(k);
    if (list) list.push(i);
    else cells.set(k, [i]);
  }
  for (let i = 0; i < n; i++) {
    const r = row[i]!;
    if (!r) continue;
    const x = world[i * 3]!, y = world[i * 3 + 1]!, z = world[i * 3 + 2]!;
    const cx = Math.floor(x / R), cz = Math.floor(z / R);
    let ext = y;
    for (let a = -1; a <= 1; a++)
      for (let b = -1; b <= 1; b++) {
        for (const j of cells.get(`${cx + a},${cz + b}`) ?? []) {
          if (row[j] !== r) continue;
          const dx = world[j * 3]! - x, dz = world[j * 3 + 2]! - z;
          if (dx * dx + dz * dz > R * R) continue;
          const yj = world[j * 3 + 1]!;
          if (r > 0 ? yj < ext : yj > ext) ext = yj;
        }
      }
    out[i] = r > 0 ? Math.max(y - ext, 1e-5) : -Math.max(ext - y, 1e-5);
  }
  return out;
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
  mouthUniforms.mouthFwd.value.copy(fwd).normalize();
  const v = new THREE.Vector3();
  let front = -Infinity;
  let any = -Infinity;
  const per = meshes.map((m) => {
    const n = m.geometry.attributes.position!.count;
    const d = new Float32Array(n);
    const world = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      m.getVertexPosition(i, v).applyMatrix4(m.matrixWorld);
      v.toArray(world, i * 3);
      const x = v.dot(fwd);
      d[i] = x;
      if (x > any) any = x;
      if (m.userData.teeth && x > front) front = x;
    }
    if (m.userData.mouthAtlas) {
      m.geometry.setAttribute('toothEdge', new THREE.BufferAttribute(toothEdgeOf(world, m.geometry.attributes.uv!), 1));
      // 월드 아래 방향을 메시 좌표로: 압축 GLB는 노드 변환에 크기가 들어 있어 1 m가 메시 좌표로 몇인지 따로 잰다
      const inv = new THREE.Matrix3().setFromMatrix4(m.matrixWorld).invert();
      mouthUniforms.mouthDown.value.set(0, -1, 0).applyMatrix3(inv);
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

/**
 * 텍스처를 비스듬히 볼 때 번지지 않게: 밉맵(GLB 표본기 LINEAR_MIPMAP_LINEAR)에 비등방 필터 8을 더한다.
 * 정면 카메라에서 인중·콧방울 아래는 면이 비스듬해 밉맵만으로는 흐릿하게 번졌다(디자이너 채점 3차 2026-12-09).
 * three가 기기 최대값으로 줄여 쓴다.
 */
const ANISOTROPY = 8;
function sharpen(m: THREE.Material) {
  for (const v of Object.values(m)) {
    if (!(v instanceof THREE.Texture) || v.anisotropy >= ANISOTROPY) continue;
    v.anisotropy = ANISOTROPY;
    v.needsUpdate = true;
  }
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
        patchSkin(m, p.skinEvenRed);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        return m;
      }
      if (p.teeth.test(src.name)) {
        const m = src as THREE.MeshStandardMaterial;
        mesh.userData.mouthInside = true;
        mesh.userData.teeth = true;
        if (p.mouthAtlas && m.map && mesh.geometry.attributes.uv) {
          mesh.userData.mouthAtlas = true;
          patchMouthAtlas(m);
        } else {
          m.roughness = p.teethRoughness ?? 0.32;
          if (p.teethTint) m.color.multiply(new THREE.Color(...p.teethTint));
          patchMouthInside(m);
        }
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
    for (const m of next) sharpen(m);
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
  // 바닥 반사: 아래에서 오는 약한 빛(턱 밑이 새까맣지 않게). 인물 사진의 흰 반사판처럼 밝은 웜그레이.
  // 예전 짙은 갈색(0x6b5a50)은 턱 아래·목을 갈색 상자처럼 물들였다(전문가 채점 2026-12-09)
  const bounce = new THREE.HemisphereLight(0xfff8f2, 0xc9bcb2, 0.3);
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
