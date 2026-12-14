"""Global scoring gate (05-architecture §6.3): ``workers`` run at once, ``queue`` may wait, the rest get 503."""
from __future__ import annotations

import asyncio
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from ..errors import AppError


class ScoringGate:
    def __init__(self, workers: int, queue: int) -> None:
        self.workers = workers
        self.queue = queue
        self._sem = asyncio.Semaphore(workers)
        self._inside = 0  # running + waiting

    @property
    def inside(self) -> int:
        return self._inside

    @asynccontextmanager
    async def slot(self, wait_s: float | None = None) -> AsyncIterator[None]:
        """``wait_s``: the longest a request may wait for a free worker (None = as long as it takes). Past the queue
        length, or past the wait, the answer is 503 with Retry-After: a short line, never a long silent one."""
        if self._inside >= self.workers + self.queue:
            raise AppError(503, "SCORER_BUSY", headers={"Retry-After": "5"})
        self._inside += 1
        try:
            try:
                await asyncio.wait_for(self._sem.acquire(), wait_s)
            except TimeoutError:
                raise AppError(503, "SCORER_BUSY", headers={"Retry-After": "5"}) from None
            try:
                yield
            finally:
                self._sem.release()
        finally:
            self._inside -= 1
