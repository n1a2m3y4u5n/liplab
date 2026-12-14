# 화면 묶음 실시간 업데이트(OTA)

설치된 APK를 다시 깔지 않고 **화면(웹 묶음)만** 바꾸는 기능이에요. desk(https://liplab.app)에 배포하면 앱이 다음에 켜질 때 새 묶음을 받아요. 네이티브 기능(알림·인앱 리뷰·새 플러그인 등)이 바뀌면 새 APK가 필요해요.

## 한눈에

| | |
|---|---|
| 방식 | 오픈소스 `@capgo/capacitor-updater` 7.53(MPL-2.0) **수동 모드**. 플러그인의 자동 확인·통계·채널은 모두 끔(`capacitor.config.ts`: `autoUpdate:false`, `statsUrl:''`). 외부 서비스·계정 없음 |
| 서버 | `https://liplab.app/app-update/latest.json` 과 `bundles/<이름>.zip` (`deploy/serve.py` 의 `/app-update/`, 앱 주소에만 CORS) |
| 서명 | ECDSA P-256 + SHA-256. 개인키 `C:\liplab-server\secrets\ota-private.pem`(desk 에만, 출력·커밋 금지), 공개키 `deploy/home/ota-public-key.txt`(앱에 내장) |
| 무결성 | 서명된 `latest.json` 안에 묶음의 sha256. 플러그인이 받은 zip 의 sha256 을 비교해 다르면 버림 |
| 적용 | 받으면 `next()`. 앱이 백그라운드로 갔다 돌아올 때 바뀜(학습 중 화면이 갑자기 바뀌지 않음) |
| 되돌림 | 새 묶음이 켜진 뒤 **첫 화면이 안 그려지면** 이전 묶음으로 자동 복귀(느린 폰에서 정상 묶음을 헛되이 되돌리지 않게 넉넉히): ① 묶음의 자바스크립트가 **아예 시작도 못 하면**(`boot-signal.js` 가 안 돎) 15초에 `index.html` 감시가 되돌림 ② 시작은 했으면 더 기다려 안드로이드 쪽 **20초**에 플러그인이 되돌림(원래 30초 고정 → `tools/patch-updater.mjs` 가 20초로 줄이고 `build-android.mjs` 가 매번 적용). 기다리는 동안 `index.html` 의 **로고 대기 화면**이 보여요. 되돌아온 묶음은 **다음 실행에 한 번 더** 받아 보고, 두 번째도 되돌아오면 포기(영구 실패 아님) |
| 막는 것 | 서명 불일치 · https 가 아닌 주소 · 우리 서버 밖 주소 · sha256 불일치 · 최소 네이티브 빌드 미만 앱(→ 새 APK 필요) |
| 데이터 절약 | 와이파이가 아니면 1MB 넘는 묶음은 다음에. 오프라인이면 조용히 넘어감 |

## latest.json

```json
{"payload": "<base64 JSON>", "sig": "<base64 r||s>"}
```

payload: `{v:1, version, url, sha256, size, minNative, at}`. `version`(묶음 이름) 형식은 `YYYY.MM.DD.HHMM-커밋`이고 앱 화면에도 심겨요(`__BUILD_ID__`). 앱은 `version` 이 지금 묶음과 **다르면** 받아요(그래서 되돌리기도 같은 방식으로 퍼져요). `minNative` 는 설치된 앱의 빌드 번호(versionCode)와 비교해요.

## 배포할 때 (오퍼스 탭)

```bash
bash deploy/home/stage-home.sh                 # 끝에서 make-ota.sh 도 자동(SKIP_OTA=1 로 건너뜀) → $OUT/ota/ota.zip
bash deploy/home/push-home.sh --code           # 코드 + 화면 묶음을 desk 에 올려 서명·게시(publish-ota.ps1)
# 그 뒤 API 다시 켜기(serve.py 의 /app-update/ 경로가 처음 생길 때 필수)
```

- 처음 한 번: `setup-ota.ps1`(키 만들기, 폴더 만들기)은 이미 desk 에서 했고, 공개키는 `deploy/home/ota-public-key.txt` 에 있어요. 키를 새로 만들면 **앱을 새로 빌드해 배포**해야 해요(옛 앱은 새 서명을 못 믿어요).
- 네이티브 기능이 바뀐 묶음은 `MIN_NATIVE=<새 APK 빌드 번호> bash deploy/home/stage-home.sh` 로. 그 번호보다 낮은 앱에는 안 내려가요.
- `app-update/` 는 `C:\liplab-server\app-update\`(코드 폴더 밖이라 코드를 덮어써도 안 지워져요). 이전 묶음 3개 보관.
- 배포 전 DB 백업은 기존 절차(`backup-db.ps1`) 그대로예요. OTA 는 DB 를 건드리지 않아요.

## 되돌리기 (한 줄)

```bash
ssh desk "powershell -NoProfile -ExecutionPolicy Bypass -File C:\liplab-server\scripts\rollback-ota.ps1"            # 바로 이전 묶음으로
ssh desk "powershell -NoProfile -ExecutionPolicy Bypass -File C:\liplab-server\scripts\rollback-ota.ps1 -To <이름>"   # 보관 중인 특정 묶음으로
```

앱은 다음에 확인할 때(켜고 4초 뒤, 또는 나 > 문의 및 리뷰 > 업데이트 확인) 그 묶음으로 바뀌어요. 이미 새 묶음을 쓰는 앱도 `version` 이 다르면 이전 묶음을 받아요.

## 앱 쪽 (`web/native/ota.js`)

- `otaReady()`: 첫 화면이 그려진 뒤 `notifyAppReady`. 지난번에 받은 묶음이 켜졌는지(되돌아왔는지) 기록.
- `otaCheck()`: latest.json → 서명 → 판단(`decide`) → 받기 → `next`. 받기·sha256 실패는 3번까지 다시 해 보고 포기.
- 화면: 나 > 문의 및 리뷰 > **버전 정보**(`screens/s7-version.js`)에 `앱 1.0.0 · 화면 묶음 12월 14일` 과 **업데이트 확인** 단추.
- 켜지는 조건: 앱 + `__OTA_BASE__`·`__OTA_PUBKEY__` 둘 다 있음(home 빌드) + 전시 아님. 웹·전시 앱에서는 꺼져 있어요.

## 시험

- `npm run test:native`: 서명 검사·판단(`ota.test.mjs`), 파이썬 서명 ↔ 자바스크립트 검증·보관 3개·되돌리기(`ota-tools.test.mjs`).
- 에뮬레이터(2026-12-14): 묶음 A 로 설치 → B 게시 → 받아 백그라운드 전환 뒤 B 적용(화면 묶음 날짜가 1월 1일 → 2월 2일) → 깨진 묶음 C → 자동으로 B 로 복귀(C 는 실패 목록에) → 다른 키로 서명한 D 거부 · 최소 네이티브 9 인 E 는 받지 않음 · zip 이 바뀐 F 는 sha256 불일치로 버림. 도구: `web/_qa/ota-test-server.mjs`(시험 서버), `web/_qa/ota-emu.mjs`(CDP 로 앱 상태 읽기).
- 서버 경로(`/app-update/`): 이름 검사·점 파일 거부·Range·CORS·POST 405 확인.

## MIN_NATIVE 를 올려야 하는 때 (중요)

화면 묶음은 **웹 코드만** 바꿔요. 그 묶음이 설치된 APK 안에 **없는 네이티브 기능**을 쓰면 새 APK 를 먼저 깔아야 해서, 그 묶음은 `MIN_NATIVE=<새 APK 빌드 번호(versionCode)>`로 게시해야 해요(`MIN_NATIVE=2 bash deploy/home/stage-home.sh`). 낮은 빌드의 앱은 그 묶음을 받지 않고 '앱을 새로 받아야 해요'만 보여요. 올려야 하는 경우:

- 안드로이드 플러그인을 더하거나 바꿈(`@capacitor/*`, `@capgo/*`, 알림 `@capacitor/local-notifications` 설정, **인앱 리뷰 `@capacitor-community/in-app-review`**, **알림 설정 열기 `capacitor-native-settings`** 등)하고 화면이 그걸 부름 → **NOTI 묶음이 여기 해당해요**(현재 APK 에는 인앱 리뷰·설정 열기 플러그인이 없음).
- `AndroidManifest.xml`(권한 `POST_NOTIFICATIONS`·알람 등)·`capacitor.config.ts` 의 플러그인 설정·앱 아이콘·시작 화면·`MainActivity` 를 바꿈.
- 플러그인 업그레이드로 자바스크립트 ↔ 네이티브 약속이 바뀜.

안 올려도 되는 때: 화면 문구·디자인·화면 로직·서버 주소 바뀜 없는 JS 수정·이미 있는 플러그인의 같은 호출. 헷갈리면 올리는 쪽이 안전해요(옛 앱이 못 받는 것뿐, 깨지지는 않아요).

## 지금 값

- 앱 빌드 번호(versionCode) 기본값 **2**(`apps/app/android/app/build.gradle`, 스토어용은 `-PappVersionCode=N`). 1 은 OTA 만 넣은 첫 APK, 2 부터 알림(설정 열기)·인앱 리뷰 플러그인 포함.
- `deploy/home/min-native.txt` = **2**: 지금부터 게시하는 묶음은 빌드 2 이상의 앱에만 내려가요. 빌드 1 앱은 '앱을 새로 받아야 해요'가 보이고 옛 화면 그대로예요.
