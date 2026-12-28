"""Monolith new-version check: asks the public GitHub releases page which version is the latest.

Nothing about the user or the library is sent, nothing is downloaded or installed, and the page to
open is the fixed address below, never one taken from the answer.
"""
import json
import re
import threading
import time
import urllib.request

REPOSITORY = "btwGab/Monolith"
RELEASES_PAGE = f"https://github.com/{REPOSITORY}/releases/latest"
LATEST_API = f"https://api.github.com/repos/{REPOSITORY}/releases/latest"
FRESH_SECONDS = 6 * 3600
RETRY_SECONDS = 5 * 60

_VERSION_RX = re.compile(r"v?(\d{1,4})\.(\d{1,4})\.(\d{1,4})")
_LOCK = threading.Lock()
_last = {"version": None, "until": 0.0}


def parse_version(text) -> tuple[int, int, int] | None:
    found = _VERSION_RX.fullmatch(str(text or "").strip())
    return tuple(int(n) for n in found.groups()) if found else None


def fetch_latest(timeout: float = 6.0) -> str | None:
    """The latest published version as "1.2.3", or None when GitHub cannot be reached."""
    request = urllib.request.Request(
        LATEST_API,
        headers={"User-Agent": "MonolithLauncher", "Accept": "application/vnd.github+json"},
    )
    try:
        with urllib.request.urlopen(request, timeout=timeout) as resp:
            tag = json.loads(resp.read(1_000_000).decode("utf-8")).get("tag_name")
    except Exception:
        return None
    version = parse_version(tag)
    return ".".join(str(n) for n in version) if version else None


def latest_version() -> str | None:
    """Same as fetch_latest, remembered for a while so reloading the page does not ask again."""
    with _LOCK:
        now = time.monotonic()
        if now >= _last["until"]:
            _last["version"] = fetch_latest()
            _last["until"] = now + (FRESH_SECONDS if _last["version"] else RETRY_SECONDS)
        return _last["version"]


def status(current: str, settings: dict) -> dict:
    enabled = settings.get("updateCheck", True) is not False
    latest = latest_version() if enabled else None
    mine, newest = parse_version(current), parse_version(latest)
    available = bool(mine and newest and newest > mine)
    return {
        "current": current,
        "enabled": enabled,
        "latest": latest,
        "available": available,
        "skipped": available and settings.get("updateSkipped") == latest,
    }
