# apps/app — Capacitor 앱 껍데기

- 설정: `apps/app/capacitor.config.ts`(appId `kr.liplab.app`, 이름 `립랩`, webDir `dist`, 안드로이드 https 스킴)
- 의존성·스크립트: `apps/app/package.json`(npm run build:android = 화면 빌드+동기화, test:native = 시험)
- 기기 기능 다리: `apps/app/web/native/{native,boot,api-client}.js`(boot.js 가 앱에서만 fetch 를 토큰 방식으로 감쌈, 서버 주소는 `config.js`의 `API_ORIGIN`) (웹에서는 조용히 동작). 시험: `node apps/app/web/native/native.test.mjs`
- 아이콘·시작 화면 원본: `apps/app/resources/` (`node resources/make-sources.mjs` 로 PNG 생성)
  - 일반: `npm run cap:assets`(@capacitor/assets). 이 PC는 스마트 앱 컨트롤이 `sharp` 를 막아서 `node resources/make-android-res.mjs` 로 안드로이드 리소스를 직접 생성.
- 안드로이드 디버그 빌드(이 PC): JDK 21 `D:/work/jdk`, SDK `D:/work/android-sdk`
  ```
  export JAVA_HOME=D:/work/jdk/jdk-21.0.13.1+2 ANDROID_HOME=D:/work/android-sdk
  cd apps/app && npx cap sync android && echo "sdk.dir=D:/work/android-sdk" > android/local.properties
  cd android && ./gradlew.bat assembleDebug   # → app/build/outputs/apk/debug/app-debug.apk
  ```
- 서버 약속: `docs/app/api-contract.md`
- iOS: `docs/app/ios-build.md`. 스토어 문구: `docs/app/store-privacy.md`.
