import json
import os
import subprocess
import sys
import threading
import time
import urllib.request
import webbrowser
from http.server import ThreadingHTTPServer
from pathlib import Path

LAUNCHER_DIR = Path(__file__).resolve().parent
sys.path.insert(0, str(LAUNCHER_DIR))

import server  # noqa: E402


def get_running_health(port: int) -> dict | None:
    try:
        with urllib.request.urlopen(f"http://127.0.0.1:{port}/api/health", timeout=0.6) as resp:
            if resp.status == 200:
                return json.loads(resp.read().decode("utf-8"))
    except Exception:
        return None
    return None


def is_server_running(port: int) -> bool:
    return get_running_health(port) is not None


def shutdown_old_server(port: int) -> None:
    try:
        req = urllib.request.Request(
            f"http://127.0.0.1:{port}/api/shutdown",
            data=b"{}",
            headers={"Content-Type": "application/json"},
            method="POST",
        )
        urllib.request.urlopen(req, timeout=1.0).close()
    except Exception:
        pass
    for _ in range(20):
        if not is_server_running(port):
            break
        time.sleep(0.1)


def find_app_browser() -> str | None:
    candidates = [
        Path(os.environ.get("ProgramFiles", r"C:\Program Files")) / "Google" / "Chrome" / "Application" / "chrome.exe",
        Path(os.environ.get("ProgramFiles(x86)", r"C:\Program Files (x86)")) / "Google" / "Chrome" / "Application" / "chrome.exe",
        Path(os.environ.get("LocalAppData", "")) / "Google" / "Chrome" / "Application" / "chrome.exe",
        Path(os.environ.get("ProgramFiles(x86)", r"C:\Program Files (x86)")) / "Microsoft" / "Edge" / "Application" / "msedge.exe",
        Path(os.environ.get("ProgramFiles", r"C:\Program Files")) / "Microsoft" / "Edge" / "Application" / "msedge.exe",
    ]
    for p in candidates:
        if p.exists():
            return str(p)
    return None


def main():
    cfg = server.load_config()
    port = int(cfg.get("port", 47821))
    url = f"http://127.0.0.1:{port}/"

    httpd = None
    owns_server = False

    health = get_running_health(port)
    if health and int(health.get("codeMtime", 0)) < server.SERVER_CODE_MTIME:
        shutdown_old_server(port)
        health = None

    if not health:
        httpd = ThreadingHTTPServer(("127.0.0.1", port), server.LauncherHandler)
        t = threading.Thread(target=httpd.serve_forever, daemon=True)
        t.start()
        owns_server = True

        # Wait briefly until server responds
        for _ in range(30):
            if is_server_running(port):
                break
            time.sleep(0.05)

    browser = find_app_browser()
    profile_dir = LAUNCHER_DIR / "data" / "app_profile"
    profile_dir.mkdir(parents=True, exist_ok=True)

    if browser:
        cmd = [
            browser,
            f"--app={url}",
            f"--user-data-dir={profile_dir}",
            "--window-size=1360,820",
            "--no-first-run",
            "--no-default-browser-check",
            "--disable-sync",
        ]
        proc = subprocess.Popen(cmd)
        if owns_server:
            try:
                proc.wait()
            finally:
                server.flush_active_sessions()
                if httpd:
                    httpd.shutdown()
                    httpd.server_close()
    else:
        webbrowser.open(url)
        if owns_server:
            # Keep alive while frontend pings
            server.APP.last_ping = time.time()
            try:
                while time.time() - server.APP.last_ping < 30:
                    time.sleep(2)
            finally:
                server.flush_active_sessions()
                if httpd:
                    httpd.shutdown()
                    httpd.server_close()


if __name__ == "__main__":
    main()
