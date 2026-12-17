"""Wire shape of the review list kept on the device (web ``review-store.js``). Times are epoch milliseconds (UTC)."""
from __future__ import annotations

from typing import Annotated, Literal

from pydantic import Field, StrictInt

from ...schemas import ApiModel

MAX_ITEMS = 500
EpochMs = Annotated[StrictInt, Field(ge=0, le=10**14)]
ItemType = Literal["listen", "lips", "speak", "talk", "play"]
Status = Literal["open", "solved", "hidden", "deleted"]


class ReviewItem(ApiModel):
    key: str = Field(min_length=3, max_length=90)
    type: ItemType
    item: str = Field(min_length=1, max_length=60)
    where: str = Field(default="", max_length=40)
    options: list[str] = Field(default_factory=list, max_length=4)
    first: EpochMs
    last: EpochMs
    wrong: StrictInt = Field(ge=0, le=100_000)
    right: StrictInt = Field(ge=0, le=100_000)
    status: Status
    status_at: EpochMs


class ReviewStateIn(ApiModel):
    items: list[ReviewItem] = Field(max_length=MAX_ITEMS)


class ReviewStateOut(ApiModel):
    rev: int
    items: list[ReviewItem]
