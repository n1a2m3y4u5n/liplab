"""운영자(사업자) 정보: 약관·처리방침에 들어가는 빈칸 값을 이 파일 한 곳에서만 채워요.

값이 비어 있으면 그 줄은 화면에서 빠지고(문장 속 값은 자연스러운 말로 대신), 채우면 두 문서 모두 바로 바뀌어요.
채우는 법: 아래 OPERATOR 에 문자열을 적거나, 서버 환경변수 LIPLAB_LEGAL_<이름 대문자>(예: LIPLAB_LEGAL_COMPANY)로 넣어요.
문의 이메일은 지원 메일(LIPLAB_SUPPORT_EMAIL)을 그대로 써요. 보호책임자 이름이 비면 '지원 메일로 문의'로 이어져요.
"""
from __future__ import annotations

import os
import re

from ...config import Settings

OPERATOR: dict[str, str] = {
    "company": "",  # 상호
    "ceo": "",  # 대표자 이름
    "biz_no": "",  # 사업자등록번호
    "mail_order_no": "",  # 통신판매업 신고번호(유료를 시작하기 전에 신고)
    "address": "",  # 사업장 주소
    "phone": "",  # 고객 문의 전화
    "officer": "남윤수 (운영자)",  # 개인정보 보호책임자 이름·직책
    "officer_phone": "",  # 보호책임자 전화
}

_TOKEN = re.compile(r"\{\{([a-z_]+)(?:\|([^}]*))?\}\}")
_LINE = re.compile(r'<p data-(k|empty)="([a-z_ ]+)">(.*?)</p>\n?', re.S)


def value(key: str) -> str:
    if key == "email":
        return Settings().support_email.strip()
    return (os.environ.get(f"LIPLAB_LEGAL_{key.upper()}") or OPERATOR.get(key, "")).strip()


def fill(text: str) -> str:
    """``<p data-k="a b">`` 는 a·b 중 하나라도 비면 통째로 빼고, ``<p data-empty="a">`` 는 a 가 비어 있을 때만 보이고(데모 기간 한 문장), ``{{key|기본말}}`` 은 값이 있으면 값, 없으면 기본말."""
    def line(m: re.Match[str]) -> str:
        keys = m.group(2).split()
        show = all(value(k) for k in keys) if m.group(1) == "k" else not any(value(k) for k in keys)
        return f"<p>{m.group(3)}</p>\n" if show else ""

    def token(m: re.Match[str]) -> str:
        return value(m.group(1)) or (m.group(2) or "")

    return _TOKEN.sub(token, _LINE.sub(line, text))
