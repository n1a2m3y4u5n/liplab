"""Short, human device names for the signed-in device list ("Chrome · Windows 11", "립랩 앱 · Galaxy S24 (Android 15)").

Only the short name is stored (``auth_sessions.device_name``); the raw User-Agent is never kept. No IP, no location.
The app sends the model and system in ``X-Liplab-Device`` (ASCII, from the Capacitor Device plugin, e.g. "Galaxy S24 (Android 15)")
and the name becomes "립랩 앱 · Galaxy S24 (Android 15)"; a browser may add
``X-Liplab-Platform-Version`` (``navigator.userAgentData`` platformVersion) so Windows 11 and recent macOS can be told apart,
because the User-Agent string freezes both ("Windows NT 10.0", "Mac OS X 10_15_7").
"""
from __future__ import annotations

import re
import unicodedata

from starlette.requests import Request

MAX_LEN = 48  # the column holds 64
_CTRL = re.compile(r"[\x00-\x1f\x7f<>\"'`\\]")

_BROWSERS = (  # order matters: Edge, Opera and Samsung Internet also say "Chrome"; Chrome also says "Safari"
    (re.compile(r"\b(?:Edg|EdgA|EdgiOS)/"), "Edge"),
    (re.compile(r"\bOPR/|\bOpera\b"), "Opera"),
    (re.compile(r"\bSamsungBrowser/"), "삼성 인터넷"),
    (re.compile(r"\b(?:Firefox|FxiOS)/"), "Firefox"),
    (re.compile(r"\b(?:Chrome|CriOS|HeadlessChrome)/"), "Chrome"),
    (re.compile(r"\bSafari/"), "Safari"),
)


def clean(text: str | None, limit: int = MAX_LEN) -> str | None:
    """Printable text only, one line, trimmed; ``None`` when nothing is left."""
    if not text:
        return None
    t = unicodedata.normalize("NFC", _CTRL.sub(" ", text))
    t = " ".join(t.split())
    return t[:limit].strip() or None


def _windows(platform_version: str | None) -> str:
    try:
        major = int((platform_version or "").split(".")[0])
    except ValueError:
        return "Windows"
    return "Windows 11" if major >= 13 else "Windows 10"


def _os(ua: str, platform_version: str | None) -> str | None:
    if "Windows NT" in ua:
        return _windows(platform_version) if platform_version else "Windows"
    m = re.search(r"Android (\d+)", ua)
    if m:
        return f"Android {m.group(1)}"
    if "Android" in ua:
        return "Android"
    m = re.search(r"(?:iPhone|CPU) OS (\d+)", ua)
    if "iPhone" in ua:
        return f"iPhone (iOS {m.group(1)})" if m else "iPhone"
    if "iPad" in ua:
        return f"iPad (iPadOS {m.group(1)})" if m else "iPad"
    if "Mac OS X" in ua or "Macintosh" in ua:
        return "macOS"
    if "CrOS" in ua:
        return "ChromeOS"
    if "Linux" in ua:
        return "Linux"
    return None


def parse_user_agent(ua: str | None, platform_version: str | None = None) -> str | None:
    """'브라우저 · 운영체제' from a User-Agent, or ``None`` when it says nothing useful."""
    if not ua:
        return None
    browser = next((name for rx, name in _BROWSERS if rx.search(ua)), None)
    os_name = _os(ua, clean(platform_version, 16))
    if browser and os_name:
        return f"{browser} · {os_name}"
    return browser or os_name


def app_label(ua: str | None, client: str | None) -> str | None:
    """'립랩 앱 · SM-S921N (Android 15)' from the app web view's User-Agent (the model code, not the marketing name)."""
    ua = ua or ""
    if client == "android":
        m = re.search(r"Android (\d+)[\d.]*;\s*([^;)]+)", ua)
        if m:
            model = re.sub(r"\s*Build/.*$", "", m.group(2)).strip()
            return f"립랩 앱 · {model} (Android {m.group(1)})" if model else f"립랩 앱 · Android {m.group(1)}"
        return "립랩 앱 · Android"
    if client == "ios":
        m = re.search(r"OS (\d+)", ua)
        kind = "iPad" if "iPad" in ua else "iPhone"
        return f"립랩 앱 · {kind} (iOS {m.group(1)})" if m else f"립랩 앱 · {kind}"
    return None


def request_device(request: Request | None, client: str | None = None) -> str | None:
    """The name to store for a session created by ``request``: what the app says about itself (``X-Liplab-Device``),
    else the app's own User-Agent for the ios/android clients, else the browser's."""
    if request is None:
        return None
    h = request.headers
    named = clean(h.get("x-liplab-device"), 36)
    if named:
        return f"립랩 앱 · {named}"
    if client in ("ios", "android"):
        return clean(app_label(h.get("user-agent"), client))
    return clean(parse_user_agent(h.get("user-agent"), h.get("x-liplab-platform-version")))
