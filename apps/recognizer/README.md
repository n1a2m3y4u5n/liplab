# LIPLAB 음성 인식기 (`apps/recognizer`)

말한 것을 글로 받아 적고(**'이렇게 들렸어요'**), 기대 문장이 있으면 **맞게 들림 / 다르게 들림 / 확실치 않음**을 판정하는 로컬 서비스.
소리는 이 PC(desk) 밖으로 나가지 않는다. faster-whisper(CTranslate2, int8_float16)를 desk GPU(RTX 3060)에 상주시킨다.
라이선스: faster-whisper MIT · CTranslate2 MIT · Whisper 가중치 MIT(상업 사용 가능).

측정 결과와 근거: `docs/03-ml/speaking-recognizer-2026-12-14.md`. 운영 반영 순서: `docs/ops/recognizer-desk.md`.

## 판정 방식 (두 번 읽기)
1. **free**: 문맥 없이 받아쓰기 → 화면에 보이는 글(정직한 읽기). 환각 방지 검사(빈 글, 반복, 말 없음 확률)에 걸리면 `abstain: "unclear"`.
2. **primed**: 후보 문장들을 `initial_prompt`로 주고 다시 받아쓰기. 오디오가 받쳐 줄 때만 후보를 그대로 따라 쓴다.
3. 가장 가까운 후보(primed 거리 최소)에 대해: `match` = primed 거리 ≤ 0.20 이고 free 거리 ≤ 0.60 · `differ` = primed 거리 > 0.50 · 그 사이 `unsure`.
   10음절 이하 후보는 primed 읽기가 후보와 똑같아야 `match`, 한 음절 차이 후보(머리/다리)가 같이 있으면 `match` 없이 `unsure`.
   거리 = 한글 음절만 남긴 편집거리 ÷ 긴 쪽 길이. 문턱은 `match.py`의 `Rule`(버전 `turbo-2026-12-14c`), 근거는 측정 문서.
4. `unsure`는 틀렸다는 뜻이 아니다. 화면은 "한 번 더 말해 볼까요?"로 다룬다.

## HTTP (127.0.0.1:8300)
- `GET /health` → `{"status","ready","engine","vramMb","pool":{inFlight,capacity,counts,latencyMs}}`
- `POST /v1/recognize?expected=<문장>&expected=<문장>…` (최대 5개, 각 80자), 헤더 `X-Recognizer-Token`, 본문 16 kHz 모노 16비트 WAV(1 MB 이하)
  → `{"status":"heard","engine":"whisper","heard":{text,syllables,confidence,form:"spelled"},"expected":{verdict,best,distance,primedDistance,candidates[],rule}|null,"quality":{…},"timing":{inferMs,totalMs,passes,queuedMs}}`
  또는 `{"status":"abstain","abstain":"no_speech|too_short|bad_audio|unclear"}`. 꽉 차면 503 `busy`, 읽는 중이면 503 `loading`. 401·411·413·415.
- 로그에는 결과 종류·지연만 남는다. 요청 줄(기대 문장이 든 쿼리)·소리·받아쓴 글은 남기지 않는다.

## 환경 변수
| 변수 | 기본 | 뜻 |
|---|---|---|
| `LIPLAB_RECOGNIZER_PORT` | 8300 | 포트 |
| `LIPLAB_RECOGNIZER_TOKEN` / `_TOKEN_FILE` | — / `var/recognizer.token` | API 와 나누는 비밀값(개발은 없으면 만든다, `LIPLAB_ENV=prod`면 필수) |
| `LIPLAB_RECOGNIZER_MODEL` | `large-v3-turbo` | faster-whisper 모델 이름 |
| `LIPLAB_RECOGNIZER_COMPUTE` | `int8_float16` | CTranslate2 계산 형식 |
| `LIPLAB_RECOGNIZER_MODELS_DIR` | HF 기본 | 모델 내려받는 폴더(저장소 밖) |
| `LIPLAB_RECOGNIZER_WORKERS` / `_QUEUE` | 1 / 4 | GPU 작업자(1~2)·대기 수, 넘으면 즉시 503 `busy` |
| `LIPLAB_RECOGNIZER_BIND` | 127.0.0.1 | 바꾸면 토큰 필수 |

API 쪽: `LIPLAB_RECOGNIZER_URL=http://127.0.0.1:8300`(없으면 인식기 없음 → `/speaking/heard`는 채점기의 CTC 읽기를 `engine:"ctc"`로 돌려주고 화면에 보이지 말 것), `LIPLAB_RECOGNIZER_TOKEN`.

## 실행 (Windows + NVIDIA)
```powershell
py -3.12 -m venv .venv
.venv\Scripts\python -m pip install -r requirements.txt   # CUDA 12 용 cuBLAS·cuDNN 은 pip 로 받는다(엔진이 DLL 폴더를 등록)
.venv\Scripts\python run.py                                # 첫 실행은 모델 내려받기(약 1.6 GB), 이후 읽기 수 초
```

## 시험과 측정
```powershell
$env:PYTHONPATH="src"; python -m pytest -q          # 모델·GPU 없이 도는 시험(가짜 엔진)
python scripts\service_eval.py --src <src> --data <자료> --out out.json [--load http://127.0.0.1:8200]   # 서비스 코드로 짧은 대답·지연(GPU)
```
정확도 평가 스크립트(모델 후보·판정 문턱 탐색)는 `apps/scorer/scripts/asr_gpu_eval.py`·`asr_gpu_analyze.py`.
