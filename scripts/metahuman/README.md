# MetaHuman DNA 읽기 · RigLogic 평가 · 표정 굽기

MetaHuman 얼굴 DNA 파일을 순수 Python(numpy만 사용)으로 읽는다. RigLogic과 같은 계산으로 컨트롤 값을 관절·블렌드셰이프 값으로 바꾼 뒤, 메시 정점을 실제로 움직인다. 이렇게 만든 표정(ARKit 52개 + 한국어 혀 자세 3개)을 정점 차이값(.npy)으로 구워 두면, 뒤 단계의 Node gltf-transform 스크립트가 glTF 모프 타깃으로 만든다.

- 필요한 것: Python 3.12, numpy 2.x. 직접 빌드하는 확장 모듈은 쓰지 않는다(Smart App Control 환경).
- 기준 소스: OpenRigLogic(MIT). 이 폴더의 코드는 그 C++를 읽고 옮긴 것이다. UE 5.8에 들어 있는 RigLogic의 `DNA.h`도 내용이 같다(최신 형식 2.8).
- DNA 파일, 메시, 구운 결과는 저장소에 넣지 않는다. 출력은 항상 저장소 밖 폴더로 보낸다.
- `dna_reader.py`·`riglogic.py`는 OpenRigLogic(MIT, Copyright (c) 2026 Epic Games, Inc.)의 C++를 Python으로 옮긴 것이다. 원문 라이선스는 `LICENSE-OpenRigLogic.txt`.

## 파일

| 파일 | 하는 일 |
|---|---|
| `dna_reader.py` | DNA 바이트를 읽어 numpy 배열 묶음(`DNA` 객체)으로 돌려준다. 2.1(구역 오프셋표)과 2.2~2.8(레이어 색인표) 모두 읽는다. |
| `riglogic.py` | `evaluate(dna, raw_controls)` → 관절 변환, 블렌드셰이프 가중치, 애니메이티드 맵(주름 마스크) 값. |
| `pose_mesh.py` | `posed_vertices(dna, 메시, raw_controls)` → LOD0 메시의 움직인 정점 (N,3). 블렌드셰이프를 먼저 더하고 선형 블렌드 스키닝을 한다. |
| `bake_combos.py` | 굽기 결과에 보정 모프(`A__B`, `A__B__C`)를 더한다. 모프를 더하기만 하면 리그와 달라지는 조합(턱+둥글게, 닫음+둥글게)을 리그 계산으로 맞춘다. 앱은 가중치에 채널 가중치의 곱을 넣는다. |
| `bake_poses.py` | 자세표(JSON)를 받아 메시별 중립 정점·UV·면과 자세별 차이값(.npy), `manifest.json`, 확인용 OBJ를 쓴다. |
| `arkit_poses.json` | ARKit 52개 이름 → MetaHuman 원시 컨트롤, 한국어 혀 자세 3개. 불확실한 대응에는 `_note`가 있다. |
| `validate.py` | 정점 수, 중립 재현, jawOpen·입술 오므리기·왼쪽 미소·왼눈 깜빡임 방향, PSD, GUI→원시, 혀 접촉 거리를 검사하고 OBJ를 쓴다. |
| `check_fixtures.py` | OpenRigLogic의 바이너리 시험 데이터(2.1~2.8)와 조건표 시험 벡터로 읽기·계산을 대조한다. C++ 파일을 글자로 읽을 뿐 아무것도 빌드하거나 실행하지 않는다. |
| (UE 스크립트) | UE 안에서 돌리는 프로젝트 생성·API 조사·두상 제작 스크립트는 아직 `_tools/metahuman/ue`(개발 전용)에 있다. 이 문서의 도구는 그 결과로 나온 `.dna`를 읽는다. |

## 사용법

```bash
# 1) 파일 구조 요약 (버전, 레이어, 메시별 정점 수)
python dna_reader.py SKM_Face.dna

# 2) 검증 (마지막 인자는 OBJ를 쓸 폴더, 저장소 밖으로)
python validate.py SKM_Face.dna D:/임시/out

# 3) 굽기
python bake_poses.py SKM_Face.dna arkit_poses.json D:/임시/bake --obj neutral,jawOpen,mouthPucker,mouthSmileLeft

# 4) Epic 시험 데이터와 대조 (OpenRigLogic 저장소 경로)
python check_fixtures.py path/to/openriglogic
```

보정 모프 굽기(`bake_combos.py`, 굽기 다음·GLB 전):

```bash
python bake_combos.py SKM_Face.dna arkit_poses.json D:/임시/bake     # 기본: 말할 때 쓰는 20채널 짝 + 입술 14채널 세 묶음
```

- 짝은 "단일 모프로 남는 차이"를 가중치 격자(0.35, 0.7, 1)에서 최소제곱으로 맞춘다. 채널 자체의 휘어짐도 함께 흡수한다.
- 세 묶음은 순수 3자 상호작용(상자 꼭짓점 8개 포함배제)으로 맞춘다. 짝에서 남은 오차가 묶음으로 새지 않게 하려는 것이다.
- 측정(LIPLAB 얼굴, 문장 5개 60fps, 짝만): 프레임 95% 입 둘레 오차가 0.23~0.52 cm에서 0.06~0.11 cm로 줄었다. 단순 합에서 34~38% 커지던 저크도 리그와 같아졌다.

웹용 GLB로 묶기(`build_glb.py`):

```bash
# 굽기 결과 → GLB 한 파일(표정은 모프 타깃). 저장소 밖에만 둔다.
python build_glb.py D:/임시/bake D:/work/liplab-dev-assets/mh-glb/head.glb
# 메타휴먼 내보내기(export_head.py → mh-export/dcc)의 텍스처를 넣을 때
python build_glb.py D:/임시/bake D:/work/liplab-dev-assets/mh-glb/head.glb --textures D:/work/liplab-dev-assets/mh-export/dcc --tex-size 2048
```

텍스처는 파일 이름으로 고른다.
- 부위: head·face·skin, teeth·mouth, eye(+_l/left, _r/right)
- 종류: base color·albedo·diffuse·color, normal, roughness, cavity·occlusion·ao
- 같은 자리에 둘이면 큰 파일을 쓴다.
- 거칠기와 그늘은 glTF 규칙대로 한 장(R=그늘, G=거칠기)으로 묶는다.
- 앱의 피부 재질(avatar-real/look.ts)은 거칠기 텍스처가 있으면 그 값을 그대로 쓴다.

웹에 내어 줄 때는 meshopt로 압축한다(결정 0014). 앱의 GLTFLoader는 이미 MeshoptDecoder를 쓴다.

```bash
npx -y @gltf-transform/cli@4.1.1 meshopt mh_head.glb mh_head_web.glb --level high
```

- 2026-12-09 LIPLAB 얼굴(모프 216개, 9개 메시): 54.0MB에서 7.0MB로 줄었다.
- 같은 카메라로 찍은 입모양 그림 9장을 비교했다. 평균 밝기 차는 0.7/255, 99% 지점은 4~6/255(가장자리 계단)였다. 눈으로는 구별되지 않는다.
- 굽기·측정·렌더 원본은 압축 전 파일을 쓴다. 압축본은 좌표를 정수로 줄이고 노드 변환으로 되돌리므로 원시 값끼리 비교하면 안 된다.

`bake_poses.py` 옵션: `--lod 0`, `--meshes head_lod0_mesh,teeth_lod0_mesh`(기본은 LOD0 메시 전부), `--obj all|none|이름,이름`, `--eps 1e-4`(이보다 작게 움직인 정점은 뺀다, DNA 단위), `--no-normals`.

Python에서 직접 쓸 때:

```python
import dna_reader, riglogic, pose_mesh
dna = dna_reader.load("SKM_Face.dna", meshes=None)          # meshes=[0, 1]처럼 일부만 읽어도 된다
rig = riglogic.evaluate(dna, {"CTRL_expressions.jawOpen": 1.0})
head = pose_mesh.posed_vertices(dna, "head_lod0_mesh", rig=rig)   # (24049, 3), cm
rig.warnings   # 평가하지 않은 레이어가 있으면 여기에 적힌다
```

컨트롤 이름은 `CTRL_expressions.jawOpen`, `CTRL_expressions_jawOpen`(UE 커브 이름), `jawOpen` 모두 받는다. 없는 이름이면 비슷한 이름을 알려 주며 멈춘다. GUI 컨트롤(`CTRL_C_jaw.ty` 등)은 `gui_controls=`로 넘긴다.

## 자세표 형식

```json
{
  "jawOpen": {"CTRL_expressions.jawOpen": 1},
  "mouthClose": {"_base": {"CTRL_expressions.jawOpen": 1},
                 "CTRL_expressions.jawOpen": 1, "CTRL_expressions.mouthLipsTogetherUL": 1, "...": 1},
  "tongueVelar": {"_label": "ㄱ/ㅇ", "CTRL_expressions.tongueIn": 1, "_note": "..."}
}
```

- 값은 원시 컨트롤 값(대개 0~1)이다.
- `_base`: 중립 대신 이 자세를 기준으로 차이를 굽는다. ARKit `mouthClose`는 턱을 연 상태에서 입술을 닫는 모양이라 `jawOpen` 위에 굽는다.
- `_note`, `_label`은 manifest에 그대로 옮겨 적는다. 맨 위의 `_meta`처럼 `_`로 시작하는 최상위 키는 무시한다.

## 출력 구조 (gltf-transform 단계용)

```
OUT/manifest.json
OUT/<메시>/positions.npy  (P,3) float32  중립 정점 위치 (DNA 위치 번호)
OUT/<메시>/uvs.npy        (U,2) float32  UV (원점 왼쪽 아래)
OUT/<메시>/normals.npy    (N,3) float32  DNA 법선
OUT/<메시>/layouts.npy    (L,3) int32    glTF 정점 l → [위치 번호, UV 번호, 법선 번호]
OUT/<메시>/indices.npy    (T,3) int32    삼각형, glTF 정점(layout) 번호
OUT/<메시>/poses/<자세>.idx.npy     (k,)  int32    움직인 위치 번호
OUT/<메시>/poses/<자세>.delta.npy   (k,3) float32  자세 − 기준 (DNA 단위)
OUT/<메시>/poses/<자세>.nidx.npy / .ndelta.npy     법선 차이 (위치 번호 기준, 부드러운 법선을 다시 계산한 값)
OUT/obj/<자세>.obj        눈으로 확인하는 용도 (기준 포함 전체 자세)
```

glTF로 옮길 때 지킬 것:

1. DNA의 한 "정점"은 위치·UV·법선 번호 세 개(layout)다. glTF 정점은 layout 하나에 하나씩 만든다. 위치는 `positions[layouts[:,0]]`, UV는 `uvs[layouts[:,1]]`이다.
2. 모프 타깃: 위치 개수 P짜리 0 배열 D에 `D[idx] = delta`를 채우고, glTF 정점 l의 차이는 `D[layouts[l,0]]`이다. 법선 차이도 같은 방식이다(위치 번호 기준).
3. 단위: MetaHuman DNA는 cm다. `manifest.units.to_meters`(0.01)를 곱한다.
4. 축: DNA는 x=캐릭터의 왼쪽, y=위, z=앞(오른손 좌표계)이다. glTF와 축이 같으므로 크기만 바꾸면 된다.
5. UV: glTF `TEXCOORD_0 = (u, 1 − v)`.
6. 면 방향: `manifest.face_winding`(MetaHuman은 ccw). `indices.npy`는 DNA 순서 그대로다.
7. `manifest.poses[이름].animated_maps`에 그 자세에서 켜지는 주름 마스크 값이 있다. 주름 노멀맵을 쓸 때 참고한다.

## 형식 요약 (dna_reader)

- 모든 수는 빅엔디언. 배열은 u32 개수 + 원소, 문자열은 u32 길이 + 바이트.
- 머리: `'DNA'` + u16 세대 + u16 버전. 파일 끝은 `'AND'`.
- 2.1: u32 오프셋 8개(descriptor, definition, behavior, controls, joints, blendShapeChannels, animatedMaps, geometry). 메시마다 "다음 메시 위치" u32가 앞에 붙는다.
- 2.2 이상: 레이어 색인표 `{id(4글자), 버전, 오프셋, 크기}`. 2.3 mlbh, 2.4 rbfb·jbmd·twsw, 2.5 rbfe, 2.6 mlbe, 2.7 dsce(회전 순서·부호), 2.8 dsce에 면 방향 추가. 모르는 레이어는 바이트째 보관한다.
- 레이어마다 읽은 바이트 수가 선언된 크기와 정확히 같은지 `dna.layer_usage`에 남기고, 다르면 `dna.layer_warning`을 채운다. 2.8보다 새 버전이면 `dna.warning`을 채운다.

## 계산 규칙 (riglogic, pose_mesh)

- 컨트롤 벡터 = [원시 | PSD | ML | RBF].
- GUI → 원시: 조건표. 구간 양끝 포함, 같은 (입력, 출력) 묶음에서 처음 맞는 구간만 쓰고, 출력은 0~1로 자른다.
- PSD(조합 보정): 행의 가중치 곱 × (0~1로 자른 입력들의 곱), 최대 1.
- 관절: 그룹마다 행렬(행 = 관절×9 속성 `tx ty tz rx ry rz sx sy sz`, 열 = 입력 컨트롤). LOD별 행 수만큼만 계산한다. 결과는 중립값에 대한 차이다.
- 중립과 합치기: 이동 = 중립 + 차이, 회전 = q(중립) · q(차이), 크기 = 1 + 차이. 오일러 → 쿼터니언은 회전 순서 "abc"에서 q_c·q_b·q_a. 지역 행렬 T·R·S, 월드 = 부모 월드 · 지역.
- 블렌드셰이프: `out[출력번호] = 입력[입력번호]`(자르지 않음). 애니메이티드 맵: 조건표, 0~1로 자름.
- 메시: 블렌드셰이프 차이를 먼저 더하고, `월드(자세) · 월드(중립)⁻¹`로 선형 블렌드 스키닝한다. 바인드 자세는 DNA 중립 관절 자세다.
- RigLogic 기본값은 관절 행렬을 half-float로 저장한다. 여기서는 float32가 기본이고 `evaluate(..., half_float=True)`로 바꿀 수 있다. 55개 자세에서 두 방식의 정점 차이는 최대 0.0012 cm였다.

## 계산하지 않는 것

`evaluate()`는 아래가 DNA에 있으면 `rig.warnings`에 적고 넘어간다.

- RBF(rbfb/rbfe): RBF 출력 컨트롤을 0으로 둔다. UE 5.8 `SKM_Face.dna`에는 목 보정용 해석기 1개(입력 `neck_01/neck_02/head` 쿼터니언, 자세 38개)가 있다. 머리가 정면 기본 자세면 해석기가 "default" 자세에 떨어지는데 이 자세는 출력이 없으므로 0이 정확한 값이다. 머리·목을 돌린 자세를 구울 때만 차이가 난다.
- ML(mlbh/mlbe): ML 컨트롤을 0으로 둔다. UE 5.8 얼굴에는 비어 있다.
- 트위스트/스윙(twsw), 쿼터니언 관절 표현(jbmd): 몸 DNA에만 있다. 얼굴에는 비어 있다.
- LOD1 이상의 계산은 LOD별 행 수 자르기만 옮겼고 검증하지 않았다.

## 선형 모프의 한계

구운 차이값을 앱에서 더하기만 하면 리그를 직접 계산한 결과와 다르다(`bake_combos.py`가 이 차이를 보정 모프로 줄인다). PSD 조합 보정이 빠지고, 관절 회전과 스키닝이 선형으로 합쳐지지 않기 때문이다. Ada에서 두 자세를 함께 켰을 때 최대 오차는 jawOpen+왼쪽 미소 0.31 cm, jawOpen+입술 오므리기(UL) 0.66 cm, 깜빡임+볼 올리기 0.44 cm였다. 자주 함께 쓰는 조합(입 벌림 + 입술 모양, 혀 + 턱)은 조합 자체를 따로 굽거나 `_base`로 기준을 옮겨 굽는 것이 낫다.

## ARKit 대응과 혀 자세

- 왼쪽/오른쪽: ARKit "Left" = 사람 자신의 왼쪽 = MetaHuman `L` = DNA +x. Ada에서 눈동자 움직임으로 확인했다.
- `eyeLookIn/Out`은 눈마다 방향이 다르다(왼눈의 In = `eyeLookRightL`).
- `jawLeft/Right`, `mouthLeft/Right`는 캡처 앱에 따라 좌우가 뒤집혀 들어오는 경우가 있어 `_note`를 달았다.
- `mouthPucker`(Purse만), `eyeSquint`(InnerL만), `browDown`(DownL만), `mouthShrug*`, `mouthPress*`는 대응이 하나로 정해지지 않아 `_note`를 달았다.
- 혀 자세는 턱을 닫은 상태 기준이다. 앱에서는 jawOpen 0.2~0.3과 함께 쓰는 것을 전제로 골랐다.
  - `tongueAlveolar`(ㄴ/ㄷ/ㄹ): `tongueTipUp 1`. 혀끝이 윗잇몸에서 0.05 cm(구형 Ada) / 0.15 cm(MH4) / 0.09 cm(UE 5.8)까지 간다.
  - `tongueVelar`(ㄱ/ㅇ): `tongueIn 1, tonguePress 0.5, tongueTipDown 0.7`. 셋 중 가장 불확실하다. MH4 계열은 기본 자세부터 혀가 입천장에 약간 묻혀 있고, 턱을 닫은 채로 쓰면 더 묻힌다.
  - `tongueBehindLowerTeeth`(ㅅ): `tongueTipDown 1, tongueOut 0.15`. 혀끝이 아랫니에서 0.02~0.04 cm.

## 새 DNA(UE 5.7/5.8 내보내기)를 받았을 때

1. `python dna_reader.py 새파일.dna`: 버전이 2.2~2.8이고 `warning`, `layer_warning`이 없어야 한다. 2.8보다 새 버전이면 OpenRigLogic이나 UE의 `RigLogicLib/Private/dna/DNA.h`에서 `FileVersion`과 새 레이어를 확인한다.
2. `python validate.py 새파일.dna 출력폴더`: 모두 PASS인지, jawOpen 아래턱 이동이 2~3 cm 안팎인지 본다. 혀 표의 거리도 확인한다.
3. `rig_type JOINTS_AND_BLEND_SHAPES`로 내보내면 블렌드셰이프 채널이 생긴다. 요약의 `blendshapes=`와 메시 표의 `bs=`가 0이 아니어야 한다. UE 5.8 원형 `SKM_Face.dna`는 관절만 있는 리그라 둘 다 0이다. 검증 7번의 PSD 조합 채널 검사는 채널 이름이 구형(`EcheekRaise_Eblink_L`)과 같을 때만 돈다.
4. `bake_poses.py`가 자세표의 컨트롤 이름을 먼저 전부 확인한다. 없는 이름이 있으면 시작하지 않는다. 지금 표의 73개 컨트롤은 UE 5.8 `SKM_Face.dna`에 모두 있다.
5. 얼굴과 몸이 합쳐진 DNA가 오면 머리 메시 이름이 다르다. `--meshes`로 직접 지정한다.
