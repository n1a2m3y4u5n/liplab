"""Public legal pages: ``/terms`` (이용약관), ``/privacy`` (개인정보 처리방침), each with a version history.

Plain server-rendered HTML without the app shell (no menu, no tabs): the app, the login screen and the store listing
open these in a new tab. No script and no inline style (the API's CSP is ``default-src 'self'``), light only, printable.

The texts live as HTML fragments in ``texts/<doc>-<version>.html``. Each ``<h2 id="...">`` becomes a table-of-contents
entry. A new version is a new file plus one line in ``VERSIONS``; old files stay so ``/terms/<version>`` keeps working.
"""
from __future__ import annotations

import html
import re
from dataclasses import dataclass
from datetime import date
from functools import cache
from pathlib import Path

from fastapi import APIRouter, HTTPException
from fastapi.responses import HTMLResponse, PlainTextResponse

from .operator_info import fill

router = APIRouter(include_in_schema=False)
TEXTS = Path(__file__).parent / "texts"


@dataclass(frozen=True)
class Version:
    key: str  # "2026-12-15" (같은 날 또 고치면 "2026-12-15-2"): the URL segment and the file suffix
    effective: date  # 시행일
    note: str = ""  # what changed, one line (shown in the history list)


@dataclass(frozen=True)
class Doc:
    slug: str
    title: str
    versions: tuple[Version, ...]  # oldest first; the last one is the current version

    @property
    def current(self) -> Version:
        return self.versions[-1]

    def find(self, key: str) -> Version | None:
        return next((v for v in self.versions if v.key == key), None)

    def text(self, v: Version) -> str:
        return fill(_read(f"{self.slug}-{v.key}.html"))


DOCS: dict[str, Doc] = {
    "terms": Doc("terms", "이용약관", (
        Version("2026-12-15", date(2026, 12, 15), "처음 만든 약관"),
        Version("2026-12-15-2", date(2026, 12, 15), "경미한 변경: 내 기록을 받는 방법을 앱의 내려받기 줄에서 문의하기 요청으로 바꿈"),
        Version("2026-12-15-3", date(2026, 12, 15), "랭킹전 별명·기록에 관한 이용자의 의무를 적음(처리방침 3판과 함께)"),
        Version("2026-12-17", date(2026, 12, 17), "AI 코치가 하는 일과 한도를 생성형 AI 조항에 적음(처리방침 4판과 함께)"),
    )),
    "privacy": Doc("privacy", "개인정보 처리방침", (
        Version("2026-12-15", date(2026, 12, 15), "처음 만든 처리방침"),
        Version("2026-12-15-2", date(2026, 12, 15), "경미한 변경: 사용 기록 동의 철회 방법을 설정에서 문의하기로 바꾸고, 내 기록 받아 보기를 문의 요청으로 바꿈"),
        Version("2026-12-15-3", date(2026, 12, 15), "랭킹전 순위를 서버에서 매기게 되어 랭킹전 기록·별명의 목적·항목·보유 기간을 적음"),
        Version("2026-12-17", date(2026, 12, 17), "AI 코치를 만들어 코치 대화·연습 요약의 Anthropic(미국) 국외 이전과 보관 기간(30일)을 적음"),
    )),
}
OTHER = {"terms": "privacy", "privacy": "terms"}

_H2 = re.compile(r'<h2 id="([a-z0-9-]+)">(.*?)</h2>', re.S)
_KEY = re.compile(r"^\d{4}-\d{2}-\d{2}(-\d+)?$")  # 같은 날 다시 고치면 -2, -3 을 붙인다


@cache
def _read(name: str) -> str:
    return (TEXTS / name).read_text(encoding="utf-8")


def _day(d: date) -> str:
    return f"{d.year}년 {d.month}월 {d.day}일"


def _vday(v: Version) -> str:
    """시행일 글자. 같은 날 다시 고친 판(-2 ...)은 '2판'을 붙여 구분한다"""
    n = v.key.rsplit("-", 1)[1] if v.key.count("-") > 2 else ""
    return f"{_day(v.effective)}{f' {n}판' if n else ''}"


_TABLE = re.compile(r"<table>(.*?)</table>", re.S)
_TH = re.compile(r"<th[^>]*>(.*?)</th>", re.S)
_TR = re.compile(r"<tr>(.*?)</tr>", re.S)


def label_cells(body: str) -> str:
    """Give every body cell its column name (``data-label``) so a narrow screen can stack a row as labelled lines."""
    def one(m: re.Match[str]) -> str:
        inner = m.group(1)
        heads = [re.sub(r"<[^>]+>", "", h).strip() for h in _TH.findall(inner)]

        def row(r: re.Match[str]) -> str:
            cells = iter(heads)
            return "<tr>" + re.sub(r"<td>", lambda _m: f'<td data-label="{html.escape(next(cells, ""))}">', r.group(1)) + "</tr>"

        return "<table>" + _TR.sub(lambda r: row(r) if "<td>" in r.group(1) else r.group(0), inner) + "</table>"

    return _TABLE.sub(one, body)


def toc(body: str) -> list[tuple[str, str]]:
    return [(m.group(1), re.sub(r"<[^>]+>", "", m.group(2)).strip()) for m in _H2.finditer(body)]


_SHELL = """<!doctype html>
<html lang="ko">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{title} · 립랩</title>
<meta name="description" content="{desc}">
<link rel="stylesheet" href="/legal/legal.css">
</head>
<body>
<a class="skip" href="#doc">본문 바로가기</a>
<header class="top"><div class="wrap"><a class="brand" href="/">립랩</a><nav aria-label="법적 고지"><a href="/terms"{t_cur}>이용약관</a><a href="/privacy"{p_cur}>개인정보 처리방침</a><a href="/contact"{c_cur}>문의하기</a></nav></div></header>
<main class="wrap" id="doc">
{body}
</main>
<footer class="foot"><div class="wrap"><p>립랩은 듣기·말하기 연습 앱이에요. 의료기기가 아니며 진단이나 치료를 하지 않아요.</p><p><a href="/terms">이용약관</a> · <a href="/privacy"><strong>개인정보 처리방침</strong></a> · <a href="/contact">문의하기</a> · <a href="/account/delete">계정 삭제</a></p></div></footer>
</body>
</html>
"""


def shell(title: str, body: str, *, current: str = "", desc: str = "", status: int = 200) -> HTMLResponse:
    cur = ' aria-current="page"'
    page = _SHELL.format(
        title=html.escape(title), desc=html.escape(desc or title), body=body,
        t_cur=cur if current == "terms" else "", p_cur=cur if current == "privacy" else "", c_cur=cur if current == "contact" else "",
    )
    return HTMLResponse(page, status_code=status, headers={"Cache-Control": "no-cache"})


def render_doc(doc: Doc, v: Version) -> HTMLResponse:
    body = label_cells(doc.text(v))
    is_current = v == doc.current
    items = "".join(f'<li><a href="#{i}">{html.escape(t)}</a></li>' for i, t in toc(body))
    old = "" if is_current else (
        f'<p class="old" role="note">이 글은 지난 판이에요. 지금 적용되는 판은 '
        f'<a href="/{doc.slug}">{_vday(doc.current)} 시행 {doc.title}</a>이에요.</p>'
    )
    history = f'<a href="/{doc.slug}/history">{"지난 판 보기" if len(doc.versions) > 1 else "판 기록"}</a>'
    head = (
        f'<div class="doc-head"><h1>{doc.title}</h1>'
        f'<p class="meta"><span>시행일 <time datetime="{v.effective.isoformat()}">{_vday(v)}</time></span>'
        f'<span>{history}</span></p></div>{old}'
    )
    nav = f'<nav class="toc" aria-labelledby="toc-h"><h2 class="toc-h" id="toc-h">차례</h2><ol>{items}</ol></nav>'
    cut = body.find("<h2 ")
    intro, rest = (body[:cut], body[cut:]) if cut > 0 else ("", body)
    article = f'<article class="doc">{rest}</article>'
    other = DOCS[OTHER[doc.slug]]
    tail = f'<p class="next">함께 읽어 주세요: <a href="/{other.slug}">{other.title}</a></p>'
    intro_html = f'<div class="doc doc-intro">{intro}</div>' if intro.strip() else ""
    return shell(doc.title, head + intro_html + nav + article + tail, current=doc.slug, desc=f"립랩 {doc.title} ({_vday(v)} 시행)")


def render_history(doc: Doc) -> HTMLResponse:
    rows = []
    for v in reversed(doc.versions):
        label = "지금 적용" if v == doc.current else "지난 판"
        href = f"/{doc.slug}" if v == doc.current else f"/{doc.slug}/{v.key}"
        rows.append(f'<li><a href="{href}">{_vday(v)} 시행</a> <span class="tag">{label}</span>'
                    f'{f"<br><span class=\"note\">{html.escape(v.note)}</span>" if v.note else ""}</li>')
    body = (
        f'<div class="doc-head"><h1>{doc.title} 판 기록</h1>'
        f'<p class="meta"><span>바뀔 때마다 지난 판을 여기 남겨 둬요.</span></p></div>'
        f'<ol class="versions">{"".join(rows)}</ol>'
        f'<p class="next"><a href="/{doc.slug}">지금 적용되는 {doc.title}로</a></p>'
    )
    return shell(f"{doc.title} 판 기록", body, current=doc.slug)


@router.get("/terms", response_class=HTMLResponse)
async def terms_page() -> HTMLResponse:
    d = DOCS["terms"]
    return render_doc(d, d.current)


@router.get("/privacy", response_class=HTMLResponse)
async def privacy_page() -> HTMLResponse:
    d = DOCS["privacy"]
    return render_doc(d, d.current)


def _history(slug: str):
    async def handler() -> HTMLResponse:
        return render_history(DOCS[slug])
    return handler


def _version(slug: str):
    async def handler(key: str) -> HTMLResponse:
        doc = DOCS[slug]
        v = doc.find(key) if _KEY.match(key) else None
        if v is None:
            raise HTTPException(404)
        return render_doc(doc, v)
    return handler


for _slug in DOCS:  # explicit paths per document (no catch-all that could shadow /account/... or /api/...)
    router.add_api_route(f"/{_slug}/history", _history(_slug), methods=["GET"], response_class=HTMLResponse)
    router.add_api_route(f"/{_slug}/{{key}}", _version(_slug), methods=["GET"], response_class=HTMLResponse)


@router.get("/legal/legal.css")
async def legal_css() -> PlainTextResponse:
    return PlainTextResponse(_read("legal.css"), media_type="text/css; charset=utf-8", headers={"Cache-Control": "public, max-age=3600"})
