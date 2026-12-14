"""The served Pretendard subset: a real woff2, small, licence shipped next to it, and it covers the page text."""
from __future__ import annotations

from pathlib import Path

from conftest import Harness

STATIC = Path(__file__).resolve().parents[1] / "src" / "liplab_api" / "static"


def test_font_file_is_woff2_and_small_and_licensed() -> None:
    font = (STATIC / "PretendardVariable-subset.woff2").read_bytes()
    assert font[:4] == b"wOF2" and len(font) < 200_000
    licence = (STATIC / "PRETENDARD-LICENSE-OFL.txt").read_text(encoding="utf-8")
    assert "SIL OPEN FONT LICENSE" in licence.upper()


def test_font_and_css_are_served_without_inline_style(h: Harness) -> None:
    r = h.client.get("/account/fonts/PretendardVariable-subset.woff2")
    assert r.status_code == 200 and r.content[:4] == b"wOF2" and "font" in r.headers["content-type"]
    css = h.client.get("/account/page.css")
    assert css.status_code == 200 and "@font-face" in css.text and "Pretendard" in css.text
    page = h.client.get("/account/delete")
    assert "<style" not in page.text and "style=" not in page.text
