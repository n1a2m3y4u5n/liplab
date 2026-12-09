# dgop-robust: 발음 참고 점수의 소리 환경 강건성

`docs/03-ml/dgop-robustness.md`의 측정과 사전등록 비교를 돌리는 코드다. 맞게 읽은 문장이 방 울림·휴대폰 마이크·소음·말 빠르기·목소리 높이 때문에 '낮음'이나 내용 보류로 바뀌는 비율을 재고, 소리 환경만 덧입힌 이어 학습 후보와 짝지어 비교한다.

## 돌리기

받은 말뭉치는 믿지 않는 입력이므로 언제나 `python -I`로 돈다. `run.py`가 이 폴더와 `apps/scorer/src`를 직접 경로에 넣는다.

```bash
export LIPLAB_ROBUST_DATA=<저장소 밖, 내려받은 말뭉치만 둔 폴더>   # zeroth/, fleurs/
export LIPLAB_ROBUST_CACHE=<저장소 밖 캐시 폴더>                 # 문항·결과 행·학습 자료 캐시(약 7 GB)
P=ml/.venv/Scripts/python.exe
cd ml/dgop-robust
$P -I run.py items tts zeroth-test zeroth-dev fleurs-test     # 앱 길이 문항 자르기(캐시)
$P -I run.py parity --n 10                                    # 서비스 score_wav와 같은지(60개)
$P -I run.py eval zeroth-test --diagnose                      # 지금 모델, 15가지 변형 + 깨끗함
$P -I run.py report zeroth-test--base tts--base --out base-report.json
$P -I run.py train --which scorer --out <체크포인트 폴더>/scorer  # 이어 학습(약 2시간, RTX 5070 Ti)
$P -I run.py export <체크포인트>/scorer/final --out <후보>/scorer
$P -I run.py eval zeroth-dev --model <후보>                    # 개발 점검(개발 화자 6명)
$P -I run.py compare zeroth-dev--base zeroth-dev--<후보 이름> --out dev-compare.json
```

확인 비교는 한 번만 돈다. 셋 다 이미 돌렸다.
- 첫 후보: `eval zeroth-test --model <후보>` → `compare … --out confirm-zeroth-test.json`(문서 8절, 통과)
- 후보 2: `eval fleurs-dev` → `confirm2-fleurs-dev.json`(문서 9절, 미달)
- 후보 2 재판정: `eval fleurs-train --shard 0/2`(lab-main)·`--shard 1/2`(lab-sub), 두 모델 모두 → 몫을 합쳐 `compare … --out confirm3-fleurs-train.json`(문서 11·12절)

세 번째 확인 앞에 한 일(문서 11절):
- `power <지난 기준 행> <지난 후보 행> --grid 85,275,… --out power-….json`: 지난 판정 자료의 점추정·묶음 부트스트랩 표준오차로 깨끗함 관문의 필요 묶음 수(정규 근사)와 재표집 검정력.
- `speakers <FLEURS train parquet> --out speaker-overlap-fleurs-train.json`: 목소리 벡터(지금 정렬기 3층)로 FLEURS train이 validation·test·Zeroth 화자와 겹치는지. 점수는 보지 않는다.
- `items fleurs-train`: `LIPLAB_ROBUST_DATA`를 FLEURS train만 둔 새 폴더로 바꿔 자른다(웅성거림 화자 묶음은 캐시를 쓴다).
- `eval --shard k/n`: 문장 묶음을 정렬한 순서로 n개 몫으로 나눠 그중 k번째만 잰다. 한 몫은 한 PC가 두 모델 모두 잰다.

- `train --qat`: 선형층이 학습 중에도 int8로 반올림된 가중치로 계산한다(가짜 양자화). 기울기는 반올림을 건너뛴다. 일반 학습은 lr 1e-5의 변화가 int8 반올림에서 대부분 사라진다(문서 8.3절).
- `train`은 500걸음마다 `resume.pt`를 저장한다. 같은 `--out`으로 다시 부르면 이어서 돈다. 자료 작업자(`robust/augment.py`)는 torch를 읽지 않는다. 메모리 때문이다.
- 진단용으로 `--model` 폴더에 `model.safetensors`(fp32 학습 체크포인트)를 두면 그대로 읽는다. 앱은 int8만 읽는다.

### 다른 PC에서 돌리기 (lab-main·lab-sub, 2026-12-09)

- 각 PC의 새 폴더 `D:\work\liplab-ml-remote`만 쓴다. 그 안에 코드(`code\ml\dgop-robust`, `code\apps\scorer\src`), 가상환경(`.venv`, torch 2.11 cu128), 모델, 문항 캐시가 들어간다. 그 PC의 다른 폴더와 프로세스는 건드리지 않는다.
- 비밀값과 AI Hub 자료는 옮기지 않았다. 옮긴 것은 공개 자료(Zeroth·FLEURS, CC BY)로 만든 문항 캐시와 모델 파일뿐이다.
- 실행기는 `rr.cmd <로그 이름> <run.py 인자…>`다. 결과 행은 main-desk 캐시에 `<세트>--<모델>@<PC>.jsonl`로 가져와 `compare`한다.
- 두 PC의 결과 차이: 같은 TTS 문항에서 맞는 문장 표시 점수는 모두 같았다. 소리별 값만 넷째 자리 반올림에서 갈렸다. 판정에 쓰는 짝(지금 모델 대 후보)은 같은 PC에서 잰다.

### out/ 파일

| 파일 | 내용 |
|---|---|
| `base-report.json` | 지금 모델, Zeroth test·TTS(진단 포함) |
| `base-report-fleurstest-zerothdev.json` | 지금 모델, FLEURS test(lab-sub)·개발 화자(lab-main) |
| `confirm-zeroth-test.json` | **첫 후보 확인 판정(통과)** |
| `cand1-fleurs-test.json`, `cand1-tts.json`, `dev-check-plain-int8.json` | 첫 후보, 보고만 |
| `combo-s-*.json`, `combo-a-zeroth-dev.json` | 새 채점기만 / 새 정렬기만, 보고만 |
| `diag-fp32-pair-dev.json`, `diag-fp32-scorer-dev.json` | int8로 바꾸기 전 fp32, 보고만 |
| `dev-check-cand2.json`, **`confirm2-fleurs-dev.json`** | 후보 2 개발 점검, **확인 판정(미달)** |
| `cand2-fleurs-test.json`, `cand2-zeroth-test.json`, `cand2-tts.json` | 후보 2 대 지금 모델, 보고만(문서 9.1절) |
| `cand2-vs-cand1-zeroth-test.json` | 후보 2 대 첫 후보, 보고만 |
| `power-fleurs-dev.json`, `power-fleurs-dev-fine.json` | 세 번째 확인의 표본 크기 계산(문서 11.3절) |
| `speaker-overlap-fleurs-train.json` | FLEURS train 화자 겹침 점검(문서 11.2절) |
| `prereg3-manifest.json` | 세 번째 사전등록 블록·코드·자료·모델 sha256 |
| **`confirm3-fleurs-train.json`** | **후보 2 재판정(FLEURS train, 문서 12절)** |

- 모델은 `LIPLAB_DGOP_DIR`(기본 `D:\work\models\dgop_ours`)에서 읽는다. 지금 모델은 sha256을 고정해 읽는다.
- `paths.cache()`·`paths.data()`는 저장소 안 경로를 거부한다. 소리, 문항, 문항별 결과는 저장소에 들어오지 않는다. `out/`에는 숫자 집계만 쓴다(소리·문장·문항 ID 없음).
- 시험: 저장소 루트에서 `ml/.venv/Scripts/python.exe -I -m pytest ml/dgop-robust/tests`(모델·말뭉치 없이 돈다).

## 파일

| 파일 | 하는 일 |
|---|---|
| `run.py`, `robust/cli.py` | 실행기와 명령(items, eval, parity, report, compare, train, export) |
| `robust/paths.py` | 자료·캐시·모델·결과 위치. 캐시와 자료가 저장소 밖인지 확인 |
| `robust/data.py` | Zeroth-Korean(parquet)과 FLEURS ko_kr 읽기. Zeroth train은 한 번 풀어 16비트 캐시로 둔다 |
| `robust/segments.py` | 문장을 앱 길이 문항(낱말 2~3개)으로 자르기, 앱 TTS 문항, 다른 문장·소리 하나 바꿈 탐침, 개발 화자 6명 |
| `robust/perturb.py` | 앱 녹음처럼 만들기(−23 dBFS, 앞뒤 여백, 잡음 바닥, 16비트)와 15가지 변형 |
| `robust/engine.py` | 정렬기·채점기를 GPU에서(int8 → fp32, TF32 끔), 서비스 `score_wav`와 같은 단계의 `score_take` |
| `robust/evaluate.py` | 문항 × 조건마다 맞는 문장·탐침을 채점해 결과 행(JSONL, 캐시)으로 |
| `robust/stats.py` | 집계, 화자 군집 부트스트랩, 사전등록 관문(G1~G6) |
| `robust/train.py` | 이어 학습(일반·`--qat`), 이어 하기, int8 내보내기(`liplab_scorer.model.export_int8`) |
| `robust/augment.py` | 학습 증강(방·기기·소음·속도), torch 없이 작업자에서 돈다 |
| `robust/power.py` | 지난 짝 비교에서 비열등 관문의 표본 크기(정규 근사, 재표집 검정력) |
| `robust/speakers.py` | 화자 ID 없는 FLEURS의 화자 겹침을 목소리 벡터로 점검 |
| `tests/test_robust.py` | 변형 길이·SNR·결정성, AUC·지표 정의, 가짜 양자화 = int8 내보내기 |
| `out/` | 집계 결과(JSON) |

## 자료와 권리

- Zeroth-Korean(CC BY 4.0), FLEURS ko_kr test·validation·train(CC BY 4.0, train은 세 번째 확인에만), 앱 문장 TTS(`apps/scorer/var/recordings`). 
- AI Hub 자료(538·608), E2 360클립, KMSAV, OLKAVS는 쓰지 않는다.
- 후보 모델 파일은 저장소에 넣지 않는다(지금 모델과 같이 `D:\work\models` 아래에 둔다).
