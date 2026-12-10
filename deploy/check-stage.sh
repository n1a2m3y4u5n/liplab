#!/usr/bin/env bash
# 도커가 없는 PC 에서 Dockerfile 을 손으로 따라가는 검사: 스테이징을 만들고, COPY 하는 경로·스크립트 구문·핵심 파일을 확인한다.
#   bash deploy/check-stage.sh
set -uo pipefail
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
bash "$HERE/stage.sh" >/dev/null || { echo "FAIL stage.sh"; exit 1; }
S="$HERE/_stage"
fail=0
ok(){ echo "ok   $1"; }
bad(){ echo "FAIL $1"; fail=1; }

# Dockerfile 의 COPY 원본(문맥 기준)이 모두 있는지
while read -r _ rest; do
  read -r -a srcs <<< "$rest"; n=${#srcs[@]}
  for ((i=0;i<n-1;i++)); do
    p="${srcs[$i]}"
    if [ -e "$S/$p" ]; then ok "COPY $p"; else bad "COPY 원본 없음: $p"; fi
  done
done < <(grep -E '^COPY ' "$S/Dockerfile")

for f in apps/api/requirements.txt apps/api/alembic.ini apps/api/alembic/env.py apps/api/src/liplab_api/main.py \
         packages/content/package.json web/index.html web/app.js brand/lockup-ko.svg brand/favicon.svg \
         dev/model/mh_head_web.glb dev/model/mh_head_lite.glb dev/model/mh_head_hq.glb dev/model/mh_outfit_web.glb dev/model/mh_outfit_hq.glb \
         serve.py start.sh healthwait.py fly.next.toml .dockerignore; do
  if [ -e "$S/$f" ]; then ok "$f"; else bad "없음: $f"; fi
done
cnt=$(ls "$S/dev/tts" | wc -l)
if [ "$cnt" -gt 100 ]; then ok "dev/tts ${cnt}개"; else bad "dev/tts 가 비었음"; fi

if [ -f "$S/apps/scorer/.absent" ]; then ok "채점기 없음 모드(Dockerfile 이 requirements.txt 없으면 건너뜀)"
else
  for f in apps/scorer/run.py apps/scorer/requirements.txt apps/scorer/src/liplab_scorer/__main__.py models/aligner/model.int8.safetensors models/scorer/model.int8.safetensors models/aligner/config.json models/scorer/vocab.json; do
    if [ -e "$S/$f" ]; then ok "$f"; else bad "없음: $f"; fi
  done
fi

for f in apps/api/.env apps/api/var apps/api/.venv; do
  if [ -e "$S/$f" ]; then bad "들어가 있으면 안 됨: $f"; else ok "없음(정상): $f"; fi
done
if find "$S/web" "$S/brand" "$S/dev" \( -name '.env*' -o -name '*.db' \) | grep -q .; then bad "web/brand/dev 에 비밀·DB 파일"; else ok "web/brand/dev 에 비밀·DB 없음"; fi
if [ -d "$S/web/shots" ] || [ -n "$(find "$S/web" -maxdepth 1 -name '_*')" ]; then bad "작업 폴더가 남음"; else ok "작업 폴더·shots 제거됨"; fi
if [ -z "$(find "$S/web" -name '*.png')" ]; then ok "web 에 png 없음"; else bad "web 에 png 남음"; fi

sh -n "$S/start.sh" && ok "start.sh 구문" || bad "start.sh 구문"
python -I -c "import ast,sys;ast.parse(open(sys.argv[1],encoding='utf-8').read())" "$S/serve.py" && ok "serve.py 구문" || bad "serve.py 구문"
python -I -c "import tomllib,sys;d=tomllib.load(open(sys.argv[1],'rb'));assert d['app']=='liplab-next' and d['primary_region']=='nrt' and d['mounts'][0]['destination']=='/data'" "$S/fly.next.toml" && ok "fly.next.toml 파싱" || bad "fly.next.toml"
grep -q 'CMD \["/app/start.sh"\]' "$S/Dockerfile" && ok "CMD → /app/start.sh" || bad "CMD"
grep -q 'serve:app' "$S/start.sh" && ok "start.sh → serve:app (serve.py 는 /app 에 복사됨)" || bad "serve:app"
du -sh "$S" | sed "s#$S#_stage 크기:#"
if [ $fail = 0 ]; then echo "ALL OK"; else echo "문제가 있어요"; exit 1; fi
