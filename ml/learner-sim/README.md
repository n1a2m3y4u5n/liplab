# learner-sim: 학습자 모델 모의 비교

`docs/03-ml/learner-model.md`의 사전등록 비교를 돌리는 모의기다. 가상 학습자에게 지금 규칙(H)과 학습자 모델(M)을 짝지어 돌리고, 익숙해짐까지 문항 수·좌절 세션·너무 쉬운 세션·거짓 익숙함·예측 보정을 잰다.

## 돌리기

Node 26, 저장소 루트에서 `npm install`을 마친 뒤:

```bash
export PATH="/c/Program Files/nodejs:$PATH"   # Windows Git Bash
cd apps/web
# v2(문서 9절): 학습자마다 문항 세계를 따로 뽑는다(기본)
TZ=UTC npx vite-node ../../ml/learner-sim/explore.ts -- --seed 3 --n 250 --ctx A --out <폴더> --only 'M v1|keep 2 cover .1'
TZ=UTC npx vite-node ../../ml/learner-sim/pool.ts -- <폴더>/raw-*.json            # 탐색 결과 합치기
TZ=UTC npx vite-node ../../ml/learner-sim/run.ts -- --seed 2 --n 2000             # v2 확인(한 번만, 이미 실행함)
# 11절 청력도 사전값 점검: 맥락 × 세계마다 하나씩(씨앗 19는 한 번만, 이미 실행함)
TZ=UTC npx vite-node ../../ml/learner-sim/hearing.ts -- --seed 19 --n 2000 --ctx A --world plus --out ../../ml/learner-sim/results/hear-A-plus-seed19.json
TZ=UTC npx vite-node ../../ml/learner-sim/hearing.ts -- --decide ../../ml/learner-sim/results   # 판정표, hear-decision.json
# v1(문서 1~4절): 씨앗마다 문항 세계 하나
TZ=UTC npx vite-node ../../ml/learner-sim/run.ts -- --design v1 --seed 0 --n 300  # seed0.json을 그대로 재현
```

- `apps/web`에서 `vite-node`로 돌린다. 앱 코드(JSON 가져오기, `import.meta.env`, `@liplab/engine`)를 Vite 설정 그대로 읽기 위해서다. 개발 모드라 개발 음원 목록(목소리 정보만)을 쓴다. 소리 파일은 읽지 않는다.
- `run.ts` 선택: `--design v1|v2`(기본 v2), `--ctx A|B|all`(A 핵심 소리 세션, B 단원 L4), `--regime R1|R2|all`, `--hear-n`(청력도 확인 인원, 기본 1000, v2만).
- `run.ts` 결과: v2는 `results/seed<N>-v2-n<N>.json`, v1은 `results/seed<N>.json` 또는 `results/seed<N>-<ctx>-n<N>.json`. 판정표는 표준 출력. 씨앗 2의 v2 결과가 있으면 `--force` 없이는 다시 돌지 않는다.
- `explore.ts` 선택: `--ctx A|B|Ah|Bh`(h는 청력도 확인), `--only '이름|이름'`(변형 고르기), `--worlds learner|seed`, `--out`. 씨앗 1·2는 거부한다.
- `hearing.ts` 선택: `--ctx A|B`, `--world plus|zero|minus`(청력도와 참 어려움의 관계: 가정대로 / 없음 / 반대), `--seed`, `--n`, `--out`. 씨앗 1·2는 거부하고, 씨앗 19의 결과 파일이 이미 있으면 다시 돌지 않는다. `--decide <폴더>`는 `hear-<맥락>-<세계>-seed<N>.json`만 읽는다.
- 지금 들어 있는 결과: `seed0.json`(v1 탐색, 300명), `seed1-all-n2000.json`·`.txt`(v1 확인, 한 번만 실행), `posthoc-ff-seed1-n2000.json`(사후 분석), `seed2-v2-n2000.json`·`.txt`(v2 확인, 한 번만 실행), `hear-*-seed19.json`·`hear-decision.json`·`hear-seed19.txt`(11절 청력도 사전값 점검, 한 번만 실행). 탐색 결과 파일은 넣지 않았다(문서 9절 표가 요약).
- 씨앗이 모든 것을 정한다. 시계와 `Math.random`은 쓰지 않는다. `deckSeed`가 지역 날짜를 쓰므로 `TZ=UTC`로 고정한다(스크립트 안에서도 설정).

## 파일

| 파일 | 하는 일 |
|---|---|
| `run.ts` | 학습자를 만들고 H·M(과 A에서는 비교용 F, v2에서는 v1 고르기)을 돌린다. 부트스트랩 구간, 판정(v1 2.4절, v2 9.3절), 청력도 확인(v2, 판정에 안 씀), 1,000세션 기록에서의 덱 시간, 결과 JSON |
| `explore.ts` | 탐색 전용. 같은 학습자에게 H와 여러 고르기 변형을 돌려 학습자별 결과를 파일로 쓴다. 씨앗마다 따로 병렬로 돌린다 |
| `pool.ts` | 탐색 파일을 맥락·체제별로 합쳐 변형마다 H와의 짝 차이 구간을 낸다(세계 묶음 부트스트랩, 학습자마다 세계면 학습자 부트스트랩과 같음) |
| `core.ts` | 맥락 A. 앱의 `todayPlan`·`session/deck` `buildDeck`·`phonemeMastery`·`easeAfterMiss`를 그대로 부르고, `useSession`처럼 틀린 문항을 3장 뒤 다른 목소리로 다시 낸다 |
| `units.ts` | 맥락 B. 앱의 `listen/deck` `buildDeck`·`requeue`, `listen/log` `score`·`trialsFor`, `state/units` 진척 계산을 그대로 부른다. 상한 진단(`oracle`: 모델 P 대신 참 P로 고르기, 앱에는 없음)도 여기 있다 |
| `common.ts` | 학습 체제(R1 바람직한 어려움, R2 노출), 세션 간격, 세션 통계 |
| `metrics.ts` | 로그 손실, Brier, ECE, 보정 기울기, 학습자 부트스트랩(2,000회, 씨앗 20261209) |
| `rand.ts` | 씨앗 난수(mulberry32), 정규·로그정규, 이름별 고정 정규값 |
| `hearing.ts` | 11절 청력도 사전값 점검. 같은 학습자에게 H(규칙), P(모델 + 청력도 사전값), Z(모델, 사전값 끔)를 돌린다. 세계마다 참값 쪽 청력도 기울기(k = +1, 0, −1)를 바꾸고, 판정(문서 11.3절)과 결정 파일을 쓴다 |
| `posthoc.ts` | 사후 분석(판정에 쓰지 않음): FF 차이를 '같은 학습자에게서 달라진 몫'과 'M만 익숙해짐까지 데려간 학습자 몫'으로 나눈다(문서 5.5절) |

## 참값 모형(요약)

학습자가 실제로 맞힐 확률은 `P = 1/보기 수 + (1 − 1/보기 수)·σ(z)`다. z는 능력, 소리별 기술(높은 소리·낮은 소리 약점 포함), 문항 난이도(세계 공통 + 학습자별), 목소리, 잡음, 재시험 도움의 합이다. 청력도 확인에서는 학습자마다 청력도를 뽑고, 청력도로 본 구별 난이도를 기울기 1(앱 사전값의 절반)로 z에 더한다. 모의가 이 연결을 가정해 넣었으므로 통합 확인일 뿐 근거가 아니다(문서 9.5절). 답할 때마다 기술이 오르고(R1: 중간 어려움에서 가장 많이, R2: 늘 같게), 세션 사이에는 처음 값 쪽으로 잊는다. 매개변수 표는 문서 3절에 있다. 모델은 이 식을 모른다.

## 한계

- 참값 모형은 가정이다. 특히 '어려움에 따라 얼마나 배우는가'(R1·R2)는 결과를 크게 바꾼다. 실제 사용자 기록으로 확인해야 한다(문서 7절).
- 답 고르기는 보기 가운데 고르게 틀린다. 실제로는 비슷한 소리로 더 자주 틀린다.
- 힌트, 다시 듣기, 쉬었다 하기, 그만두기는 없다.
