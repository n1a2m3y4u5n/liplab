# LIPLAB (new-liplab) — working rules for every agent

LIPLAB is a Korean listening/speaking practice app for deaf and hard-of-hearing people. This branch is a full rebuild.
Read before working: `docs/01-strategy/` (01 product, 02 learning design, 03 brand & design, 04 IA, 05 architecture, 06 monetization, 07 ML & avatar). Decisions: `docs/decisions/`.

## Hard rules
- **No deploy.** Localhost only. Never touch Fly apps `liplab` / `liplab-speaker-demo`. No `fly` commands.
- **Secrets:** never print, log, or commit secrets or env values (`AIHUB_API_KEY`, `FLY_API_TOKEN`, any key). `.env*` is gitignored.
- **Data:** raw datasets, video, ROI never enter the repo, app bundle, or cloud. Old synthetic clips are served by the dev server only (`/dev-sound`).
- **Commits:** only the lead agent commits (author `n1a2m3y4u5n <n1a2m3y4u5n@gmail.com>`, Korean message). Sub-agents do not commit or push.
  - Sub-agents never touch the git index either (no `git add`/`git rm`/`git mv`): a staged deletion once rode along in an unrelated lead commit and broke CI. The lead commits through `_tools/git/commit-set.sh <msg-file> <paths…>`, which refuses if anything outside the listed paths is staged.
- **Wording:** never 진단/치료/청력 개선/정상. The sound check says "청력검사가 아니에요". Synthetic voices are labelled "기계 생성 음성". AI scores are "참고 점수".
- **Smart App Control is on and must stay on.** Unsigned native binaries can be blocked. Web uses Vite 7 + `@rollup/wasm-node` (decision 0001). Python: if a C-extension import fails with "Application Control policy", reinstall that package with `--no-binary` (done for SQLAlchemy). Test imports after adding a native dependency.

## Toolchain (Windows main-desk)
- Node 26: `export PATH="/c/Program Files/nodejs:$PATH"` in bash (not on PATH by default). npm workspaces at repo root.
- Web: `apps/web` — `npx vite` (port 5173), type-check `npx tsc -b`.
- API: `apps/api` — Python 3.12 venv at `apps/api/.venv` (`.venv/Scripts/python`). Run tests with `.venv/Scripts/python -m pytest`.
- Screenshots: `_tools/shot/shot.mjs <url> <outPrefix> [390,834,1440] [--full] [--dark]` and `_tools/shot/flow-session.mjs`. Look at your screenshots with the Read tool; fix what you see; repeat.
- Contrast: `python _tools/contrast.py <fg> <bg> ...`.
- Accessibility: `node _tools/a11y/axe.mjs . session/demo cards [--dark] [--width=1440]` (paths without leading slash — Git Bash rewrites `/x`). Target 0 violations.
- App icons: `node _tools/icons/make-icons.mjs` regenerates `apps/web/public/icon*` from the DOKA geometry.
- Role agents in `.claude/agents/`: `ui-builder` (build a screen with the look-and-fix loop), `design-critic` (independent critique), `a11y-auditor`.

## Design system (web) — follow exactly
- Philosophy "보이는 소리": every sound has a visible shape; colour = frequency (coral low → saffron mid → iris high). Pillars: 보이게 · 정확하게 · 다정하게.
- **Tokens only** from `apps/web/src/styles/tokens.css` (colours, type scale, space, radii, motion). No raw hex, px font sizes, or ad-hoc durations in components. Add a token if truly needed.
- Fonts: Pretendard Variable for everything; `.mono` (Geist Mono) only for measurements/numbers with units. `.num` for tabular numerals.
- Surfaces are paper/ink; colour only for sound data, primary action, correct, achievement. Max ~10% colour area per screen. Wrong answers use calm `--retry` + ↺ shape, never red.
- Shape: squircle (`.sq` class + radius tokens 10/16/24/32), hairlines (1px `--hairline`), tick marks as a motif. Shadows only on floating things.
- Icons: `@phosphor-icons/react` only, one weight family. No emoji anywhere.
- Motion: `motion/react`. Enter ease-out `[0.22,1,0.36,1]`, press spring (520/38), transform/opacity only, respect `useReducedMotion()`. No bounce, no infinite pulses, no confetti; one signature moment per flow.
- Touch: 48px min, primary 56px; body 18px; contrast 7:1 target (4.5 min). Every state designed: empty, loading, error, offline, long text, 200% zoom, dark, high contrast, keyboard focus.
- Copy: 해요체, short, specific praise, buttons say the outcome ("오늘 연습 5분 시작"). Never blame the user.
- Reuse: `components/Doka`, `SoundMap`, `Waveform`, `FrequencyStrip`, `Logo`, `components/ui/*`. Check `components/ui` before making a new primitive.
- Banned (AI look): gradient backgrounds/text/buttons, icon-in-circle 3-column cards, everything centred, card-in-card, coloured side stripes, glassmorphism, emoji icons, fake numbers/testimonials, "환영합니다 👋", eyebrow labels, `transition: all`.

## Code structure
- Each area owns `apps/web/src/screens/<area>/routes.tsx` (exports `shell` for routes inside AppShell, `full` for full-screen ones). App.tsx only collects them.
- Load screens with route-level `lazy` (`lazy: async () => ({ Component: (await import('./X')).X })`) so a broken screen only breaks its own route, and bundles split per route.
- Never import a file that doesn't exist yet, and keep shared components compiling at every save: all areas share one module graph.
- Pure logic (engine, stores, scoring) gets unit tests next to it (`*.test.ts`, Vitest). `npm run check` must pass before commit.

## Layout
- Responsive breakpoints: phone <600 (bottom tabs), tablet 600–1023 (rail), desktop ≥1024 (sidebar, "연습실 책상" multi-column). Don't just stretch the phone layout.
- Verify at 390, 834, 1440 widths, light and dark, before calling a screen done.
