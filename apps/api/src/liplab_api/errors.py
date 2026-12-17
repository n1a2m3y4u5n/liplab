"""RFC 9457 problem responses (05-architecture §3.2).

Clients choose on-screen wording by ``code``; ``detail`` is a short, blame-free Korean fallback.
"""
from __future__ import annotations

import logging
from typing import Any

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from sqlalchemy.exc import TimeoutError as SATimeoutError
from starlette.exceptions import HTTPException as StarletteHTTPException

from .security import seclog

log = logging.getLogger("liplab.errors")

PROBLEM_MEDIA_TYPE = "application/problem+json"

DETAILS: dict[str, str] = {
    "BAD_REQUEST": "요청을 처리하지 못했어요.",
    "VALIDATION_FAILED": "입력한 값을 다시 확인해 주세요.",
    "UNAUTHENTICATED": "다시 로그인해 주세요.",
    "EXHIBIT_LOCKED": "체험 계정에서는 쓸 수 없는 기능이에요.",
    "INVALID_CREDENTIALS": "이메일이나 비밀번호가 맞지 않아요.",
    "ACCOUNT_LOCKED": "로그인 시도가 많았어요. 15분 뒤에 다시 해 주세요.",
    "ACCOUNT_PENDING_DELETION": "삭제를 기다리는 계정이에요. 되살리려면 계정 복구를 해 주세요.",
    "EMAIL_UNAVAILABLE": "이 이메일로는 가입할 수 없어요.",
    "WEAK_PASSWORD": "더 길거나 흔하지 않은 비밀번호를 써 주세요.",
    "REAUTH_FAILED": "비밀번호를 다시 확인해 주세요.",
    "SAME_PASSWORD": "지금 비밀번호와 다른 비밀번호를 써 주세요.",
    "NO_PASSWORD": "소셜 로그인 계정은 비밀번호가 없어요.",
    "OAUTH_PROVIDER_UNAVAILABLE": "지금은 이 로그인 방식을 쓸 수 없어요.",
    "OAUTH_STATE_INVALID": "로그인 보안 확인에 실패했어요. 다시 시작해 주세요.",
    "OAUTH_STATE_EXPIRED": "로그인 시간이 지났어요. 다시 시작해 주세요.",
    "OAUTH_STATE_REUSED": "이미 사용된 로그인 요청이에요. 다시 시작해 주세요.",
    "OAUTH_PKCE_MISMATCH": "로그인 보안 검증에 실패했어요. 다시 시작해 주세요.",
    "OAUTH_EXCHANGE_FAILED": "소셜 로그인 연결에 실패했어요. 잠시 뒤 다시 해 주세요.",
    "OAUTH_EMAIL_EXISTS": "이 이메일로 이미 가입된 계정이 있어요. 기존 계정으로 로그인한 뒤 연결해 주세요.",
    "IDENTITY_IN_USE": "이미 다른 계정에 연결된 소셜 계정이에요.",
    "PROVIDER_ALREADY_LINKED": "이미 이 로그인 수단이 연결되어 있어요.",
    "LAST_LOGIN_METHOD": "마지막 로그인 수단은 해제할 수 없어요. 다른 로그인 방법을 먼저 연결해 주세요.",
    "CSRF_FAILED": "보안 확인에 실패했어요. 화면을 새로 고친 뒤 다시 해 주세요.",
    "FORBIDDEN": "이 기능을 쓸 수 없어요.",
    "NOT_FOUND": "찾는 내용이 없어요.",
    "METHOD_NOT_ALLOWED": "지원하지 않는 요청이에요.",
    "CONFLICT": "다른 요청과 겹쳤어요. 다시 해 주세요.",
    "CONSENT_REQUIRED": "건강정보 동의가 있어야 저장할 수 있어요.",
    "ENTITLEMENT_REQUIRED": "지금 요금제에서는 열리지 않는 기능이에요.",
    "QUOTA_EXCEEDED": "오늘 쓸 수 있는 만큼 다 썼어요. 내일 다시 열려요.",
    "SESSION_ACTIVE": "진행 중인 연습이 있어요. 이어서 하거나 끝낸 뒤 시작해 주세요.",
    "SESSION_NOT_ACTIVE": "이미 끝난 연습이에요.",
    "ITEM_MISMATCH": "지금 문항과 다른 답이 왔어요. 화면을 새로 고쳐 주세요.",
    "LEARNER_LIMIT": "학습자를 더 만들 수 없어요.",
    "LINK_CODE_INVALID": "코드가 맞지 않거나 시간이 지났어요. 학습자에게 새 코드를 받아 주세요.",
    "LINK_EXISTS": "이미 연결을 요청했거나 연결된 학습자예요.",
    "LINK_SELF": "내 계정의 학습자와는 연결할 수 없어요.",
    "HOMEWORK_LIMIT": "지금 진행 중인 숙제가 많아요. 끝났거나 필요 없는 숙제를 먼저 정리해 주세요.",
    "PAYLOAD_TOO_LARGE": "보낸 내용이 너무 커요.",
    "REQUEST_TIMEOUT": "보내는 데 시간이 너무 오래 걸렸어요. 연결을 확인하고 다시 해 주세요.",
    "UNSUPPORTED_MEDIA": "지원하지 않는 형식이에요.",
    "INVALID_AUDIO": "녹음 파일을 읽지 못했어요. 다시 녹음해 주세요.",
    "INVALID_IMAGE": "지원하는 그림 파일(PNG·JPG·WebP, 5MB 이하)만 올릴 수 있어요.",
    "SUPPORT_TOKEN_INVALID": "문의 번호나 확인 링크가 맞지 않거나 기간이 지났어요.",
    "RATE_LIMITED": "잠시 뒤에 다시 해 주세요.",
    "RANK_REJECTED": "이 기록은 순위에 넣을 수 없어요.",
    "RANK_DUPLICATE": "이미 올린 판이에요.",
    "RANK_WEEK_CLOSED": "지난주 판이라 이번 주 순위에는 넣지 않았어요.",
    "RANK_DAILY_LIMIT": "오늘은 이 경기를 충분히 했어요. 내일 다시 겨뤄요.",
    "RANK_NICK_INVALID": "별명은 14자 안으로, 이메일이나 전화번호 없이 적어 주세요.",
    "RANK_NICK_BLOCKED": "다른 별명을 써 주세요.",
    "SCORER_BUSY": "지금 요청이 많아요. 잠시 뒤에 다시 해 주세요.",
    "EMAIL_TOKEN_INVALID": "확인 주소가 맞지 않거나 시간이 지났어요. 다시 요청해 주세요.",
    "APP_CODE_INVALID": "앱 로그인 확인이 끝났거나 맞지 않아요. 다시 로그인해 주세요.",
    "KEY_DESTROYED": "지워진 데이터예요.",
    "GEN_UNAVAILABLE": "지금은 대화를 새로 만들 수 없어요. 예시 대화로 연습해 주세요.",
    "GEN_FAILED": "대화를 만들지 못했어요. 잠시 뒤에 다시 해 주세요.",
    "GEN_DECLINED": "이 상황으로는 대화를 만들 수 없어요. 일상 상황으로 다시 적어 주세요.",
    "GEN_UNAVAILABLE": "지금은 대화를 새로 만들 수 없어요. 예시 대화로 연습해 주세요.",
    "GEN_FAILED": "대화를 만들지 못했어요. 잠시 뒤에 다시 해 주세요.",
    "GEN_DECLINED": "이 상황으로는 대화를 만들 수 없어요. 일상 상황으로 다시 적어 주세요.",
    "TTS_UNAVAILABLE": "지금은 소리를 새로 만들 수 없어요. 글로 보여 드릴게요.",
    "TTS_BUSY": "소리를 만드는 중이에요. 잠시 뒤에 다시 해 주세요.",
    "TTS_TIMEOUT": "소리를 만드는 데 시간이 걸려요. 글로 보여 드릴게요.",
    "SERVER_BUSY": "지금 이용하는 분이 많아요. 잠시 뒤에 다시 해 주세요.",
    "INTERNAL": "문제가 생겼어요. 잠시 뒤에 다시 해 주세요.",
}

STATUS_CODES: dict[int, str] = {
    400: "BAD_REQUEST",
    401: "UNAUTHENTICATED",
    403: "FORBIDDEN",
    404: "NOT_FOUND",
    405: "METHOD_NOT_ALLOWED",
    408: "REQUEST_TIMEOUT",
    409: "CONFLICT",
    413: "PAYLOAD_TOO_LARGE",
    415: "UNSUPPORTED_MEDIA",
    422: "VALIDATION_FAILED",
    429: "RATE_LIMITED",
    500: "INTERNAL",
    503: "SCORER_BUSY",
}


class AppError(Exception):
    """Raise anywhere; rendered as application/problem+json."""

    def __init__(
        self,
        status: int,
        code: str,
        detail: str | None = None,
        *,
        headers: dict[str, str] | None = None,
        extra: dict[str, Any] | None = None,
        sec_kind: str | None = None,
    ) -> None:
        super().__init__(code)
        self.sec_kind = sec_kind  # 보안 카운터(security/seclog.py)에 셀 때의 종류. 응답에는 나가지 않는다.
        self.status = status
        self.code = code
        self.detail = detail or DETAILS.get(code, DETAILS["BAD_REQUEST"])
        self.headers = headers or {}
        self.extra = extra or {}


def problem_body(status: int, code: str, detail: str | None, request_id: str | None, **extra: Any) -> dict[str, Any]:
    body: dict[str, Any] = {
        "type": f"/problems/{code.lower().replace('_', '-')}",
        "status": status,
        "code": code,
        "detail": detail or DETAILS.get(code, ""),
        "request_id": request_id,
    }
    body.update(extra)
    return body


def problem_response(
    request: Request | None,
    status: int,
    code: str,
    detail: str | None = None,
    *,
    headers: dict[str, str] | None = None,
    **extra: Any,
) -> JSONResponse:
    request_id = getattr(request.state, "request_id", None) if request is not None else None
    return JSONResponse(
        problem_body(status, code, detail, request_id, **extra),
        status_code=status,
        headers=headers,
        media_type=PROBLEM_MEDIA_TYPE,
    )


def install_handlers(app: FastAPI) -> None:
    @app.exception_handler(AppError)
    async def _app_error(request: Request, exc: AppError) -> JSONResponse:
        seclog.record_request(request, seclog.kind_for_error(exc.status, exc.code, exc.extra.get("reason"), exc.sec_kind))
        return problem_response(request, exc.status, exc.code, exc.detail, headers=exc.headers, **exc.extra)

    @app.exception_handler(StarletteHTTPException)
    async def _http_error(request: Request, exc: StarletteHTTPException) -> JSONResponse:
        if exc.status_code == 404:  # 길이 없는 곳: 알려진 탐색 패턴이면 probe, 아니면 notfound
            seclog.record_request(request, "probe" if seclog.probe_label(request.url.path) else "notfound")
        elif exc.status_code == 413:
            seclog.record_request(request, "big")
        code = STATUS_CODES.get(exc.status_code, "BAD_REQUEST")
        return problem_response(request, exc.status_code, code, headers=getattr(exc, "headers", None))

    @app.exception_handler(RequestValidationError)
    async def _validation_error(request: Request, exc: RequestValidationError) -> JSONResponse:
        # Never echo inputs back (they may hold passwords or health data).
        errors = [{"loc": list(e.get("loc", ())), "type": e.get("type", "")} for e in exc.errors()]
        return problem_response(request, 422, "VALIDATION_FAILED", errors=errors)

    @app.exception_handler(SATimeoutError)
    async def _pool_timeout(request: Request, exc: SATimeoutError) -> JSONResponse:
        # every pooled database connection stayed busy for pool_timeout_s: say "busy, try again", not "broken"
        log.warning("database pool exhausted")
        return problem_response(request, 503, "SERVER_BUSY", headers={"Retry-After": "3"})

    @app.exception_handler(Exception)
    async def _unhandled(request: Request, exc: Exception) -> JSONResponse:
        log.error("unhandled error: %s", type(exc).__name__)
        return problem_response(request, 500, "INTERNAL")
