# apps/app — Capacitor 앱 껍데기

- 설정: `apps/app/capacitor.config.ts`(appId `kr.liplab.app`, 이름 `립랩`, webDir `dist`, 안드로이드 https 스킴)
- 의존성·스크립트: `apps/app/package.json`(npm run build:android = 화면 빌드+동기화, test:native = 시험)
- 기기 기능 다리: `apps/app/web/native/{native,boot,api-client}.js`(boot.js 가 앱에서만 fetch 를 토큰 방식으로 감쌈, 서버 주소는 `config.js`의 `API_ORIGIN`) (웹에서는 조용히 동작). 시험: `node apps/app/web/native/native.test.mjs`
- 사용 기록(화면·시간·문제 푼 방식): `apps/app/web/usage-log.js`(이벤트 기록기, 시험 `npm run test:usage`) · `usage-consent.js`(처음 묻는 창·설정). 서버·보관·동의는 `docs/ops/usage-log.md`, 집계 보기는 `docs/ops/usage-report.md`.
- 아이콘·시작 화면 원본: `apps/app/resources/` (`node resources/make-sources.mjs` 로 PNG 생성)
  - 일반: `npm run cap:assets`(@capacitor/assets). 이 PC는 스마트 앱 컨트롤이 `sharp` 를 막아서 `node resources/make-android-res.mjs` 로 안드로이드 리소스를 직접 생성.
- 안드로이드 디버그 빌드(이 PC): JDK 21 `D:/work/jdk`, SDK `D:/work/android-sdk`
  ```
  export JAVA_HOME=D:/work/jdk/jdk-21.0.13.1+2 ANDROID_HOME=D:/work/android-sdk
  cd apps/app && npx cap sync android && echo "sdk.dir=D:/work/android-sdk" > android/local.properties
  cd android && ./gradlew.bat assembleDebug   # → app/build/outputs/apk/debug/app-debug.apk
  ```
- 서버 약속: `docs/app/api-contract.md`
- iOS: `docs/app/ios-build.md`. 스토어 문구: `docs/app/store-privacy.md`. 약관·처리방침·가입 동의 판단: `docs/app/consent-flow.md`.

## 빌드 종류와 서버 주소 (추가 지시 4)
- `npm run build:android` → 운영(production, `API_ORIGIN` 비움: 도메인 정해지면 `vite.config.mjs` 의 `API_ORIGINS.production`에 넣음)
- `npm run build:android -- --mode staging` → `https://liplab-dev.fly.dev`, **실제 서비스 모드**(일반 가입·소셜 로그인, 시안 값 없음). 전시 모드는 `--mode exhibit` 일 때만(전시용 시안 기록·데모 자동 로그인)
- 에뮬레이터 확인용 `--mode emu`(PC `dev/emu-proxy.mjs` 로 연결, 실제 서비스 모드). 빌드 뒤 `cd android && ./gradlew.bat assembleDebug`(또는 `bundleRelease`).
- 3D 얼굴·음성 받기: `web/native/assets.js`(저장·해시·이어받기·재시도·공간 부족·데이터 확인·기기 단계), `asset-ui.js`(진행률 창). 목록은 `tools/make-asset-manifest.mjs`. 시험: `npm run test:native`.

## 추가 지시 5
- 앱 버전 확인: `web/native/version-check.js`(시작 2.5초 뒤 한 번, 필수=닫히지 않는 창+스토어 이동, 선택=최신 버전당 한 번 알림, 오프라인·오류면 건너뜀). 시험 `web/native/version-check.test.mjs`.
- 화면 열기 딥링크 `kr.liplab.app://open/<경로>`(알림 누르기·스크린샷 촬영용). 구글 로그인 준비: `docs/app/google-login-setup.md`.

- 화면 묶음 실시간 업데이트(OTA): 설치된 앱이 다시 깔지 않고 화면만 바뀜 → `docs/app/ota.md`
- 똑똑한 연습 알림·자동 리뷰 요청·문의 및 리뷰 메뉴: `docs/app/notifications.md`

- 구글 플레이 출시 준비(서명 AAB·데이터 보안 답안·스토어 정보·테스트 체크리스트·사장님 할 일): `docs/app/play-console.md` 에서 시작
