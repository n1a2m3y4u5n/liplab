# LIPLAB 발음 참고 점수 채점기 (`apps/scorer`)

말하기 S5 '문장 읽기'의 **참고 점수**를 내는 로컬 서비스다. D-GOP 정렬기·채점기(int8)를 한 번 읽고, 127.0.0.1에서만 받는다. API(`apps/api` speaking 모듈)가 녹음 검증 뒤 이 서비스를 부른다. 설계 이유는 `docs/decisions/0008-speaking-reference-score-service.md`, 모델의 검증 수치와 약점은 `docs/03-ml/dgop-model-card.md`.

## 실행 (Windows, 이 PC)

```powershell
cd apps\scorer
py -3.12 -m venv .venv
.venv\Scripts\python -m pip install -r requirements.txt     # torch CPU 2.14 + transformers 5.17 (약 1GB)
.venv\Scripts\python run.py                                  # 127.0.0.1:8100, 모델 읽기 약 2.3초
```

그다음 API를 띄운다(`apps/api`: `.venv\Scripts\python dev.py`). 개발 중에는 채점기가 처음 켜질 때 만든 `var/scorer.token`을 API가 그대로 읽으므로 따로 설정할 것이 없다.

- 상태: `curl http://127.0.0.1:8100/health` → `ready`, 모델 해시 앞자리, 읽기 시간, 메모리, 대기열 수·지연 p50/p95
- 끄기: Ctrl+C
- 모델 파일은 저장소에 넣지 않는다. 기본 위치 `D:\work\models\dgop_ours\{aligner,scorer}`(각 `model.int8.safetensors` + `config.json` + `vocab.json`). sha256 전체 값이 `src/liplab_scorer/model.py`의 `PINNED_SHA256`과 다르면 시작하지 않는다.
- Linux 서버: `pip install --index-url https://download.pytorch.org/whl/cpu torch==2.14.0` 뒤 나머지를 설치한다(CUDA 휠을 받지 않게).

## 환경 변수

| 변수 | 기본 | 뜻 |
|---|---|---|
| `LIPLAB_DGOP_DIR` | `D:\work\models\dgop_ours` | 모델 폴더(`aligner/`, `scorer/`) |
| `LIPLAB_SCORER_PORT` | 8100 | 포트(주소는 항상 127.0.0.1) |
| `LIPLAB_SCORER_TOKEN` | — | API와 나누는 비밀값. `LIPLAB_ENV=prod`면 필수 |
| `LIPLAB_SCORER_TOKEN_FILE` | `var/scorer.token` | 개발용: 없으면 만들고, API도 같은 파일을 읽는다 |
| `LIPLAB_SCORER_WORKERS` | 1 | 추론 작업자(1~2) |
| `LIPLAB_SCORER_QUEUE` | 4 | 대기 요청 수. 넘으면 즉시 503 `busy` |
| `LIPLAB_SCORER_THREADS` | CPU 수 ÷ 작업자 | torch 스레드 |
| `LIPLAB_SCORER_DEVICE` | `cpu` | `cuda`면 GPU(CUDA판 torch가 든 venv 필요, 집 서버는 `venv-scorer-gpu`). GPU가 안 보이면 경고 뒤 CPU로 돈다. desk RTX 3060에서 CPU와 점수가 같고(합성 녹음 17개, 차이 0) 처리량은 약 5배(`scripts/compare_devices.py`, `bench_matrix.py`) |
| `LIPLAB_SCORER_LEAD_TRIM` | 1 | 앞 무음을 0.5초까지 자름(0이면 뒤만, 옛 검증 경로) |
| `LIPLAB_SCORER_REQUEST_TIMEOUT_S` | 20 | 한 요청을 기다리는 최대 시간 |
| `LIPLAB_SCORER_CALIBRATION` | — | 보정표 JSON(`gate/calibrate.py`가 씀). 없으면 임시 항등표. 형식이 틀리면 시작하지 않는다. **문장 관문 통과 뒤에만** 건다 |

## HTTP

- `GET /health`
- `POST /v1/score?text=<문장>`, 헤더 `X-Scorer-Token`, 본문 16kHz 모노 16비트 WAV(1MB 이하) →
  `{"status":"scored","band":"low|mid|high","therapist":{raw,display,mdc95,calibrated,phones…},"quality":{…},"timing":{…}}`
  또는 `{"status":"abstain","abstain":"no_speech|low_snr|too_short|too_long|alignment|mismatch|unsupported_text|bad_audio"}`.
  꽉 차면 503 `busy`, 읽는 중이면 503 `loading`. 401 토큰, 411·413 크기, 415 형식.
- `heard`(참고 점수 응답마다, 모델까지 간 경우): 정렬기가 목표 없이 읽은 글 `{"text","syllables","dropped","confidence","form":"pronounced"}`. **소리 나는 대로 적은 글**(밥을 → 바블)이고 맞춤법 글이 아니다. 정확도는 `docs/03-ml/speaking-heard-2026-12-14.md`(SPKREC) — 지금은 '이렇게 들렸어요'를 대신할 만큼 맞지 않는다.
- `POST /v1/recognize`(문장 없이, 같은 본문·헤더): `{"status":"heard","heard":{…},"quality":{…},"timing":{…}}` 또는 신호 이유 보류(`no_speech|low_snr|too_short|too_long|bad_audio`). 정렬기만 돌려 점수 요청의 약 절반 시간.
- `heard`·`recognize` 글은 학습자 말에서 나온 값이라 응답에만 싣고 로그·저장소에 남기지 않는다.
- 로그에는 결과 종류·지연만 남는다. 요청 줄(문장이 든 쿼리)·소리·점수는 남기지 않는다.

## 시험과 측정

```powershell
.venv\Scripts\python -m pytest -q                      # 모델 없이 도는 시험 + 모델이 있으면 실제 모델 시험(-m models)
powershell -File scripts\make_tts.ps1 -OutDir var\recordings -ListFile var\sentences.txt   # 합성 음성(TTS) 녹음 만들기
.venv\Scripts\python scripts\bench.py --threads 24 16 8                                   # 지연·메모리·보류 프로브 → var\bench.json
.venv\Scripts\python scripts\e2e.py                    # Vite(5173)·API(8000)·채점기를 띄운 뒤: 웹 주소로 끝에서 끝 → var\e2e.json
```

`var/`(토큰, 녹음, 측정 결과)는 gitignore다. 합성 음성 결과는 사람 목소리에 대한 검증이 아니다.

## 출시 관문 하네스 (`gate/`)

07 §1 관문(문장 참고 점수·소리 칩·짝 소리 점검·바람 세기)을 사전등록대로 판정한다. 사전등록은 `docs/03-ml/dgop-gate-prereg.md`, 상수는 `gate/prereg.py`다. numpy만 쓴다.

```powershell
.venv\Scripts\python -m gate.manifest tokens "물 좀 주세요."                  # 소리 라벨을 달 자모 순서
.venv\Scripts\python -m gate.manifest check D:\gate\manifest.csv --audio-root D:\gate\audio
.venv\Scripts\python -m gate.run_gate --manifest D:\gate\manifest.csv --audio-root D:\gate\audio --scorer http://127.0.0.1:8100 --out var\gate\v1
.venv\Scripts\python -m gate.calibrate --manifest D:\gate\manifest.csv --scores var\gate\v1\scores.jsonl --out var\gate\v1\calibration.json   # 보정만 따로
.venv\Scripts\python -m gate.synth --out var\gate\synth                                  # 합성 관문 자료(드라이런용)
.venv\Scripts\python -m gate.tts_dryrun                                                  # var\recordings TTS로 드라이런 자료
.venv\Scripts\python -m gate.precision_sim                                               # 표본 계획의 정밀도 모의(약 23분)
```

| 파일 | 하는 일 |
|---|---|
| `manifest.py` | 목록 CSV 형식(머리말에 열 정의), 검사, 다른 문장 짝 만들기 |
| `scores.py` | 채점기 호출(토큰은 API와 같은 곳에서 읽고 출력하지 않음), 결과 캐시 JSONL |
| `metrics.py` | AUC, 비율·비율 차, ECE(같은 질량), ICC(2,1)/(2,k), 가중 카파, VOT 오차 중앙값 — 모두 화자 군집 부트스트랩 구간 |
| `calibrate.py` | 화자 분할(씨앗 고정, 겹치면 거절), 보정 화자로 등온 보정, 시험 화자 ECE 전·후, 채점기가 읽는 표 쓰기 |
| `run_gate.py` | 명령 하나로 판정: `verdict.json` + 한국어 `report.md` + `calibration.json` + `split.json` |

사람 녹음이 아닌 행(`source=tts|synthetic`)이 있으면 `--dry-run` 없이는 돌지 않고, 드라이런 결과에는 '드라이런 — 출시 판정 아님'이 찍힌다.

| 시험 파일 | 내용 |
|---|---|
| `test_jamo.py` | 49개 어휘, 발음 규칙 라벨(2026-12-09에 옛 구현과 2,734개 낱말·문장을 따로 대조해 모두 같음), 웹 문장 전부 채점 가능 |
| `test_ctc_align.py` | 자체 CTC Viterbi(경로·겹친 토큰·반복 구간·잘못된 입력), torchaudio 교차 확인(설치된 경우) |
| `test_scoring.py` | 구간 평균 점수, 채점기 기준, 보류(정렬·불일치·사전 판정), 표시 척도 고정점, 항등 보정표, 등온 적합(같은 점수 묶음 포함) |
| `test_signal.py` | 말 끝·시작 찾기, 뒤·앞 자르기, SNR 추정, WAV 형식, HF 정규화와 같음 |
| `test_model.py` | int8 내보내기·읽기 비트 동일, sha256 고정, 어휘 검사, 특징 추출기 공유 |
| `test_service.py` · `test_server.py` | 응답에 문장·소리 없음, 사전 보류는 모델을 돌리지 않음, 대기열 503, 토큰·형식·크기, 로그에 문장·점수 없음 |
| `test_real_models.py` | 실제 파일 해시·공유, 소리 아닌 입력은 '높음'이 되지 않음, TTS 녹음 |
| `test_gate.py` | 관문 하네스: AUC(분리·뒤집힘·동점·이론값), 군집 AUC 지름길 = 행 재추출, 화자가 적을수록 넓은 구간, ECE·ICC(Shrout & Fleiss 표)·가중 카파(교과서 값), 새는 분할 거절, 보정표 왕복과 채점기 적용, 목록 검사, 명령 하나 판정 |
