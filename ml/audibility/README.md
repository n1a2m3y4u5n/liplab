# 청력도 → 잘 안 들릴 소리 모델 (`ml/audibility`)

학습자가 넣은 청력도로 한국어 소리(첫소리·모음·받침)와 듣기 사다리의 대비 묶음(사/자/차 등)이 얼마나 안 들릴지 **예상**한다. 앱은 이 예상으로 오늘 단계 **안에서만** 묶음 순서를 바꾸고 한 묶음을 조금 더 자주 넣으며, 짧은 설명을 붙인다. 진단이 아니고 청력검사도 아니다. 모델 카드: `docs/03-ml/audibility-model-card.md`.

## 두 모델

| | 심리음향 기준선 (출시) | 기계 청자 (검증·보정용) |
|---|---|---|
| 입력 | 청력도(좋은 귀, 250–8000 Hz) | 같음 |
| 방법 | ANSI S3.5-1997 SII 1/3옥타브 표(대역 중요도·내부 잡음·표준 말소리 스펙트럼 4단계) × 소리별 단서 대역(`cues.py`) | 합성 클립에 청력 손실을 흉내 낸 뒤(`hlsim.py`) D-GOP CTC 자모 인식기로 닫힌 선택을 풀게 함(`listener.py`) |
| 근거 자료 | 공개 수치만 | 옛 앱 Supertonic 합성 클립(**개발 전용, 이용 허락 미확인**) |
| 앱 | `apps/web/src/data/audibility.json` + `apps/web/src/hearing/audibility.ts` | 반영 안 함. `out/`에 집계 수치만 |

## 실행 (Windows, 이 PC)

```powershell
# 한 번: 시스템 Python의 CUDA torch를 빌려 쓰는 venv (시스템 Python에는 아무것도 설치하지 않는다)
py -3.12 -m venv --system-site-packages ml\.venv
ml\.venv\Scripts\python -m pip install transformers==5.17.0 safetensors==0.8.0 soundfile pytest==9.2.0

cd ml\audibility
..\.venv\Scripts\python -m pytest -q tests        # 표 검산, 단조성, 문헌 모양, 흉내 장치(합성 신호)
..\.venv\Scripts\python export_web.py              # 앱 계수 JSON(<10KB) + 웹 일치 시험용 기준값
..\.venv\Scripts\python run_listener.py --check    # 3클립으로 시간 추정
..\.venv\Scripts\python run_listener.py            # 2,363클립 × 364조건, RTX 5070 Ti에서 약 11분
..\.venv\Scripts\python fit.py                     # 검증 수치 → out\validation.json, out\validation.md
```

- 모델 파일: `LIPLAB_DGOP_DIR`(기본 `D:\work\models\dgop_ours`), 채점기와 같은 sha256 고정값으로 확인한다. `apps/scorer`는 읽기만 한다.
- 클립: `LIPLAB_OLD_SOUND`(기본 `D:/work/liplab-old/backend/data/sound`). 16 kHz로 푼 소리는 **저장소 밖** `LIPLAB_ML_CACHE`(기본 `%TEMP%\liplab-audibility-cache`)에만 둔다. 저장소 안을 가리키면 시작하지 않는다.
- `out/listener_units.npz`(1.3MB, 조건 × 소리 집계)는 크기 때문에 git에서 뺐다(`ml/audibility/.gitignore`). `run_listener.py`가 다시 만든다. 카드의 수치는 모두 `out/validation.json`에 있다.
- 씨앗 고정: 무작위 청력도 20261209(학습)·20261210(시험), 잡음은 클립 번호, torch/numpy 0, 부트스트랩 20261209.

## 파일

| 파일 | 하는 일 |
|---|---|
| `sii.py` | ANSI S3.5 표, 좋은 귀·보간(로그 주파수 선형, 끝은 평평), 대역 가청도, SII |
| `cues.py` | 소리별 단서 성분(중심 주파수·폭·몫·세기)과 대역 프로필 |
| `baseline.py` | 소리·대비 난이도(앱의 TypeScript와 같은 식) |
| `archetypes.py` | 원형 청력도 21개(평탄·경사·급경사·소음성 패임·쿠키 바이트·역경사·심도), 무작위 청력도 생성기 |
| `hlsim.py` | 청력 손실 흉내: 보정 → 스펙트럼 번짐(Baer & Moore) → 누가 현상 확장(Moore & Glasberg) → 문턱 잡음 |
| `listener.py` | D-GOP 인식기 읽기(채점기와 같은 방법), CTC 순방향으로 보기별 우도 |
| `stimuli.py` | 1–3음절 글의 클립 고르기, 문항 만들기(소리 식별·사다리 묶음·같은 음절 틀의 묶음) |
| `run_listener.py` | 본 실험, 집계만 `out/`에 |
| `fit.py` | 기준선 대 기계 일치, 문헌 점검, 처음 보는 청력도 오차, 작은 로지스틱(단조) |
| `export_web.py` | 앱 계수와 웹 일치 시험 기준값 쓰기 |
| `ladder.py` | 앱 `session/plan.ts`의 LADDER를 그대로 읽음 |

## 지키는 것

- 소리 파일·클립 id·클립별 수치는 저장소에 넣지 않는다. `out/`에는 조건 × 소리(또는 묶음) 집계만 있다.
- E2 360 클립, KMSAV, OLKAVS는 쓰지 않는다. 네트워크에서 자료를 받지 않는다.
- 출시 기본값은 공개 수치만 쓴 기준선이다. 기계 청자 결과(`out/fit_coefficients.json`)는 클립 이용 허락이 확인되기 전까지 검증·보정 근거로만 쓴다.
