# 3D 얼굴 성능 — 후

측정 조건: 820×1180 DPR2, 아이패드(사파리) UA·코어 6, 서버 20Mbps+지연 40ms(`server.mjs THROTTLE=1`), 말하는 중 10초 rAF 간격. 크로미움은 실제 GPU(d3d11)+CPU 4배 느림. 웹킷은 윈도 빌드(소프트웨어 렌더, 실기기 아님). 여러 번 중앙값. 도구: `measure.mjs`, `bench.sh`, `summarize.py`, `leak.mjs`, `capture.mjs`, `server.mjs`. 원본 코드 보관: `practice-3d.before.js`.

| 설정 | 횟수 | 보일 때까지 처음(ms) | 캐시 후(ms) | 평균 fps | 1% 최저 fps | 긴 작업 최대(ms) 처음/캐시 | 받은 MB | JS힙 MB | 단계/낮춤/DPR/머리 | 오류 |
|---|---|---|---|---|---|---|---|---|---|---|
| after-chr4b | 4 | 2557.5 | 1276.0 | 60.0 | 59.5 | 531 / 531.0 | 5.7 | 72.0 | mid/0/1.75/mh_head_lite.glb | 0 |
| after-chr4-low | 3 | 2509 | 1190 | 60 | 59.5 | 538 / 496 | 5.7 | 72 | low/0/1.7/mh_head_lite.glb | 0 |
| after-chr4-high | 3 | 2459 | 1281 | 50 | 2.9 | 1426 / 1229 | 14.3 | 239 | high/0/2/mh_head_hq.glb | 0 |
| after-wkb | 4 | 2149.0 | 1957.5 | 41.8 | 31.5 | 0 / 0.0 | 5.7 | None | mid/3/1.25/mh_head_lite.glb | 0 |
| after-sw-auto | 2 | 1900.0 | 890.0 | 3.5 | 1.4 | 1625 / 1752.0 | 5.7 | 77.0 | mid/3/1.25/mh_head_lite.glb | 0 |
| after-sw-mid | 2 | 2361.5 | 883.0 | 3.3 | 2.6 | 1835 / 1636.0 | 5.7 | 109.0 | mid/0/1.75/mh_head_lite.glb | 0 |
| after-sw-low | 2 | 4757.5 | 932.0 | 5.2 | 4.0 | 3792 / 1340.5 | 5.7 | 77.0 | low/3/1.15/mh_head_lite.glb | 0 |

- 재진입 20번(4배 느림): 매번 약 500ms(전 690ms), 최종 JS 힙 5.8MB(5번 뒤 5.3MB → 증가 0.5MB, 누수 없음).
- 화면 비교: `shots/sheet-ipad-steps.png`(전 vs 낮춤 단계), `sheet-pc.png`, `sheet-phone.png`. PC 1512·휴대폰 390은 전과 픽셀 차이 0.0(줄어든 움직임 고정 캡처 기준).
