"""In-memory token buckets keyed by ``scope:subject`` (05-architecture §6.3).

Single-process only: with several instances each one counts separately. Swap ``TokenBucketLimiter`` for a Redis
implementation with the same ``hit`` signature when scaling out.
"""
from __future__ import annotations

import math
import threading
import time
from collections.abc import Callable

from fastapi import Request

from ..config import RateRule, Settings
from ..errors import AppError

MAX_KEYS = 50_000


class TokenBucketLimiter:
    def __init__(self, rules: dict[str, RateRule], clock: Callable[[], float] = time.monotonic) -> None:
        self.rules = rules
        self.clock = clock
        self._buckets: dict[str, tuple[float, float]] = {}  # key -> (tokens, last_ts)
        self._lock = threading.Lock()

    def hit(self, scope: str, subject: str, cost: float = 1.0) -> tuple[bool, float]:
        """Take ``cost`` tokens. Returns (allowed, retry_after_seconds)."""
        rule = self.rules.get(scope)
        if rule is None:
            return True, 0.0
        key = f"{scope}:{subject}"
        now = self.clock()
        with self._lock:
            tokens, last = self._buckets.get(key, (rule.burst, now))
            tokens = min(rule.burst, tokens + (now - last) * rule.per_sec)
            if tokens >= cost:
                self._buckets[key] = (tokens - cost, now)
                allowed, retry = True, 0.0
            else:
                self._buckets[key] = (tokens, now)
                allowed = False
                retry = (cost - tokens) / rule.per_sec if rule.per_sec > 0 else 3600.0
            if len(self._buckets) > MAX_KEYS:
                self._sweep(now)
        return allowed, retry

    def _sweep(self, now: float) -> None:
        # Drop buckets that have refilled completely; they carry no state.
        full = []
        for k, (tokens, last) in self._buckets.items():
            rule = self.rules.get(k.split(":", 1)[0])  # scopes never contain ':'; subjects (IPv6) may
            if rule is None or tokens + (now - last) * rule.per_sec >= rule.burst:
                full.append(k)
        for k in full:
            self._buckets.pop(k, None)

    def check(self, scope: str, subject: str, cost: float = 1.0) -> None:
        allowed, retry = self.hit(scope, subject, cost)
        if not allowed:
            raise AppError(429, "RATE_LIMITED", headers={"Retry-After": str(max(1, math.ceil(retry)))})


def client_ip(request: Request, settings: Settings) -> str:
    """Socket peer, or a header set by a trusted proxy. X-Forwarded-For is never trusted (spoofable)."""
    if settings.trusted_ip_header:
        value = request.headers.get(settings.trusted_ip_header)
        if value:
            return value.strip()
    return request.client.host if request.client else "unknown"


def ip_limit(scope: str) -> Callable:
    """Dependency: per-IP bucket for ``scope`` (used before authentication, e.g. auth.login)."""

    async def _dep(request: Request) -> None:
        settings: Settings = request.app.state.settings
        request.app.state.limiter.check(scope, client_ip(request, settings))

    return _dep
