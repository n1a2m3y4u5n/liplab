"""Global scoring gate (05-architecture §6.3): ``workers`` run at once, ``queue`` may wait, the rest get 503.

The gate also keeps a running average of how long one slot is held, so a refusal can say how long to wait
(``Retry-After`` and ``waitS`` in the problem body: the app shows "잠시 기다려요 n초" and tries once more).
"""
from __future__ import annotations

import asyncio
import math
import time
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from ..errors import AppError

MAX_WAIT_HINT_S = 30


class ScoringGate:
    def __init__(self, workers: int, queue: int, service_s: float = 1.5) -> None:
        self.workers = max(1, workers)
        self.queue = max(0, queue)
        self._sem = asyncio.Semaphore(self.workers)
        self._inside = 0  # running + waiting
        self._service_s = service_s  # moving average of one slot's hold time (seeded, then measured)

    @property
    def inside(self) -> int:
        return self._inside

    @property
    def service_s(self) -> float:
        return self._service_s

    def wait_estimate_s(self, ahead: int | None = None) -> int:
        """Seconds until a newcomer behind ``ahead`` requests (default: everyone inside) would get a slot, 1..30."""
        n = self._inside if ahead is None else ahead
        rounds = max(0, n - self.workers + 1) / self.workers
        return max(1, min(MAX_WAIT_HINT_S, math.ceil(rounds * self._service_s + 0.5)))

    def _busy(self) -> AppError:
        wait = self.wait_estimate_s()
        return AppError(503, "SCORER_BUSY", headers={"Retry-After": str(wait)}, extra={"waitS": wait})

    def _observe(self, held_s: float) -> None:
        self._service_s = 0.8 * self._service_s + 0.2 * min(held_s, 60.0)

    @asynccontextmanager
    async def slot(self, wait_s: float | None = None) -> AsyncIterator[None]:
        """``wait_s``: the longest a request may wait for a free worker (None = as long as it takes). Past the queue
        length, or past the wait, the answer is 503 with Retry-After and ``waitS``: a short line, never a long silent one."""
        if self._inside >= self.workers + self.queue:
            raise self._busy()
        self._inside += 1
        try:
            try:
                await asyncio.wait_for(self._sem.acquire(), wait_s)
            except TimeoutError:
                raise self._busy() from None
            t0 = time.perf_counter()
            try:
                yield
            finally:
                self._sem.release()
                self._observe(time.perf_counter() - t0)
        finally:
            self._inside -= 1
