"""What can be bought (06-monetization §2). Prices are KRW, VAT included, as shown on the plan screen."""
from __future__ import annotations

from dataclasses import dataclass
from typing import Final, Literal


@dataclass(frozen=True)
class Sku:
    sku: str
    plan: Literal["plus", "family", "therapist"]
    period: Literal["month", "year"]
    price_krw: int
    renews: bool  # False = one-year pass: back to basic after a year, never charged again
    nanum: bool = False  # 나눔 요금 (income support): granted after a check, never self-serve


SKUS: Final[dict[str, Sku]] = {
    s.sku: s
    for s in (
        Sku("plus.month", "plus", "month", 7_900, True),
        Sku("plus.year", "plus", "year", 59_000, True),
        Sku("family.month", "family", "month", 12_900, True),
        Sku("family.year", "family", "year", 99_000, True),
        Sku("therapist.month", "therapist", "month", 19_900, True),
        Sku("therapist.year", "therapist", "year", 199_000, True),
        Sku("pass.plus.year", "plus", "year", 59_000, False),
        Sku("pass.family.year", "family", "year", 99_000, False),
        Sku("nanum.plus.year", "plus", "year", 12_000, True, nanum=True),
        Sku("nanum.family.year", "family", "year", 19_000, True, nanum=True),
    )
}
PAID_PLANS: Final = frozenset(s.plan for s in SKUS.values())
