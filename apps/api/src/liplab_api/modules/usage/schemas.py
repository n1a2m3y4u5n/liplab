from __future__ import annotations

from typing import Annotated, Any, Literal

from pydantic import ConfigDict, Field, StrictInt

from ...schemas import ApiModel

MAX_EVENTS = 100
MAX_BODY = 64 * 1024  # one batch; the app sends well under 20 KB
ID = r"^[A-Za-z0-9_-]{8,40}$"
Level = Literal["full", "errors"]


class EventIn(ApiModel):
    """Loose on purpose: a bad event is counted as rejected and the rest of the batch still counts (telemetry must
    never be the reason something fails). ``props`` is checked key by key against ``catalog.EVENTS``."""

    model_config = ConfigDict(alias_generator=ApiModel.model_config["alias_generator"], populate_by_name=True, extra="ignore")
    t: Annotated[StrictInt, Field(ge=0, le=10**14)]
    n: str = Field(max_length=24)
    s: str = Field(pattern=ID)  # session id
    sc: str | None = Field(default=None, max_length=80)
    p: dict[str, Any] = Field(default_factory=dict, max_length=40)


KEY = r"^[A-Za-z0-9_-]{16,64}$"  # the device's local random key (secrets.token_urlsafe); only its hash is stored


class EventsIn(ApiModel):
    device_id: str = Field(pattern=ID)
    device_key: str | None = Field(default=None, pattern=KEY)
    level: Level = "full"
    events: list[EventIn] = Field(min_length=1, max_length=MAX_EVENTS)


class EventsOut(ApiModel):
    accepted: int
    rejected: int


class ClearIn(ApiModel):
    device_id: str = Field(pattern=ID)
    device_key: str | None = Field(default=None, pattern=KEY)


class ClearOut(ApiModel):
    deleted: int
