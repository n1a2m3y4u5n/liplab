"""In-memory token buckets keyed by ``scope:subject`` (05-architecture §6.3).

Single-process only: with several instances each one counts separately (``Settings.validate_runtime`` refuses a
multi-worker production start without a shared backend). Swap ``TokenBucketLimiter`` for a Redis implementation with
the same ``hit`` signature when scaling out.

The map is bounded: past ``MAX_KEYS`` the least recently used bucket is dropped in O(1) (security review L6: the old
full sweep ran under the lock on every request once 50 000 un-refilled keys piled up). Dropping a bucket only forgets a
limit, it never blocks anyone; to reset their own bucket a client would need ``MAX_KEYS`` fresh subjects, and IPv6
subjects are whole /64s (``ip_subject``).
"""
from __future__ import annotations

import ipaddress
import math
import threading
import time
from collections import OrderedDict
from collections.abc import Callable

from fastapi import Request

from ..config import RateRule, Settings
from ..errors import AppError

MAX_KEYS = 50_000


class TokenBucketLimiter:
    def __init__(self, rules: dict[str, RateRule], clock: Callable[[], float] = time.monotonic) -> None:
        self.rules = rules
        self.clock = clock
        self._buckets: OrderedDict[str, tuple[float, float]] = OrderedDict()  # key -> (tokens, last_ts), LRU order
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
            self._buckets.move_to_end(key)
            while len(self._buckets) > MAX_KEYS:
                self._buckets.popitem(last=False)
        return allowed, retry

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


def ip_subject(ip: str) -> str:
    """The subject an IP is limited as: an IPv4 address, or the whole IPv6 /64 (one home or one VM gets a /64 and can
    rotate through it at will). IPv4-mapped IPv6 counts as the IPv4 address. Anything unparsable is used as is."""
    try:
        addr = ipaddress.ip_address(ip.strip().split("%", 1)[0])
    except ValueError:
        return ip[:64]
    if isinstance(addr, ipaddress.IPv6Address):
        if addr.ipv4_mapped is not None:
            return str(addr.ipv4_mapped)
        return str(ipaddress.IPv6Network((addr, 64), strict=False))
    return str(addr)


def ip_limit(scope: str) -> Callable:
    """Dependency: per-IP bucket for ``scope`` (used before authentication, e.g. auth.login)."""

    async def _dep(request: Request) -> None:
        settings: Settings = request.app.state.settings
        request.app.state.limiter.check(scope, ip_subject(client_ip(request, settings)))

    return _dep
