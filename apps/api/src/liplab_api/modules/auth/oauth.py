"""OAuth 2.0 social login (Kakao, Naver, Google, Apple) with PKCE S256, signed single-use state, and dev test provider.

Security invariants:
- Secrets come only from LIPLAB_OAUTH_<PROVIDER>_CLIENT_ID/SECRET env vars; never printed or logged.
- State is HMAC-signed, bound to provider + mode + browser nonce cookie, expires in 10 minutes, and is atomically
  marked single-use in ``oauth_states`` before token exchange.
- PKCE S256 verifier is encrypted at rest and verified against the challenge on exchange.
- Existing accounts with the same email are NEVER auto-merged; users must sign in first and link explicitly.
- Dev test provider runs ONLY when ``LIPLAB_ENV=dev`` and ``LIPLAB_OAUTH_DEV_PROVIDER=true`` (refused in prod/test).
"""
from __future__ import annotations

import base64
import hashlib
import hmac
import html
import json
import re
import secrets
import time
import uuid
from dataclasses import dataclass
from datetime import timedelta
from urllib.parse import urlencode

import httpx
from fastapi import Request
from sqlalchemy import delete, select, update
from sqlalchemy.exc import IntegrityError

from ...config import Settings
from ...deps import Ctx, token_hash
from ...errors import AppError
from ...ids import utcnow, uuid7
from ...security.crypto import b64e, blind_index, decrypt_field, encrypt_field, field_aad, keyed_hash
from ...security.keyring import OWNER_USER
from ..learners.service import create_learner
from ..privacy.service import record_consent
from .models import OAUTH_PROVIDERS, AuthIdentity, AuthSession, OAuthState, User
from .service import PLACEHOLDER_EMAIL_DOMAIN, TERMS_VERSION, create_session, find_user

PROVIDER_LABELS: dict[str, str] = {
    "kakao": "카카오",
    "naver": "네이버",
    "google": "구글",
    "apple": "애플",
}

_SAFE_APP_PATH = re.compile(r"^/[A-Za-z0-9/_\-.]*$")
_DEV_CODE_TTL_S = 120
_DEV_CODE_MAX = 500


@dataclass(frozen=True)
class ProviderSpec:
    id: str
    label: str
    authorize_url: str
    token_url: str
    userinfo_url: str | None
    scope: str
    response_mode: str | None = None


PROVIDER_SPECS: dict[str, ProviderSpec] = {
    "kakao": ProviderSpec(
        id="kakao",
        label="카카오",
        authorize_url="https://kauth.kakao.com/oauth/authorize",
        token_url="https://kauth.kakao.com/oauth/token",
        userinfo_url="https://kapi.kakao.com/v2/user/me",
        scope="profile_nickname",  # settings.oauth_kakao_scope overrides (see oauth_scope)
    ),
    "naver": ProviderSpec(
        id="naver",
        label="네이버",
        authorize_url="https://nid.naver.com/oauth2.0/authorize",
        token_url="https://nid.naver.com/oauth2.0/token",
        userinfo_url="https://openapi.naver.com/v1/nid/me",
        scope="name email",
    ),
    "google": ProviderSpec(
        id="google",
        label="구글",
        authorize_url="https://accounts.google.com/o/oauth2/v2/auth",
        token_url="https://oauth2.googleapis.com/token",
        userinfo_url="https://openidconnect.googleapis.com/v1/userinfo",
        scope="openid email profile",
    ),
    "apple": ProviderSpec(
        id="apple",
        label="애플",
        authorize_url="https://appleid.apple.com/auth/authorize",
        token_url="https://appleid.apple.com/auth/token",
        userinfo_url=None,
        scope="name email",
        response_mode="form_post",
    ),
}


@dataclass(frozen=True)
class OAuthUserInfo:
    provider: str
    subject: str
    email: str | None
    display_name: str | None = None


@dataclass
class DevAuthCode:
    provider: str
    subject: str
    email: str | None
    display_name: str | None
    code_challenge: str
    expires_at: float


def oauth_cookie_name(settings: Settings) -> str:
    return "__Host-lp_oauth" if settings.cookie_secure else "lp_oauth"


def dev_provider_active(settings: Settings) -> bool:
    return settings.env == "dev" and settings.oauth_dev_provider


def provider_credentials(settings: Settings, provider: str) -> tuple[str | None, str | None]:
    cid = getattr(settings, f"oauth_{provider}_client_id", None)
    sec = getattr(settings, f"oauth_{provider}_client_secret", None)
    return (cid.strip() if cid else None), (sec.get_secret_value().strip() if sec and sec.get_secret_value() else None)


def oauth_scope(settings: Settings, provider: str) -> str:
    """Consent items to ask for. Kakao's are configurable (LIPLAB_OAUTH_KAKAO_SCOPE); the others are fixed."""
    if provider == "kakao":
        return (settings.oauth_kakao_scope or "").strip() or PROVIDER_SPECS["kakao"].scope
    return PROVIDER_SPECS[provider].scope


def provider_mode(settings: Settings, provider: str) -> str:
    if provider not in PROVIDER_SPECS:
        return "disabled"
    cid, sec = provider_credentials(settings, provider)
    if cid and sec:
        return "oauth"
    if dev_provider_active(settings):
        return "dev"
    return "disabled"


def list_providers(settings: Settings) -> list[dict[str, object]]:
    out = []
    for p in OAUTH_PROVIDERS:
        mode = provider_mode(settings, p)
        out.append({"id": p, "label": PROVIDER_LABELS[p], "enabled": mode != "disabled", "mode": mode})
    return out


def sanitize_next(raw: str | None) -> str:
    if not raw:
        return "/today"
    val = raw.strip()
    if not val.startswith("/") or val.startswith("//") or "\\" in val or "://" in val:
        return "/today"
    if any(ord(ch) < 32 for ch in val) or len(val) > 200:
        return "/today"
    return val


def sanitize_app_path(raw: str | None, default: str) -> str:
    if not raw:
        return default
    val = raw.strip()
    if len(val) > 200 or not _SAFE_APP_PATH.match(val) or val.startswith("//") or ".." in val:
        return default
    return val


def make_pkce() -> tuple[str, str]:
    verifier = secrets.token_urlsafe(48)
    challenge = pkce_s256(verifier)
    return verifier, challenge


def pkce_s256(verifier: str) -> str:
    return b64e(hashlib.sha256(verifier.encode("ascii")).digest())


def verify_pkce(verifier: str, expected_challenge: str) -> bool:
    if not verifier or not expected_challenge:
        return False
    return hmac.compare_digest(pkce_s256(verifier), expected_challenge)


def _state_sig_key(settings: Settings) -> bytes:
    return hmac.new(settings.bidx_key_bytes, b"liplab:oauth-state-sig", hashlib.sha256).digest()


def _verifier_enc_key(settings: Settings) -> bytes:
    return hmac.new(settings.bidx_key_bytes, b"liplab:oauth-verifier-enc", hashlib.sha256).digest()


def sign_state(settings: Settings, state_id: uuid.UUID, provider: str, mode: str, exp_ts: int) -> str:
    payload = f"{state_id.hex}.{provider}.{mode}.{exp_ts}"
    sig = b64e(hmac.new(_state_sig_key(settings), payload.encode("ascii"), hashlib.sha256).digest())
    return f"{payload}.{sig}"


def parse_and_verify_state(settings: Settings, token: str, expected_provider: str) -> tuple[uuid.UUID, str, int]:
    if not token or "." not in token:
        raise AppError(400, "OAUTH_STATE_INVALID")
    payload, _, sig = token.rpartition(".")
    expected = b64e(hmac.new(_state_sig_key(settings), payload.encode("utf-8"), hashlib.sha256).digest())
    if not hmac.compare_digest(sig.encode("utf-8"), expected.encode("utf-8")):
        raise AppError(400, "OAUTH_STATE_INVALID")
    parts = payload.split(".")
    if len(parts) != 4:
        raise AppError(400, "OAUTH_STATE_INVALID")
    id_hex, prov, mode, exp_raw = parts
    if prov != expected_provider or mode not in ("login", "link"):
        raise AppError(400, "OAUTH_STATE_INVALID")
    try:
        state_id = uuid.UUID(hex=id_hex)
        exp_ts = int(exp_raw)
    except ValueError as exc:
        raise AppError(400, "OAUTH_STATE_INVALID") from exc
    return state_id, mode, exp_ts


def _redirect_base(request: Request, settings: Settings) -> str:
    if settings.same_origins:
        return settings.same_origins[0].rstrip("/")
    origin = request.headers.get("origin")
    allowed = {o.rstrip("/") for o in settings.cors_origins}
    if origin and origin.rstrip("/") in allowed:
        return origin.rstrip("/")
    return str(request.base_url).rstrip("/")


async def start_oauth(
    ctx: Ctx,
    provider: str,
    mode: str,
    next_path: str,
    app_path: str | None,
    app_challenge: str | None = None,
) -> tuple[str, str, str, str, int]:
    """Create a signed, single-use OAuth state + PKCE pair and return (authorize_url, state, challenge, nonce, ttl)."""
    p_mode = provider_mode(ctx.settings, provider)
    if p_mode == "disabled":
        raise AppError(503, "OAUTH_PROVIDER_UNAVAILABLE")

    if app_challenge and mode == "link":
        raise AppError(400, "BAD_REQUEST")  # linking needs the web cookie session
    user_id = ctx.user.id if mode == "link" else None
    if mode == "link":
        linked = (
            (await ctx.db.execute(select(AuthIdentity).where(AuthIdentity.user_id == ctx.user.id))).scalars().first()
        )
        if linked is not None:
            raise AppError(409, "PROVIDER_ALREADY_LINKED" if linked.provider == provider else "SOCIAL_ALREADY_LINKED")
    now = utcnow()
    ttl = ctx.settings.oauth_state_ttl_s
    expires_at = now + timedelta(seconds=ttl)
    state_id = uuid7()
    verifier, challenge = make_pkce()
    nonce = secrets.token_urlsafe(24)
    nonce_hash = hashlib.sha256(nonce.encode("ascii")).hexdigest()
    safe_next = sanitize_next(next_path)
    safe_app = sanitize_app_path(app_path, ctx.settings.oauth_app_base)

    verifier_enc = encrypt_field(
        _verifier_enc_key(ctx.settings),
        verifier.encode("ascii"),
        field_aad("oauth_states", "code_verifier_enc", str(state_id)),
    )
    row = OAuthState(
        id=state_id,
        provider=provider,
        mode=mode,
        user_id=user_id,
        code_verifier_enc=verifier_enc,
        code_challenge=challenge,
        nonce_hash=nonce_hash,
        next_path=safe_next,
        app_path=safe_app,
        app_challenge=app_challenge,
        expires_at=expires_at,
        created_at=now,
    )
    ctx.db.add(row)
    # Opportunistic cleanup of states expired more than an hour ago.
    await ctx.db.execute(delete(OAuthState).where(OAuthState.expires_at < now - timedelta(hours=1)))
    await ctx.db.commit()

    signed = sign_state(ctx.settings, state_id, provider, mode, int(expires_at.timestamp()))

    if p_mode == "dev":
        params = {
            "state": signed,
            "code_challenge": challenge,
            "code_challenge_method": "S256",
            "mode": mode,
        }
        authorize_url = f"/api/v1/auth/oauth/dev/{provider}/authorize?{urlencode(params)}"
    else:
        spec = PROVIDER_SPECS[provider]
        cid, _ = provider_credentials(ctx.settings, provider)
        assert cid is not None
        redirect_uri = f"{_redirect_base(ctx.request, ctx.settings)}/api/v1/auth/oauth/{provider}/callback"
        params = {
            "response_type": "code",
            "client_id": cid,
            "redirect_uri": redirect_uri,
            "scope": oauth_scope(ctx.settings, provider),
            "state": signed,
            "code_challenge": challenge,
            "code_challenge_method": "S256",
        }
        if spec.response_mode:
            params["response_mode"] = spec.response_mode
        authorize_url = f"{spec.authorize_url}?{urlencode(params)}"

    await ctx.audit("auth.oauth_start", target=f"oauth:{provider}", detail={"mode": mode, "provider_mode": p_mode})
    return authorize_url, signed, challenge, nonce, ttl


async def consume_oauth_state(
    ctx: Ctx,
    provider: str,
    state_token: str,
    *,
    check_nonce_cookie: bool = True,
) -> tuple[OAuthState, str]:
    """Validate signature, provider, expiry, browser nonce, and atomically mark the state used."""
    state_id, mode, exp_ts = parse_and_verify_state(ctx.settings, state_token, provider)
    row = await ctx.db.get(OAuthState, state_id)
    if row is None or row.provider != provider or row.mode != mode:
        raise AppError(400, "OAUTH_STATE_INVALID")
    now = utcnow()
    if row.used_at is not None:
        raise AppError(400, "OAUTH_STATE_REUSED")
    if row.expires_at <= now or exp_ts < int(now.timestamp()):
        raise AppError(400, "OAUTH_STATE_EXPIRED")
    # An app login ends in another program (the system browser, not the app's web view), so the browser nonce cookie
    # cannot be there; the signed single-use state, PKCE and the app's own verifier at exchange cover it.
    if check_nonce_cookie and row.nonce_hash and not row.app_challenge:
        cookie_val = ctx.request.cookies.get(oauth_cookie_name(ctx.settings))
        if not cookie_val or not hmac.compare_digest(hashlib.sha256(cookie_val.encode("utf-8")).hexdigest(), row.nonce_hash):
            raise AppError(400, "OAUTH_STATE_INVALID")

    result = await ctx.db.execute(
        update(OAuthState)
        .where(OAuthState.id == state_id, OAuthState.used_at.is_(None), OAuthState.expires_at > now)
        .values(used_at=now)
    )
    await ctx.db.commit()
    if result.rowcount != 1:
        raise AppError(400, "OAUTH_STATE_REUSED")

    verifier = decrypt_field(
        _verifier_enc_key(ctx.settings),
        row.code_verifier_enc,
        field_aad("oauth_states", "code_verifier_enc", str(state_id)),
    ).decode("ascii")
    if not verify_pkce(verifier, row.code_challenge):
        raise AppError(400, "OAUTH_PKCE_MISMATCH")
    return row, verifier


# ---- dev test provider ---------------------------------------------------------------------------------------------
def issue_dev_code(
    ctx: Ctx,
    provider: str,
    *,
    subject: str,
    email: str | None,
    display_name: str | None,
    code_challenge: str,
) -> str:
    if not dev_provider_active(ctx.settings):
        raise AppError(404, "NOT_FOUND")
    store: dict[str, DevAuthCode] = ctx.state.dev_oauth_codes
    now = time.monotonic()
    for k in [k for k, v in store.items() if v.expires_at <= now]:
        store.pop(k, None)
    while len(store) >= _DEV_CODE_MAX:
        store.pop(next(iter(store)))
    code = secrets.token_urlsafe(32)
    store[token_hash(code)] = DevAuthCode(
        provider=provider,
        subject=subject,
        email=email,
        display_name=display_name,
        code_challenge=code_challenge,
        expires_at=now + _DEV_CODE_TTL_S,
    )
    return code


def exchange_dev_code(ctx: Ctx, provider: str, code: str, code_verifier: str) -> OAuthUserInfo:
    if not dev_provider_active(ctx.settings):
        raise AppError(503, "OAUTH_PROVIDER_UNAVAILABLE")
    store: dict[str, DevAuthCode] = ctx.state.dev_oauth_codes
    entry = store.pop(token_hash(code), None)
    if entry is None or entry.provider != provider or entry.expires_at <= time.monotonic():
        raise AppError(400, "OAUTH_EXCHANGE_FAILED")
    if not verify_pkce(code_verifier, entry.code_challenge):
        raise AppError(400, "OAUTH_PKCE_MISMATCH")
    return OAuthUserInfo(
        provider=provider,
        subject=entry.subject,
        email=entry.email,
        display_name=entry.display_name,
    )


DEV_STYLE_CSS = """\
*{box-sizing:border-box}
body{margin:0;min-height:100vh;display:grid;place-items:center;padding:24px;background:#F4F6FA;color:#101828;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;line-height:1.5}
.card{width:100%;max-width:440px;background:#fff;border-radius:24px;padding:28px 24px;box-shadow:0 12px 32px rgba(16,24,40,.08)}
.badge{display:inline-block;padding:6px 12px;border-radius:999px;background:#FEF3C7;color:#92400E;font-size:13px;font-weight:700;margin-bottom:12px}
h1{margin:0 0 8px;font-size:24px;font-weight:800;letter-spacing:-0.02em}
.desc{margin:0 0 20px;font-size:15px;color:#475467}
.field{margin-bottom:14px}
label{display:block;font-size:14px;font-weight:700;margin-bottom:6px;color:#101828}
input[type=text],input[type=email]{width:100%;min-height:48px;padding:10px 14px;border:1.5px solid #D0D5DD;border-radius:12px;font-size:16px;color:#101828;background:#fff}
input:focus{outline:3px solid #155DFC;outline-offset:1px;border-color:#155DFC}
.btn{display:flex;align-items:center;justify-content:center;width:100%;min-height:52px;padding:12px 16px;border:0;border-radius:14px;font-size:16px;font-weight:700;cursor:pointer;text-decoration:none}
.btn-primary{background:#155DFC;color:#fff;margin-top:8px}
.btn-primary:hover{background:#1447E6}
.btn-secondary{background:#F1F4F9;color:#101828;margin-top:10px}
.btn-secondary:hover{background:#E6ECF5}
"""


def render_dev_authorize_html(provider: str, state: str, code_challenge: str, mode: str) -> str:
    label = PROVIDER_LABELS.get(provider, provider)
    e = html.escape
    default_email = f"dev-{provider}-1@example.test"
    default_name = f"시험 사용자({label})"
    default_sub = f"dev-{provider}-user-1"
    cancel_url = f"/api/v1/auth/oauth/{e(provider)}/callback?error=access_denied&state={e(state)}"
    action_text = "계정 연결 승인" if mode == "link" else "개발용 시험 계정으로 로그인"
    return f"""<!DOCTYPE html>
<html lang="ko">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>개발용 시험 로그인 — {e(label)}</title>
  <link rel="stylesheet" href="/api/v1/auth/oauth/dev/style.css" />
</head>
<body>
  <main class="card">
    <span class="badge">개발용 시험 로그인 (LIPLAB_ENV=dev)</span>
    <h1>{e(label)} 시험 로그인</h1>
    <p class="desc">개발 환경에서 소셜 로그인 흐름을 확인하는 시험 화면이에요. 실제 {e(label)} 화면이 아니며 운영 환경에서는 열리지 않아요.</p>
    <form method="post" action="/api/v1/auth/oauth/dev/{e(provider)}/approve">
      <input type="hidden" name="state" value="{e(state)}" />
      <input type="hidden" name="code_challenge" value="{e(code_challenge)}" />
      <input type="hidden" name="code_challenge_method" value="S256" />
      <div class="field">
        <label for="dev-email">시험 이메일</label>
        <input id="dev-email" name="email" type="email" value="{e(default_email)}" required autocomplete="email" />
      </div>
      <div class="field">
        <label for="dev-name">시험 이름</label>
        <input id="dev-name" name="display_name" type="text" value="{e(default_name)}" maxlength="40" required />
      </div>
      <div class="field">
        <label for="dev-sub">공급자 식별자(테스트용)</label>
        <input id="dev-sub" name="subject" type="text" value="{e(default_sub)}" maxlength="64" required />
      </div>
      <button type="submit" class="btn btn-primary">{e(action_text)}</button>
      <a href="{cancel_url}" class="btn btn-secondary">취소하고 돌아가기</a>
    </form>
  </main>
</body>
</html>"""


# ---- real provider token exchange ----------------------------------------------------------------------------------
def _decode_jwt_payload(id_token: str) -> dict:
    parts = id_token.split(".")
    if len(parts) != 3:
        raise AppError(400, "OAUTH_EXCHANGE_FAILED")
    pad = "=" * (-len(parts[1]) % 4)
    try:
        return json.loads(base64.urlsafe_b64decode(parts[1] + pad))
    except Exception as exc:
        raise AppError(400, "OAUTH_EXCHANGE_FAILED") from exc


async def exchange_code(ctx: Ctx, provider: str, code: str, code_verifier: str) -> OAuthUserInfo:
    """Exchange an authorization code + PKCE verifier with the configured provider (or dev/test exchanger)."""
    custom = getattr(ctx.state, "oauth_exchanger", None)
    if custom is not None:
        return await custom(ctx, provider, code, code_verifier)

    p_mode = provider_mode(ctx.settings, provider)
    if p_mode == "dev":
        return exchange_dev_code(ctx, provider, code, code_verifier)
    if p_mode != "oauth":
        raise AppError(503, "OAUTH_PROVIDER_UNAVAILABLE")

    spec = PROVIDER_SPECS[provider]
    cid, secret = provider_credentials(ctx.settings, provider)
    assert cid and secret
    redirect_uri = f"{_redirect_base(ctx.request, ctx.settings)}/api/v1/auth/oauth/{provider}/callback"

    token_data = {
        "grant_type": "authorization_code",
        "code": code,
        "redirect_uri": redirect_uri,
        "client_id": cid,
        "client_secret": secret,
        "code_verifier": code_verifier,
    }
    try:
        async with httpx.AsyncClient(timeout=10.0) as client:
            tok_resp = await client.post(
                spec.token_url,
                data=token_data,
                headers={"Accept": "application/json"},
            )
            if tok_resp.status_code != 200:
                err_code = ""
                try:
                    err_code = str(tok_resp.json().get("error", ""))
                except Exception:
                    pass
                if "pkce" in err_code.lower() or "code_verifier" in err_code.lower():
                    raise AppError(400, "OAUTH_PKCE_MISMATCH")
                raise AppError(400, "OAUTH_EXCHANGE_FAILED")
            tok = tok_resp.json()

            if provider == "apple":
                id_token = tok.get("id_token")
                if not id_token:
                    raise AppError(400, "OAUTH_EXCHANGE_FAILED")
                claims = _decode_jwt_payload(id_token)
                if claims.get("iss") != "https://appleid.apple.com" or claims.get("aud") != cid:
                    raise AppError(400, "OAUTH_EXCHANGE_FAILED")
                if int(claims.get("exp", 0)) < int(time.time()):
                    raise AppError(400, "OAUTH_EXCHANGE_FAILED")
                sub = str(claims.get("sub") or "").strip()
                if not sub:
                    raise AppError(400, "OAUTH_EXCHANGE_FAILED")
                ev = claims.get("email_verified")
                verified = ev is True or str(ev).lower() == "true"
                return OAuthUserInfo(
                    provider="apple",
                    subject=sub,
                    email=claims.get("email") if verified else None,
                    display_name=None,
                )

            access_token = tok.get("access_token")
            if not access_token or not spec.userinfo_url:
                raise AppError(400, "OAUTH_EXCHANGE_FAILED")
            info_resp = await client.get(
                spec.userinfo_url,
                headers={"Authorization": f"Bearer {access_token}", "Accept": "application/json"},
            )
            if info_resp.status_code != 200:
                raise AppError(400, "OAUTH_EXCHANGE_FAILED")
            data = info_resp.json()
    except AppError:
        raise
    except Exception as exc:
        raise AppError(400, "OAUTH_EXCHANGE_FAILED") from exc

    if provider == "kakao":
        sub = str(data.get("id") or "").strip()
        acct = data.get("kakao_account") or {}
        prof = acct.get("profile") or {}
        email = acct.get("email") if acct.get("is_email_verified") is True else None
        name = prof.get("nickname") or (data.get("properties") or {}).get("nickname")
    elif provider == "naver":
        resp = data.get("response") or {}
        sub = str(resp.get("id") or "").strip()
        email = resp.get("email")
        name = resp.get("nickname") or resp.get("name")
    elif provider == "google":
        sub = str(data.get("sub") or "").strip()
        email = data.get("email") if data.get("email_verified") is True else None
        name = data.get("name")
    else:  # pragma: no cover
        raise AppError(400, "OAUTH_EXCHANGE_FAILED")

    if not sub:
        raise AppError(400, "OAUTH_EXCHANGE_FAILED")
    return OAuthUserInfo(provider=provider, subject=sub, email=email, display_name=name)


# ---- account resolution & linking ----------------------------------------------------------------------------------
async def complete_oauth_login(
    ctx: Ctx,
    info: OAuthUserInfo,
    *,
    web_session: bool = True,
) -> tuple[User, AuthSession | None, str, str, bool]:
    """Resolve an OAuth user info into a logged-in session. Never auto-merges an existing email account.
    ``web_session=False`` (app login): no cookie session is made; the caller hands out an app code instead."""
    sub_bidx = keyed_hash(ctx.settings.bidx_key_bytes, f"{info.provider}|{info.subject}")
    identity = (
        await ctx.db.execute(
            select(AuthIdentity).where(AuthIdentity.provider == info.provider, AuthIdentity.subject_bidx == sub_bidx)
        )
    ).scalar_one_or_none()

    if identity is not None:
        user = await ctx.db.get(User, identity.user_id)
        if user is None:
            raise AppError(401, "UNAUTHENTICATED")
        if user.status != "active":
            raise AppError(403, "ACCOUNT_PENDING_DELETION")
        session, token = await create_session(ctx.db, ctx.settings, user.id, "web", request=ctx.request) if web_session else (None, "")
        await ctx.db.commit()
        email = await ctx.keys.open(OWNER_USER, user.id, "users", "email_enc", user.id, user.email_enc)
        await ctx.audit("auth.oauth_login", actor_id=user.id, target=f"user:{user.id}", detail={"provider": info.provider})
        return user, session, token, email, False

    raw_email = (info.email or "").strip()
    if raw_email:
        email = raw_email
        bidx = blind_index(ctx.settings.bidx_key_bytes, email)
        if await find_user(ctx.db, bidx) is not None:
            await ctx.audit("auth.oauth_conflict", outcome="denied", target=f"oauth:{info.provider}")
            raise AppError(409, "OAUTH_EMAIL_EXISTS")
    else:
        email = f"{info.provider}-{sub_bidx[:12]}@{PLACEHOLDER_EMAIL_DOMAIN}"
        bidx = blind_index(ctx.settings.bidx_key_bytes, email)

    user_id = uuid7()
    identity_id = uuid7()
    await ctx.keys.create(OWNER_USER, user_id)
    user = User(
        id=user_id,
        email_bidx=bidx,
        email_enc=await ctx.keys.seal(OWNER_USER, user_id, "users", "email_enc", user_id, email),
        password_hash=None,
        kind="self",
        status="active",
    )
    ctx.db.add(user)
    await ctx.db.flush()

    id_email_enc = (
        await ctx.keys.seal(OWNER_USER, user_id, "auth_identities", "email_enc", identity_id, raw_email)
        if raw_email
        else None
    )
    ctx.db.add(
        AuthIdentity(
            id=identity_id,
            user_id=user_id,
            provider=info.provider,
            subject_bidx=sub_bidx,
            email_enc=id_email_enc,
        )
    )
    for consent_kind in ("terms", "privacy"):
        await record_consent(ctx.db, user_id, consent_kind, TERMS_VERSION, True)
    display_name = (info.display_name or "").strip()[:40] or "나"
    await create_learner(ctx.db, ctx.keys, user_id, "self", display_name)
    session, token = await create_session(ctx.db, ctx.settings, user_id, "web", request=ctx.request) if web_session else (None, "")
    try:
        await ctx.db.commit()
    except IntegrityError as exc:
        await ctx.db.rollback()
        raise AppError(409, "OAUTH_EMAIL_EXISTS") from exc
    await ctx.audit("auth.oauth_signup", actor_id=user_id, target=f"user:{user_id}", detail={"provider": info.provider})
    return user, session, token, email, True


async def complete_oauth_link(ctx: Ctx, user: User, info: OAuthUserInfo) -> AuthIdentity:
    """Link a verified social identity to an already signed-in user."""
    sub_bidx = keyed_hash(ctx.settings.bidx_key_bytes, f"{info.provider}|{info.subject}")
    existing_sub = (
        await ctx.db.execute(
            select(AuthIdentity).where(AuthIdentity.provider == info.provider, AuthIdentity.subject_bidx == sub_bidx)
        )
    ).scalar_one_or_none()
    if existing_sub is not None:
        if existing_sub.user_id == user.id:
            return existing_sub
        raise AppError(409, "IDENTITY_IN_USE")

    # 한 계정에는 외부 로그인 하나만 연결한다(2026-12-10 결정).
    existing_any = (
        (await ctx.db.execute(select(AuthIdentity).where(AuthIdentity.user_id == user.id))).scalars().first()
    )
    if existing_any is not None:
        if existing_any.provider == info.provider:
            raise AppError(409, "PROVIDER_ALREADY_LINKED")
        raise AppError(409, "SOCIAL_ALREADY_LINKED")

    identity_id = uuid7()
    raw_email = (info.email or "").strip()
    email_enc = (
        await ctx.keys.seal(OWNER_USER, user.id, "auth_identities", "email_enc", identity_id, raw_email)
        if raw_email
        else None
    )
    row = AuthIdentity(
        id=identity_id,
        user_id=user.id,
        provider=info.provider,
        subject_bidx=sub_bidx,
        email_enc=email_enc,
    )
    ctx.db.add(row)
    try:
        await ctx.db.commit()
    except IntegrityError as exc:
        await ctx.db.rollback()
        raise AppError(409, "IDENTITY_IN_USE") from exc
    await ctx.audit("auth.identity_link", actor_id=user.id, target=f"user:{user.id}", detail={"provider": info.provider})
    return row
