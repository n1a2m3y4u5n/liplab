"""계정 운영 명령. 서버는 메일을 보내지 않으므로(사장님 결정 2026-12-14), 비밀번호를 잊은 분께는 운영자가 링크를 만들어
지원 메일함에서 답장으로 보낸다.

  python -m liplab_api.tools.account reset-link <가입 이메일>

순서: 문의하기로 온 '비밀번호를 잊었어요'의 보낸 주소가 가입 이메일과 같은지 먼저 확인한다(다른 주소로 온 요청에는 만들지 않는다).
링크는 24시간, 한 번만 쓸 수 있다(비밀번호가 바뀌면 바로 못 쓴다). 링크 자체가 비밀이니 메일 답장 말고 다른 곳에 붙이지 않는다.
LIPLAB_DATABASE_URL 과 키를 서버와 같게 둔다(desk: secrets\api.env).
"""
from __future__ import annotations

import argparse
import asyncio
import sys

from ..config import Settings
from ..db import make_engine, make_sessionmaker
from ..modules.auth.service import RESET_TTL_H, find_user, make_reset_token
from ..security.crypto import blind_index


def reset_url(settings: Settings, token: str) -> str:
    path = settings.oauth_app_base.strip("/")
    base = settings.public_base_url.rstrip("/") + "/" + (path + "/" if path else "")
    return f"{base}#/auth/reset?token={token}"


async def reset_link(settings: Settings, email: str) -> str | None:
    engine = make_engine(settings.database_url, pool_size=1, max_overflow=0)
    try:
        async with make_sessionmaker(engine)() as db:
            user = await find_user(db, blind_index(settings.bidx_key_bytes, email))
            if user is None or user.status != "active" or not user.password_hash:
                return None
            return reset_url(settings, make_reset_token(settings, user))
    finally:
        await engine.dispose()


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(prog="liplab_api.tools.account")
    sub = ap.add_subparsers(dest="cmd", required=True)
    sub.add_parser("reset-link").add_argument("email")
    args = ap.parse_args(argv)
    url = asyncio.run(reset_link(Settings(), args.email.strip()))
    if url is None:
        print("이 이메일로 비밀번호 로그인하는 계정이 없어요(없는 계정, 소셜 로그인만 쓰는 계정, 삭제 중인 계정).", file=sys.stderr)
        return 1
    print(f"아래 링크를 답장에 붙여 보내 주세요. {RESET_TTL_H}시간 안에 한 번만 쓸 수 있어요.\n{url}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
