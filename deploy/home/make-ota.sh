#!/usr/bin/env bash
# 설치된 앱(APK)이 다시 깔지 않고 받아 가는 '화면 묶음'(zip)을 만든다. main-desk 에서 실행.
#   bash deploy/home/make-ota.sh                 # 묶음 이름은 날짜.시각-커밋, 최소 네이티브 빌드는 MIN_NATIVE(기본 1)
#   MIN_NATIVE=2 bash deploy/home/make-ota.sh     # 네이티브 기능이 바뀐 묶음(새 알림 플러그인 등): 앱 빌드 번호가 2 미만이면 안 내려감
# 결과: $OUT/ota/ota.zip, version.txt, min-native.txt  (OUT 기본 /d/work/_home-stage, 저장소 밖). 비밀값은 없다. 서명은 desk 에서 한다.
# 이 묶음으로 APK 도 같이 만들려면 같은 이름을 쓴다: LIPLAB_BUILD_ID=$(cat $OUT/ota/version.txt) npm run build:android -- --mode home
set -euo pipefail
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO="$(cd "$HERE/../.." && pwd)"
APP="$REPO/apps/app"
OUT="${OUT:-/d/work/_home-stage}/ota"
export PATH="/c/Program Files/nodejs:$PATH"
PY="${LIPLAB_PY:-python}"

COMMIT="$(git -C "$REPO" rev-parse --short=7 HEAD)"
VERSION="${OTA_VERSION:-$(date +%Y.%m.%d.%H%M)-$COMMIT}"
# 이 묶음이 요구하는 최소 앱 빌드 번호(versionCode). 기본은 deploy/home/min-native.txt (네이티브 기능이 바뀌면 올리고 새 APK 도 그 번호 이상으로 빌드: docs/app/ota.md)
MIN_NATIVE="${MIN_NATIVE:-$(tr -d '[:space:]' < "$HERE/min-native.txt" 2>/dev/null || echo 1)}"
[ -d "$APP/node_modules" ] || (cd "$APP" && npm ci --no-audit --no-fund --ignore-scripts)

TMP="$APP/dist-ota"
rm -rf "$TMP" "$OUT"; mkdir -p "$OUT"
# 앱용 빌드(LIPLAB_APP_BUILD=1: 3D 미리 불러오기 줄 없음, home: 서버 주소 https://liplab.app, 공개키 내장). 묶음 이름을 화면에 심는다.
(cd "$APP" && LIPLAB_APP_BUILD=1 LIPLAB_BUILD_ID="$VERSION" npx vite build --mode home --outDir "$TMP" --emptyOutDir)
find "$TMP" -type f \( -name '*.gz' -o -name '*.br' \) -delete
[ -f "$TMP/index.html" ] || { echo "dist-ota/index.html 이 없어요" >&2; exit 1; }
grep -q "$VERSION" "$TMP"/assets/*.js 2>/dev/null || grep -rqs "$VERSION" "$TMP" || { echo "묶음 이름이 화면에 안 들어갔어요" >&2; exit 1; }

# zip: index.html 이 맨 위에(플러그인 요구). 이름순·고정 시각이라 같은 내용이면 같은 파일.
"$PY" - "$TMP" "$OUT/ota.zip" <<'PYEOF'
import sys, zipfile, os
src, dst = sys.argv[1], sys.argv[2]
files = sorted(os.path.relpath(os.path.join(d, f), src).replace(os.sep, '/') for d, _, fs in os.walk(src) for f in fs)
with zipfile.ZipFile(dst, 'w', zipfile.ZIP_DEFLATED, compresslevel=9) as z:
    for rel in files:
        zi = zipfile.ZipInfo(rel, (2026, 1, 1, 0, 0, 0)); zi.compress_type = zipfile.ZIP_DEFLATED; zi.external_attr = 0o644 << 16
        with open(os.path.join(src, rel), 'rb') as f: z.writestr(zi, f.read())
print(f'{len(files)}개 파일')
PYEOF
echo "$VERSION" > "$OUT/version.txt"; echo "$MIN_NATIVE" > "$OUT/min-native.txt"
rm -rf "$TMP"
echo "묶음: $VERSION  크기 $(du -h "$OUT/ota.zip" | cut -f1) ($(stat -c %s "$OUT/ota.zip") bytes)  최소 네이티브 $MIN_NATIVE"
