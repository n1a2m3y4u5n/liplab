# iOS 빌드 — 맥북에서 할 일

사전: macOS + Xcode 최신, CocoaPods(`brew install cocoapods`), Node 20+, 애플 개발자 계정(사장님).

1. `git checkout product-app && cd apps/app && npm install`
2. 화면 빌드가 있으면 `npm run build`(없으면 `dist/index.html` 임시 한 장). `npx cap add ios && npx cap sync ios`
3. 아이콘·시작 화면: `npm run cap:assets` (원본 `resources/icon-only.png`, `splash.png`).
4. `ios/App/App/Info.plist` 에 `docs/app/store-privacy.md` 의 문구(NSMicrophoneUsageDescription 등)와 URL 스킴 `kr.liplab.app` 추가.
5. Xcode: Signing & Capabilities → Team 선택, Bundle Identifier `kr.liplab.app`, Capability 추가: **Sign in with Apple**, **Push 는 불필요**(로컬 알림만).
6. **무음 스위치에서도 소리**: `AppDelegate.swift` 의 `didFinishLaunchingWithOptions` 맨 위에
   ```swift
   import AVFoundation
   try? AVAudioSession.sharedInstance().setCategory(.playback, mode: .default, options: [])
   try? AVAudioSession.sharedInstance().setActive(true)
   ```
   말하기 연습(마이크) 화면에서는 `.playAndRecord` + `.defaultToSpeaker` 로 바꿔야 한다. `native.js` 의 `audioSession.record()/playback()` 이 `LiplabAudio` 플러그인을 부르므로, 작은 Capacitor 플러그인(Swift 20줄, `setMode({mode})` 하나)을 `ios/App/App/` 에 추가한다.
7. 실기기(아이폰 SE·최신, 아이패드)로 실행: 마이크 권한 → 녹음 → 재생, 무음 스위치 켜고 소리, 진동, 알림, 딥링크 `xcrun simctl openurl booted "kr.liplab.app://auth/callback?code=test"`.
8. 계정 삭제가 앱 안에 있어야 심사 통과(애플 5.1.1(v)): 설정 → 계정 삭제 흐름 확인.
9. 내부 시험: Product → Archive → TestFlight 업로드(사장님 계정으로). 스토어 제출은 별도 결정.

막힐 만한 곳: 애플 로그인 서버 검증(`/auth/apple/native`)은 탭 API 가 만드는 중. Associated Domains 는 https 앱 링크를 쓸 때만 필요(지금은 커스텀 스킴만 사용).
