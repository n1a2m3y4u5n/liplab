# 연습 음성 자동 검수와 음절 시각 (`ml/clip-qa`)

연습 클립 하나하나를 D-GOP 인식기(채점기와 같은 int8 정렬기·채점기)로 **되읽어서**, 의도한 글과 맞는지 객관 수치로 잰다. 같은 정렬로 한글 음절마다 [시작 ms, 끝 ms]를 만든다. 개발용 옛 합성 음성(4,940클립)에 이미 적용했고, 콘텐츠 파이프라인이 새 녹음·TTS를 `contentClips.json`에 넣기 전에 **같은 도구, 같은 문턱**으로 돌린다.

방법·검증 수치·한계: `docs/03-ml/clip-qa.md`. 문턱: `clipqa/thresholds.json`(`fit`이 고르고 씀)과 `clipqa/rules.py`(규칙·고정 문턱). 검증 결과: `out/validation.json`.

## 무엇을 재나

| 묶음 | 항목 | 걸리는 사유 코드 |
|---|---|---|
| 되읽기 | 채점기의 탐욕 CTC 받아쓰기와 목표(소리 나는 대로 자모)의 자모 CER, 목표 글의 CTC 우도와 가장 그럴듯한 읽기의 차(토큰당) | `text` |
| 정렬 | 강제정렬 성공, 음절별 신뢰도(마지막 음절 포함) | `align` |
| 끝 | 말소리 뒤 무음 길이, 말소리 마지막 30·50 ms의 세기(자연스러운 끝은 줄어들고 잘린 끝은 그대로) | `end` |
| 신호 | 앞뒤 무음 길이, 활성 레벨, 잡음 바닥(말소리 앞뒤 무음의 세기), 잘림 표본 수 | `silence` `level` `noise` `clip` |

글이 숫자·로마자를 담아 소리 나는 대로 바꿀 수 없으면 `unchecked`(사람이 들어야 함)다.

## 실행 (Windows, 이 PC)

`ml/.venv`(시스템 Python의 CUDA torch를 빌려 쓰는 venv, `ml/audibility/README.md`에서 만든 것)를 쓴다. CPU만 있어도 돈다(`--device cpu`, 채점기와 같은 int8 경로).

```powershell
cd ml\clip-qa
..\.venv\Scripts\python -m pytest -q tests          # 모델 없이 도는 시험(음절 묶기, 시각 규칙, 끝 다시 나누기, 결함 주입, 신호 측정, 규칙)

# 콘텐츠 파이프라인: 새 녹음·TTS 검수
..\.venv\Scripts\python -m clipqa check --items items.jsonl --audio-root D:\content\audio --out verdict.json --index-out passed.json
#   items.jsonl 한 줄 = {"id": "<16자리 hex>", "text": "물 좀 주세요", "voice": "f1", "path": "f1/물좀주세요.wav"}
#   verdict.json: 클립마다 ok, qa(사유), 측정값, syl.  passed.json: 통과한 클립만 contentClips.json 형식(text → voice → {id, ms, syl})

# 개발 라이브러리(옛 합성 음성) 다시 돌리기 — 순서대로
..\.venv\Scripts\python -m clipqa dev               # 4,940클립 측정(RTX 5070 Ti 약 8분)
..\.venv\Scripts\python -m clipqa faults            # 결함 주입 표본 450클립 × 16결함(약 6분)
..\.venv\Scripts\python -m clipqa concat            # 두 클립 잇기로 음절 경계 정답 만들기(약 1분)
..\.venv\Scripts\python -m clipqa fit               # 절반으로 문턱 고르기, 나머지 절반으로 수치 → out\validation.json
..\.venv\Scripts\python -m clipqa report            # out\report.json + apps\web\src\data\devClipsQa.json
node ..\..\apps\web\scripts\dev-index.mjs           # devClipsQa.json을 devClips.json에 접어 넣기(syl, qa)
..\.venv\Scripts\python -m clipqa parity            # CPU int8과 GPU의 결과 차(같아야 함)
```

- 모델: `LIPLAB_DGOP_DIR`(기본 `D:\work\models\dgop_ours`), 채점기와 같은 sha256 고정값으로 확인한다. `apps/scorer/src`는 읽기만 한다.
- 개발 클립: `LIPLAB_OLD_SOUND`(기본 `D:/work/liplab-old/backend/data/sound`). 푼 소리와 클립별 측정 행은 **저장소 밖** `LIPLAB_CLIPQA_CACHE`(기본 `%TEMP%\liplab-clipqa-cache`)에만 둔다. 저장소 안을 가리키면 멈춘다.
- 씨앗: 표본·결함 20261209, 잇기 20261210. 문턱 고르기와 수치는 글의 crc32로 나눈 두 절반(고르기 0, 보고 1).

## 앱에 들어가는 길

1. `report`가 `apps/web/src/data/devClipsQa.json`(클립 id → `syl`, `qa`)을 쓴다. 소리·특징은 없다.
2. `apps/web/scripts/dev-index.mjs`가 이 파일을 읽어 `devClips.json`의 각 클립에 `syl`(2음절 이상 전부)과 `qa`(걸린 사유)를 넣는다.
3. `apps/web/src/audio/clips.ts`는 `qa`가 있는 클립을 어디서도 내주지 않는다(`voicesFor`·`hasClip`·`clipRef`·`clipUrl`·`clipUrlFor`). 연습 덱은 이 함수들로 클립을 고르므로 걸린 클립으로 카드를 만들지 않는다. 출시용 `contentClips.json`도 같은 규칙이다(파이프라인은 통과한 클립만 넣는다).

## 파일

| 파일 | 하는 일 |
|---|---|
| `clipqa/text.py` | 글 → 자모 CTC 토큰, 한글 음절별 토큰 묶음, 자모 CER(ㅐ=ㅔ, ㅒ=ㅖ, ㅙ=ㅞ=ㅚ) |
| `clipqa/engine.py` | 정렬기·채점기 읽기(채점기와 같은 방법·sha256), CUDA면 fp32로 풀어 GPU에서 |
| `clipqa/align.py` | 강제정렬, 끝 토큰 다시 나누기(옛 앱 `retime_tail`), 음절 시각 규칙, CTC 우도비 |
| `clipqa/measure.py` | 클립 하나의 신호·되읽기 측정 |
| `clipqa/rules.py` · `clipqa/thresholds.json` | 사유 코드와 규칙(순수 함수) · 맞춘 문턱과 음절 시작 앞당김(20 ms) |
| `clipqa/faults.py` | 결함 주입: 끝 자르기 6종, 잡음 4종, 잘림 2종, 작은 소리, 글 바꾸기 3종 |
| `clipqa/collect.py` · `fit.py` · `report.py` | 개발 라이브러리 측정, 문턱 고르기·검증, 보고와 앱 반영 파일 |
| `clipqa/pipeline.py` | `check`: 새 클립 검수(콘텐츠 파이프라인) |
| `out/validation.json` · `out/report.json` | 검증 수치, 라이브러리 결과(걸린 클립 목록, 목소리 대부분이 걸린 글 포함). 소리 없음 |
| `heard.json`(있을 때) | 사람이 들은 판정 `{"clips": {id: {"ok": true/false, "by", "date", "note"}}}`. `report`에서 측정보다 우선한다(거부는 `heard` 사유) |

## 지키는 것

- 소리·특징·로그확률은 저장소와 클라우드에 넣지 않는다. 저장소에는 작은 JSON 요약(수치, 걸린 클립 id와 사유, 음절 시각)만 있다.
- 이 도구는 **사람이 들을 클립을 고르는 장치**다. 합성 결함 주입은 사람 청취가 아니다(`docs/03-ml/clip-qa.md` 한계 절).
