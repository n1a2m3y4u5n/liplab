"""The few public server-rendered pages (account deletion, email confirmation): one shell, one stylesheet, one font.

Plain HTML, no script and no inline style (the API's CSP is ``default-src 'self'``), light only, no images, Pretendard
served from here (subset of the OFL-licensed variable font, see ``static/``)."""
from __future__ import annotations

from pathlib import Path

from fastapi import APIRouter
from fastapi.responses import HTMLResponse, PlainTextResponse, Response

router = APIRouter(include_in_schema=False)
STATIC = Path(__file__).parent / "static"
FONT_FILE = "PretendardVariable-subset.woff2"

_PAGE = """<!doctype html>
<html lang="ko">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>{title} · 립랩</title>
<link rel="stylesheet" href="/account/page.css">
</head>
<body>
<main>
<header><p class="brand">립랩</p><h1>{title}</h1></header>
{body}
</main>
</body>
</html>
"""

_CSS = """@font-face{font-family:"Pretendard Variable";src:url("/account/fonts/PretendardVariable-subset.woff2") format("woff2-variations");font-weight:100 900;font-display:swap}
:root{--ground:#f3f5f4;--surface:#ffffff;--ink:#121417;--ink-2:#4b5058;--border:#dfe3e5;--control:#767d85;--primary:#14171a;--primary-hover:#262b31;--accent-ink:#0a5560;--focus:#0f6b78;--retry-ink:#121417;--retry-bg:#f7f8f8}
*{box-sizing:border-box}
html{-webkit-text-size-adjust:100%}
body{margin:0;background:var(--ground);color:var(--ink);font-family:"Pretendard Variable",Pretendard,-apple-system,"Apple SD Gothic Neo","Noto Sans KR","Malgun Gothic",sans-serif;font-size:1.125rem;line-height:1.6;font-weight:400}
main{max-width:40rem;margin:0 auto;padding:1.5rem 1rem 3rem}
header{padding:1rem 0 .5rem}
.brand{margin:0;font-weight:760;font-size:1.125rem;letter-spacing:-.01em}
h1{margin:.25rem 0 0;font-size:1.75rem;line-height:1.3;font-weight:760;letter-spacing:-.01em}
section{background:var(--surface);border:1px solid var(--border);border-radius:14px;padding:1.25rem;margin:1rem 0}
h2{margin:0 0 .5rem;font-size:1.25rem;line-height:1.4;font-weight:650}
p{margin:.5rem 0}
ul{margin:.5rem 0;padding-left:1.25rem}
li{margin:.25rem 0}
label{display:block;margin:1rem 0 .5rem;font-weight:500}
input{display:block;width:100%;min-height:3.5rem;padding:.5rem .875rem;font:inherit;color:var(--ink);background:var(--surface);border:1px solid var(--control);border-radius:8px}
button{display:block;width:100%;min-height:3.5rem;margin-top:1rem;padding:.5rem 1rem;font:inherit;font-weight:650;color:#fff;background:var(--primary);border:0;border-radius:8px;cursor:pointer}
button:hover{background:var(--primary-hover)}
a{color:var(--accent-ink);text-underline-offset:.2em}
a,input,button{outline-offset:2px}
a:focus-visible,input:focus-visible,button:focus-visible{outline:3px solid var(--focus)}
.note{color:var(--ink-2);font-size:1rem}
.error{padding:.75rem 1rem;border:1px solid var(--control);border-radius:8px;background:var(--retry-bg);color:var(--retry-ink)}
@media (min-width:600px){main{padding:2.5rem 1.5rem 4rem}section{padding:1.5rem}h1{font-size:2rem}button{width:auto;min-width:14rem}}
@media (forced-colors:active){button,input,section{border:1px solid CanvasText}}
"""




def page(body: str, status: int = 200, title: str = "계정 삭제 요청") -> HTMLResponse:
    return HTMLResponse(_PAGE.format(body=body, title=title), status_code=status)


@router.get("/account/page.css")
async def page_css() -> PlainTextResponse:
    return PlainTextResponse(_CSS, media_type="text/css; charset=utf-8", headers={"Cache-Control": "public, max-age=3600"})


@router.get(f"/account/fonts/{FONT_FILE}")
async def page_font() -> Response:
    data = (STATIC / FONT_FILE).read_bytes()
    return Response(data, media_type="font/woff2", headers={"Cache-Control": "public, max-age=31536000, immutable"})
