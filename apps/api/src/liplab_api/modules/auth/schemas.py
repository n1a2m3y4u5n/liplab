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


class UserOut(ApiModel):
    id: uuid.UUID
    kind: str
    email: str
    status: str
    display_name: str | None = None
    has_password: bool = True


class SessionOut(ApiModel):
    id: uuid.UUID
    client: str
    created_at: datetime
    last_seen_at: datetime
    expires_at: datetime
    current: bool = False


class AuthOut(ApiModel):
    user: UserOut
    session: SessionOut
    csrf_token: str | None = None  # web: send back as X-CSRF-Token on state-changing requests
    token: str | None = None  # native only: send as Authorization: Bearer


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
