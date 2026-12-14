from __future__ import annotations

import uuid
from datetime import datetime
from typing import Literal

from pydantic import ConfigDict, Field, field_validator, model_validator

from ...schemas import ApiModel
from .models import MAX_BODY

FeedbackKind = Literal["practice", "general", "problem"]
FeedbackReason = Literal["sound", "wrong_answer", "picture", "other"]
PracticeKind = Literal["listen", "lips", "speak", "talk", "review"]
FeedbackEntry = Literal["done", "today", "menu", "sidebar", "problem"]


class DeviceIn(ApiModel):
    """What the person agreed to send along. Unknown keys are dropped, not rejected."""

    model_config = ConfigDict(
        alias_generator=ApiModel.model_config["alias_generator"], populate_by_name=True, extra="ignore", str_strip_whitespace=True
    )

    kind: str | None = Field(default=None, max_length=32)
    platform: str | None = Field(default=None, max_length=32)
    os_version: str | None = Field(default=None, max_length=32)
    app_version: str | None = Field(default=None, max_length=32)
    locale: str | None = Field(default=None, max_length=32)


class FeedbackIn(ApiModel):
    kind: FeedbackKind
    mood: int | None = Field(default=None, ge=1, le=3)
    body: str | None = Field(default=None, min_length=1, max_length=MAX_BODY)
    reason: FeedbackReason | None = None
    screen: str | None = Field(default=None, max_length=120)
    item_id: str | None = Field(default=None, max_length=120)
    practice_kind: PracticeKind | None = None
    entry: FeedbackEntry | None = None
    app_build: str | None = Field(default=None, max_length=32)
    include_device: bool = False
    device: DeviceIn | None = None

    @field_validator("screen")
    @classmethod
    def _screen_path_only(cls, v: str | None) -> str | None:
        """Keep the route, never a query string or fragment (they can carry tokens or names)."""
        if v is None:
            return None
        v = v.split("?", 1)[0].split("#", 1)[0].strip()
        return v or None

    @field_validator("item_id", "app_build")
    @classmethod
    def _blank_is_none(cls, v: str | None) -> str | None:
        return v or None

    @model_validator(mode="after")
    def _kind_rules(self) -> "FeedbackIn":
        if self.kind == "practice" and self.mood is None:
            raise ValueError("mood is required for practice feedback")
        if self.kind == "problem":
            if self.reason is None:
                raise ValueError("reason is required for a problem report")
            if not (self.item_id or self.screen):
                raise ValueError("itemId or screen is required for a problem report")
        elif self.reason is not None:
            raise ValueError("reason is only for a problem report")
        if self.kind == "general" and self.body is None:
            raise ValueError("body is required for general feedback")
        return self


class FeedbackCreatedOut(ApiModel):
    id: uuid.UUID
    created_at: datetime


class FeedbackPatchIn(ApiModel):
    body: str = Field(min_length=1, max_length=MAX_BODY)


class FeedbackIdOut(ApiModel):
    id: uuid.UUID
