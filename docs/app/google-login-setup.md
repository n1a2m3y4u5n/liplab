# 구글 로그인 준비 (안드로이드 앱)

## 먼저 알아 둘 것
- 립랩 앱은 구글 로그인을 **시스템 브라우저 + 서버 콜백 + 딥링크** 방식으로 한다(`docs/app/api-contract.md`). 서버가 구글과 직접 주고받고, 끝나면 `kr.liplab.app://auth/callback?code=…` 로 앱에 돌려보낸다.
- 그래서 **지금 꼭 필요한 것은 "웹 애플리케이션" 종류의 OAuth 클라이언트**(리디렉션 주소 = 서버 콜백)다. 서버 설정(`oauth google`)의 클라이언트 ID·비밀값이 이것이다.
- **"Android" 종류 클라이언트(패키지명 + SHA-1)** 는 기기 안에서 구글 계정 선택 창을 바로 띄우는 방식(Credential Manager)을 나중에 쓸 때 필요하다. 지금 방식에는 필요 없지만, 미리 만들어 두면 방식을 바꿀 때 바로 쓸 수 있고 앱 이름·서명 확인 용도로도 등록해 둘 만하다.

## 앱 서명 지문(SHA-1) — 공개 지문이라 적어 둔다 (2026-12-14 계산)
| 키 | SHA-1 | SHA-256 |
|---|---|---|
| **업로드 키** `D:/work/liplab-keys/liplab-upload.jks` (별칭 `liplab-upload`) | `46:E2:A1:3E:21:DC:D0:99:04:7A:DE:FC:BF:76:7B:A8:E8:46:27:9B` | `40:22:CF:87:06:BB:1A:DB:E9:3A:88:00:BD:EF:FE:4B:CA:CF:20:F4:9E:6E:97:CE:C8:08:D8:97:92:FE:7D:D5` |
| **디버그 키** `~/.android/debug.keystore` (이 PC에서 만든 디버그 APK) | `C4:71:70:47:82:9D:6C:3E:DB:67:C7:97:15:17:02:35:A8:D5:18:CF` | `61:4E:A5:DE:01:CB:19:FB:20:F5:09:AA:21:FA:8A:76:2F:DF:7D:3C:1F:85:44:92:AF:8D:A1:DE:7B:2A:A3:3E` |
| **플레이 앱 서명 키**(출시 앱에 실제로 붙는 키) | **플레이 콘솔에서 확인**(아래 4단계) | 〃 |

중요: 구글 플레이 앱 서명(Play App Signing)을 쓰면 스토어로 나가는 앱은 **구글이 보관한 앱 서명 키**로 다시 서명된다. 업로드 키 지문만 등록하면 스토어에서 받은 앱에서는 안 맞는다. 안드로이드 클라이언트를 만든다면 **업로드 키(내부 시험용 직접 설치), 디버그 키(개발), 플레이 앱 서명 키(스토어)** 세 개를 따로 만들어야 한다(한 클라이언트에는 SHA-1이 하나).

지문 다시 계산하는 법(비밀번호는 `D:/work/liplab-keys/keystore.properties` 안에만 있다):
```
keytool -list -v -keystore D:/work/liplab-keys/liplab-upload.jks -alias liplab-upload
keytool -list -v -keystore %USERPROFILE%\.android\debug.keystore -alias androiddebugkey -storepass android
```

## 사장님이 구글 클라우드 콘솔에서 할 일 (순서대로)
1. **프로젝트 만들기**: https://console.cloud.google.com → 위쪽 프로젝트 선택 → 새 프로젝트 → 이름 `liplab`(조직이 없으면 '조직 없음'). 만든 뒤 그 프로젝트를 선택한다.
2. **OAuth 동의 화면**: 메뉴 → API 및 서비스 → OAuth 동의 화면(또는 'Google 인증 플랫폼 → 브랜딩').
   - 사용자 유형 **외부** → 만들기.
   - 앱 이름 `립랩`, 사용자 지원 이메일, 앱 로고(`apps/app/store/icon-512.png`), 앱 도메인(홈페이지·개인정보처리방침·서비스 약관 주소 — 운영 도메인이 정해지면 입력), 승인된 도메인에 운영 도메인 추가, 개발자 연락처 이메일.
   - **범위(Scopes)**: `openid`, `.../auth/userinfo.email`, `.../auth/userinfo.profile` 세 개만(민감하지 않은 범위라 별도 심사 없음).
   - **게시 상태를 '프로덕션으로 푸시'(게시)** 한다. '테스트' 상태로 두면 등록한 테스트 사용자만 로그인되고 7일마다 로그인이 풀린다.
3. **웹 애플리케이션 클라이언트 만들기(지금 방식에 필수)**: 사용자 인증 정보 → 사용자 인증 정보 만들기 → OAuth 클라이언트 ID → 유형 **웹 애플리케이션**, 이름 `liplab-server`.
   - 승인된 리디렉션 URI: `https://<서버 주소>/api/v1/auth/oauth/google/callback` (스테이징 `https://liplab-dev.fly.dev/api/v1/auth/oauth/google/callback`, 운영 도메인이 정해지면 그 주소도 추가). **앱 스킴(`kr.liplab.app://…`)은 넣지 않는다**(서버가 받아서 앱으로 넘김).
   - 만들면 나오는 **클라이언트 ID·비밀값**을 서버 담당(서버 탭)에게 비밀 경로로 전달 — 채팅·저장소에 붙여 넣지 않는다.
4. **플레이 앱 서명 SHA-1 확인**(앱을 플레이 콘솔에 올린 뒤): 플레이 콘솔 → 앱 선택 → 설정 → **앱 무결성** → 앱 서명 → '앱 서명 키 인증서'의 SHA-1·SHA-256 복사.
5. **(선택, 방식을 바꿀 때) Android 클라이언트 만들기**: 사용자 인증 정보 → OAuth 클라이언트 ID → 유형 **Android**.
   - 패키지 이름 `kr.liplab.app`, SHA-1 = 위 표의 값 하나(업로드/디버그/플레이 앱 서명 각각 따로 만든다), 이름은 `liplab-android-upload` 처럼 구분.
   - 이 클라이언트 ID 는 서버가 기기 안 구글 로그인 토큰을 검증할 때 '허용 대상(audience)'으로 쓴다(서버에 해당 경로가 생기면 전달).
6. **확인**: 스테이징 앱(`npm run build:android -- --mode staging`)에서 '구글로 시작하기' → 브라우저가 열려 구글 계정 선택 → 앱으로 돌아와 로그인되는지(서버에 앱 CORS·구글 클라이언트가 켜진 뒤).

## 자주 막히는 곳
- `redirect_uri_mismatch`: 3단계 리디렉션 URI 가 서버가 보내는 주소와 한 글자라도 다르다(끝의 `/`, http/https, 도메인).
- `access_blocked / 승인 안 된 앱`: 2단계 게시 상태가 '테스트'이거나 로그인한 계정이 테스트 사용자에 없다.
- 안드로이드 클라이언트를 만들었는데 스토어 설치본에서만 실패: 플레이 앱 서명 SHA-1 을 등록하지 않았다(4→5단계).
- 지문(SHA-1)은 공개돼도 안전하지만 **키 파일(`.jks`)과 `keystore.properties` 는 절대 공유·커밋하지 않는다.**
