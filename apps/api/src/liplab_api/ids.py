"""UUIDv7 (RFC 9562) ids and UTC time helpers. Python 3.12 has no uuid.uuid7."""
from __future__ import annotations

import os
import threading
import time
import uuid
from datetime import UTC, datetime, timedelta, timezone

_lock = threading.Lock()
_last_ms = 0
_seq = 0

KST = timezone(timedelta(hours=9))  # Korea has no DST; avoids a tzdata dependency on Windows.


def uuid7() -> uuid.UUID:
    """Time-ordered UUIDv7. Monotonic within the process (12-bit counter in rand_a)."""
    global _last_ms, _seq
    with _lock:
        ms = time.time_ns() // 1_000_000
        if ms <= _last_ms:
            ms = _last_ms
            _seq += 1
            if _seq > 0xFFF:
                ms += 1
                _seq = 0
        else:
            _seq = int.from_bytes(os.urandom(2), "big") & 0x1FF  # leave headroom for the counter
        _last_ms = ms
        rand_b = int.from_bytes(os.urandom(8), "big") & ((1 << 62) - 1)
        value = ((ms & ((1 << 48) - 1)) << 80) | (0x7 << 76) | (_seq << 64) | (0b10 << 62) | rand_b
    return uuid.UUID(int=value)


def utcnow() -> datetime:
    return datetime.now(UTC)


def kst_day(moment: datetime) -> str:
    """Korean calendar day (quotas reset at KST midnight, 06-monetization §6.2)."""
    return moment.astimezone(KST).date().isoformat()


def kst_day_start(moment: datetime) -> datetime:
    local = moment.astimezone(KST)
    return local.replace(hour=0, minute=0, second=0, microsecond=0).astimezone(UTC)
