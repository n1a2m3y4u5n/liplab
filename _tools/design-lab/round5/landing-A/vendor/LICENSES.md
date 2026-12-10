# 외부 코드와 라이선스 (LP-A)

## 쓰지 않은 것
- GSAP·ScrollTrigger, Lenis: 쓰지 않았다. `apps/web/node_modules` 에도 없었고, 스크롤 연동은 CSS `animation-timeline: view()` 와 바닐라 JS 대비 경로로 만들었다.
- CDN: 없다. 모든 파일은 이 폴더 안에서 상대 경로로 열린다.

## 이 폴더에 복사해 쓰는 것
| 파일 | 출처 | 라이선스 |
|---|---|---|
| `assets/motion/motion.css`, `assets/motion/motion.js` | liplab-taste:taste-skill 2.5.1 키트(손대지 않은 사본) | MIT (스킬 폴더의 `LICENSE`) |
| `assets/moments/moments.js`, `lib.js`, `word-highlight/*`, `iris-opens/*` | 같은 키트(손대지 않은 사본) | MIT |
| `fonts/PretendardVariable.woff2` | Pretendard (round4/_shared/fonts 사본) | SIL Open Font License 1.1 |
| `fonts/WantedSansVariable.woff2` | Wanted Sans (round4/_shared/fonts 사본) | SIL Open Font License 1.1 |

그림(SVG)은 `round5/illust/` 의 립랩 자체 그림을 빌드 때 끼워 넣는다(외부 저작물 아님).
