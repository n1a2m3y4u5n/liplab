#!/usr/bin/env bash
# 플레이 스토어 스크린샷 촬영(에뮬레이터). 사용: dev/play-shots.sh [phone|tab7|tab10]
# 주의: 이 스크립트의 화면 이동(--es url)은 아직 시험하지 않았다. 안 되면 WebView 디버깅(chrome://inspect)으로 location.hash 를 바꾸거나 탭으로 이동해 찍는다.
# 전제: 에뮬레이터 실행 중, emu-proxy 실행 중(adb reverse tcp:8799), 앱은 CAP_SERVER_URL=http://localhost:8799/?exhibit=1&clean=1 로 빌드·설치됨.
set -e
ADB=${ADB:-D:/work/android-sdk/platform-tools/adb.exe}
KIND=${1:-phone}
OUT="$(dirname "$0")/shots/play/$KIND"; mkdir -p "$OUT"
ROUTES=(today practice/listen practice/lipread practice/speak practice/review cards records settings/accessibility)
NAMES=(01-today 02-listen 03-lipread 04-speak 05-review 06-cards 07-records 08-settings)
for i in "${!ROUTES[@]}"; do
  # 앱 안 주소(해시)만 바꾼다: 개발 서버 주소를 다시 열기
  $ADB shell am start -n kr.liplab.app/.MainActivity --es url "http://localhost:8799/?exhibit=1&clean=1#/${ROUTES[$i]}" >/dev/null
  sleep 6
  [[ "${ROUTES[$i]}" == *lipread* || "${ROUTES[$i]}" == *speak* ]] && sleep 15  # 3D 얼굴 불러오는 시간
  $ADB exec-out screencap -p > "$OUT/${NAMES[$i]}.png"
  echo "$OUT/${NAMES[$i]}.png"
done
