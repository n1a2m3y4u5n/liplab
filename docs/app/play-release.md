# 플레이 릴리스: 서명된 AAB 만들기 · 버전 규칙 · 업로드 키

만든 날 2026-12-14. 스토어 전체 준비 목록은 [play-console.md](play-console.md), 사장님이 직접 할 일은 [play-owner-todo.md](play-owner-todo.md).

## 한 줄 요약

```bash
export PATH="/c/Program Files/nodejs:$PATH"
cd apps/app
node tools/release-android.mjs --check     # 준비 점검(빌드 안 함)
node tools/release-android.mjs --bump      # 번호 +1 → 화면 빌드 → 서명된 AAB → 검사 → D:/work/liplab-app-builds/ 에 보관
```

결과: `D:/work/liplab-app-builds/liplab-play-v<번호>-<커밋>.aab` — 이 파일을 플레이 콘솔에 올린다. 스크립트는 **업로드 키로 서명됐는지(지문 비교)**, 개발 서버 주소가 박히지 않았는지, 화면 묶음의 서버 주소가 `https://liplab.app` 인지를 검사하고, 하나라도 틀리면 멈춘다. 비밀번호·키 값은 출력하지 않는다.

## 1. 빌드 종류: 스토어용은 `--mode home`

| 모드 | API 주소 | OTA | 용도 |
|---|---|---|---|
| **home** | `https://liplab.app` | 켜짐(서명 공개키 내장) | **스토어·실사용 APK** |
| production | (비어 있음) | 꺼짐 | 쓰지 않음(서버 주소가 없어 로그인이 안 됨) |
| staging / exhibit | liplab-dev.fly.dev | 꺼짐 | 옛 시험·전시 — 스토어에 올리면 안 됨 |
| emu | localhost:8799 | 꺼짐 | 에뮬레이터 시험 |

`release-android.mjs` 는 항상 `--mode home` 으로 빌드하고, `CAP_SERVER_URL`·`CAP_ANDROID_SCHEME`(개발용 값)은 비운다.

## 2. 버전 규칙 (OTA `MIN_NATIVE` 와 같은 번호 체계)

- **versionCode** = 안드로이드 빌드 번호(정수). 파일 `apps/app/release/version.json` 이 기준. **올릴 때마다 +1**(`--bump`). 플레이는 한 번 올린 번호를 다시 못 쓴다. 지금까지 1(OTA 처음 넣은 APK)·2(알림·인앱 리뷰 플러그인) 는 직접 설치용으로 썼고, **스토어 첫 빌드는 3**.
- **versionName** = `1.0.<versionCode>`(예: 1.0.3). 앱 안 나 > 문의 및 리뷰 > 버전 정보에 보인다. 큰 개편 때만 `1.1.x`·`2.0.x` 로 직접 바꾼다(`release-lib.mjs` 의 `nameFor`).
- **OTA 와의 관계**: 화면 묶음의 `minNative`(`deploy/home/min-native.txt`, 지금 **2**)는 "이 번호 이상의 앱에만 이 묶음을 내려라"이다.
  - 스토어 빌드의 versionCode 는 반드시 `minNative` **이상**이어야 한다(스크립트가 검사. 미만이면 그 앱은 화면 묶음을 영영 못 받음).
  - **새 AAB 가 네이티브 기능(플러그인·권한·manifest)을 바꿨을 때만** `min-native.txt` 를 그 AAB 의 versionCode 로 올려서 다음 묶음부터 게시한다(`MIN_NATIVE=<번호> bash deploy/home/stage-home.sh`). 화면·문구만 바뀐 AAB 는 올리지 않는다 — 올리면 옛 앱들이 업데이트를 못 받는다.
  - 즉 versionCode 는 "스토어 업로드 횟수", minNative 는 "마지막으로 네이티브가 바뀐 빌드 번호"다. minNative ≤ versionCode.
- 화면만 바꾸는 배포는 AAB 를 다시 올리지 않는다. OTA(`docs/app/ota.md`)로 내려간다. 플레이 정책상 OTA 는 **웹 코드(JS)만** 바꿔야 하고 권한·네이티브 동작은 못 바꾼다(지금 구조가 그렇다).
- 업로드 순서 예: 3(첫 비공개 테스트) → 4(테스트 중 고친 것, 네이티브 변경 시) → 5(프로덕션 후보)…

## 3. 업로드 키 만들기 · 보관 (사장님 PC 밖 보관)

지금 키는 **이미 만들어져 있다**: `D:/work/liplab-keys/liplab-upload.jks`(별칭 `liplab-upload`), 비밀번호는 같은 폴더 `keystore.properties` 에만 있다(git·저장소·로그에 없음). 공개 지문(SHA-1·SHA-256)은 `docs/app/google-login-setup.md`.

### 보관 규칙 (사장님 할 일)
1. `D:/work/liplab-keys/` 폴더 **전체**(jks + keystore.properties)를 **서로 다른 곳 2군데**에 백업한다. 예: ① 비밀번호 관리자(1Password·Bitwarden 등)의 파일 첨부 ② 암호화한 USB 또는 개인 클라우드의 암호 압축 파일. PC 하나가 고장 나도 복원되게.
2. 이 키는 **업로드 키**다. 플레이 앱 서명(Play App Signing)을 켜면 진짜 앱 서명 키는 구글이 보관하므로, 업로드 키를 잃어도 **콘솔에서 '업로드 키 재설정'을 요청**하면 새 키로 이어 갈 수 있다(며칠 걸림). 그래도 백업은 한다.
3. 저장소(git)·메신저·이메일·Claude 대화에 키 파일이나 비밀번호를 붙여 넣지 않는다. 이 저장소는 `*.jks`·`keystore.properties` 를 git 제외한다(`apps/app/android/.gitignore`).
4. 빌드하는 PC 에는 `apps/app/android/keystore.properties`(위 파일 복사본, git 제외)만 둔다. 다른 PC 에서 빌드하려면 키 폴더를 거기로 옮겨 같은 경로(`D:/work/liplab-keys`) 또는 `storeFile` 경로를 고쳐 쓴다.

### 새로 만들어야 할 때(키를 잃었고 백업도 없을 때만)
```bash
# 비밀번호는 직접 입력(화면에 보이지 않음). 파일은 저장소 밖 폴더에.
keytool -genkeypair -v -keystore D:/work/liplab-keys/liplab-upload.jks \
  -alias liplab-upload -keyalg RSA -keysize 2048 -validity 10000 \
  -dname "CN=Liplab, O=Liplab, C=KR"
```
- 만든 뒤 `keystore.properties` 를 `keystore.properties.example` 모양으로 채우고(`storePassword`·`keyPassword`), 새 지문을 `google-login-setup.md`·`tools/release-android.mjs` 의 `UPLOAD_SHA256` 에 갱신한다.
- 플레이에는 **콘솔 > 앱 무결성 > 업로드 키 재설정 요청**에서 새 키의 인증서(`keytool -export -rfc …`)를 보낸다. 구글 로그인(안드로이드 클라이언트)을 쓰고 있다면 SHA-1 도 다시 등록.

## 4. 이 PC(main-desk)에서 빌드하기

- JDK 21 `D:/work/jdk/jdk-21.0.13.1+2`, SDK `D:/work/android-sdk`(스크립트가 기본값으로 쓰고 `JAVA_HOME`·`ANDROID_HOME` 으로 바꿀 수 있음). 첫 실행이면 `android/local.properties` 를 스크립트가 만든다.
- 같은 폴더에서 에뮬레이터용 디버그 빌드(`assembleDebug`)와 **동시에** 돌리지 않는다(gradle 잠금·`dist` 겹침).
- 릴리스는 `minifyEnabled true`·`shrinkResources true`(코드 줄이기). Capacitor 플러그인은 줄이기에서 깨지는 일이 있으니 **줄인 빌드를 에뮬레이터에서 한 번 돌려 본다**: `node tools/release-android.mjs --apk` 가 같은 키로 서명한 시험용 APK 도 만든다(`…-test.apk`) → `adb install -r`. (결과는 아래 "확인한 것")
- AAB 에는 줄이기 매핑 파일이 자동으로 들어가 플레이 콘솔이 오류 보고를 되돌려 읽어 준다.
- 첫 업로드 때 콘솔이 'Play 앱 서명 사용'에 동의를 묻는다 → **동의**(기본값).

## 5. 올리는 순서
1. `node tools/release-android.mjs --bump` → 마지막 줄의 AAB 경로 확인.
2. 콘솔 > 테스트 > **비공개 테스트**(내부 테스트가 아니라) > 새 버전 만들기 > AAB 올리기 > 출시 노트(한국어) > 검토 제출. 체크리스트: [play-test-checklist.md](play-test-checklist.md).
3. `git commit` 은 `apps/app/release/version.json` 변경 포함(번호 기록).
4. 네이티브가 바뀐 빌드라면 `deploy/home/min-native.txt` 도 올리고 `docs/app/ota.md` 의 '지금 값'을 갱신(MERGE 탭).

## 시험
`node apps/app/tools/release-lib.test.mjs` — 번호 규칙·minNative 검사·capacitor 설정 검사.

## 확인한 것 / 못 한 것
(2026-12-14 실제로 빌드한 결과는 아래에 적는다 — 이 문서의 맨 끝 "빌드 결과" 참고)
