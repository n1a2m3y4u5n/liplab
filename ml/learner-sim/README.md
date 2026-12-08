# learner-sim: 학습자 모델 모의 비교

`docs/03-ml/learner-model.md`의 사전등록 비교를 돌리는 모의기다. 가상 학습자에게 지금 규칙(H)과 학습자 모델(M)을 짝지어 돌리고, 익숙해짐까지 문항 수·좌절 세션·너무 쉬운 세션·거짓 익숙함·예측 보정을 잰다.

## 돌리기

Node 26, 저장소 루트에서 `npm install`을 마친 뒤:

```bash
export PATH="/c/Program Files/nodejs:$PATH"   # Windows Git Bash
cd apps/web
TZ=UTC npx vite-node ../../ml/learner-sim/run.ts -- --seed 0 --n 300     # 탐색(약 1분)
TZ=UTC npx vite-node ../../ml/learner-sim/run.ts -- --seed 1 --n 2000    # 확인(약 6분)
```

- `apps/web`에서 `vite-node`로 돌린다. 앱 코드(JSON 가져오기, `import.meta.env`, `@liplab/engine`)를 Vite 설정 그대로 읽기 위해서다. 개발 모드라 개발 음원 목록(목소리 정보만)을 쓴다. 소리 파일은 읽지 않는다.
- 선택: `--ctx A|B|all`(A 핵심 소리 세션, B 단원 L4), `--regime R1|R2|all`.
- 결과: `results/seed<N>.json`(학습자 300명 전체 실행) 또는 `results/seed<N>-<ctx>-n<N>.json`. 판정표는 표준 출력.
- 지금 들어 있는 결과: `seed0.json`(탐색, 300명), `seed1-all-n2000.json`·`.txt`(확인, 한 번만 실행), `posthoc-ff-seed1-n2000.json`(사후 분석).
- 씨앗이 모든 것을 정한다. 시계와 `Math.random`은 쓰지 않는다. `deckSeed`가 지역 날짜를 쓰므로 `TZ=UTC`로 고정한다(스크립트 안에서도 설정).

## 파일

| 파일 | 하는 일 |
|---|---|
| `run.ts` | 학습자를 만들고 H·M(과 A에서는 비교용 F)을 돌린다. 부트스트랩 구간, 판정(사전등록 2.4절), 1,000세션 기록에서의 덱 시간, 결과 JSON |
| `core.ts` | 맥락 A. 앱의 `todayPlan`·`session/deck` `buildDeck`·`phonemeMastery`·`easeAfterMiss`를 그대로 부르고, `useSession`처럼 틀린 문항을 3장 뒤 다른 목소리로 다시 낸다 |
| `units.ts` | 맥락 B. 앱의 `listen/deck` `buildDeck`·`requeue`, `listen/log` `score`·`trialsFor`, `state/units` 진척 계산을 그대로 부른다 |
| `common.ts` | 학습 체제(R1 바람직한 어려움, R2 노출), 세션 간격, 세션 통계 |
| `metrics.ts` | 로그 손실, Brier, ECE, 보정 기울기, 학습자 부트스트랩(2,000회, 씨앗 20261209) |
| `rand.ts` | 씨앗 난수(mulberry32), 정규·로그정규, 이름별 고정 정규값 |
| `posthoc.ts` | 사후 분석(판정에 쓰지 않음): FF 차이를 '같은 학습자에게서 달라진 몫'과 'M만 익숙해짐까지 데려간 학습자 몫'으로 나눈다(문서 5.5절) |

## 참값 모형(요약)

학습자가 실제로 맞힐 확률은 `P = 1/보기 수 + (1 − 1/보기 수)·σ(z)`다. z는 능력, 소리별 기술(높은 소리·낮은 소리 약점 포함), 문항 난이도(세계 공통 + 학습자별), 목소리, 잡음, 재시험 도움의 합이다. 답할 때마다 기술이 오르고(R1: 중간 어려움에서 가장 많이, R2: 늘 같게), 세션 사이에는 처음 값 쪽으로 잊는다. 매개변수 표는 문서 3절에 있다. 모델은 이 식을 모른다.

## 한계

- 참값 모형은 가정이다. 특히 '어려움에 따라 얼마나 배우는가'(R1·R2)는 결과를 크게 바꾼다. 실제 사용자 기록으로 확인해야 한다(문서 7절).
- 답 고르기는 보기 가운데 고르게 틀린다. 실제로는 비슷한 소리로 더 자주 틀린다.
- 힌트, 다시 듣기, 쉬었다 하기, 그만두기는 없다.
