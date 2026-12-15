from __future__ import annotations

import re
import uuid
from datetime import datetime
from typing import Literal

from pydantic import Field, field_validator

from ...schemas import ApiModel

_EMAIL = re.compile(r"^[^@\s]{1,64}@[^@\s]+\.[^@\s]{2,}$")
Client = Literal["web", "ios", "android"]


def _email(v: str) -> str:
    v = v.strip()
    if len(v) > 254 or not _EMAIL.match(v):
        raise ValueError("invalid email")
    return v


class SignupIn(ApiModel):
    email: str
    password: str = Field(min_length=1, max_length=256)
    kind: Literal["self", "guardian", "therapist"] = "self"  # therapist: no learner of its own, views shared ones
    client: Client = "web"
    accept_terms: Literal[True]  # terms + privacy policy (recorded as consents)
    display_name: str | None = Field(default=None, min_length=1, max_length=40)

    _v_email = field_validator("email")(_email)


class LoginIn(ApiModel):
    email: str
    password: str = Field(min_length=1, max_length=256)
    client: Client = "web"

    _v_email = field_validator("email")(_email)


class RestoreIn(LoginIn):
    pass


class ReauthIn(ApiModel):
    password: str = Field(min_length=1, max_length=256)


class PasswordChangeIn(ApiModel):
    current_password: str = Field(min_length=1, max_length=256)
    new_password: str = Field(min_length=1, max_length=256)


class PasswordResetCheckIn(ApiModel):
    token: str = Field(min_length=10, max_length=200)


class PasswordResetConfirmIn(PasswordResetCheckIn):
    new_password: str = Field(min_length=1, max_length=256)


class PasswordChangeOut(ApiModel):
    ok: bool = True
    signed_out_others: int = 0
    csrf_token: str | None = None  # web: the cookie was replaced, so the page needs the new session's CSRF token


class UserOut(ApiModel):
    id: uuid.UUID
    kind: str
    email: str
    status: str
    display_name: str | None = None
    has_password: bool = True
    email_verified: bool = False
    providers: list[str] = []  # linked social sign-ins, oldest first ("kakao" ...): the app shows which one the account uses


class SessionOut(ApiModel):
    id: uuid.UUID
    client: str
    device_name: str | None = None
    created_at: datetime
    last_seen_at: datetime
    expires_at: datetime
    current: bool = False


class AuthOut(ApiModel):
    user: UserOut
    session: SessionOut
    csrf_token: str | None = None  # web: send back as X-CSRF-Token on state-changing requests
    token: str | None = None  # native only: send as Authorization: Bearer


NativeClient = Literal["ios", "android"]
_CHALLENGE = r"^[A-Za-z0-9_-]{43,128}$"


class TokenLoginIn(ApiModel):
    email: str
    password: str = Field(min_length=1, max_length=256)
    client: NativeClient
    device_name: str | None = Field(default=None, max_length=64)

    _v_email = field_validator("email")(_email)


class TokenDemoIn(ApiModel):
    """전시 모드 앱: 데모 계정을 토큰으로(쿠키 없이) 받는다."""

    client: NativeClient
    device_name: str | None = Field(default=None, max_length=64)


class TokenSignupIn(ApiModel):
    email: str
    password: str = Field(min_length=1, max_length=256)
    kind: Literal["self", "guardian", "therapist"] = "self"
    client: NativeClient
    device_name: str | None = Field(default=None, max_length=64)
    accept_terms: Literal[True]
    display_name: str | None = Field(default=None, min_length=1, max_length=40)

    _v_email = field_validator("email")(_email)


class RefreshIn(ApiModel):
    refresh_token: str = Field(min_length=10, max_length=256)


class ExchangeIn(ApiModel):
    code: str = Field(min_length=10, max_length=256)
    code_verifier: str = Field(min_length=43, max_length=128)
    client: NativeClient
    device_name: str | None = Field(default=None, max_length=64)


class TokenOut(ApiModel):
    token_type: Literal["Bearer"] = "Bearer"
    access_token: str
    refresh_token: str
    expires_in: int  # access token seconds
    refresh_expires_in: int  # refresh token seconds (idle limit; each refresh starts it again)
    user: UserOut
    session: SessionOut


class CurrentSessionOut(ApiModel):
    user: UserOut
    session: SessionOut
    csrf_token: str | None


OAuthProvider = Literal["kakao", "naver", "google", "apple"]


class OAuthProviderInfo(ApiModel):
    id: OAuthProvider
    label: str
    enabled: bool
    mode: Literal["oauth", "dev", "disabled"]


class OAuthProvidersOut(ApiModel):
    dev_provider_enabled: bool
    providers: list[OAuthProviderInfo]


class OAuthStartIn(ApiModel):
    mode: Literal["login", "link"] = "login"
    next: str = Field(default="/today", max_length=256)
    app_path: str | None = Field(default=None, max_length=256)
    # App only: PKCE challenge (S256, base64url) of a verifier the app keeps. Set = the login ends with a deep link.
    app_challenge: str | None = Field(default=None, pattern=_CHALLENGE)


class OAuthStartOut(ApiModel):
    provider: OAuthProvider
    mode: Literal["login", "link"]
    authorize_url: str
    state: str
    code_challenge: str
    expires_in: int


class AuthIdentityOut(ApiModel):
    provider: OAuthProvider
    email: str | None = None
    linked_at: datetime


class IdentitiesOut(ApiModel):
    has_password: bool
    identities: list[AuthIdentityOut]


class PasswordResetRequestIn(ApiModel):
    email: str

    _v_email = field_validator("email")(_email)
