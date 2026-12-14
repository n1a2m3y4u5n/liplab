#!/usr/bin/env bash
# Isolated load-test stack on 127.0.0.1 only: PostgreSQL (55432, fresh database), scorer (8110), API (8200).
# Never touches the dev API on 8000 or the scorer on 8100. Secrets are made fresh here and live only in $WORK/stack.env.
#
#   WORK=D:/work/liplab-pg PGBIN=D:/work/liplab-pg/pgsql/bin PGPASS=... bash loadtest/stack.sh up|down|status
#   env knobs: SCORER_WORKERS (1) SCORER_THREADS (cpu/workers) SCORER_QUEUE (4) API_SCORER_WORKERS (2) API_SCORER_QUEUE (8)
set -euo pipefail
cmd="${1:-status}"
HERE="$(cd "$(dirname "$0")/.." && pwd)"                     # apps/api
ROOT="$(cd "$HERE/../.." && pwd)"
WORK="${WORK:-D:/work/liplab-pg}"
PGBIN="${PGBIN:-$WORK/pgsql/bin}"
PGPORT="${PGPORT:-55432}"
PGUSER="${PGUSER:-liplab}"
API_PY="${API_PY:-D:/work/liplab-next/apps/api/.venv/Scripts/python}"
SCORER_PY="${SCORER_PY:-D:/work/liplab-next/apps/scorer/.venv/Scripts/python}"
DB="${LOAD_DB:-liplab_load}"
API_PORT="${API_PORT:-8200}"
SCORER_PORT="${SCORER_PORT:-8110}"
ENVFILE="$WORK/stack.env"
export PATH="$(cygpath -u "$PGBIN"):$PATH"

case "$cmd" in
up)
  [ -n "${PGPASS:-}" ] || { echo "set PGPASS (the local test PostgreSQL password)"; exit 2; }
  export PGPASSWORD="$PGPASS"
  psql -h 127.0.0.1 -p "$PGPORT" -U "$PGUSER" -d postgres -qc "DROP DATABASE IF EXISTS $DB WITH (FORCE)" -c "CREATE DATABASE $DB"
  "$API_PY" - <<PY > "$ENVFILE"
import base64, os, secrets
k = lambda: base64.urlsafe_b64encode(os.urandom(32)).decode().rstrip("=")
print(f"LIPLAB_ENV=test\nLIPLAB_KEK_V1={k()}\nLIPLAB_BIDX_KEY={k()}\nLIPLAB_IP_HMAC_KEY={k()}")
print(f"LIPLAB_SCORER_TOKEN={secrets.token_urlsafe(32)}")
PY
  chmod 600 "$ENVFILE" 2>/dev/null || true
  set -a; . "$ENVFILE"; set +a
  export LIPLAB_DATABASE_URL="postgresql+asyncpg://$PGUSER:$PGPASS@127.0.0.1:$PGPORT/$DB"
  (cd "$HERE" && PYTHONPATH=src "$API_PY" -m alembic upgrade head >/dev/null)
  # scorer first (it needs ~25 s to read the models; /health says loading -> warming -> ok)
  (cd "$ROOT/apps/scorer" && LIPLAB_SCORER_PORT="$SCORER_PORT" LIPLAB_SCORER_WORKERS="${SCORER_WORKERS:-1}" \
     LIPLAB_SCORER_QUEUE="${SCORER_QUEUE:-4}" ${SCORER_THREADS:+LIPLAB_SCORER_THREADS=$SCORER_THREADS} \
     nohup "$SCORER_PY" run.py < /dev/null > "$WORK/scorer-load.log" 2>&1 & echo $! > "$WORK/scorer-load.pid")
  (cd "$HERE" && LIPLAB_SCORER_URL="http://127.0.0.1:$SCORER_PORT" LIPLAB_TRUSTED_IP_HEADER=x-load-ip \
     LIPLAB_SCORER_WORKERS="${API_SCORER_WORKERS:-2}" LIPLAB_SCORER_QUEUE="${API_SCORER_QUEUE:-8}" \
     LIPLAB_SCORER_TIMEOUT_S="${API_SCORER_TIMEOUT_S:-25}" \
     PYTHONPATH=src nohup "$API_PY" -m uvicorn liplab_api.main:create_app --factory --host 127.0.0.1 --port "$API_PORT" \
     --log-level warning < /dev/null > "$WORK/api-load.log" 2>&1 & echo $! > "$WORK/api-load.pid")
  echo "started: api :$API_PORT (pid $(cat "$WORK/api-load.pid")), scorer :$SCORER_PORT (pid $(cat "$WORK/scorer-load.pid"))"
  ;;
down)
  # only the two load-test ports (never 8000 / 8100): find the listener, stop it
  for port in "$API_PORT" "$SCORER_PORT"; do
    case "$port" in 8000|8100) echo "refusing to stop port $port"; continue;; esac
    powershell.exe -NoProfile -Command "Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue | ForEach-Object { Stop-Process -Id \$_.OwningProcess -Force }" || true
  done
  rm -f "$WORK/api-load.pid" "$WORK/scorer-load.pid"
  echo "stopped (the dev API on 8000 and scorer on 8100 are not touched)"
  ;;
status)
  curl -s --max-time 3 "http://127.0.0.1:$API_PORT/api/v1/health" || echo "api down"; echo
  curl -s --max-time 3 "http://127.0.0.1:$SCORER_PORT/health" | head -c 400 || echo "scorer down"; echo
  ;;
esac
