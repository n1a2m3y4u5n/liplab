완성

# 립랩 일러스트 목록 (`MANIFEST.md`)

총 **20장**의 손다듬은 SVG 일러스트가 `round5/illust/`에 준비되었다.
모든 파일은 CSS 변수(`--brand`, `--brand-tint`, `--ink`, `--surface`, `--accent` 등)와 `round5/web/tokens.css` (`--c-*`) · `round5/landing/landing.css` 변수명을 중첩 폴백으로 지원하며, 단독으로 열어도 BC1 기본 색으로 표시된다.
비교판: `board.png` (BC1 · BC2 · BC3 × 20장 + 48px 축소 시인성 점검) · 언어 규칙: `STYLE.md`

---

## 1. 서비스 소개 페이지용 (`round5/landing/`, 9장)

| 파일 이름 | 쓸 자리 (섹션 ID · 위치) | 권장 표시 크기 (모바일 / PC) | viewBox | 용량 |
|---|---|---|---|---|
| `intro-hero.svg` | `#top` 첫 화면(히어로) 시각 영역 | `320×200` / `560×350` | `0 0 640 400` | 3.9 KB |
| `intro-life-hospital.svg` | `#scenes` 생활 장면 1 — 병원 접수 | `240×180` / `320×240` | `0 0 480 360` | 3.5 KB |
| `intro-life-meeting.svg` | `#scenes` 생활 장면 2 — 회의 | `240×180` / `320×240` | `0 0 480 360` | 4.5 KB |
| `intro-life-phone.svg` | `#scenes` 생활 장면 3 — 전화 | `240×180` / `320×240` | `0 0 480 360` | 4.0 KB |
| `intro-feat-listen.svg` | `#features` 기능 1 (`data-step="0"`) — 듣기 | `240×180` / `360×270` | `0 0 480 360` | 4.1 KB |
| `intro-feat-lipread.svg` | `#features` 기능 2 (`data-step="1"`) — 독화 | `240×180` / `360×270` | `0 0 480 360` | 3.4 KB |
| `intro-feat-speak.svg` | `#features` 기능 3 (`data-step="2"`) — 말하기 | `240×180` / `360×270` | `0 0 480 360` | 3.5 KB |
| `intro-feat-cards.svg` | `#features` 기능 4 (`data-step="3"`) — 대화 카드 | `240×180` / `360×270` | `0 0 480 360` | 4.1 KB |
| `intro-personal.svg` | `#fit` 나에게 맞춤(속도·높낮이 조절) | `260×195` / `400×300` | `0 0 480 360` | 3.8 KB |

---

## 2. 앱 화면용 (`round5/web/`, 11장)

| 파일 이름 | 쓸 자리 (화면 · 상태 · 장소 ID) | 권장 표시 크기 (모바일 / PC) | viewBox | 용량 |
|---|---|---|---|---|
| `app-welcome.svg` | 온보딩 환영 화면 / 첫 방문 배너 (`welcome`) | `260×195` / `360×270` | `0 0 480 360` | 3.4 KB |
| `app-complete.svg` | 연습 완료 축하 화면 (`session-complete`) | `240×180` / `320×240` | `0 0 480 360` | 3.5 KB |
| `app-empty-history.svg` | 빈 상태 — 기록 없음 (`me / history-empty`) | `200×150` / `260×195` | `0 0 480 360` | 3.4 KB |
| `app-empty-cards.svg` | 빈 상태 — 대화 카드 없음 (`talk / cards-empty`) | `200×150` / `260×195` | `0 0 480 360` | 3.2 KB |
| `app-empty-review.svg` | 빈 상태 — 복습 없음 (`today / review-empty`) | `200×150` / `260×195` | `0 0 480 360` | 3.1 KB |
| `app-empty-3d.svg` | 빈 상태 — 3D 얼굴 미지원·연결 끊김 (`lipread / 3d-fallback`) | `200×150` / `260×195` | `0 0 480 360` | 3.3 KB |
| `place-hospital.svg` | 상황 대화 장소 — 병원 (`place: hospital`) | `144×108` / `200×150` (최소 `48px` 썸네일 가능) | `0 0 480 360` | 3.1 KB |
| `place-bank.svg` | 상황 대화 장소 — 은행 (`place: bank`) | `144×108` / `200×150` (최소 `48px` 썸네일 가능) | `0 0 480 360` | 3.2 KB |
| `place-meeting.svg` | 상황 대화 장소 — 회의 (`place: meeting`) | `144×108` / `200×150` (최소 `48px` 썸네일 가능) | `0 0 480 360` | 3.6 KB |
| `place-restaurant.svg` | 상황 대화 장소 — 식당 (`place: restaurant`) | `144×108` / `200×150` (최소 `48px` 썸네일 가능) | `0 0 480 360` | 3.4 KB |
| `app-plan.svg` | 요금제 안내 (`me / plan` · 소개 `#price`) | `240×180` / `320×240` | `0 0 480 360` | 3.8 KB |

---

## 3. 테마 연동 방법 (작업자 안내)
- **인라인 삽입 권장:** CSS 변수가 부모 테마(`data-theme="bc1|bc2|bc3"` 또는 `data-theme="1|2|3"`)를 그대로 상속받으려면 `<img>` 대신 인라인 `<svg>`로 넣는다.
- **쓸 때 규칙 (접근성):** 글 옆에 놓는 장식 그림은 `aria-hidden="true"`를 붙여 보조기기가 본문 글과 중복해 읽지 않게 하고, 단독으로 뜻을 전하는 그림(빈 상태, 요금제, 장소 안내 등)은 `role="img"`와 `aria-labelledby`로 한 문장 해요체 `<title>`을 그대로 읽히게 둔다.
- **한 페이지에 여러 장을 같이 넣을 때:** 각 파일의 `clipPath` ID(`ll-dk-<slug>`)와 `<title>` ID(`ll-ti-<slug>`)가 파일마다 고유하므로 충돌하지 않는다.
- **BC2 도카 톤 보정 (선택):** `round5/web/tokens.css`의 BC2는 `--c-brand`가 `#18181B`이므로, 컨테이너에 `--doka-lit: #3A3A42; --doka-shade: #18181B; --doka-backing: #FFFFFF; --ink: #3A3A42;`를 함께 주면 도카의 좌상단 평면 2톤 입체감과 먹색 사물과의 윤곽 분리가 가장 자연스럽게 유지된다.
