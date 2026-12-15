# SPEAK5: 접촉 학습(contrast) 체크포인트 step2200 채택 메모

모델 가중치는 저장소에 넣지 않아요(`D:/work/liplab-models/speak3-scorer-v1/step2200`, 약 1.2GB). 배포는 MERGE가 `LIPLAB_DGOP_DIR` 쪽 점수기 폴더를 바꾸는 방식이에요.

- `src/liplab_scorer/recheck_params_speak5.json`: step2200 에 맞춘 '다시 들어 볼 소리' 판정기 매개변수(문턱 3.036).
- 기본 `recheck_params.json`(문턱 3.02)은 그대로예요. 가중치와 매개변수는 **짝**이라서 둘을 함께 바꿀 때만 `recheck_params.json` 을 이 파일로 바꿔요(가중치만 바꾸거나 매개변수만 바꾸면 안 돼요).
- 평가 기준(같은 파이프라인, Zeroth 시험 사람 낭독): 거짓 표시 3.0%(깨끗한 소리)·3.2%(전화음질) ≤ 3.9%, 잡는 비율은 지금 엔진보다 높음(새 문장 21→24%, 1차 세트 29→36%).
- 마지막 체크포인트(3402걸음)는 새 문장 잡는 비율 20%로 지금 엔진(21%)보다 낮아 기준 미달이라 채택하지 않았어요.
- 재현: `scripts/robust/cache_lp.py`·`eval_real.py`(환경변수 `LIPLAB_DGOP_DIR`, `TAG`), `export_recheck.py`, `cmp_tau.py`.
