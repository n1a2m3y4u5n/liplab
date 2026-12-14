"""Public legal pages (/terms, /privacy with version history) and the signed-out contact page (/contact)."""
from __future__ import annotations

import re
import time
from pathlib import Path

from conftest import Harness

from liplab_api.modules.legal import contact as contact_mod
from liplab_api.modules.legal.pages import DOCS, TEXTS, toc

STATIC = Path(__file__).resolve().parents[1] / "src" / "liplab_api" / "static"
FORM = {"Content-Type": "application/x-www-form-urlencoded"}
EMOJI = re.compile(r"[\U0001F300-\U0001FAFF☀-➿]")


def _plain(r) -> str:  # noqa: ANN001
    assert r.status_code == 200 and r.headers["content-type"].startswith("text/html")
    html = r.text
    assert "<script" not in html.lower() and "style=" not in html.lower() and "<style" not in html.lower()
    assert "default-src 'self'" in r.headers["content-security-policy"]
    assert not EMOJI.search(html)
    return html


def test_terms_and_privacy_are_standalone_documents_with_toc_and_date(h: Harness) -> None:
    for slug, must in (("terms", ("제1조 목적", "의료기기가 아니며", "부칙")),
                       ("privacy", ("개인정보 보호책임자", "국외 이전", "민감정보", "만 14세 미만", "사용 기록", "118"))):
        html = _plain(h.client.get(f"/{slug}"))
        for m in must:
            assert m in html, (slug, m)
        assert "시행일" in html and "2026년 12월 15일" in html
        ids = [i for i, _ in toc(DOCS[slug].text(DOCS[slug].current))]
        assert len(ids) >= 15 and len(set(ids)) == len(ids)
        for i in ids:  # every table-of-contents entry points at a heading on the page
            assert f'href="#{i}"' in html and f'id="{i}"' in html
        # no app shell: no tab bar or side menu markup, and a print-friendly stylesheet
        assert "n-tab" not in html and "n-side" not in html and '/legal/legal.css' in html
        assert f'href="/{slug}/history"' in html


def test_banned_words_do_not_appear_as_claims(h: Harness) -> None:
    for slug in ("terms", "privacy"):
        html = h.client.get(f"/{slug}").text
        assert "청력 개선" not in html and "정상 청력" not in html
        # '진단'·'치료' appear only in negations ("진단이나 치료를 하지 않")
        for word in ("진단", "치료"):
            for m in re.finditer(word, html):
                window = html[m.start(): m.start() + 40]
                assert "않" in window, (slug, window)


def test_history_and_old_versions(h: Harness) -> None:
    for slug, doc in DOCS.items():
        html = _plain(h.client.get(f"/{slug}/history"))
        assert "판 기록" in html and "지금 적용" in html
        assert h.client.get(f"/{slug}/{doc.current.key}").status_code == 200
        assert h.client.get(f"/{slug}/1999-01-01").status_code == 404
        assert h.client.get(f"/{slug}/..%2fsecret").status_code == 404
    assert h.client.get("/account/delete").status_code == 200  # the explicit routes do not shadow other pages


def test_stylesheet_and_font_cover_every_character(h: Harness) -> None:
    css = h.client.get("/legal/legal.css")
    assert css.status_code == 200 and css.headers["content-type"].startswith("text/css")
    assert "@media print" in css.text and "gradient" not in css.text and "prefers-color-scheme" not in css.text
    from fontTools.ttLib import TTFont

    cmap = TTFont(str(STATIC / "PretendardVariable-subset.woff2")).getBestCmap()
    text = "".join(f.read_text(encoding="utf-8") for f in TEXTS.glob("*.html"))
    text += h.client.get("/contact").text
    missing = {c for c in text if ord(c) > 0x7F and not c.isspace() and ord(c) not in cmap}
    assert not missing, f"run scripts/make_font_subset.py: {''.join(sorted(missing))}"


def _send(h: Harness, **over: str):  # noqa: ANN202
    settings = h.client.app.state.settings  # type: ignore[attr-defined]
    data = {"stamp": contact_mod.form_stamp(settings, int(time.time()) - 10), "category": "account",
            "email": "visitor@example.com", "title": "로그인이 안 돼요", "body": "카카오로 시작하기를 눌러도 돌아와요", "website": ""}
    data.update(over)
    from urllib.parse import urlencode

    return h.client.post("/contact", content=urlencode(data).encode(), headers=FORM)


def test_contact_page_sends_an_anonymous_ticket(h: Harness) -> None:
    html = _plain(h.client.get("/contact?category=bug"))
    assert 'action="/contact"' in html and 'name="website"' in html and '<option value="bug" selected>' in html
    r = _send(h)
    assert r.status_code == 200 and "문의를 받았어요" in r.text and "LP-" in r.text
    rows = h.sql("SELECT user_id, category FROM support_tickets")
    assert rows == [(None, "account")]
    assert b"visitor@example.com" not in h.raw_bytes()  # stored encrypted


def test_contact_spam_guards(h: Harness) -> None:
    settings = h.client.app.state.settings  # type: ignore[attr-defined]
    # bot filled the hidden field: looks done, nothing kept
    r = _send(h, website="http://spam.example")
    assert r.status_code == 200 and "문의를 받았어요" in r.text
    # sent instantly after loading, forged or expired stamp
    assert _send(h, stamp=contact_mod.form_stamp(settings, int(time.time()))).status_code == 400
    assert _send(h, stamp="123.abc").status_code == 400
    assert _send(h, stamp=contact_mod.form_stamp(settings, int(time.time()) - 2 * 86400)).status_code == 400
    assert h.sql("SELECT count(*) FROM support_tickets")[0][0] == 0
    # bad input keeps what was typed
    bad = _send(h, email="nope")
    assert bad.status_code == 422 and "이메일 주소를 다시 확인" in bad.text and "로그인이 안 돼요" in bad.text
    # cross-site posts are refused
    assert h.client.post("/contact", content=b"x=1", headers={**FORM, "sec-fetch-site": "cross-site"}).status_code == 403
    # one address: 3 a day
    codes = [_send(h).status_code for _ in range(4)]
    assert codes[:3] == [200, 200, 200] and codes[3] == 429
    assert h.sql("SELECT count(*) FROM support_tickets")[0][0] == 3


def test_contact_escapes_what_was_typed(h: Harness) -> None:
    r = _send(h, email="bad", title='<img src=x onerror="a">')
    assert r.status_code == 422 and "<img src=x" not in r.text and "&lt;img" in r.text


def test_recorded_consent_version_matches_the_published_documents() -> None:
    from liplab_api.modules.auth.service import TERMS_VERSION

    assert DOCS["terms"].current.key == DOCS["privacy"].current.key == TERMS_VERSION


def test_public_html_pages_forbid_proxy_script_injection(h: Harness) -> None:
    for path in ("/terms", "/privacy", "/contact", "/terms/history", "/account/delete"):
        r = h.client.get(path)
        assert "no-transform" in r.headers["cache-control"], path
    assert "no-transform" not in h.client.get("/legal/legal.css").headers["cache-control"]


def test_contact_needs_an_email_and_sends_no_mail(h: Harness) -> None:
    r = _send(h, email="")  # signed out: there is no app account to read the answer in
    assert r.status_code == 422 and "이메일 주소를 다시 확인해 주세요" in r.text
    assert h.sql("SELECT count(*) FROM support_tickets")[0][0] == 0
    assert _send(h).status_code == 200
    assert h.sql("SELECT wants_email FROM support_tickets") == [(1,)]
    assert h.sql("SELECT count(*) FROM jobs WHERE kind = 'mail.send'")[0][0] == 0


def test_operator_blanks_never_show_and_filling_one_place_changes_both_documents(h: Harness, monkeypatch) -> None:  # noqa: ANN001
    for slug in ("terms", "privacy"):
        html = h.client.get(f"/{slug}").text
        assert "사장님 입력" not in html and "변호사 확인" not in html and 'class="fill"' not in html and "{{" not in html
        assert "namyunsu1001@naver.com" in html
    assert "상호:" not in h.client.get("/terms").text and "사업자등록번호" not in h.client.get("/terms").text
    assert "개인정보 보호책임자: 남윤수 (운영자)" in h.client.get("/privacy").text
    assert "데모 기간에는 개인이 운영하며 유료 서비스가 없습니다" in h.client.get("/terms").text
    monkeypatch.setenv("LIPLAB_LEGAL_COMPANY", "립랩 주식회사")
    monkeypatch.setenv("LIPLAB_LEGAL_OFFICER", "홍길동 대표")
    t, p = h.client.get("/terms").text, h.client.get("/privacy").text
    assert "상호: 립랩 주식회사" in t and "데모 기간에는" not in t and "이 약관은 립랩 주식회사(이하" in t
    assert "립랩 주식회사(이하" in p and "개인정보 보호책임자: 홍길동 대표" in p
