#!/usr/bin/env python3
"""fly 비밀값을 만들어 `flyctl secrets import --app liplab-next --stage` 표준입력으로 바로 넘긴다.

  python deploy/gen-secrets.py            # 만들어서 flyctl 에 넘김(화면·파일에 값이 남지 않음)
  python deploy/gen-secrets.py --dry-run  # 이름과 길이만 보여 줌(flyctl 안 부름)

- 키 형식은 apps/api/src/liplab_api/config.py 의 decode_key 와 같다: 무작위 32바이트, base64url, 패딩 없음.
- ANTHROPIC_API_KEY 는 apps/api/.env 에서 읽는다(없으면 건너뜀). 개발용 키(LIPLAB_KEK_V1 등)는 절대 가져오지 않는다.
- `--stage` 라서 다음 배포 때 적용된다(deploy 전에 실행). 이미 키가 있는 앱에 다시 돌리면 키가 바뀌어
  기존 계정이 깨지니, 기본값은 이미 있으면 멈춘다(`--force` 로만 덮어씀).
"""
from __future__ import annotations

import argparse
import base64
import os
import shutil
import subprocess
import sys
from pathlib import Path

APP = "liplab-next"
ENV_FILE = Path(__file__).resolve().parents[1] / "apps" / "api" / ".env"


def new_key() -> str:
    return base64.urlsafe_b64encode(os.urandom(32)).decode().rstrip("=")


def read_env_value(name: str) -> str | None:
    try:
        for line in ENV_FILE.read_text(encoding="utf-8-sig").splitlines():
            line = line.strip()
            if line.startswith(f"{name}="):
                v = line.split("=", 1)[1].strip().strip('"').strip("'")
                return v or None
    except OSError:
        pass
    return None


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--dry-run", action="store_true")
    ap.add_argument("--app", default=APP, help="대상 fly 앱(기본 liplab-next)")
    ap.add_argument("--force", action="store_true", help="이미 있는 KEK·BIDX·IP_HMAC 를 새 값으로 덮어씀(계정이 깨짐)")
    args = ap.parse_args()
    app = args.app

    flyctl = shutil.which("flyctl") or shutil.which("fly")
    if not args.dry_run and not flyctl:
        print("flyctl 을 찾지 못했어요.", file=sys.stderr)
        return 2

    if not args.dry_run and not args.force:
        listed = subprocess.run([flyctl, "secrets", "list", "--app", app], capture_output=True, text=True, encoding="utf-8", errors="replace")
        if listed.returncode == 0 and "LIPLAB_KEK_V1" in (listed.stdout or ""):
            print("이미 LIPLAB_KEK_V1 이 있어요. 키를 새로 만들면 기존 계정이 깨져요(--force 로만 덮어써요).", file=sys.stderr)
            return 3

    pairs: dict[str, str] = {
        "LIPLAB_KEK_ACTIVE": "v1",
        "LIPLAB_KEK_V1": new_key(),
        "LIPLAB_BIDX_KEY": new_key(),
        "LIPLAB_IP_HMAC_KEY": new_key(),
    }
    anthropic = read_env_value("ANTHROPIC_API_KEY") or os.environ.get("ANTHROPIC_API_KEY")
    if anthropic:
        pairs["ANTHROPIC_API_KEY"] = anthropic
    else:
        print("ANTHROPIC_API_KEY 를 못 찾았어요: 건너뜀(문장 만들기만 꺼짐)", file=sys.stderr)

    if args.dry_run:
        for k, v in pairs.items():
            print(f"{k}: {len(v)}자")
        return 0

    payload = "".join(f"{k}={v}\n" for k, v in pairs.items())
    done = subprocess.run([flyctl, "secrets", "import", "--app", app, "--stage"], input=payload, text=True, encoding="utf-8")
    del payload, pairs
    if done.returncode != 0:
        print("flyctl secrets import 가 실패했어요.", file=sys.stderr)
        return done.returncode
    print("비밀값을 올려 뒀어요(staged). 다음 deploy 때 적용돼요.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
