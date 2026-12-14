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
import os
import threading
import time
from collections import OrderedDict
from collections.abc import Callable
from datetime import datetime

from fastapi import Request

from ..config import RateRule, Settings
from ..errors import AppError

MAX_KEYS = 50_000


class TokenBucketLimiter:
    def __init__(self, rules: dict[str, RateRule], clock: Callable[[], float] = time.monotonic) -> None:
        self.rules = rules
        self.clock = clock
        self._buckets: OrderedDict[str, tuple[float, float, float]] = OrderedDict()  # key -> (tokens, last_ts, burst), LRU
        self._lock = threading.Lock()

    def hit(self, scope: str, subject: str, cost: float = 1.0, rule: RateRule | None = None) -> tuple[bool, float]:
        """Take ``cost`` tokens. Returns (allowed, retry_after_seconds). ``rule`` overrides the configured one (elastic
        per-IP limits pass the rule computed for this IP right now; the bucket keeps its tokens across changes)."""
        rule = rule or self.rules.get(scope)
        if rule is None:
            return True, 0.0
        key = f"{scope}:{subject}"
        now = self.clock()
        with self._lock:
            tokens, last, size = self._buckets.get(key, (rule.burst, now, rule.burst))
            if rule.burst > size:  # an elastic limit grew (more verified accounts on this IP): the new room is usable now
                tokens += rule.burst - size
            tokens = min(rule.burst, tokens + (now - last) * rule.per_sec)
            if tokens >= cost:
                self._buckets[key] = (tokens - cost, now, rule.burst)
                allowed, retry = True, 0.0
            else:
                self._buckets[key] = (tokens, now, rule.burst)
                allowed = False
                retry = (cost - tokens) / rule.per_sec if rule.per_sec > 0 else 3600.0
            self._buckets.move_to_end(key)
            while len(self._buckets) > MAX_KEYS:
                self._buckets.popitem(last=False)
        return allowed, retry

    def check(self, scope: str, subject: str, cost: float = 1.0, rule: RateRule | None = None) -> None:
        allowed, retry = self.hit(scope, subject, cost, rule)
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


MAX_IPS = 20_000
MAX_ACCOUNTS_PER_IP = 2_000


class IpActivity:
    """Which accounts were seen authenticated from which IP subject lately (in memory, like the buckets).

    Fed by ``deps.current_principal`` after a credential is verified, so a client cannot claim accounts it does not
    hold. ``weight(ip)`` = distinct accounts in the window, an account younger than ``new_age_s`` counting ``new_weight``
    (a burst of fresh sign-ups cannot buy a bigger limit)."""

    def __init__(self, window_s: float, new_age_s: float, new_weight: float, clock: Callable[[], float] = time.monotonic) -> None:
        self.window_s, self.new_age_s, self.new_weight, self.clock = window_s, new_age_s, new_weight, clock
        self._ips: OrderedDict[str, OrderedDict[str, tuple[float, float]]] = OrderedDict()
        self._lock = threading.Lock()

    def seen(self, ip: str, account: str, created_at: datetime | None = None, now_utc: datetime | None = None) -> None:
        weight = 1.0
        if created_at is not None and now_utc is not None and (now_utc - created_at).total_seconds() < self.new_age_s:
            weight = self.new_weight
        now = self.clock()
        with self._lock:
            accounts = self._ips.get(ip)
            if accounts is None:
                accounts = self._ips[ip] = OrderedDict()
            accounts[account] = (now, weight)
            accounts.move_to_end(account)
            while len(accounts) > MAX_ACCOUNTS_PER_IP:
                accounts.popitem(last=False)
            self._ips.move_to_end(ip)
            while len(self._ips) > MAX_IPS:
                self._ips.popitem(last=False)

    def weight(self, ip: str) -> float:
        now = self.clock()
        with self._lock:
            accounts = self._ips.get(ip)
            if not accounts:
                return 0.0
            while accounts:  # oldest first (move_to_end on every sighting)
                ts, _ = next(iter(accounts.values()))
                if now - ts <= self.window_s:
                    break
                accounts.popitem(last=False)
            return sum(w for _, w in accounts.values())


class Institutions:
    """Networks the owner listed (a school, a centre on one Wi-Fi): "CIDR [factor] [# name]" per line.

    The file is re-read when its modification time changes (checked at most every ``every_s``), so adding a line needs
    no restart. A broken line is skipped; a missing file means an empty list."""

    def __init__(self, path: str | None, default_factor: float, every_s: float = 30.0, clock: Callable[[], float] = time.monotonic) -> None:
        self.path, self.default_factor, self.every_s, self.clock = path, default_factor, every_s, clock
        self._nets: list[tuple[ipaddress.IPv4Network | ipaddress.IPv6Network, float]] = []
        self._mtime: float | None = None
        self._checked = -1e18
        self._lock = threading.Lock()

    def _reload(self) -> None:
        now = self.clock()
        if not self.path or now - self._checked < self.every_s:
            return
        self._checked = now
        try:
            mtime = os.stat(self.path).st_mtime
        except OSError:
            self._nets, self._mtime = [], None
            return
        if mtime == self._mtime:
            return
        nets = []
        try:
            with open(self.path, encoding="utf-8-sig") as f:
                for line in f:
                    parts = line.split("#", 1)[0].split()
                    if not parts:
                        continue
                    try:
                        net = ipaddress.ip_network(parts[0], strict=False)
                        factor = float(parts[1]) if len(parts) > 1 else self.default_factor
                    except ValueError:
                        continue
                    if 1 <= factor <= 1000:
                        nets.append((net, factor))
        except OSError:
            return
        self._nets, self._mtime = nets, mtime

    def factor(self, ip: str) -> float:
        with self._lock:
            self._reload()
            nets = self._nets
        if not nets:
            return 1.0
        try:
            addr = ipaddress.ip_address(ip.strip().split("%", 1)[0])
        except ValueError:
            return 1.0
        if isinstance(addr, ipaddress.IPv6Address) and addr.ipv4_mapped is not None:
            addr = addr.ipv4_mapped
        return max((f for net, f in nets if addr.version == net.version and addr in net), default=1.0)


def ip_rule(state: object, settings: Settings, scope: str, ip: str) -> RateRule | None:
    """The rule for ``scope`` at this IP right now: base x institution factor + accounts x share (see config)."""
    base = settings.rate_limits.get(scope)
    if base is None:
        return None
    institutions = getattr(state, "institutions", None)
    factor = institutions.factor(ip) if institutions is not None else 1.0
    share = settings.ip_shares.get(scope)
    activity = getattr(state, "ip_activity", None)
    n = 0.0
    if share is not None and activity is not None:
        n = min(activity.weight(ip_subject(ip)), float(settings.ip_share_max_accounts))
    if factor == 1.0 and n == 0.0:
        return base
    extra_b, extra_r = (n * share.burst, n * share.per_sec) if share is not None else (0.0, 0.0)
    return RateRule(burst=base.burst * factor + extra_b, per_sec=base.per_sec * factor + extra_r)


def hit_ip(state: object, settings: Settings, scope: str, ip: str, cost: float = 1.0) -> tuple[bool, float]:
    """Per-IP bucket with the elastic rule; (allowed, retry_after)."""
    return state.limiter.hit(scope, ip_subject(ip), cost, ip_rule(state, settings, scope, ip))  # type: ignore[attr-defined]


def check_ip(state: object, settings: Settings, scope: str, ip: str, cost: float = 1.0) -> None:
    """Per-IP bucket with the elastic rule (raises 429)."""
    state.limiter.check(scope, ip_subject(ip), cost, ip_rule(state, settings, scope, ip))  # type: ignore[attr-defined]


def ip_limit(scope: str) -> Callable:
    """Dependency: per-IP bucket for ``scope`` (used before authentication, e.g. auth.login), elastic (``ip_rule``)."""

    async def _dep(request: Request) -> None:
        settings: Settings = request.app.state.settings
        check_ip(request.app.state, settings, scope, client_ip(request, settings))

    return _dep
