# 구글 플레이 출시 준비 (안드로이드 먼저) — 목차

2026-12-14 정리. 예전에는 이 한 파일에 모두 있었고, 지금은 주제별 문서로 나눴다. **사장님은 [play-owner-todo.md](play-owner-todo.md) 부터.**

표현 원칙: "진단·치료·청력 개선·정상" 금지. 점수는 "참고 점수", 합성 음성은 "기계 생성 음성". 의료기기가 아니다.

| 문서 | 내용 |
|---|---|
| [play-owner-todo.md](play-owner-todo.md) | 사장님이 직접 할 일(계정·결제·본인 인증·결정할 것) |
| [play-release.md](play-release.md) | 서명된 릴리스 AAB 빌드 흐름 · versionCode/Name 규칙(OTA MIN_NATIVE 와 맞춤) · 업로드 키 보관 |
| [play-data-safety.md](play-data-safety.md) | 데이터 보안 양식 · 건강 앱 신고서 · 앱 액세스 · 콘텐츠 등급 · 타깃 연령 · AI 정책 답안 |
| [play-store-listing.md](play-store-listing.md) | 앱 이름 · 짧은/긴 설명 · 카테고리 · 접근성 강조 · 출시 노트 |
| [play-test-checklist.md](play-test-checklist.md) | 내부→비공개→프로덕션 체크리스트와 최신 정책(12명·14일 등, 출처 포함) |
| `apps/app/store/README.md` | 스크린샷·그래픽 다시 찍는 법 |
| [store-privacy.md](store-privacy.md) | 권한 문구(iOS Info.plist·안드로이드 권한)와 개인정보 라벨 초안(애플용 포함) |
| [google-login-setup.md](google-login-setup.md) | 구글 로그인·업로드/디버그/앱 서명 키 지문 |
| [ota.md](ota.md) | 화면 묶음 업데이트와 MIN_NATIVE |

## 빌드 요건 요약
- compileSdk·targetSdk **36**(2026-08-31부터 신규 앱·업데이트 필수), minSdk 23. 2027-08 에 API 37 예고 → 그때 올리기.
- 릴리스 파일은 **AAB**: `cd apps/app && node tools/release-android.mjs --bump`(스토어용은 `--mode home`).
- 계정 삭제 주소: 앱 안 나 > 설정 > 내 계정 > 탈퇴하기 · 웹 `https://liplab.app/account/delete`(구현·시험됨: 웹에서 카카오·네이버·구글 또는 이메일 계정으로 로그인 → `삭제` 입력 → 바로 잠금, 7일 뒤 삭제. 메일 없음).
- 개인정보처리방침 `https://liplab.app/privacy`(지난 판 `/privacy/history`)·이용약관 `https://liplab.app/terms`·로그인 전 문의 `https://liplab.app/contact`: LEGAL 작업이 만들었다(이 문서 묶음은 주소만 쓴다).
