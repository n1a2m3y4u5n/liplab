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
    async def slot(self) -> AsyncIterator[None]:
        if self._inside >= self.workers + self.queue:
            raise AppError(503, "SCORER_BUSY", headers={"Retry-After": "5"})
        self._inside += 1
        try:
            async with self._sem:
                yield
        finally:
            self._inside -= 1
