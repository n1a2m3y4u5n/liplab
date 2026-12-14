"""Public contact page ``/contact``: for people who are not signed in (the login screen links here in a new tab).

Signed-in people keep using the in-app inquiry screen (#/help/contact). A message sent here becomes the same support
ticket as an anonymous ``POST /api/v1/support/tickets`` (encrypted email, title and body, same retention, same staff
reply: the operator writes back by hand from the support mailbox, the server sends no mail; the email is required
here because there is no app account to read the answer in). No script, no inline style.

Spam limits, all server side because the page has no script:
  * the IP bucket the support API uses (``support.create.ip``) and one per address (``support.create.email``)
  * a signed form stamp: a form sent less than ``MIN_FILL`` after it was served, or older than ``MAX_AGE``, is refused
  * a hidden field people never see (``website``): when it has text, the answer looks like success but nothing is kept
  * the same Origin / Sec-Fetch-Site check as the other public forms, and a 16 KiB body cap
"""
from __future__ import annotations

import hashlib
import hmac
import html
import time
from urllib.parse import parse_qs, quote

from fastapi import APIRouter, Depends, Request
from fastapi.responses import HTMLResponse
from pydantic import ValidationError

from ...config import Settings
from ...deps import Ctx, get_anon_ctx
from ...errors import AppError
from ...security.crypto import blind_index
from ...security.csrf import check_origin_if_present
from ...security.edge import read_capped
from ...security.ratelimit import ip_subject
from ..support.schemas import TicketCreateIn
from ..support.service import create_ticket
from .pages import shell

router = APIRouter(include_in_schema=False)

MIN_FILL = 3.0  # seconds: faster than any person types an email and a message
MAX_AGE = 24 * 3600
CATEGORIES = [("account", "로그인·계정"), ("usage", "사용 방법"), ("bug", "오류 신고"), ("suggestion", "의견·제안"), ("other", "그 밖의 문의")]


def form_stamp(settings: Settings, issued: int) -> str:
    mac = hmac.new(settings.ip_hmac_key_bytes, f"contact-form|{issued}".encode(), hashlib.sha256).hexdigest()[:32]
    return f"{issued}.{mac}"


def stamp_ok(settings: Settings, stamp: str, now: float | None = None) -> bool:
    issued_s, _, mac = stamp.partition(".")
    if not issued_s.isdigit() or not mac:
        return False
    if not hmac.compare_digest(form_stamp(settings, int(issued_s)), stamp):
        return False
    age = (time.time() if now is None else now) - int(issued_s)
    return MIN_FILL <= age <= MAX_AGE


# 지원 메일(사장님 2026-12-14). 서버는 메일을 보내지 않고, 운영자가 이 주소에서 직접 답한다.
SUPPORT_EMAIL = "namyunsu1001@naver.com"
_MAILTO = f"mailto:{SUPPORT_EMAIL}?subject={quote('[립랩 문의] 웹')}"


def _form(settings: Settings, *, error: str = "", values: dict[str, str] | None = None) -> str:
    v = {k: html.escape(x) for k, x in (values or {}).items()}
    cat = v.get("category", "")
    options = "".join(f'<option value="{k}"{" selected" if k == cat else ""}>{label}</option>' for k, label in CATEGORIES)
    err = f'<p class="error" role="alert">{error}</p>' if error else ""
    return f"""<div class="doc-head"><h1>문의하기</h1>
<p class="meta"><span>로그인하지 않아도 보낼 수 있어요. 답은 운영자가 지원 메일에서 적어 주신 이메일로 직접 보내요.</span></p></div>
<div class="doc">
<p class="lead">로그인한 뒤라면 앱 안의 <strong>문의하기</strong>로 보내는 편이 좋아요. 보낸 문의와 답을 앱에서 다시 볼 수 있어요.</p>
{err}
<form class="form" method="post" action="/contact" novalidate>
<input type="hidden" name="stamp" value="{form_stamp(settings, int(time.time()))}">
<label for="category">무엇에 관한 문의인가요?</label>
<select id="category" name="category" required>{options}</select>
<label for="email">답을 받을 이메일<span class="hint">로그인하지 않은 문의는 이 주소로만 답할 수 있어요. 없으면 답을 받을 수 없어요.</span></label>
<input id="email" name="email" type="email" inputmode="email" autocomplete="email" maxlength="254" required value="{v.get("email", "")}">
<label for="title">제목</label>
<input id="title" name="title" type="text" maxlength="120" required value="{v.get("title", "")}">
<label for="body">내용<span class="hint">어떤 화면에서 무엇을 하다가 그랬는지 적어 주시면 빨리 도와드릴 수 있어요. 2,000자까지 적을 수 있어요.</span></label>
<textarea id="body" name="body" maxlength="2000" required>{v.get("body", "")}</textarea>
<div class="trap" aria-hidden="true"><label for="website">이 칸은 비워 두세요</label><input id="website" name="website" type="text" tabindex="-1" autocomplete="off"></div>
<div class="box small"><p><strong>문의에 쓰는 개인정보</strong></p>
<p>이메일·제목·내용을 문의에 답하는 데만 쓰고, 암호화해 보관해요. 서버가 메일을 보내지는 않아요. 문의를 받은 날부터 3년이 지나면 지워요. 자세한 내용은 <a href="/privacy#collect">개인정보 처리방침</a>에 있어요.</p></div>
<button type="submit">문의 보내기</button>
</form>
<p class="small">계정 삭제는 <a href="/account/delete">계정 삭제</a> 화면에서 로그인한 뒤 바로 할 수 있어요.</p>
<p class="small">메일로 직접 문의하기: <a class="addr" href="{html.escape(_MAILTO)}">{SUPPORT_EMAIL}</a></p>
</div>"""


def _done(ticket_no: str | None) -> str:
    num = f'<p>접수 번호 <span class="num">{html.escape(ticket_no)}</span></p>' if ticket_no else ""
    return f"""<div class="doc-head"><h1>문의를 받았어요</h1></div>
<div class="done" role="status">{num}
<p>운영자가 지원 메일({SUPPORT_EMAIL})에서 적어 주신 이메일로 직접 답해요. 며칠 걸릴 수 있어요. 답이 안 보이면 스팸함도 봐 주세요.</p></div>
<p><a href="/contact">다른 문의 보내기</a></p>"""


@router.get("/contact", response_class=HTMLResponse)
async def contact_page(request: Request) -> HTMLResponse:
    settings: Settings = request.app.state.settings
    category = request.query_params.get("category", "")
    return shell("문의하기", _form(settings, values={"category": category if category in dict(CATEGORIES) else ""}), current="contact")


@router.post("/contact", response_class=HTMLResponse)
async def contact_submit(request: Request, ctx: Ctx = Depends(get_anon_ctx)) -> HTMLResponse:
    settings = ctx.settings
    check_origin_if_present(request, settings)
    raw = (await read_capped(request, 16 * 1024)).decode("utf-8", errors="ignore")
    form = {k: (vals[0] if vals else "") for k, vals in parse_qs(raw, keep_blank_values=True).items()}
    values = {k: form.get(k, "") for k in ("category", "email", "title", "body")}

    def again(message: str, status: int) -> HTMLResponse:
        return shell("문의하기", _form(settings, error=message, values=values), current="contact", status=status)

    if form.get("website"):  # filled by a bot: look done, keep nothing
        return shell("문의를 받았어요", _done(None), current="contact")
    if not stamp_ok(settings, form.get("stamp", "")):
        return again("잠시 뒤에 다시 보내 주세요. 화면을 오래 열어 두었다면 새로 고친 뒤 보내 주세요.", 400)
    try:
        body = TicketCreateIn(email=values["email"], category=values["category"] or "other",
                              title=values["title"].strip(), body=values["body"].strip())
    except ValidationError as exc:
        fields = {str(e["loc"][0]) for e in exc.errors() if e.get("loc")}
        msg = "이메일 주소를 다시 확인해 주세요. 예: name@example.com" if "email" in fields else "제목과 내용을 적어 주세요."
        return again(msg, 422)
    if body.email is None:  # 로그인 전 문의는 앱에서 답을 볼 수 없어 이메일이 꼭 필요해요
        return again("이메일 주소를 다시 확인해 주세요. 예: name@example.com", 422)
    limiter = request.app.state.limiter
    try:
        limiter.check("support.create.ip", ip_subject(ctx.ip))
        limiter.check("support.create.email", blind_index(settings.bidx_key_bytes, body.email))
        ticket, _token = await create_ticket(
            ctx, user_id=None, email=body.email, category=body.category, title=body.title, body=body.body,
            attachments=[], include_app_info=False, app_info=None,
        )
    except AppError as exc:
        if exc.status == 429:
            return again("문의가 많이 들어왔어요. 잠시 뒤에 다시 보내 주세요.", 429)
        if exc.status == 422:
            return again("제목과 내용을 적어 주세요.", 422)
        raise
    return shell("문의를 받았어요", _done(ticket.ticket_no), current="contact")
