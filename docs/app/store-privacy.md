# 권한 문구 · 개인정보 라벨 초안 (스토어 제출 전 사장님 확인)

표현 원칙: "진단·치료·청력 개선·정상" 쓰지 않음. 점수는 "참고 점수", 합성 음성은 "기계 생성 음성".

## iOS Info.plist
| 키 | 문구 |
|---|---|
| NSMicrophoneUsageDescription | 말하기 연습에서 내 목소리를 듣고 참고 결과를 보여 드려요. 녹음은 연습 결과를 만드는 데만 써요. |
| NSUserNotificationsUsageDescription | (iOS는 별도 키 없음. 알림 허용 창은 앱이 직접 띄움) 연습할 시간을 알려 드려요. |
| CFBundleURLTypes | 스킴 `kr.liplab.app` (외부 로그인 돌아오기) |
| NSCameraUsageDescription | 사용 안 함(넣지 않음) |

## 안드로이드 권한 (AndroidManifest.xml 반영됨)
- INTERNET, ACCESS_NETWORK_STATE: 서버 연결·오프라인 안내
- RECORD_AUDIO, MODIFY_AUDIO_SETTINGS: 말하기 연습 녹음. 마이크 하드웨어는 선택(required=false)
- VIBRATE: 정답·다시 해 보기 진동
- WAKE_LOCK: 연습 중 화면 켜둠
- POST_NOTIFICATIONS, SCHEDULE_EXACT_ALARM(Android 12 이하): 연습 시간 알림
- 딥링크: `kr.liplab.app://auth/callback`

## 개인정보 라벨 초안 (애플 App Privacy / 구글 Data safety)
| 항목 | 수집 | 연결된 계정 | 추적 | 목적 |
|---|---|---|---|---|
| 이메일 주소 | 예 | 예 | 아니오 | 로그인·계정 관리 |
| 이름(표시 이름) | 예 | 예 | 아니오 | 로그인 표시 |
| 오디오 데이터(연습 중 말한 목소리) | 예 | 예 | 아니오 | 말하기 연습의 참고 점수 계산(저장 기간·삭제 방법은 개인정보 처리방침과 일치시킬 것) |
| 사용 내역(연습 기록·진도) | 예 | 예 | 아니오 | 복습 일정·진도 표시 |
| 진단 정보(오류·성능) | 예(오류 수집 도입 시) | 아니오 | 아니오 | 앱 안정화 |
| 위치·연락처·사진·건강 정보 | 아니오 | - | - | - |

- 제3자 광고·추적 없음. 데이터는 전송 중 암호화(HTTPS).
- 계정 삭제: 앱 안 설정에서 가능해야 함(애플 필수, 구글도 삭제 요청 경로 필요). 삭제 시 연습 기록·녹음 함께 삭제.
- 연령: 가족(보호자)이 아이 계정을 만드는 구조라면 어린이 정책 검토 필요 → 사장님 결정.
- 스토어 설명 문구 금지어: 진단, 치료, 청력 개선, 정상. "청력검사가 아니에요" 안내 유지.

## 개인정보 처리방침·약관 주소 (작업 LEGAL, 2026-12-14)
- 개인정보 처리방침: `https://liplab.app/privacy` (지난 판 `/privacy/history`) · 이용약관: `https://liplab.app/terms` · 로그인 전 문의: `https://liplab.app/contact` · 계정 삭제: `https://liplab.app/account/delete`
- 가입·동의 화면 판단과 동의 창 글: `consent-flow.md`. 라벨의 '오디오 데이터'는 녹음을 저장하지 않지만 서버로 보내 처리하므로 '수집(일시 처리)'으로 답하고, 브라우저 음성 인식 화면은 기기·브라우저 회사가 처리할 수 있다는 점을 처리방침 제6조에 적었다.
- 건강 정보 칸: 청각 관련 정보(보청기·인공와우, 청력 검사표)를 **별도 동의 시 수집**하므로 Data safety 의 '건강 및 피트니스 > 건강 정보'는 '예(선택)'로 바꿔야 한다(위 표의 '아니오'는 옛 판단).
