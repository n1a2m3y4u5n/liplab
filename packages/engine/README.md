# @liplab/engine

LIPLAB 적응형 학습 엔진의 순수 TypeScript 구현. 서버(`apps/api/.../adaptive/engine/*.py`)와 같은 계산을 앱이 오프라인(브라우저·Capacitor WebView)에서 그대로 돌리기 위한 패키지다.

- 의존성 0. DOM·Node API·시계·`Math.random` 없음 (`test/purity.test.ts`가 `src/`를 검사한다).
- 시간은 에폭 밀리초(UTC)로 인자로 받고, 무작위는 `rng: () => number`(0 이상 1 미만)를 주입한다.
- 소스 전용 워크스페이스 패키지: `exports`가 `./src/index.ts`를 가리키고 Vite·Vitest가 TS를 바로 읽는다.
- 설계 근거: `docs/01-strategy/05-architecture.md` 5절.

```ts
import { estimateBand, eloUpdate, nextState, reviewCard } from '@liplab/engine';
```

## 모듈과 공개 API

| 모듈 | Python | 하는 일 |
|---|---|---|
| `bands` | `bands.py` | 접근 밴드 0-4 추정과 밴드별 시작점 |
| `elo` | `elo.py` | 추측 보정 Elo(능력 theta, 난이도 b) |
| `selection` | `select.py` | 다음 문항 점수·상위 3 순위·무작위 선택 |
| `staircase` | `staircase.py` | n-down-1-up, 가중 SNR 계단, 구 앱 TEST_STAIR, 속도 |
| `ladder` | `ladder.py` | 힌트 사다리 상태 기계, 힌트 모드·정책 |
| `mastery` | `mastery.py` | 편향 보정 EWMA와 숙달 판정 |
| `fatigue` | `fatigue.py` | 피로 신호와 다음 세션 조정 |
| `review` | `review.py` + py-fsrs | 복습 등급과 FSRS-6 스케줄러 |

```ts
// bands
estimateBand(p: BandProfile): Band                 // profile.ts estimateBand와 동일
bandStart(band: number | null | undefined): BandStart

// elo
predict(theta, b, c): number                       // c + (1-c) * sigmoid(theta - b)
kFactor(n, THETA_K | B_K): number
guessRate(task: string, nOptions: number): number
stepWeight(step: string): number                   // SOUND 1, RETEST 0.5, 그 외 0
eloUpdate(theta, n, b, m, r, w, c, updateB = true): { p, theta, n, b, m }
theta0(bandTheta, sameTaskThetas: number[]): number
b0(difficulty: 1..5): number

// selection
pickScore(p, targetP, weak, reviewDue, recentlySeen): number
ranked(scored: [id, score][]): string[]            // 점수 내림차순, 동점은 id 오름차순, 상위 3
pick(scored, rng: () => number): string | undefined

// staircase
updown(s: UpDownState, correct, lo, hi, nDown = 3): UpDownState      // initialUpDown(level)
weightedSnr(s: SnrState, proportion): SnrState                       // initialSnr(level)
snrThreshold(s: SnrState): number | null
snrSessionStart(threshold: number | null, fallback, offsetDb = 0): number
testNextSnr(trials: [snr, correct | null][], nPractice = 0): number
testSrt(trials, nPractice = 0): number | null
speed(s: SpeedState, correct): SpeedState                            // initialSpeed(), speedRate(s)

// ladder
nextState(s: ItemState, e: LadderEvent, pol: HintPolicy, sameViseme = false): ItemState   // initialItemState()
hintMode(ewmaEstimate: number | null, mastered): 'auto' | 'button' | 'reveal_only'
policyFor(band, lipsSetting, ewmaEstimate, mastered): { policy, mode, autoOpenText, lips }

// mastery
ewmaUpdate(raw, n, success, alpha = 0.08): { raw, n }
ewmaEstimate(raw, n, alpha = 0.08): number | null
oldAppUpdate(prevEstimate: number | null, prevAttempts, success): number
isMastered(raw, n, talkers: string[], retests: (number | boolean)[], hinted): boolean

// fatigue
fatigue(attempts: FatigueAttempt[], elapsedS, plannedS): Fatigue
nextSessionAdjust(history: { effort, accuracy }[]): { targetP, lengthFactor, snrOffsetDb }

// review
grade(correct, replays, rtMs: number | null, medianRtMs: number | null): 1 | 2 | 3
newCard(now: number): Card
reviewCard(card: Card, rating: 1 | 2 | 3 | 4, now: number, cfg = DEFAULT_SCHEDULER): Card   // 입력은 바꾸지 않음
retrievability(card, now, cfg?): number
nextInterval(stability, cfg?): number              // 일 단위, 파이썬 round(짝수 반올림), 최대 60일
```

`review`의 FSRS는 py-fsrs 6.x `Scheduler.review_card`를 직접 옮긴 것이다(기본 파라미터 21개, 목표 기억률 0.9, 최대 간격 60일, 퍼징 끔, 학습 1분/10분, 재학습 10분). 시간 경과는 py-fsrs처럼 "경과 일수"를 내림 정수로 센다.

## 벡터로 TS와 Python을 맞추는 방법

`packages/content/engine-vectors/*.json`이 두 구현의 공통 계약이다. 파일 하나가 엔진 하나이며 입력, 기대 출력, `tolerance`(1e-9)가 들어 있다.

1. Python이 기준이다. `apps/api/scripts/gen_engine_vectors.py`가 파이썬 엔진을 실행해 벡터를 만든다.
2. TS 테스트(`test/<엔진>.test.ts`)가 같은 JSON을 읽어 모든 케이스를 돌리고 `tolerance` 안에서 비교한다. 정수·불리언·문자열·시각은 정확히 같아야 한다.
3. 로직을 바꾸면 Python을 고치고, 벡터를 다시 만들고, TS가 같은 벡터를 통과하도록 맞춘다. 벡터 파일은 TS에서 직접 고치지 않는다.
4. `bands`는 `apps/web/src/state/profile.ts`의 `estimateBand`와도 같아야 한다. `test/bands.test.ts`가 웹 구현을 직접 불러 모든 벡터에서 둘의 결과를 비교한다.

파이썬과 숫자가 갈리기 쉬운 곳은 `src/pyround.ts`에 모았다. 파이썬 `round()`는 정확한 동점에서 짝수로 반올림한다(`round(2.5) == 2`). 계단 수준, SRT, FSRS 간격이 이를 쓴다.

## 실행

```
npm run check -w packages/engine     # tsc -p . 와 vitest run
```

루트 `npm run check`에 `test:engine`으로 포함되어 있다.
