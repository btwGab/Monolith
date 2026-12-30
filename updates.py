"""Monolith new-version check: asks the public GitHub releases page which version is the latest.

Nothing about the user or the library is sent. The page to open and the file to download are always
addresses of the repository below, never ones taken from the answer. Installing is self_update.py.
"""
import json
import re
import threading
import time
import urllib.request

REPOSITORY = "btwGab/Monolith"
RELEASES_PAGE = f"https://github.com/{REPOSITORY}/releases/latest"
DOWNLOADS = f"https://github.com/{REPOSITORY}/releases/download"
LATEST_API = f"https://api.github.com/repos/{REPOSITORY}/releases/latest"
FRESH_SECONDS = 6 * 3600
RETRY_SECONDS = 5 * 60

_VERSION_RX = re.compile(r"v?(\d{1,4})\.(\d{1,4})\.(\d{1,4})")
_LOCK = threading.Lock()
_last = {"release": None, "until": 0.0}
MAX_PACKAGE = 300 * 1024 * 1024


def parse_version(text) -> tuple[int, int, int] | None:
    found = _VERSION_RX.fullmatch(str(text or "").strip())
    return tuple(int(n) for n in found.groups()) if found else None


def find_package(answer: dict, version: str) -> dict | None:
    """The release's zip, when GitHub publishes what is needed to check it after the download."""
    name = f"Monolith-{version}-windows.zip"
    for asset in answer.get("assets") or []:
        if not isinstance(asset, dict) or asset.get("name") != name or asset.get("state") != "uploaded":
            continue
        digest = re.fullmatch(r"sha256:([0-9a-f]{64})", str(asset.get("digest") or ""))
        size = asset.get("size")
        if digest and isinstance(size, int) and 0 < size <= MAX_PACKAGE:
            tag = answer["tag_name"].strip()
            return {"url": f"{DOWNLOADS}/{tag}/{name}", "sha256": digest.group(1), "size": size}
    return None


def fetch_release(timeout: float = 6.0) -> dict | None:
    """The latest release: its version as "1.2.3" and its zip. None when GitHub cannot be reached."""
    request = urllib.request.Request(
        LATEST_API,
        headers={"User-Agent": "MonolithLauncher", "Accept": "application/vnd.github+json"},
    )
    try:
        with urllib.request.urlopen(request, timeout=timeout) as resp:
            answer = json.loads(resp.read(1_000_000).decode("utf-8"))
        numbers = parse_version(answer.get("tag_name"))
        if not numbers:
            return None
        version = ".".join(str(n) for n in numbers)
        return {"version": version, "package": find_package(answer, version)}
    except Exception:
        return None


def latest_release() -> dict | None:
    """Same as fetch_release, remembered for a while so reloading the page does not ask again."""
    with _LOCK:
        now = time.monotonic()
        if now >= _last["until"]:
            _last["release"] = fetch_release()
            _last["until"] = now + (FRESH_SECONDS if _last["release"] else RETRY_SECONDS)
        return _last["release"]


def status(current: str, settings: dict) -> dict:
    enabled = settings.get("updateCheck", True) is not False
    release = latest_release() if enabled else None
    latest = release["version"] if release else None
    mine, newest = parse_version(current), parse_version(latest)
    available = bool(mine and newest and newest > mine)
    return {
        "current": current,
        "enabled": enabled,
        "latest": latest,
        "available": available,
        "skipped": available and settings.get("updateSkipped") == latest,
        "package": release["package"] if available else None,
    }
