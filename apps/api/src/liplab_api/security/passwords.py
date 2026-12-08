"""argon2id hashing with a concurrency cap, and the password policy (05-architecture §6.1)."""
from __future__ import annotations

import asyncio
from functools import lru_cache
from pathlib import Path

from argon2 import PasswordHasher, Type
from argon2.exceptions import InvalidHashError, VerificationError, VerifyMismatchError

from ..errors import AppError

MIN_LEN = 8
MAX_LEN = 128


@lru_cache(maxsize=1)
def common_passwords() -> frozenset[str]:
    path = Path(__file__).with_name("common_passwords.txt")
    words = (line.strip().lower() for line in path.read_text(encoding="utf-8").splitlines())
    return frozenset(w for w in words if w and not w.startswith("#"))


def check_policy(password: str, email: str | None = None) -> None:
    """8–128 characters, not on the common-password list, not the email or its local part."""
    if not (MIN_LEN <= len(password) <= MAX_LEN):
        raise AppError(422, "WEAK_PASSWORD", extra={"reason": "length", "min": MIN_LEN, "max": MAX_LEN})
    lowered = password.lower()
    if lowered in common_passwords():
        raise AppError(422, "WEAK_PASSWORD", extra={"reason": "common"})
    if email:
        e = email.strip().lower()
        if lowered in {e, e.split("@", 1)[0]}:
            raise AppError(422, "WEAK_PASSWORD", extra={"reason": "email"})
    if len(set(password)) < 3:
        raise AppError(422, "WEAK_PASSWORD", extra={"reason": "repetitive"})


class Passwords:
    """argon2id in worker threads; at most ``concurrency`` hashes run at once (memory-hard: 19 MiB each)."""

    def __init__(self, time_cost: int, memory_kib: int, parallelism: int, concurrency: int) -> None:
        self._hasher = PasswordHasher(
            time_cost=time_cost, memory_cost=memory_kib, parallelism=parallelism, hash_len=32, salt_len=16, type=Type.ID
        )
        self._sem = asyncio.Semaphore(concurrency)
        self._dummy: str | None = None

    async def hash(self, password: str) -> str:
        async with self._sem:
            return await asyncio.to_thread(self._hasher.hash, password)

    async def verify(self, stored_hash: str, password: str) -> tuple[bool, bool]:
        """Returns (ok, needs_rehash)."""

        def _verify() -> tuple[bool, bool]:
            try:
                self._hasher.verify(stored_hash, password)
            except (VerifyMismatchError, VerificationError, InvalidHashError):
                return False, False
            return True, self._hasher.check_needs_rehash(stored_hash)

        async with self._sem:
            return await asyncio.to_thread(_verify)

    async def burn(self, password: str) -> None:
        """Spend the same time as a real verify for unknown accounts (anti-enumeration)."""
        if self._dummy is None:
            self._dummy = await self.hash("liplab-dummy-password-for-timing")
        await self.verify(self._dummy, password)
