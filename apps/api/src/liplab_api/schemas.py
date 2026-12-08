"""Shared API schema base: camelCase JSON (matches the web app's TypeScript), unknown fields rejected."""
from __future__ import annotations

from pydantic import BaseModel, ConfigDict
from pydantic.alias_generators import to_camel


class ApiModel(BaseModel):
    model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True, extra="forbid", str_strip_whitespace=True)


class OkOut(ApiModel):
    ok: bool = True
