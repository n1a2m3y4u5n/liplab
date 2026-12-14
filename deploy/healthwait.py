"""채점기 /health 가 ready 면 종료 코드 0, 아니면 1. start.sh 가 쓴다."""
import json
import os
import urllib.request

url = os.environ.get("LIPLAB_SCORER_URL", "http://127.0.0.1:8100").rstrip("/") + "/health"
try:
    body = json.load(urllib.request.urlopen(url, timeout=2))
    raise SystemExit(0 if body.get("ready") is True else 1)  # the scorer says status "ok" and ready true once warmed up
except SystemExit:
    raise
except Exception:
    raise SystemExit(1)
