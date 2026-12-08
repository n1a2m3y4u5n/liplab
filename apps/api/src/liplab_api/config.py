"""Settings (pydantic-settings, env prefix ``LIPLAB_``).

Secrets come only from the environment or the gitignored ``apps/api/.env``. ``.env.example`` holds placeholders.
"""
from __future__ import annotations

import base64
import binascii
from pathlib import Path
from typing import Literal

from pydantic import BaseModel, Field, SecretStr
from pydantic_settings import BaseSettings, SettingsConfigDict

API_ROOT = Path(__file__).resolve().parents[2]  # apps/api
REPO_ROOT = API_ROOT.parents[1]
DEFAULT_ENV_FILE = API_ROOT / ".env"
PLACEHOLDER_MARKERS = ("change-me", "placeholder", "replace-me")
MAX_BODY_BYTES = 2 * 1024 * 1024  # declared length: EdgeMiddleware; streamed bytes: route max_body_size where set


class RateRule(BaseModel):
    """Token bucket: ``burst`` tokens, refilled at ``per_sec`` tokens per second."""

    burst: float
    per_sec: float


# 05-architecture §6.3 (initial values). Keys are "scope"; the subject (ip / user) is chosen by the caller.
DEFAULT_RATE_RULES: dict[str, RateRule] = {
    "anon.default": RateRule(burst=300, per_sec=5),
    "auth.login": RateRule(burst=10, per_sec=1 / 6),
    "auth.signup": RateRule(burst=5, per_sec=1 / 720),
    "api.read": RateRule(burst=120, per_sec=2),
    "api.write": RateRule(burst=60, per_sec=1),
    "speaking.score": RateRule(burst=10, per_sec=1 / 6),
    "speaking.score.day": RateRule(burst=300, per_sec=300 / 86400),
    "privacy.export": RateRule(burst=2, per_sec=2 / 86400),
    # Practice-log sync (decision 0006): requests per user, and sessions per user (cost = batch size) so a cold backlog
    # of ~1,000 sessions goes up at once but a client cannot grow storage faster than ~1,000 sessions a day.
    "practice.sync": RateRule(burst=30, per_sec=1 / 6),
    "practice.sync.sessions": RateRule(burst=1000, per_sec=1000 / 86400),
    # Redeeming a link code (decision 0010): every attempt, right or wrong, per user and per IP (a clinic may share one
    # IP). 8 characters of 31 make guessing hopeless at this pace, and a guessed code only opens a request the learner
    # must approve.
    "share.redeem": RateRule(burst=5, per_sec=1 / 120),
    "share.redeem.ip": RateRule(burst=20, per_sec=1 / 60),
}


def _default_db_url() -> str:
    return f"sqlite+aiosqlite:///{(API_ROOT / 'var' / 'dev.db').as_posix()}"


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_prefix="LIPLAB_",
        env_file=DEFAULT_ENV_FILE,
        env_file_encoding="utf-8",
        extra="ignore",
    )

    env: Literal["dev", "test", "prod"] = "dev"
    database_url: str = Field(default_factory=_default_db_url)

    # Field encryption (§6.4). KEKs are 32 bytes, base64url. Up to four versions can be loaded at once for rotation.
    kek_active: str = "v1"
    kek_v1: SecretStr | None = None
    kek_v2: SecretStr | None = None
    kek_v3: SecretStr | None = None
    kek_v4: SecretStr | None = None
    bidx_key: SecretStr | None = None  # HMAC key for the email blind index
    ip_hmac_key: SecretStr | None = None  # HMAC key for audit-log IPs
    dev_keys: bool = False  # set by dev tooling when it generated the keys; refused in prod

    # HTTP
    cors_origins: list[str] = ["http://127.0.0.1:5173", "http://localhost:5173"]
    same_origins: list[str] = ["http://127.0.0.1:8000", "http://localhost:8000"]
    trusted_ip_header: str | None = None  # e.g. "fly-client-ip" behind a trusted proxy; never X-Forwarded-For
    max_body_bytes: int = MAX_BODY_BYTES

    # Sessions (§6.1)
    cookie_secure: bool = True
    session_idle_days: int = 7
    session_absolute_days: int = 30
    max_sessions_per_user: int = 5
    login_lock_attempts: int = 5
    login_lock_window_s: int = 900

    # argon2id (§6.1: m=19MiB, t=2, p=1, four hashes at once)
    argon2_time_cost: int = 2
    argon2_memory_kib: int = 19456
    argon2_parallelism: int = 1
    hash_concurrency: int = 4

    # Limits (§6.3)
    rate_limits: dict[str, RateRule] = Field(default_factory=lambda: dict(DEFAULT_RATE_RULES))
    scorer_workers: int = 2
    scorer_queue: int = 8

    # Product
    # Dev/test payment provider (HMAC-signed JSON webhooks). Ignored when env == 'prod'.
    billing_dev_secret: SecretStr | None = None
    beta_all_free: bool = True  # seeds the DB feature flag on first start (06-monetization §6.2)
    content_dir: Path = REPO_ROOT / "packages" / "content"
    deletion_grace_days: int = 7
    stale_session_hours: int = 2
    review_daily_cap: int = 20

    # ---- derived -------------------------------------------------------------------------------------------
    @property
    def keks(self) -> dict[str, bytes]:
        out: dict[str, bytes] = {}
        for version in ("v1", "v2", "v3", "v4"):
            secret = getattr(self, f"kek_{version}")
            if secret is not None and secret.get_secret_value():
                out[version] = decode_key(secret.get_secret_value())
        return out

    @property
    def bidx_key_bytes(self) -> bytes:
        return decode_key(_required(self.bidx_key, "LIPLAB_BIDX_KEY"))

    @property
    def ip_hmac_key_bytes(self) -> bytes:
        return decode_key(_required(self.ip_hmac_key, "LIPLAB_IP_HMAC_KEY"))

    @property
    def cookie_name(self) -> str:
        # __Host- requires Secure, Path=/ and no Domain. Plain-http dev without Secure falls back to lp_sid.
        return "__Host-lp_sid" if self.cookie_secure else "lp_sid"

    def missing_secrets(self) -> list[str]:
        """Names of secrets that are missing or malformed. Values are never included."""
        problems: list[str] = []
        try:
            keks = self.keks
        except ValueError:
            keks = {}
            problems.append("LIPLAB_KEK_V* (malformed)")
        if self.kek_active not in keks:
            problems.append(f"LIPLAB_KEK_{self.kek_active.upper()}")
        for name, secret in (("LIPLAB_BIDX_KEY", self.bidx_key), ("LIPLAB_IP_HMAC_KEY", self.ip_hmac_key)):
            if secret is None or not secret.get_secret_value():
                problems.append(name)
                continue
            try:
                decode_key(secret.get_secret_value())
            except ValueError:
                problems.append(f"{name} (malformed)")
        return problems

    def validate_runtime(self) -> None:
        """Refuse to start without keys; in prod also refuse dev or placeholder keys (§6.5)."""
        problems = self.missing_secrets()
        if self.env == "prod":
            if self.dev_keys:
                problems.append("LIPLAB_DEV_KEYS must be false in prod")
            for name in ("kek_v1", "kek_v2", "kek_v3", "kek_v4", "bidx_key", "ip_hmac_key"):
                secret = getattr(self, name)
                if secret is not None and any(m in secret.get_secret_value().lower() for m in PLACEHOLDER_MARKERS):
                    problems.append(f"LIPLAB_{name.upper()} is a placeholder")
            if not self.cookie_secure:
                problems.append("LIPLAB_COOKIE_SECURE must be true in prod")
        if problems:
            raise RuntimeError("LIPLAB API cannot start; fix these settings: " + ", ".join(problems))


def _required(secret: SecretStr | None, name: str) -> str:
    if secret is None or not secret.get_secret_value():
        raise RuntimeError(f"{name} is not set")
    return secret.get_secret_value()


def decode_key(value: str) -> bytes:
    """Decode a 32-byte base64url key (padding optional)."""
    raw = value.strip()
    try:
        key = base64.urlsafe_b64decode(raw + "=" * (-len(raw) % 4))
    except (binascii.Error, ValueError) as exc:  # pragma: no cover - message only
        raise ValueError("key is not base64url") from exc
    if len(key) != 32:
        raise ValueError("key must be 32 bytes")
    return key


def encode_key(key: bytes) -> str:
    return base64.urlsafe_b64encode(key).decode().rstrip("=")
