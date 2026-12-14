#!/usr/bin/env bash
# 플레이 스토어 휴대폰 스크린샷 촬영(에뮬레이터). 사용: dev/play-shots.sh [출력폴더]
# 전제: 에뮬레이터 1대 실행 중, dev/emu-proxy.mjs 실행 중(+ adb reverse tcp:8799 tcp:8799),
#       앱은 `CAP_ANDROID_SCHEME=http npm run build:android -- --mode emu` 로 빌드해 설치(전시 모드 = 데모 계정 데이터).
# 화면 이동은 딥링크 kr.liplab.app://open/<경로> 로 한다. 상태 표시줄은 데모 모드(12:00·배터리 100%)로 깨끗이 만든다.
set -e
ADB=${ADB:-D:/work/android-sdk/platform-tools/adb.exe}
OUT=${1:-"$(dirname "$0")/../store/screenshots/phone"}; mkdir -p "$OUT"
ROUTES=(today practice/listen practice/lipread practice/speak cards records)
NAMES=(01-today 02-listen 03-lipread 04-speak 05-cards 06-records)
SLOW=(0 0 1 1 0 0)   # 3D 얼굴 화면은 더 기다린다

$ADB shell wm size 1080x1920 >/dev/null            # 플레이 규격(긴 변 ≤ 짧은 변의 2배)
$ADB shell settings put global sysui_demo_allowed 1
for c in "enter" "clock -e hhmm 1200" "battery -e level 100 -e plugged false" "network -e wifi show -e level 4 -e fully true" "network -e mobile show -e datatype lte -e level 4 -e fully true" "notifications -e visible false" ; do
  $ADB shell am broadcast -a com.android.systemui.demo -e command $c >/dev/null
done
$ADB shell pm grant kr.liplab.app android.permission.RECORD_AUDIO 2>/dev/null || true
$ADB shell am start -n kr.liplab.app/.MainActivity >/dev/null; sleep 12

for i in "${!ROUTES[@]}"; do
  $ADB shell am start -a android.intent.action.VIEW -d "kr.liplab.app://open/${ROUTES[$i]}" kr.liplab.app >/dev/null
  sleep 5; [ "${SLOW[$i]}" = 1 ] && sleep 14
  $ADB exec-out screencap -p > "$OUT/${NAMES[$i]}.png"
  echo "$OUT/${NAMES[$i]}.png"
done

$ADB shell am broadcast -a com.android.systemui.demo -e command exit >/dev/null
$ADB shell wm size reset >/dev/null
