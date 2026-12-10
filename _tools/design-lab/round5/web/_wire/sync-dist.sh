#!/bin/bash
# WIRE가 바꾼 앱 파일을 전시용 dist 복사본에 반영한다. 사용: bash _wire/sync-dist.sh
SRC=/d/work/liplab-next/_tools/design-lab/round5/web
DST=/d/work/liplab-next/_tools/demo/dist/design-lab/round5/web
cd "$SRC" || exit 1
FILES="api-client.js reminder.js learn-store.js speak-rec.js wire.css screens/p5-speak.js screens/p1-listen.js screens/p3-lipread.js screens/p7-review.js screens/p8-complete.js screens/p9-play.js screens/p9-done.js screens/t1-today.js screens/t2-practice.js screens/t4-records.js screens/r1-sound-map.js screens/r2-trends.js screens/r4-report.js screens/s1-profile.js screens/h1-settings.js screens/o5-result.js screens/dc3-extra.js screens/s4-homework.js screens/dc1-extra.js screens/r4-report.js screens/r2-trends.js screens/o4-sound-check.js screens/c3-across.js screens/c4-together.js screens/c5-card-view.js routes.js screens/s5-plans.js screens/o3-audiogram.js"
for f in $FILES $EXTRA; do [ -f "$f" ] && cp "$f" "$DST/$f" && echo "copied $f"; done
