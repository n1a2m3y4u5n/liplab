#!/usr/bin/env bash
# 집 서버(desk) 배포 묶음 만들기. main-desk 에서 실행하고, 결과 폴더를 tar 로 desk 에 보낸다(deploy/home/push-home.sh).
#   bash deploy/home/stage-home.sh           # 코드·화면만 (빠름, 코드 갱신 때)
#   WITH_DATA=1 bash deploy/home/stage-home.sh   # 3D 얼굴·합성 음성·채점 모델도 (처음 한 번)
# 결과: $OUT (기본 /d/work/_home-stage, 저장소 밖). 비밀값은 어디에도 넣지 않는다.
set -euo pipefail
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO="$(cd "$HERE/../.." && pwd)"

OUT="${OUT:-/d/work/_home-stage}"
ASSETS_DIR="${LIPLAB_DEV_ASSETS:-/d/work/liplab-dev-assets}"   # 개발용 파일(git 밖)
MODEL_DIR="${LIPLAB_DGOP_DIR:-/d/work/models/dgop_ours}"       # 채점기 모델(aligner/, scorer/)
GLBS=(mh_head_web mh_head_hq mh_head_lite mh_outfit_web mh_outfit_hq)  # deploy/stage.sh 와 같은 목록(앱이 부르는 것만)
WITH_DATA="${WITH_DATA:-0}"

APP="$REPO/apps/app"
export PATH="/c/Program Files/nodejs:$PATH"

# 1) 화면 빌드(mode=home: 서버가 같은 출처로 내주므로 주소 비움)
[ -d "$APP/node_modules" ] || (cd "$APP" && npm ci --no-audit --no-fund --ignore-scripts)
(cd "$APP" && npx vite build --mode home)

rm -rf "$OUT"
mkdir -p "$OUT/web" "$OUT/brand" "$OUT/app-assets" "$OUT/apps" "$OUT/packages" "$OUT/dev/tts" "$OUT/dev/model"

# 2) 화면: 압축본(.gz/.br)은 서버가 직접 압축하므로 뺀다. 브랜드는 /brand/ 로 따로 낸다(deploy/stage.sh 와 같음)
cp -r "$APP/dist/." "$OUT/web/"
find "$OUT/web" -type f \( -name '*.gz' -o -name '*.br' \) -delete
printf '/* 전시 모드 꺼짐(집 서버는 실제 서비스) */
' > "$OUT/web/exhibit-config.js"   # 없으면 index.html 의 <script> 가 404 로 콘솔 오류
cp -r "$APP/web/brand/." "$OUT/brand/"
rm -rf "$OUT/brand/_tool" "$OUT/brand/brand.html"

# 3) API(.env·가상환경·DB·시험·캐시 제외) + 콘텐츠 + 채점기 코드
cp -r "$REPO/apps/api" "$OUT/apps/api"
rm -rf "$OUT/apps/api/.venv" "$OUT/apps/api/var" "$OUT/apps/api/tests" "$OUT/apps/api/.env" "$OUT/apps/api/openapi.json" "$OUT/apps/api/loadtest"
mkdir -p "$OUT/apps/scorer"
cp -r "$REPO/apps/scorer/src" "$REPO/apps/scorer/run.py" "$REPO/apps/scorer/requirements.txt" "$OUT/apps/scorer/"
find "$OUT/apps" -name '__pycache__' -type d -prune -exec rm -rf {} + 2>/dev/null || true
cp -r "$REPO/packages/content" "$OUT/packages/content"
cp "$REPO/deploy/serve.py" "$REPO/deploy/healthwait.py" "$OUT/"

# 4) 자료(처음 한 번): 합성 음성(해시 이름만), 3D 얼굴(앱이 부르는 것만), 채점 모델
if [ "$WITH_DATA" = "1" ]; then
  for f in "$ASSETS_DIR"/tts-ming/*.m4a "$ASSETS_DIR"/tts-ming/*.ogg; do [ -f "$f" ] && cp "$f" "$OUT/dev/tts/"; done
  for g in "${GLBS[@]}"; do cp "$ASSETS_DIR/mh-glb/$g.glb" "$OUT/dev/model/"; done
  mkdir -p "$OUT/models"
  cp -r "$MODEL_DIR/aligner" "$MODEL_DIR/scorer" "$OUT/models/"
fi
rmdir "$OUT/dev/tts" "$OUT/dev/model" 2>/dev/null || true   # 자료를 안 넣으면 빈 폴더만 지운다(있으면 그대로)

du -sh "$OUT" "$OUT"/* | sed "s#$OUT#_home-stage#"
