from __future__ import annotations

import uuid
from datetime import datetime
from typing import Literal

from pydantic import Field, StrictBool, field_validator

from ...schemas import ApiModel

Comm = Literal["speech", "sign", "both", "text"]
SettingValue = bool | int | float | str | None


class LearnerCreate(ApiModel):
    kind: Literal["self", "child"]
    display_name: str = Field(min_length=1, max_length=40)
    comm_mode: Comm | None = None
    settings: dict[str, SettingValue] = Field(default_factory=dict)
    guardian_consent: StrictBool = False  # required for kind=child (05 §6.8, under-14 via guardian only)

    @field_validator("settings")
    @classmethod
    def _small(cls, v: dict[str, SettingValue]) -> dict[str, SettingValue]:
        return _check_settings(v)


class LearnerUpdate(ApiModel):
    display_name: str | None = Field(default=None, min_length=1, max_length=40)
    comm_mode: Comm | None = None
    settings: dict[str, SettingValue] | None = None

    @field_validator("settings")
    @classmethod
    def _small(cls, v: dict[str, SettingValue] | None) -> dict[str, SettingValue] | None:
        return None if v is None else _check_settings(v)


class LearnerOut(ApiModel):
    id: uuid.UUID
    kind: str
    display_name: str
    comm_mode: str | None
    settings: dict[str, SettingValue]
    created_at: datetime


def _check_settings(v: dict[str, SettingValue]) -> dict[str, SettingValue]:
    if len(v) > 30:
        raise ValueError("too many settings")
    for key, value in v.items():
        if not (1 <= len(key) <= 40) or not key.replace("_", "").replace(".", "").isalnum():
            raise ValueError("bad setting key")
        if isinstance(value, str) and len(value) > 200:
            raise ValueError("setting value too long")
    return v
