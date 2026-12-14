# 플레이 스토어 그림 다시 찍기

`apps/app/store/` 에는 구글 플레이 등록에 올리는 그림이 있어요. 스크린샷은 안드로이드 에뮬레이터에서 **실제 서비스 모드 앱**(체험·전시 표시 없음)을 찍은 거예요.

| 파일 | 크기 | 쓰임 |
|---|---|---|
| `screenshots/phone/01…08-*.png` | 1080x1920 | 휴대폰 8장 (듣기·입 모양·말하기·오늘·기록·복습·카드·놀이) |
| `screenshots/tab7/01…04-*.png` | 1200x1920 | 7인치 태블릿 4장 |
| `screenshots/tab10/01…04-*.png` | 1600x2560 | 10인치 태블릿 4장 |
| `feature-graphic-1024x500.png` | 1024x500 | 대표 그림 |
| `icon-512.png` | 512x512 | 스토어 아이콘 (`resources/icon-source.svg` 에서 만듦, 앱 아이콘과 같은 모양) |

플레이 규칙: 한 변 320~3840px, 긴 변이 짧은 변의 2배 이하. 위 크기는 모두 맞아요.

## 어떻게 찍나

- 가짜 계정 **하늘**(`demo@example.com`)과 연습 기록을 `seed-demo.mjs` 가 로컬 개발 API 와 에뮬레이터 앱에 심어요. 데이터 모양은 `lib/demo-data.mjs` 에 있어요(난수 씨앗이 고정이라 매번 같아요).
- 기기 시계를 지난 금요일 저녁으로 맞춰 "이번 주 4일 연습, 4일 이어서" 모양이 나오게 해요. (`shoot-play.mjs clock`)
- 상태 표시줄은 데모 모드(12:00, 배터리 100%, 와이파이 가득, 알림 없음)로 바꿔요.
- 태블릿은 실제 기기가 아니라 휴대폰 에뮬레이터에 `wm size` / `wm density` 로 같은 픽셀 크기를 흉내 낸 거예요(7인치 약 690dp, 10인치 약 750dp 폭).
- 화면 열기는 CDP(웹뷰 디버깅)로 해요. 그래서 **디버그 빌드** 앱이어야 해요.

## 준비물

- JDK `D:/work/jdk`, SDK `D:/work/android-sdk`, AVD `D:/work/android-avd` (에뮬레이터 이름은 `lip35`)
- Node (`export PATH="/c/Program Files/nodejs:$PATH"`), Python 3.12 가상환경(API 용, 예: `D:/work/liplab-next/apps/api/.venv/Scripts/python.exe`)
- 3D 얼굴과 합성 음성 파일: `D:/work/liplab-dev-assets/mh-glb`, `D:/work/liplab-dev-assets/tts-ming` (저장소에는 없어요)
- 대표 그림용: Playwright 가 있는 폴더의 `package.json` 을 `PW_FROM` 으로

## 순서

저장소 루트에서. 포트는 다른 개발 서버와 겹치지 않게 API 8841, 파일 서버 8821 을 써요.

```bash
export PATH="/c/Program Files/nodejs:$PATH"

# 1) 앱 빌드(에뮬레이터 모드: API 주소 http://localhost:8799) + 디버그 APK
export JAVA_HOME="D:/work/jdk/jdk-21.0.13.1+2"
cd apps/app && CAP_ANDROID_SCHEME=http npm run build:android -- --mode emu
cd android && ./gradlew.bat assembleDebug && cd ../../..

# 2) 에뮬레이터 켜기(가벼운 그래픽) 후 설치
D:/work/android-sdk/emulator/emulator -avd lip35 -gpu swiftshader_indirect -no-snapshot &
adb install -r apps/app/android/app/build/outputs/apk/debug/app-debug.apk

# 3) 로컬 API(개발 DB, 가짜 키만)와 파일 서버
(DEMO_API_PORT=8841 nohup <python> apps/app/store/demo-api.py > apps/api/var-demo.log 2>&1 &)
(DEV_MODEL_DIR=D:/work/liplab-dev-assets/mh-glb DEV_TTS_DIR=D:/work/liplab-dev-assets/tts-ming \
  nohup node apps/app/dev/emu-proxy.mjs apps/app/web 8821 8841 > apps/api/proxy-store.log 2>&1 &)
adb reverse tcp:8799 tcp:8821

# 4) 시계 맞추기 → 계정·기록 심기 → 찍기
node apps/app/store/shoot-play.mjs clock --proxy=8821
node apps/app/store/seed-demo.mjs all
node apps/app/store/shoot-play.mjs shoot all          # phone | tab7 | tab10 | all, --only=04-today,05-records
node apps/app/store/shoot-play.mjs reset              # 화면 크기·밀도·상태 표시줄 되돌리기

# 5) 대표 그림·아이콘(스크린샷 phone/01-listen.png 를 폰 조각으로 씀. 스크린샷 다시 찍은 뒤에)
PW_FROM=D:/work/liplab-next/apps/web/package.json node apps/app/store/make-store-art.mjs
```

끝나면 에뮬레이터(`adb emu kill`), `demo-api.py`, `emu-proxy.mjs` 를 끄고 `adb reverse --remove-all` 을 해 주세요.

## 알아둘 것

- **기록을 바꾸면 DB 를 새로**: 같은 문항 번호에 다른 내용을 올리면 충돌해요. `reset-demo-db.ps1` 로 API 를 끄고 `apps/api/var/dev.db*` 를 지운 뒤 API 를 다시 켜고 `seed-demo.mjs all` 을 해요.
- **3D 얼굴은 느려요**: 에뮬레이터(swiftshader)에서 준비되는 데 20초쯤 걸려요. 촬영 스크립트가 `.n-facebox.is-ready` 를 기다려요.
- **말하기 화면(03-speak)** 은 `#/practice/speak` 의 처음 상태(문장·3D 얼굴·높낮이 안내선·마이크 단추)예요. 점수 숫자가 없어요. 앱에 들어 있는 샘플 점수 상태(`?show=done`)는 실측처럼 보여서 쓰지 않아요.
- **에뮬레이터 Wi-Fi**: 에뮬레이터를 새로 켜면 Wi-Fi 가 꺼져 있어 앱이 "인터넷이 끊겼어요"를 띄워요. 켠 뒤에 찍어요(`adb shell svc wifi enable`). 앱은 먼저 실행해 둬야 `seed-demo.mjs device` 가 붙어요(`adb shell am start -n kr.liplab.app/.MainActivity`).
- **상태 표시줄 글자색**: 예전 앱은 `StatusBar` 스타일이 DARK 라 흰 바탕에서 시계가 안 보였어요. 지금 소스는 LIGHT 로 고쳐져 있어(native.js, capacitor.config.ts) 새 디버그 빌드에서는 따로 바꾸지 않아도 시계가 잘 보여요. 촬영 스크립트의 임시 처리는 뺐어요.
- 카드 화면은 기본 "자주" 칸이 아래 단추에 가려져서 "병원" 칸을 눌러 찍어요.
- `dev/play-shots.sh`, `dev/tablet-shots.mjs` 는 이전 앱용 옛 스크립트예요. 지금은 `shoot-play.mjs` 를 써요.
- 문구에 치료·청력 개선·진단·정상, 이모지, 그라디언트, 어두운 테마를 쓰지 않았어요.
