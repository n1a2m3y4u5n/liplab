#!/usr/bin/env bash
# main-desk -> desk: 스크립트·설정·코드 묶음을 보낸다. desk 의 비밀값·DB·로그는 건드리지 않는다.
#   bash deploy/home/push-home.sh            # 스크립트(deploy/home/*.ps1)만
#   bash deploy/home/push-home.sh --code     # + stage-home.sh 로 만든 코드·화면(WITH_DATA=1 이면 자료도)
# desk 는 ssh 별칭 `desk`. 서버를 다시 켜는 것은 따로: ssh desk "powershell -Command Restart-..." (docs/ops/home-server.md)
set -euo pipefail
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
DEST="C:/liplab-server"
scp -q "$HERE"/*.ps1 "$HERE/ota_tools.py" "desk:$DEST/scripts/"
echo "스크립트 보냄"
if [ "${1:-}" = "--code" ]; then
  STAGE="${OUT:-/d/work/_home-stage}"
  [ -d "$STAGE" ] || { echo "먼저 bash deploy/home/stage-home.sh 를 실행하세요" >&2; exit 1; }
  TAR="$(mktemp -u).tar"
  tar -cf "$TAR" --exclude=./ota -C "$STAGE" .  # ota/ 는 따로(아래): 서버 코드 폴더에는 안 푼다
  scp -q "$TAR" "desk:$DEST/incoming/stage.tar"
  rm -f "$TAR"
  ssh desk "tar -xf $DEST/incoming/stage.tar -C $DEST/app"
  echo "코드 보냄(풀었음). API 를 다시 켜야 적용돼요."
  # 설치된 앱의 화면 묶음(OTA): stage 와 같은 때 만든 묶음(make-ota.sh)이 있으면 desk 가 서명해 내려주게 올린다. 없으면 건너뜀.
  OTA="$STAGE/ota"
  if [ -f "$OTA/ota.zip" ]; then
    V="$(cat "$OTA/version.txt")"; N="$(cat "$OTA/min-native.txt")"
    scp -q "$OTA/ota.zip" "desk:$DEST/incoming/ota.zip"
    ssh desk "powershell -NoProfile -ExecutionPolicy Bypass -File $DEST/scripts/publish-ota.ps1 -Zip $DEST/incoming/ota.zip -Version $V -MinNative $N"
    echo "화면 묶음 게시: $V (앱은 다음 실행에 받아요). 되돌리기: ssh desk \"powershell -NoProfile -ExecutionPolicy Bypass -File $DEST/scripts/rollback-ota.ps1\""
  else
    echo "화면 묶음 없음(bash deploy/home/make-ota.sh 를 먼저 하면 설치된 앱도 바뀌어요)"
  fi
fi
