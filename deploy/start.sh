#!/bin/sh
# 컨테이너 시작: DB 이전(alembic) → 채점기(있으면) → API+화면 1 프로세스.
set -eu
export LIPLAB_DATABASE_URL="${LIPLAB_DATABASE_URL:-sqlite+aiosqlite:////data/liplab.db}"
DB_FILE="${LIPLAB_DATABASE_URL#sqlite+aiosqlite:///}"
DB_DIR="$(dirname "$DB_FILE")"
if [ "$(id -u)" = "0" ]; then
  # 볼륨(root 소유)에 DB 폴더만 만들어 넘겨주고, 나머지는 권한 없는 사용자로
  mkdir -p "$DB_DIR" /app/apps/scorer/var
  chown -R liplab:liplab "$DB_DIR" /app/apps/scorer/var
  exec setpriv --reuid=liplab --regid=liplab --init-groups "$0" "$@"
fi
mkdir -p "$DB_DIR"

cd /app/apps/api
/opt/api/bin/alembic upgrade head

# 채점기: 모델과 가상환경이 있을 때만. 토큰은 켤 때마다 새로 만들어 두 프로세스만 나눠 갖는다(비밀값 저장 없음).
if [ -x /opt/scorer/bin/python ] && [ -f /app/models/aligner/model.int8.safetensors ]; then
  LIPLAB_SCORER_TOKEN="$(/opt/api/bin/python -c 'import secrets;print(secrets.token_urlsafe(32))')"
  export LIPLAB_SCORER_TOKEN
  export LIPLAB_SCORER_URL="http://127.0.0.1:8100"
  ( cd /app/apps/scorer && LIPLAB_SCORER_THREADS="${LIPLAB_SCORER_THREADS:-2}" exec /opt/scorer/bin/python run.py ) &
  # 준비 기다림: 기본은 기다리지 않는다(LIPLAB_WAIT_SCORER_S=0). 자동 정지에서 깨어날 때 모델 읽기(20초 안팎)만큼
  # 첫 화면이 늦어지지 않게 API 를 먼저 열고, 채점기가 준비되기 전 요청은 API 가 'unavailable' 로 답한다.
  # 기다리고 싶으면 LIPLAB_WAIT_SCORER_S=60 처럼 정한다.
  i=0
  wait_s="${LIPLAB_WAIT_SCORER_S:-0}"
  while [ "$i" -lt "$wait_s" ]; do
    if /opt/api/bin/python /app/healthwait.py; then echo "scorer ready"; break; fi
    i=$((i+1)); sleep 1
  done
else
  echo "scorer absent; speaking score will answer 'unavailable'"
fi

cd /app
# 프로세스 1개(config.py 가 prod 에서 2개 이상을 거부한다). fly 프록시 머리글을 믿는다.
exec /opt/api/bin/uvicorn serve:app --host 0.0.0.0 --port "${PORT:-8080}" --workers 1 \
  --proxy-headers --forwarded-allow-ips='*' --no-server-header --app-dir /app
