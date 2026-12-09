# 0014. 입모양 얼굴은 영상 없이 실사급 3D로 만든다: MetaHuman 두상, 같은 얼굴 렌더로 2D 그림

- 날짜: 2026-12-09
- 상태: 채택. 두상 제작은 사장님의 Unreal 5.7 설치 뒤 시작한다.
- 이 결정이 바꾸는 것:
  - 0011(절차형 3D 머리)
  - 07-ml-avatar §0-4·§0-6 가운데 '외주 두상'과 'LIPLAB-AV 얼굴 영상을 실사 참고 영상으로' 부분

## 맥락

- 사장님 평가(2026-12-09):
  - 절차형 머리: "퀄리티 너무 떨어지고 불쾌한 골짜기"
  - 2D 입모양 선화: "주름… 퀄리티가 떨어져"
  - 기준: "그림이랑 3D 모델은 이거 실사인가? 싶을 정도로 퀄리티가 높아야 되는거야 / 목적 자체가 그걸 따라하려는거니까"
- 영상 금지: "영상은 쓰지마 / 그럼 우리가 이 앱을 만드는 이유가 없어". 촬영 영상도 AI 생성 영상(LatentSync, InfiniteTalk 등)도 쓰지 않는다. 앱의 존재 이유는 어떤 문장이든 그 자리에서 입을 움직이는 3D 얼굴이다.
- 입모양 엔진(`packages/avatar-motion`)은 결정 0005에 따라 두상과 분리돼 있다. 두상에 맞추는 부분은 '리그 프로필'(ARKit 이름 + 턱 뼈) 하나다.

## 선택지와 판단

| 후보 | 품질 | 상업 재배포 | 판단 |
|---|---|---|---|
| 절차형 SDF 머리(지금) | 낮음, 불쾌한 골짜기 | 문제없음 | 탈락(사장님 평가) |
| 옛 Character Creator 두상 | 게임급 | 제3자 에셋, 웹 GLB 재배포는 Reallusion Enterprise 문의 | 개발 대역으로만 둔다(0005) |
| Microsoft Rocketbox | 저폴리 게임급 | MIT | 품질 미달 |
| LAM(단일 사진 → 가우시안 머리) | 사진급 | 코드는 Apache-2.0, **가중치는 CC BY-NC 4.0**(저장소 LICENSE_WEIGHT 원문 확인) | 상업 불가로 탈락 |
| GaussianAvatars | 사진급 | CC BY-NC-SA | 탈락 |
| 말하는 얼굴 영상 모델 | 사진급 | 모델마다 다름 | 영상 금지로 탈락 |
| **MetaHuman(UE 5.7)** | 현재 실시간 디지털 휴먼 최상급 | 2025-06 라이선스 변경으로 다른 엔진·소프트웨어에서 상업 사용 가능, 연 매출 100만 달러 미만 무료(2차 자료: CG Channel 2025-06. Epic EULA 원문은 403으로 못 읽음) | **채택** |

## 결정

1. 제품 두상은 **MetaHuman Creator(UE 5.7)로 만든 한국인 성인 얼굴**이다. 실존 인물을 닮지 않게 만든다.
2. 파이프라인은 다음과 같다.
   1. UE Python으로 얼굴 리그를 ARKit 52개와 혀 자세로 하나씩 구동한다.
   2. 자세마다 메시를 굽는다.
   3. 순수 JS(gltf-transform)로 모프 타깃을 붙이고 압축해 GLB를 만든다(meshopt, KTX2).
   4. 앱은 지금 엔진을 그대로 쓰고, 리그 프로필만 새로 쓴다.
   - Blender 포터블은 Smart App Control이 서명 없는 DLL을 막아 쓰지 않는다. SAC는 끄지 않는다.
3. 웹 렌더러는 두상 텍스처가 오면 그에 맞춰 올린다. 구성은 다음과 같다.
   - 피부: 사전 적분 SSS 근사와 이중 스펙큘러
   - 눈: 각막 층
   - 입 안: 치아·혀·구강 AO
   - 조명: 스튜디오 HDRI
4. 2D 입모양 그림은 선화를 버리고 **같은 두상을 실사 렌더한 정지 화면**으로 바꾼다. 렌더는 UE 경로 추적 또는 앱 렌더러로 한다.
5. 출시 전 확인할 것:
   - Epic EULA 원문에서 웹 앱 안의 GLB 재배포 조항을 확인한다. 사람 할 일이다.
   - 두상이 실존 인물과 닮았는지 검토한다.

## 사람 할 일

- Epic 계정 로그인, UE 5.7 설치('MetaHuman Creator Core Data' 포함), 라이선스 동의. 사장님이 한다.

## 결과

- 두상 일정은 UE 설치에 달려 있다. 그동안 엔진·화면 작업은 대역 두상(옛 CC, 개발 서버 전용)으로 계속한다.
- 0011의 절차형 머리는 MetaHuman 두상이 들어오면 앱에서 뺀다.

## 보강(2026-12-09, 자동화 조사)

- 자세를 UE 안에서 하나씩 굽는 대신, **DNA를 내보내 UE 밖에서 계산**하는 쪽을 1순위로 둔다.
  - UE 5.7 Python: `MetaHumanCharacterEditorSubsystem`(얼굴 편집, `request_auto_rigging`, `request_texture_sources`, `build_meta_human`), `MetaHumanCharacterExportBlueprintLibrary.export_dcc`(DNA와 텍스처 zip)
  - 클라우드 오토리그·텍스처는 Epic 로그인이 필요하다. 사람이 한 번 로그인해 둔다.
  - OpenRigLogic(MIT, github.com/EpicGames/openriglogic): DNA 읽기와 RigLogic 평가, Python 바인딩(SWIG). raw control(`CTRL_expressions_*`)을 넣으면 관절과 블렌드셰이프 값이 나온다. 정점은 스키닝과 블렌드셰이프를 직접 적용해 얻는다.
- 가장 불확실한 단계: 5.7 DNA를 OpenRigLogic으로 평가하는 것. 대안: UE 안에서 자세를 적용한 스켈레탈 메시 정점을 Geometry Script로 뽑는다.
- 라이선스 메모: metahuman.com/license 요약은 "다른 엔진·창작 소프트웨어에서 사용 가능, 연 매출 100만 달러 초과 시 UE 시트 필요"다. 원문(EULA)은 사람이 확인한다.
