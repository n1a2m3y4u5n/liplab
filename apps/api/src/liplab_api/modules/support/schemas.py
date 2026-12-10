from __future__ import annotations

import uuid
from datetime import datetime
from typing import Literal

from pydantic import Field, field_validator

from ...schemas import ApiModel
from ..auth.schemas import _email

SupportCategory = Literal["usage", "bug", "billing", "account", "suggestion", "other"]
SupportStatus = Literal["open", "in_progress", "answered"]


class AttachmentUploadOut(ApiModel):
    id: uuid.UUID
    claim_token: str
    content_type: str
    size_bytes: int
    filename: str


class AttachmentRefIn(ApiModel):
    id: uuid.UUID
    claim_token: str = Field(min_length=8, max_length=128)


class AppInfoIn(ApiModel):
    screen_path: str | None = Field(default=None, max_length=120)
    device_kind: str | None = Field(default=None, max_length=64)
    app_version: str | None = Field(default=None, max_length=32)


class TicketCreateIn(ApiModel):
    email: str
    category: SupportCategory
    title: str = Field(min_length=1, max_length=120)
    body: str = Field(min_length=1, max_length=2000)
    attachments: list[AttachmentRefIn] = Field(default_factory=list, max_length=3)
    include_app_info: bool = False
    app_info: AppInfoIn | None = None

    _v_email = field_validator("email")(_email)


class TicketCreatedOut(ApiModel):
    id: uuid.UUID
    ticket_no: str
    category: SupportCategory
    status: SupportStatus
    email: str
    created_at: datetime
    lookup_token: str
    lookup_expires_at: datetime


class TicketSummaryOut(ApiModel):
    id: uuid.UUID
    ticket_no: str
    category: SupportCategory
    title: str
    status: SupportStatus
    created_at: datetime
    updated_at: datetime
    message_count: int


class SupportMessageOut(ApiModel):
    id: uuid.UUID
    author_role: Literal["user", "staff"]
    body: str
    created_at: datetime


class SupportAttachmentOut(ApiModel):
    id: uuid.UUID
    content_type: str
    size_bytes: int
    filename: str


class TicketDetailOut(ApiModel):
    id: uuid.UUID
    ticket_no: str
    category: SupportCategory
    title: str
    status: SupportStatus
    email: str
    app_info: dict | None = None
    created_at: datetime
    updated_at: datetime
    messages: list[SupportMessageOut]
    attachments: list[SupportAttachmentOut]


class MessageCreateIn(ApiModel):
    body: str = Field(min_length=1, max_length=2000)


class TicketLookupIn(ApiModel):
    ticket_no: str = Field(min_length=4, max_length=32)
    token: str = Field(min_length=16, max_length=128)


class TicketLookupMessageIn(TicketLookupIn):
    body: str = Field(min_length=1, max_length=2000)
