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

FROZEN = bool(getattr(sys, "frozen", False))
if not FROZEN:
    sys.path.insert(0, str(Path(__file__).resolve().parent))

if __name__ == "__main__" and sys.argv[1:2] == ["--picker"]:
    # Monolith.exe opens itself again to show the file dialogs (there is no separate Python).
    import file_picker

    del sys.argv[1]
    file_picker.main()
    sys.exit(0)

if __name__ == "__main__" and FROZEN and sys.argv[1:2] == ["--finish-update"]:
    # This is the new version, opened by the old one to take its place.
    import self_update

    sys.exit(self_update.finish(sys.argv[2:]))

try:
    import self_update  # noqa: E402
    import server  # noqa: E402
except PermissionError:
    if os.name == "nt":
        import ctypes

        ctypes.windll.user32.MessageBoxW(
            None,
            "O Monolith não consegue salvar os dados nesta pasta.\n\n"
            "Mova a pasta do Monolith para outro lugar, como Documentos, e abra de novo.",
            "Monolith",
            0x10,
        )
    sys.exit(1)


def restore_child_environment() -> None:
    """The packaged program makes Windows look for DLLs in its own folder first and points Tcl/Tk
    there, and everything it opens inherits that. Undo it, so emulators use their own files."""
    if FROZEN and os.name == "nt":
        import ctypes

        for name in ("TCL_LIBRARY", "TK_LIBRARY"):
            os.environ.pop(name, None)

        ctypes.windll.kernel32.SetDllDirectoryW(None)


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


def force_saved_placement_maximized(profile_dir: Path) -> None:
    """Chrome restores an app window's last saved placement and ignores --start-maximized.
    Mark every saved app-window placement as maximized so the window opens maximized."""
    prefs_path = profile_dir / "Default" / "Preferences"
    try:
        prefs = json.loads(prefs_path.read_text(encoding="utf-8"))
    except Exception:
        return

    changed = False

    def walk(node):
        nonlocal changed
        if isinstance(node, dict):
            if "maximized" in node and node["maximized"] is not True:
                node["maximized"] = True
                changed = True
            for value in node.values():
                walk(value)

    browser_prefs = prefs.get("browser", {})
    walk(browser_prefs.get("app_window_placement", {}))
    walk(browser_prefs.get("window_placement", {}))
    if changed:
        try:
            prefs_path.write_text(json.dumps(prefs, ensure_ascii=False), encoding="utf-8")
        except Exception:
            pass


def maximize_app_window(pid: int, title: str = "Monolith", timeout: float = 15.0) -> None:
    """Safety net: find the app window (by process id, or by its title) and maximize it.
    Runs in a background thread; does nothing outside Windows."""
    if os.name != "nt":
        return
    try:
        import ctypes
        from ctypes import wintypes
    except Exception:
        return

    user32 = ctypes.windll.user32
    enum_proc_type = ctypes.WINFUNCTYPE(wintypes.BOOL, wintypes.HWND, wintypes.LPARAM)
    SW_MAXIMIZE = 3

    def find_window():
        found = []

        def callback(hwnd, _lparam):
            if not user32.IsWindowVisible(hwnd):
                return True
            cls = ctypes.create_unicode_buffer(64)
            user32.GetClassNameW(hwnd, cls, 64)
            if cls.value != "Chrome_WidgetWin_1":
                return True
            owner_pid = wintypes.DWORD()
            user32.GetWindowThreadProcessId(hwnd, ctypes.byref(owner_pid))
            text = ctypes.create_unicode_buffer(256)
            user32.GetWindowTextW(hwnd, text, 256)
            if owner_pid.value == pid or text.value == title:
                found.append(hwnd)
                return False
            return True

        user32.EnumWindows(enum_proc_type(callback), 0)
        return found[0] if found else None

    deadline = time.time() + timeout
    while time.time() < deadline:
        hwnd = find_window()
        if hwnd:
            if not user32.IsZoomed(hwnd):
                user32.ShowWindow(hwnd, SW_MAXIMIZE)
            return
        time.sleep(0.15)


def close_window(proc: subprocess.Popen) -> None:
    """Close the app window as its X button does; the program ends when the browser exits."""
    if os.name == "nt":
        import ctypes
        from ctypes import wintypes

        user32 = ctypes.windll.user32
        WM_CLOSE = 0x0010

        @ctypes.WINFUNCTYPE(wintypes.BOOL, wintypes.HWND, wintypes.LPARAM)
        def callback(hwnd, _lparam):
            owner_pid = wintypes.DWORD()
            user32.GetWindowThreadProcessId(hwnd, ctypes.byref(owner_pid))
            if owner_pid.value == proc.pid and user32.IsWindowVisible(hwnd):
                user32.PostMessageW(hwnd, WM_CLOSE, 0, 0)
            return True

        user32.EnumWindows(callback, 0)
    try:
        proc.wait(8)
    except subprocess.TimeoutExpired:
        proc.terminate()


def main():
    restore_child_environment()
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
        server.start_background_tasks()
        owns_server = True

        # Wait briefly until server responds
        for _ in range(30):
            if is_server_running(port):
                break
            time.sleep(0.05)

    browser = find_app_browser()
    profile_dir = server.DATA_DIR / "app_profile"
    profile_dir.mkdir(parents=True, exist_ok=True)

    if browser:
        force_saved_placement_maximized(profile_dir)
        cmd = [
            browser,
            f"--app={url}",
            f"--user-data-dir={profile_dir}",
            "--start-maximized",
            "--no-first-run",
            "--no-default-browser-check",
            "--disable-sync",
            "--autoplay-policy=no-user-gesture-required",
        ]
        proc = subprocess.Popen(cmd)
        maximizer = threading.Thread(target=maximize_app_window, args=(proc.pid,), daemon=True)
        maximizer.start()
        if not owns_server:
            # Server already running elsewhere: this process exits right away, so let the
            # maximize step finish first.
            maximizer.join()
        if owns_server:
            self_update.close_app = lambda: close_window(proc)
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
            server.APP.last_ping = time.time()
            closing = threading.Event()
            self_update.close_app = closing.set
            try:
                while time.time() - server.APP.last_ping < 30 and not closing.wait(2):
                    pass
            finally:
                server.flush_active_sessions()
                if httpd:
                    httpd.shutdown()
                    httpd.server_close()


if __name__ == "__main__":
    main()
