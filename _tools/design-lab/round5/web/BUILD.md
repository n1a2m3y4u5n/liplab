# 립랩 5바퀴 웹 시안 작업 안내서 (`BUILD.md`)

이 문서는 2단계 작업자가 `round5/web/screens/*.js` 30개 화면을 채울 때 따르는 기준서다.
`t1-today.js`(오늘)와 `p1-listen.js`(듣기 문제)가 완성 본보기이므로 먼저 열어 보고 같은 방식으로 만든다.

---

## 1. 파일 구조

```text
round5/web/
  index.html         한 페이지 앱 진입점 (외부 CDN 없음, 상대 경로만 사용)
  tokens.css         BC1·BC2·BC3 + 도카 보라 원본(D1) CSS 변수
  base.css           초기화, 휴대폰(390)·PC(1024+) 틀, 집중/온보딩 상단 바
  components.css     공용 부품 스타일
  screens.css        개별 화면 배치 스타일 (2단계에서 필요한 배치만 추가)
  icons.js           Phosphor Regular/Fill 인라인 경로 표 (assets/icons/*.svg 원본 보관)
  mascot.js          2D 도카 SVG 부품 (테마 색 자동 추적, D1 보라 원본 지원)
  motion.js          물·기포 모티프 상호작용 (파문·스프링·기포·진동·숫자 세기·흔들기)
  data.js            실제 앱 데이터 발췌 (커리큘럼·자모·문장·대화 카드·상황 대본·고지)
  components.js      공용 부품 13종 + 보조 3종 + enhance()
  loading.js         첫 로딩 화면 (round4/loading2 L1 물 채우기 + 도카)
  theme.js           테마 3종/도카 색 전환(localStorage 기억) + '시안 바꾸기' 단추
  routes.js          32화면 라우트 표 (ia.md 4절과 1:1)
  app.js             해시 라우터와 껍데기(탭 바·사이드바·진행 막대)
  screens/           화면별 모듈 32개 (t1-today.js, p1-listen.js 완성 / 나머지 30개 자리)
  assets/fonts/      PretendardVariable.woff2, WantedSansVariable.woff2
  assets/icons/      Phosphor SVG 132개 (Regular/Fill 쌍)
```

### 확인용 URL 매개변수
- `?theme=bc1|bc2|bc3` : 테마 강제 지정
- `?mascot=theme|d1` : 도카 색 지정 (`theme` = 테마 추적, `d1` = 보라 원본)
- `?clean=1` : '시안 바꾸기' 단추 숨김 + 로딩 건너뜀 (스크린샷 촬영용)
- `?loading=1` : 첫 로딩 화면 강제 재생 / `?nol=1` : 로딩 건너뜀

---

## 2. 라우트 표 (32화면 · `ia.md` 4절 1:1)

| ID | 해시 경로 | 화면 이름 | 파일 (`screens/`) | 틀 (`layout`) | 활성 탭 (`tab`) | 상태 |
|---|---|---|---|---|---|---|
| `O1` | `#/onboarding/welcome` | 환영 | `o1-welcome.js` | `onboard` | — | 2단계 |
| `O2` | `#/onboarding/level` | 정도 분류 질문 | `o2-level.js` | `onboard` | — | 2단계 |
| `O3` | `#/onboarding/audiogram` | 오디오그램 입력 | `o3-audiogram.js` | `onboard` | — | 2단계 |
| `O4` | `#/onboarding/sound-check` | 비진단 소리 체크 | `o4-sound-check.js` | `onboard` | — | 2단계 |
| `O5` | `#/onboarding/result` | 내 시작점 결과 | `o5-result.js` | `onboard` | — | 2단계 |
| `T1` | `#/today` | 오늘 | `t1-today.js` | `tab` | `today` | **완성 본보기** |
| `T2` | `#/practice` | 연습 | `t2-practice.js` | `tab` | `practice` | 2단계 |
| `T3` | `#/cards` | 카드 | `t3-cards.js` | `tab` | `cards` | 2단계 |
| `T4` | `#/records` | 기록 | `t4-records.js` | `tab` | `records` | 2단계 |
| `H1` | `#/settings` | 설정 | `h1-settings.js` | `tab` | `settings` | 2단계 |
| `P1` | `#/practice/listen` | 듣기 문제 | `p1-listen.js` | `focus` | — | **완성 본보기** |
| `P2` | `#/practice/listen/units` | 듣기 단원 상세 | `p2-listen-units.js` | `sub` | `practice` | 2단계 |
| `P3` | `#/practice/lipread` | 독화 문제 | `p3-lipread.js` | `focus` | — | 2단계 |
| `P4` | `#/practice/lipread/compare` | 독화 비교·아무 말 입모양 | `p4-lipread-compare.js` | `sub` | `practice` | 2단계 |
| `P5` | `#/practice/speak` | 말하기 연습 | `p5-speak.js` | `focus` | — | 2단계 |
| `P6` | `#/practice/situation` | 상황 대화 연습 | `p6-situation.js` | `sub` | `practice` | 2단계 |
| `P7` | `#/practice/review` | 복습 세션 | `p7-review.js` | `focus` | — | 2단계 |
| `P8` | `#/practice/complete` | 연습 완료 | `p8-complete.js` | `full` | — | 2단계 |
| `P9-1` | `#/practice/my-situation` | 내 상황 만들기 | `p9-setup.js` | `sub` | `practice` | 완료 |
| `P9-2` | `#/practice/my-situation/loading` | 대화 만드는 중 | `p9-loading.js` | `full` | — | 완료 |
| `P9-3` | `#/practice/my-situation/preview` | 대화 미리 보기 | `p9-preview.js` | `sub` | `practice` | 완료 |
| `P9-4` | `#/practice/my-situation/play` | 내 상황 대화 연습 | `p9-play.js` | `focus` | — | 완료 |
| `P9-5` | `#/practice/my-situation/done` | 내 상황 연습 마침 | `p9-done.js` | `full` | — | 완료 |
| `C1` | `#/cards/show` | 큰 글씨 보여 주기 | `c1-card-show.js` | `full` | — | 2단계 |
| `C2` | `#/cards/edit` | 카드 만들기·편집 | `c2-card-edit.js` | `sub` | `cards` | 2단계 |
| `C3` | `#/cards/across` | 마주 보고 글로 | `c3-across.js` | `full` | — | 2단계 |
| `C4` | `#/cards/together` | 함께 카드 | `c4-together.js` | `sub` | `cards` | 2단계 |
| `R1` | `#/records/sound-map` | 20자모 소리 지도 상세 | `r1-sound-map.js` | `sub` | `records` | 2단계 |
| `R2` | `#/records/trends` | 주간·전이 추이 | `r2-trends.js` | `sub` | `records` | 2단계 |
| `R3` | `#/records/ear-note` | 내 귀 노트 | `r3-ear-note.js` | `sub` | `records` | 2단계 |
| `R4` | `#/records/report` | 병원 제출 보고서 | `r4-report.js` | `sub` | `records` | 2단계 |
| `S1` | `#/settings/profile` | 정도 프로필·체크 다시 | `s1-profile.js` | `sub` | `settings` | 2단계 |
| `S2` | `#/settings/accessibility` | 보기·접근성 설정 | `s2-accessibility.js` | `sub` | `settings` | 2단계 |
| `S4` | `#/settings/homework` | 선생님·보호자 숙제 | `s4-homework.js` | `sub` | `settings` | 2단계 |
| `S5` | `#/settings/plans` | 요금제 | `s5-plans.js` | `sub` | `settings` | 2단계 |
| `S6` | `#/settings/account` | 계정·내 데이터 | `s6-account.js` | `sub` | `settings` | 2단계 |

---

## 3. 공용 부품 사용법 (`components.js`, `motion.js`)

모든 부품은 HTML 문자열을 반환한다. `render(ctx)`에서 문자열을 조합해 반환하면 라우터가 자동으로 `enhance(view)`를 실행해 파형 끌기·숫자 세기·고르기 조각·머리글 축소·파문/스프링을 붙인다.

| 부품 | 함수 (`components.js`) | 주요 인자 |
|---|---|---|
| **단추 4상태** | `button(o)` · `iconButton(o)` · `chipButton(o)` · `playButton(o)` | `{ label, variant: 'primary'\|'secondary'\|'tertiary', icon, iconRight, href, disabled, block, id }` |
| **카드** | `card(o)` | `{ title, meta, body, href, cls, label, titleSize: 'md' }` |
| **목록 줄** | `listRow(o)` · `list(rows, o)` | `{ title, icon, value, action, href, solo }` (이름 아래 회색 설명 줄 금지 — 한 줄 양끝 정렬) |
| **보기 칸** | `optionTile(o)` · `optionGrid(opts, o)` · `typeTile(o)` | `optionGrid(['소','조','초','고'], { numbered: true, selected: '소' })` |
| **진행 막대(물 채우기)** | `progress(o)` · `setProgress(el, v, max)` | `{ value, max, size: 'thin'\|'md'\|'tank', label, id }` |
| **이번 주 칸** | `weekStrip(days)` | `[{ label: '월', state: 'none'\|'done'\|'today' }]` |
| **파형** | `waveform(o)` · `waveControl(el)` · `wavePair(o)` | `{ kind: 'so'\|'jo'\|'cho'\|'a', onset, mode: 'onset'\|'played', cursor, drag, labels, tone: 'a'\|'b' }` |
| **숫자 세기** | `metric(o)` | `{ num, unit, count: true, lg: false }` |
| **머리글(스크롤 축소)** | `appHeader(o)` | `{ title, back, settings: true, actions }` |
| **빈 상태** | `emptyState(o)` | `{ pose: 'rest'\|'oops'\|'think', icon, title, text, action }` |
| **고지 줄·배너** | `notice(text, o)` · `banner(o)` | `notice(NOTICE.listen, { center: true })`, `banner({ icon: 'warning', text, action })` |
| **모달·시트** | `openSheet(o)` · `openModal(o)` | `{ title, body, actions: [{ label, variant, onClick, href }], onClose }` → `close()` 반환 |
| **토스트** | `toast(text, o)` | `toast('저장했어요', { icon: 'check-circle', duration: 2400 })` |
| **보조 폼·도카·아이콘** | `segmented(o)` · `toggleRow(o)` · `field(o)` · `doka(o)` · `icon(name, o)` · `esc(s)` | `doka({ pose: 'base'\|'happy'\|'cheer'\|'think'\|'rest'\|'oops', size })` |

### 상호작용 (`motion.js`)
- `ripple(el, e)` / `springBack(el)` : 기본 단추·칸·줄에는 자동 연결되어 있다.
- `bubbles(el, { count: 7 })` : 정답 맞힌 칸에서 기포가 떠오른다.
- `shake(el)` : 오답 칸만 좌우로 짧게 흔든다.
- `haptic('ok' | 'err' | 'select')` : 청각 보조 짧은 진동. **말하기(`P5`) 녹음 중에는 반드시 `setRecording(true)`를 걸고 끝나면 `setRecording(false)`로 푼다.**
- `staggerIn(root)` : `[data-stagger]` 요소들을 위에서 아래로 50ms 간격으로 등장시킨다.

---

## 4. CSS 토큰 이름 (`tokens.css`)

화면 파일과 `screens.css`에서는 색상 코드(`#...`)를 직접 쓰지 않고 아래 역할 변수만 쓴다.

- **바탕·표면·선:** `--c-bg`, `--c-surface`, `--c-surface-hover`, `--c-stage`, `--c-subtle`, `--c-line`, `--c-line-soft`
- **글자 잉크:** `--c-ink`(제목·음절), `--c-ink-body`(본문), `--c-ink-2`(보조·고지), `--c-ink-3`(비활성 탭·플레이스홀더)
- **주색상:** `--c-brand`, `--c-brand-hover`, `--c-brand-press`, `--c-on-brand`, `--c-brand-ink`, `--c-brand-tint`, `--c-brand-tint-2`
- **데이터·파형·진행:** `--c-accent`, `--c-accent-fill`, `--c-accent-2`, `--c-accent-2-fill`, `--c-progress`, `--c-done`, `--c-wave-ink`, `--c-wave-rest`, `--c-wave-fill`, `--c-wave-base`, `--c-wave-divider`
- **소리 높이 3색(데이터·범례 전용):** `--c-pitch-high`, `--c-pitch-mid`, `--c-pitch-low`
- **상태색(아이콘·문구와 함께):** `--c-ok`, `--c-ok-bg`, `--c-ok-ink`, `--c-err`, `--c-err-bg`, `--c-err-ink`, `--c-warn`, `--c-focus`
- **글자·간격·모서리:** `--font-sans`, `--t-sm`(15px) ~ `--t-hero`(44px), `--s-1`(4px) ~ `--s-16`(64px), `--r-sm`, `--r-control`, `--r-btn`, `--r-tile`, `--r-card`, `--r-full`
- **단추·촉감:** `--btn-h`, `--btn-h-pc`, `--btn2-h`, `--lip-primary`, `--lip-secondary`, `--press-y`, `--press-scale`, `--touch`(48px)
- **도카 색:** `--doka-top`, `--doka-bottom`, `--doka-eye`, `--doka-smile`, `--doka-cheek`, `--doka-shadow`

---

## 5. 화면 파일 형식

각 `screens/<이름>.js`는 두 함수를 내보낸다(`mount`는 필요할 때만).

```js
import { appHeader, card, button, notice } from '../components.js';
import { NOTICE } from '../data.js';
import { staggerIn } from '../motion.js';

export function render(ctx) {
  return `<div class="page">
    ${appHeader({ title: ctx.route.title, back: ctx.route.back, settings: false })}
    <div data-stagger>${card({ title: '제목', body: '...' })}</div>
    ${notice(NOTICE.general)}
  </div>`;
}

export function mount(root, ctx) {
  // focus 화면이면 상단 진행 막대와 오른쪽 보조 컨트롤을 설정한다.
  // ctx.setFocusProgress(3, 8);
  // ctx.setFocusExtra(segmented({ ... }));
  staggerIn(root);
  const onKey = (e) => { /* ... */ };
  document.addEventListener('keydown', onKey);
  return () => document.removeEventListener('keydown', onKey); // 화면 이탈 시 꼭 정리
}
```

### `ctx` 객체
- `ctx.route` : 현재 라우트 메타(`id`, `path`, `title`, `layout`, `tab`, `back`, `summary`)
- `ctx.query` : 해시 뒤 쿼리(`URLSearchParams`, 예: `#/cards/show?text=...` → `ctx.query.get('text')`)
- `ctx.go(hash)` : 다른 화면으로 이동 (예: `ctx.go('#/practice/complete')`)
- `ctx.back()` : 라우트의 `back` 주소로 이동
- `ctx.setFocusProgress(value, max)` : `focus` 화면 상단 물 채우기 진행 막대와 문항 수 갱신
- `ctx.setFocusExtra(html)` : `focus` 화면 상단 오른쪽 슬롯에 속도 토글·입 거울 단추 등 삽입

---

## 6. 2단계 작업자가 지킬 규칙

1. **작업 범위:** `round5/web/` 안에서만 수정한다. `apps/`, git, 서버, 상위 폴더는 건드리지 않는다.
2. **상대 경로·외부 금지:** 모든 경로는 `./` 또는 `../` 상대 경로만 쓰고 외부 CDN·외부 이미지·외부 폰트는 절대 넣지 않는다.
3. **실제 내용 사용:** 화면 글은 `data.js`에서 가져다 쓴다. 부족하면 `D:\work\liplab-next\apps\web\src\`를 읽기만 해서 `data.js`에 보탠다.
4. **소리 없음:** 실제 음원 파일을 넣지 않는다. 재생 단추는 파형 커서·진행 막대·원형 파동 링으로만 시각 움직임을 보여 준다.
5. **반응형 2폭:** 휴대폰(`390px`)과 PC(`1024px+`, 기준 `1440px`) 모두에서 깨지지 않게 한다. PC 전용/모바일 전용 블록은 `.only-pc` / `.only-mobile` 클래스를 쓴다.
6. **접근성 하한:**
   - 모든 글자 `15px` 이상(본문·입력창 `16px` 이상), Thin/Light(100~300) 금지, 숫자는 `.num`(`tabular-nums`).
   - 모든 누르는 요소 최소 `48×48px`(아이콘 단추 포함), 주 단추 `btn-primary`는 한 화면에 1개만.
   - 말하기(`P5`) 녹음 중에는 `setRecording(true)`로 햅틱 진동을 반드시 끈다.
   - 필수 고지: 듣기·독화·말하기 화면 하단에 `NOTICE.listen` / `NOTICE.lips` / `NOTICE.speak`를 넣는다.
7. **절대 금지 12가지:**
   - 다크 모드, 3D 마스코트·이모지(2D `doka()`와 Phosphor SVG만 허용), 영상·두상 캡처·만화 입(독화는 3D 무대 자리표시 또는 정돈된 안내), 파스텔 판, 굵은 이름 아래 작은 회색 설명 줄, 가짜 미니 그림, 점선 칸, 상자 안의 상자, 장식 칩·배지 남발, 영어 화면 문구, 리퀴드 글래스 반투명 남용, AI Slop(보라 그라데이션·반짝이·동일 3열 아이콘 카드).
8. **정리 함수:** `document`/`window` 이벤트나 `setInterval`/`requestAnimationFrame`을 등록하면 `mount`에서 꼭 정리 함수를 반환해 메모리·중복 실행을 막는다.
