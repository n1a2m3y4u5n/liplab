#!/usr/bin/env bash
# 빌드 문맥 deploy/_stage/ 를 만든다(fly deploy 가 이 폴더를 문맥으로 쓴다). git 에는 들어가지 않는다(.gitignore).
#   bash deploy/stage.sh
# 레이아웃은 저장소와 같게 맞춘다: apps/api 의 REPO_ROOT 계산(packages/content)이 그대로 맞는다.
set -euo pipefail
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO="$(cd "$HERE/.." && pwd)"

# ---- 바꿀 곳은 여기 변수뿐 -------------------------------------------------------------
APP_DIR="${APP_DIR:-$REPO/apps/app/web}"                       # 앱 화면 원본(12-14 apps/app/web 로 승격)
BRAND_DIR="${BRAND_DIR:-$APP_DIR/brand}"                        # index.html 이 ./brand/ 로 부르는 로고·아이콘·글꼴
ASSETS_DIR="${LIPLAB_DEV_ASSETS:-/d/work/liplab-dev-assets}"   # 개발용 파일(git 밖)
MODEL_DIR="${LIPLAB_DGOP_DIR:-/d/work/models/dgop_ours}"       # 채점기 모델(aligner/, scorer/)
GLBS=(mh_head_web mh_head_hq mh_head_lite mh_outfit_web mh_outfit_hq)  # 앱이 부르는 것만(practice-3d.js, index.html)
WITH_SCORER="${WITH_SCORER:-1}"                                 # 0 이면 채점기·모델을 뺀다
# ----------------------------------------------------------------------------------------

S="$HERE/_stage"
rm -rf "$S"
mkdir -p "$S/web" "$S/brand" "$S/dev/tts" "$S/dev/model" "$S/app-assets" "$S/apps" "$S/packages"

[ -f "$APP_DIR/index.html" ] || { echo "앱 폴더에 index.html 이 없어요: $APP_DIR" >&2; exit 1; }

# 1) 앱 화면: 작업 폴더(_*)·스크린샷(shots)·문서·png/jpg 보드 제외
cp -r "$APP_DIR/." "$S/web/"
find "$S/web" -mindepth 1 -maxdepth 1 \( -name '_*' -o -name shots -o -name dist -o -name node_modules \) -exec rm -rf {} +
find "$S/web" -type f \( -name '*.md' -o -name '*.tmp' -o -name '*.png' -o -name '*.jpg' -o -name '*.jpeg' -o -name '*.mjs' \) -delete
find "$S/web" -type d -name '_*' -prune -exec rm -rf {} + 2>/dev/null || true
cp -r "$BRAND_DIR/." "$S/brand/"
rm -rf "$S/web/brand" "$S/brand/_tool" "$S/brand/brand.html"   # 브랜드는 /brand/ 로 따로 낸다(글꼴 assets 포함)
# 브랜드 png 는 앱이 쓰는 것만 다시 넣는다(위에서 web 아래 png 만 지웠고 brand 는 그대로 둔다)

# 2) 개발용 파일: 음성(m4a/ogg, 해시 이름만), 3D 얼굴(앱이 부르는 것만)
for f in "$ASSETS_DIR"/tts-ming/*.m4a "$ASSETS_DIR"/tts-ming/*.ogg; do cp "$f" "$S/dev/tts/"; done
for g in "${GLBS[@]}"; do cp "$ASSETS_DIR/mh-glb/$g.glb" "$S/dev/model/"; done

# 2b) 앱이 처음 쓸 때 받을 파일 목록: apps/app/tools/make-asset-manifest.mjs 가 만든 것을 LIPLAB_APP_MANIFEST 로 알려 주면 넣는다(저장소에는 없다)
if [ -n "${LIPLAB_APP_MANIFEST:-}" ] && [ -f "$LIPLAB_APP_MANIFEST" ]; then cp "$LIPLAB_APP_MANIFEST" "$S/app-assets/manifest.json"; fi

# 3) API(.env·가상환경·DB·시험·캐시 제외), 콘텐츠
cp -r "$REPO/apps/api" "$S/apps/api"
rm -rf "$S/apps/api/.venv" "$S/apps/api/var" "$S/apps/api/tests" "$S/apps/api/.env" "$S/apps/api/openapi.json"
find "$S/apps/api" -name '__pycache__' -type d -prune -exec rm -rf {} + 2>/dev/null || true
cp -r "$REPO/packages/content" "$S/packages/content"

# 4) 채점기 + 모델(없으면 채점기 없이 간다)
if [ "$WITH_SCORER" = "1" ] && [ -f "$MODEL_DIR/aligner/model.int8.safetensors" ] && [ -f "$MODEL_DIR/scorer/model.int8.safetensors" ]; then
  mkdir -p "$S/apps/scorer" "$S/models"
  cp -r "$REPO/apps/scorer/src" "$REPO/apps/scorer/run.py" "$REPO/apps/scorer/requirements.txt" "$S/apps/scorer/"
  find "$S/apps/scorer" -name '__pycache__' -type d -prune -exec rm -rf {} + 2>/dev/null || true
  cp -r "$MODEL_DIR/aligner" "$MODEL_DIR/scorer" "$S/models/"
  echo "채점기: 포함"
else
  mkdir -p "$S/apps/scorer" "$S/models"
  : > "$S/apps/scorer/.absent"
  echo "채점기: 빠짐(WITH_SCORER=$WITH_SCORER 이거나 모델 없음)"
fi

# 5) 진입점·실행 스크립트
cp "$HERE/serve.py" "$HERE/start.sh" "$HERE/healthwait.py" "$S/"
cp "$HERE/Dockerfile" "$S/Dockerfile"
cp "$HERE/dockerignore.stage" "$S/.dockerignore"
cp "$HERE/fly.next.toml" "$S/fly.next.toml"
[ -f "$HERE/fly.dev-next.toml" ] && cp "$HERE/fly.dev-next.toml" "$S/fly.dev-next.toml"
# 전시 모드(EXHIBIT=1): 앱이 켜지면 데모 계정 자동 로그인·사용법 항상·2분 무조작 초기화
if [ "${EXHIBIT:-0}" = "1" ]; then printf 'window.LIPLAB_EXHIBIT = true;
' > "$S/web/exhibit-config.js"; else rm -f "$S/web/exhibit-config.js"; sed -i '/<script src=".\/exhibit-config.js"><\/script>/d' "$S/web/index.html"; fi   # 전시가 아니면 부르는 줄도 뺀다(404 방지)

du -sh "$S" "$S"/* | sed "s#$S#_stage#"
