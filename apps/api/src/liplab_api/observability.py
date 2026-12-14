"""Error reporting hook (Sentry-compatible), off unless ``LIPLAB_ERROR_DSN`` is set.

What leaves the server is only: exception type, module, stack frames (file, function, line) and the release/env
labels. Never request bodies, headers, cookies, URLs with query strings, users, IPs, local variables, breadcrumbs or
exception *messages* (they could carry a sentence, a name or a sound label). ``scrub_event`` is the single gate and is
unit tested; the sdk is imported only when a DSN is configured, so it stays an optional dependency.
"""
from __future__ import annotations

import logging
from typing import Any

from . import __version__
from .config import Settings

log = logging.getLogger("liplab.observability")

_KEEP_FRAME = ("filename", "function", "lineno", "module", "abs_path", "in_app")


def scrub_event(event: dict[str, Any], hint: dict[str, Any] | None = None) -> dict[str, Any] | None:
    """Return a copy of a Sentry event with everything but the crash shape removed."""
    out: dict[str, Any] = {
        "event_id": event.get("event_id"),
        "timestamp": event.get("timestamp"),
        "platform": event.get("platform", "python"),
        "level": event.get("level", "error"),
        "release": event.get("release"),
        "environment": event.get("environment"),
    }
    values = []
    for exc in (event.get("exception") or {}).get("values", []) or []:
        frames = [
            {k: f[k] for k in _KEEP_FRAME if k in f}
            for f in ((exc.get("stacktrace") or {}).get("frames") or [])
        ]
        values.append(
            {
                "type": exc.get("type"),
                "module": exc.get("module"),
                "stacktrace": {"frames": frames},
                "mechanism": exc.get("mechanism"),
            }
        )
    if values:
        out["exception"] = {"values": values}
    elif event.get("logentry") or event.get("message"):
        out["message"] = "log event (message withheld)"
    return {k: v for k, v in out.items() if v is not None}


def init_error_reporting(settings: Settings) -> bool:
    """Start the reporter when a DSN is set and sentry-sdk is installed. Returns whether it is on."""
    if settings.error_dsn is None or not settings.error_dsn.get_secret_value().strip():
        return False
    try:
        import sentry_sdk
    except ImportError:
        log.warning("LIPLAB_ERROR_DSN is set but sentry-sdk is not installed; error reporting stays off")
        return False
    sentry_sdk.init(
        dsn=settings.error_dsn.get_secret_value().strip(),
        release=f"liplab-api@{__version__}",
        environment=settings.env or "unknown",
        send_default_pii=False,
        include_local_variables=False,
        max_request_body_size="never",
        sample_rate=settings.error_sample_rate,
        traces_sample_rate=0.0,
        max_breadcrumbs=0,
        before_send=scrub_event,
        before_breadcrumb=lambda crumb, hint: None,
    )
    log.info("error reporting on")
    return True
