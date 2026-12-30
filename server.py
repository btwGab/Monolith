"""Monolith local HTTP server, live playtime tracker, and REST API routes."""
import base64
import contextlib
import json
import mimetypes
import os
import re
import shutil
import subprocess
import sys
import threading
import time
import urllib.parse
import uuid
import webbrowser
from http import HTTPStatus
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

mimetypes.add_type("image/svg+xml", ".svg")
mimetypes.add_type("text/javascript", ".js")
mimetypes.add_type("font/ttf", ".ttf")

if not getattr(sys, "frozen", False):
    sys.path.insert(0, str(Path(__file__).resolve().parent))

import bios_check  # noqa: E402
import covers  # noqa: E402
import installer  # noqa: E402
import presets  # noqa: E402
import themes  # noqa: E402
import saves_media  # noqa: E402
import scanner  # noqa: E402
import storage  # noqa: E402
import self_update  # noqa: E402
import updates  # noqa: E402

from installer import (  # noqa: E402
    ensure_console_in_config,
    extract_emulator_archive,
    inspect_source_path,
    install_single_item,
    recycle_or_delete,
    run_native_picker,
    should_extract_for_console,
)
from scanner import (  # noqa: E402
    build_library,
    clean_game_title,
    extract_switch_title_id,
    find_local_cover,
    format_size,
    path_size,
    scan_console_games,
    stable_game_id,
)
from storage import (  # noqa: E402
    APP_VERSION,
    CONFIG_LOCK,
    CONFIG_PATH,
    COVERS_DIR,
    CREATE_NO_WINDOW,
    DATA_DIR,
    DETACHED_FLAGS,
    FROZEN,
    LAUNCHER_DIR,
    LEGACY_BACKUPS_DIR,
    LEGACY_CONFIG_PATH,
    LEGACY_SCREENSHOTS_DIR,
    ROOT_DIR,
    STATE_LOCK,
    STATE_PATH,
    WEB_DIR,
    console_backup_bucket_name,
    default_config,
    default_home_layout,
    default_lists,
    default_sidebar_layout,
    default_state,
    game_media_folder_name,
    get_backups_root,
    get_console_backups_dir,
    get_console_root_dir,
    get_console_screenshots_dir,
    get_game_screenshots_dir,
    get_library_root,
    load_config,
    load_state,
    migrate_legacy_media_and_backups,
    normalize_home_layout,
    normalize_sidebar_layout,
    resolve_allowed_backup_root,
    resolve_config_path,
    sanitize_folder_name,
    save_config,
    save_config_unlocked,
    save_state,
    save_state_unlocked,
    to_config_rel_path,
    unique_dest_path,
)

SESSIONS_LOCK = threading.Lock()
ACTIVE_SESSIONS: dict[str, dict] = {}
COVER_FETCH_LOCKS: dict[str, threading.Lock] = {}
COVER_LOCKS_GUARD = threading.Lock()


class TaskCounter:
    """How many tasks that must not be cut in half (copies, backups, settings) are running."""

    def __init__(self):
        self._lock = threading.Lock()
        self.count = 0

    def __enter__(self):
        with self._lock:
            self.count += 1

    def __exit__(self, *_exc):
        with self._lock:
            self.count -= 1


TASKS = TaskCounter()
UNCOUNTED_ROUTES = {"/api/ping", "/api/shutdown", "/api/update/open", "/api/update/install", "/api/update/cancel"}


def something_is_running() -> bool:
    """A game or a task that the app must not close on by itself."""
    with SESSIONS_LOCK:
        return bool(ACTIVE_SESSIONS) or TASKS.count > 0


def try_fetch_cover(game: dict, console: dict) -> Path | None:
    gid = game["id"]
    with COVER_LOCKS_GUARD:
        lock = COVER_FETCH_LOCKS.setdefault(gid, threading.Lock())

    with lock:
        existing = find_local_cover(gid, Path(game["path"]))
        if existing:
            return existing

        result = covers.fetch_best_cover(game, console, COVERS_DIR)
        if result:
            dest_path, _source = result
            return dest_path
        return None


def launch_process(cmd: list[str], cwd: Path) -> subprocess.Popen:
    if os.name == "nt":
        try:
            return subprocess.Popen(cmd, cwd=str(cwd), creationflags=DETACHED_FLAGS, close_fds=True)
        except PermissionError:
            # Windows refuses to break away when Monolith itself was opened by a program that
            # keeps its children in a closed group (some launchers do): open it inside the group.
            flags = DETACHED_FLAGS & ~getattr(subprocess, "CREATE_BREAKAWAY_FROM_JOB", 0x01000000)
            return subprocess.Popen(cmd, cwd=str(cwd), creationflags=flags, close_fds=True)
    return subprocess.Popen(cmd, cwd=str(cwd), start_new_session=True)


def record_playtime_seconds(game_id: str, elapsed: int, started_wall: int | None = None, ended_wall: int | None = None) -> None:
    if elapsed < 2:
        return
    now_wall = int(ended_wall or time.time())
    start_ts = int(started_wall or max(0, now_wall - int(elapsed)))
    game = APP.get_game(game_id)
    console_id = game["consoleId"] if game else ""
    with STATE_LOCK:
        pt = APP.state.setdefault("playtime", {})
        pt[game_id] = int(pt.get(game_id, 0) or 0) + int(elapsed)
        sessions = APP.state.setdefault("sessions", [])
        if not isinstance(sessions, list):
            sessions = []
            APP.state["sessions"] = sessions
        sessions.append({
            "gameId": game_id,
            "consoleId": console_id,
            "startedAt": start_ts,
            "endedAt": now_wall,
            "durationSec": int(elapsed),
        })
        if len(sessions) > 1000:
            APP.state["sessions"] = sessions[-1000:]
        save_state_unlocked(APP.state)


def auto_backup_game_saves(game_id: str) -> None:
    try:
        if not APP.state.get("settings", {}).get("autoBackupSaves", True):
            return
        game = APP.get_game(game_id)
        if not game:
            return
        console = APP.get_console_cfg(game["consoleId"])
        if not console:
            return
        exe_path = resolve_config_path(console.get("exe", ""))
        jogos_dir = resolve_config_path(console.get("folder", ""))
        detected = saves_media.detect_game_save_targets(game, console, exe_path, jogos_dir)
        if not detected["targets"]:
            return
        bucket_id = game_media_folder_name(game) if detected["scope"] == "game" else console_backup_bucket_name(console)
        label = game["title"] if detected["scope"] == "game" else console["name"]
        saves_media.create_save_backup(
            bucket_id=bucket_id,
            label=label,
            targets=detected["targets"],
            backups_root=get_console_backups_dir(console, APP.config),
            keep_last=3,
            trigger="auto",
            base_dir=detected["primaryDir"],
            console_id=console["id"],
            game_title=game.get("autoTitle") or game.get("title") or "",
            scope=detected["scope"],
        )
    except Exception:
        pass


def track_playtime_session(game_id: str, proc: subprocess.Popen) -> None:
    """Zero-CPU playtime tracker: OS kernel wakes this daemon thread via proc.wait()."""
    started = time.monotonic()
    started_wall = int(time.time())
    with SESSIONS_LOCK:
        ACTIVE_SESSIONS[game_id] = {"startedAt": started, "startedWall": started_wall, "pid": proc.pid}

    def _waiter():
        try:
            proc.wait()
        finally:
            elapsed = 0
            s_wall = started_wall
            with SESSIONS_LOCK:
                sess = ACTIVE_SESSIONS.get(game_id)
                if sess and sess.get("pid") == proc.pid:
                    elapsed = max(0, int(round(time.monotonic() - sess["startedAt"])))
                    s_wall = int(sess.get("startedWall") or started_wall)
                    ACTIVE_SESSIONS.pop(game_id, None)
            record_playtime_seconds(game_id, elapsed, started_wall=s_wall, ended_wall=int(time.time()))
            if elapsed >= 5:
                with TASKS:
                    auto_backup_game_saves(game_id)

    threading.Thread(target=_waiter, name=f"playtime-{game_id}", daemon=True).start()


def flush_active_sessions() -> None:
    """Save elapsed playtime for any still-running games before launcher shutdown."""
    to_save = []
    now = time.monotonic()
    now_wall = int(time.time())
    with SESSIONS_LOCK:
        for gid, sess in list(ACTIVE_SESSIONS.items()):
            elapsed = max(0, int(round(now - sess["startedAt"])))
            s_wall = int(sess.get("startedWall") or max(0, now_wall - elapsed))
            sess["startedAt"] = now
            sess["startedWall"] = now_wall
            if elapsed >= 2:
                to_save.append((gid, elapsed, s_wall))
    for gid, elapsed, s_wall in to_save:
        record_playtime_seconds(gid, elapsed, started_wall=s_wall, ended_wall=now_wall)


META_FIELDS = ("synopsis", "releaseYear", "genres", "wikiUrl", "wikidataId")


def metadata_is_stale(gm: dict) -> bool:
    """Fetched with an older lookup (which could pick the console's or the
    series' article) and never edited by hand."""
    if gm.get("metaManual"):
        return False
    return int(gm.get("metaVersion") or 0) < covers.META_VERSION


def apply_fetched_metadata(gm: dict, fetched: dict | None) -> None:
    gm["metaFetched"] = True
    gm["metaVersion"] = covers.META_VERSION
    gm.pop("metaManual", None)
    if fetched:
        for key in META_FIELDS:
            gm[key] = fetched.get(key) if key != "genres" else list(fetched.get("genres") or [])
    else:
        # Nothing convincing found: drop what an older lookup may have got wrong.
        gm.update({"synopsis": "", "releaseYear": None, "genres": [], "wikiUrl": "", "wikidataId": ""})


def patch_library_game_meta(game_id: str, gm: dict) -> None:
    """Update the cached library entry in place (a full rebuild rescans every folder)."""
    for g in APP.library.get("games", []):
        if g["id"] == game_id:
            g["synopsis"] = str(gm.get("synopsis") or "")
            g["releaseYear"] = gm.get("releaseYear") or None
            g["genres"] = list(gm.get("genres") or [])
            g["wikiUrl"] = str(gm.get("wikiUrl") or "")
            g["metaFetched"] = bool(gm.get("metaFetched"))
            g["metaStale"] = metadata_is_stale(gm)
            g["metaManual"] = bool(gm.get("metaManual"))
            break


def metadata_refresh_worker() -> None:
    """Background pass that fills synopsis/year/genres for every game that has
    none yet or was fetched by the older lookup. One game at a time, spaced
    out; backs off for a while if Wikipedia is unreachable or rate-limiting."""
    time.sleep(6)
    while True:
        pending = []
        meta_map = APP.state.get("gameMeta", {})
        for g in APP.library.get("games", []):
            gm = meta_map.get(g["id"]) if isinstance(meta_map.get(g["id"]), dict) else {}
            if metadata_is_stale(gm) or not gm.get("metaFetched"):
                pending.append(g)
        if not pending:
            return
        for game in pending:
            try:
                fetched = covers.fetch_game_metadata(game)
            except covers.LookupUnavailable:
                break
            except Exception:
                continue
            gm = APP.state.setdefault("gameMeta", {}).setdefault(game["id"], {})
            if gm.get("metaManual") or (gm.get("metaFetched") and not metadata_is_stale(gm)):
                continue  # edited or fetched from the game page meanwhile
            apply_fetched_metadata(gm, fetched)
            save_state(APP.state)
            patch_library_game_meta(game["id"], gm)
            time.sleep(1.5)
        else:
            return
        time.sleep(600)


class LauncherState:
    def __init__(self):
        self.config = load_config()
        self.state = load_state(self.config)
        self.library = self._build_current_library()
        self.last_ping = time.time()

    def _build_current_library(self) -> dict:
        with SESSIONS_LOCK:
            active_snapshot = dict(ACTIVE_SESSIONS)
        return build_library(self.config, self.state, active_sessions=active_snapshot)

    def refresh(self) -> dict:
        self.config = load_config()
        self.state = load_state(self.config)
        self.library = self._build_current_library()
        return self.library

    def get_console_cfg(self, console_id: str) -> dict | None:
        for c in self.config.get("consoles", []):
            if c["id"] == console_id:
                return c
        return None

    def get_game(self, game_id: str) -> dict | None:
        for g in self.library.get("games", []):
            if g["id"] == game_id:
                return g
        return None


APP = LauncherState()


SERVER_CODE_MTIME = max(
    int(p.stat().st_mtime)
    for p in (
        Path(sys.executable if FROZEN else __file__),
        LAUNCHER_DIR / "storage.py",
        LAUNCHER_DIR / "scanner.py",
        LAUNCHER_DIR / "installer.py",
        LAUNCHER_DIR / "covers.py",
        LAUNCHER_DIR / "presets.py",
        LAUNCHER_DIR / "themes.py",
        LAUNCHER_DIR / "saves_media.py",
        LAUNCHER_DIR / "updates.py",
        LAUNCHER_DIR / "self_update.py",
    )
    if p.exists()
)


class LauncherHandler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(WEB_DIR), **kwargs)

    def end_headers(self):
        # Prevent browser from caching HTML/CSS/JS so updates always appear immediately
        p = urllib.parse.urlparse(self.path).path.lower()
        if p in ("/", "/index.html", "", "/icon.png", "/favicon.ico") or p.endswith((".html", ".js", ".css", ".svg")):
            self.send_header("Cache-Control", "no-store, no-cache, must-revalidate, max-age=0")
            self.send_header("Pragma", "no-cache")
        super().end_headers()

    def log_message(self, format, *args):
        if os.environ.get("MONOLITH_DEBUG"):
            super().log_message(format, *args)

    def send_json(self, payload: dict, status: int = 200):
        raw = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(raw)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(raw)

    # --- Request origin guard -------------------------------------------------
    # The server only listens on loopback, but any web page open in any browser
    # on this PC can still send requests to 127.0.0.1. These checks make sure
    # only the Monolith window itself (same origin) can use the API.

    def _server_port(self) -> int:
        try:
            return int(self.server.server_address[1])
        except Exception:
            return int(APP.config.get("port", 47821))

    def _allowed_hosts(self) -> set[str]:
        port = self._server_port()
        return {f"127.0.0.1:{port}", f"localhost:{port}", f"[::1]:{port}"}

    def _request_rejection(self, is_post: bool) -> str | None:
        """Return a reason string if the request must be refused, else None."""
        allowed = self._allowed_hosts()

        # Host header blocks DNS-rebinding (evil.com resolving to 127.0.0.1).
        # Non-browser local clients may omit it; browsers always send it.
        host = (self.headers.get("Host") or "").strip().lower()
        if host and host not in allowed:
            return "Host não permitido."

        # Origin is sent by browsers on cross-origin requests and on all POSTs.
        origin = (self.headers.get("Origin") or "").strip().lower()
        if origin and origin not in {f"http://{h}" for h in allowed}:
            return "Origem não permitida."

        # Sec-Fetch-Site: a browser marks requests started by other sites.
        fetch_site = (self.headers.get("Sec-Fetch-Site") or "").strip().lower()
        if fetch_site and fetch_site not in ("same-origin", "none"):
            return "Requisição de outro site bloqueada."

        if is_post:
            # application/json cannot be sent cross-site without a CORS preflight,
            # which this server never approves.
            ctype = (self.headers.get("Content-Type") or "").split(";", 1)[0].strip().lower()
            if ctype != "application/json":
                return "Content-Type deve ser application/json."
        return None

    def read_json_body(self) -> dict:
        length = int(self.headers.get("Content-Length", "0"))
        if length <= 0 or length > 20 * 1024 * 1024:
            return {}
        raw = self.rfile.read(length)
        return json.loads(raw.decode("utf-8"))

    def do_GET(self):
        parsed = urllib.parse.urlparse(self.path)
        path = parsed.path
        qs = urllib.parse.parse_qs(parsed.query)

        reason = self._request_rejection(is_post=False)
        if reason:
            self.send_json({"ok": False, "error": reason}, status=403)
            return

        if path == "/api/health":
            self.send_json({
                "ok": True,
                "app": APP.config.get("appName", "Monolith"),
                "version": APP_VERSION,
                "codeMtime": SERVER_CODE_MTIME,
            })
            return

        if path == "/api/update":
            self.handle_get_update()
            return

        if path == "/api/update/progress":
            self.send_json({"ok": True, **self_update.job()})
            return

        if path == "/api/library":
            if qs.get("rescan", ["0"])[0] == "1":
                APP.refresh()
            else:
                APP.library = build_library(APP.config, APP.state)
            self.send_json(APP.library)
            return

        if path.startswith("/api/cover/"):
            game_id = path.split("/api/cover/", 1)[1].strip("/")
            self.handle_get_cover(game_id, force_fetch=qs.get("fetch", ["0"])[0] == "1")
            return

        if path.startswith("/api/screenshots/"):
            rest = path.split("/api/screenshots/", 1)[1].strip("/")
            parts = rest.split("/", 1)
            if len(parts) == 2:
                self.handle_get_screenshot(parts[0], urllib.parse.unquote(parts[1]))
            else:
                self.send_error(HTTPStatus.NOT_FOUND)
            return

        if path == "/" or path == "":
            self.path = "/index.html"
        return super().do_GET()

    def handle_get_cover(self, game_id: str, force_fetch: bool = False):
        game = APP.get_game(game_id)
        if not game:
            self.send_error(HTTPStatus.NOT_FOUND, "Game not found")
            return

        cover_path = find_local_cover(game_id, Path(game["path"]))
        if not cover_path and (force_fetch or APP.state["settings"].get("autoFetchCovers", True)):
            misses = APP.state.get("coverMisses", {})
            last_miss = misses.get(game_id, 0)
            if force_fetch or (time.time() - last_miss > 86400):
                console_cfg = APP.get_console_cfg(game["consoleId"])
                if console_cfg:
                    cover_path = try_fetch_cover(game, console_cfg)
                    if not cover_path:
                        misses[game_id] = int(time.time())
                        APP.state["coverMisses"] = misses
                        save_state(APP.state)

        if not cover_path or not cover_path.exists():
            self.send_response(HTTPStatus.NOT_FOUND)
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            return

        data = cover_path.read_bytes()
        ctype, _ = mimetypes.guess_type(str(cover_path))
        self.send_response(HTTPStatus.OK)
        self.send_header("Content-Type", ctype or "image/png")
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "public, max-age=3600")
        self.end_headers()
        self.wfile.write(data)

    def handle_get_screenshot(self, game_id: str, filename: str):
        game = APP.get_game(game_id)
        if not game:
            self.send_error(HTTPStatus.NOT_FOUND)
            return
        safe_fn = Path(filename).name
        gdir = get_game_screenshots_dir(game, APP.config)
        target = (gdir / safe_fn).resolve()
        try:
            target.relative_to(gdir)
        except ValueError:
            self.send_error(HTTPStatus.NOT_FOUND)
            return
        if not target.exists() or not target.is_file():
            self.send_error(HTTPStatus.NOT_FOUND)
            return
        data = target.read_bytes()
        ctype, _ = mimetypes.guess_type(str(target))
        self.send_response(HTTPStatus.OK)
        self.send_header("Content-Type", ctype or "image/png")
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "public, max-age=3600")
        self.end_headers()
        self.wfile.write(data)

    def do_POST(self):
        parsed = urllib.parse.urlparse(self.path)
        path = parsed.path

        reason = self._request_rejection(is_post=True)
        if reason:
            self.send_json({"ok": False, "error": reason}, status=403)
            return

        try:
            body = self.read_json_body()
        except Exception as e:
            self.send_json({"ok": False, "error": f"JSON inválido: {e}"}, status=400)
            return

        routes = {
            "/api/ping": lambda b: self.handle_ping(),
            "/api/shutdown": lambda b: self.handle_shutdown(),
            "/api/update/open": lambda b: self.handle_update_open(),
            "/api/update/install": lambda b: self.handle_update_install(),
            "/api/update/cancel": lambda b: self.handle_update_cancel(),
            "/api/launch/game": self.handle_launch_game,
            "/api/launch/emulator": self.handle_launch_emulator,
            "/api/open-folder": self.handle_open_folder,
            "/api/lists/create": self.handle_list_create,
            "/api/lists/update": self.handle_list_update,
            "/api/lists/delete": self.handle_list_delete,
            "/api/lists/toggle-game": self.handle_list_toggle_game,
            "/api/settings": self.handle_settings,
            "/api/home-layout": self.handle_home_layout,
            "/api/sidebar-layout": self.handle_sidebar_layout,
            "/api/cover/upload": self.handle_cover_upload,
            "/api/cover/reset": self.handle_cover_reset,
            "/api/cover/search": self.handle_cover_search,
            "/api/covers/retry-missing": self.handle_covers_retry_missing,
            "/api/install/pick": self.handle_install_pick,
            "/api/install/execute": self.handle_install_execute,
            "/api/install/quick-add": self.handle_install_quick_add,
            "/api/console/create": self.handle_console_create,
            "/api/console/delete": self.handle_console_delete,
            "/api/game/delete": self.handle_game_delete,
            "/api/game/meta": self.handle_game_meta_update,
            "/api/game/fetch-info": self.handle_game_fetch_info,
            "/api/emulator/pick": self.handle_emulator_pick,
            "/api/emulator/extract-archive": self.handle_emulator_extract,
            "/api/emulator/link": self.handle_emulator_link,
            "/api/emulator/open-folder": self.handle_emulator_open_folder,
            "/api/emulator/bios-open": self.handle_emulator_bios_open,
            "/api/emulator/bios-fix": self.handle_emulator_bios_fix,
            "/api/settings/library-root": self.handle_change_library_root,
            "/api/screenshots/list": self.handle_screenshots_list,
            "/api/screenshots/pick": self.handle_screenshots_pick,
            "/api/screenshots/upload": self.handle_screenshots_upload,
            "/api/screenshots/import-emu": self.handle_screenshots_import_emu,
            "/api/screenshots/delete": self.handle_screenshots_delete,
            "/api/screenshots/set-banner": self.handle_screenshots_set_banner,
            "/api/saves/info": self.handle_saves_info,
            "/api/saves/backup": self.handle_saves_backup,
            "/api/saves/restore": self.handle_saves_restore,
            "/api/saves/delete-backup": self.handle_saves_delete_backup,
            "/api/saves/pick-folder": self.handle_saves_pick_folder,
            "/api/saves/open-folder": self.handle_saves_open_folder,
        }

        handler = routes.get(path)
        if handler:
            with contextlib.nullcontext() if path in UNCOUNTED_ROUTES else TASKS:
                handler(body)
        else:
            self.send_json({"ok": False, "error": "Endpoint não encontrado"}, status=404)

    def handle_ping(self):
        APP.last_ping = time.time()
        with SESSIONS_LOCK:
            running = list(ACTIVE_SESSIONS.keys())
        self.send_json({"ok": True, "runningGameIds": running})

    def handle_get_update(self):
        result = self_update.take_result()
        if result and not result["ok"]:
            # The new version did not open here: do not offer it again at every start.
            with STATE_LOCK:
                APP.state.setdefault("settings", {})["updateSkipped"] = result["version"]
                save_state_unlocked(APP.state)
        info = updates.status(APP_VERSION, APP.state.get("settings", {}))
        info["installable"] = self_update.installable(info.pop("package"))
        self.send_json({"ok": True, **info, "result": result, "job": self_update.job()})

    def handle_update_install(self):
        info = updates.status(APP_VERSION, APP.state.get("settings", {}))
        if not self_update.installable(info["package"]):
            self.send_json({"ok": False, "error": "Não dá para instalar por aqui. Use a página de download."}, status=400)
            return
        try:
            self_update.start(info["package"], info["latest"], is_busy=something_is_running)
        except self_update.UpdateError as err:
            self.send_json({"ok": False, "error": str(err)}, status=409)
            return
        self.send_json({"ok": True, **self_update.job()})

    def handle_update_cancel(self):
        self_update.cancel()
        self.send_json({"ok": True})

    def handle_update_open(self):
        # The user's own browser: the app window has a separate profile, with no logins or downloads.
        if webbrowser.open(updates.RELEASES_PAGE):
            self.send_json({"ok": True})
        else:
            self.send_json({"ok": False, "error": "Não deu para abrir o navegador."}, status=500)

    def handle_shutdown(self):
        flush_active_sessions()
        self.send_json({"ok": True})
        threading.Thread(target=self.server.shutdown, daemon=True).start()

    def handle_launch_game(self, body: dict):
        game_id = body.get("gameId")
        game = APP.get_game(game_id) if game_id else None
        if not game:
            self.send_json({"ok": False, "error": "Jogo não encontrado."}, status=404)
            return

        console = APP.get_console_cfg(game["consoleId"])
        if not console:
            self.send_json({"ok": False, "error": "Console não configurado."}, status=404)
            return

        exe_path = resolve_config_path(console.get("exe", ""))
        if not exe_path or not exe_path.exists():
            self.send_json(
                {
                    "ok": False,
                    "needsEmulator": True,
                    "consoleId": console["id"],
                    "consoleName": console["name"],
                    "error": f"Nenhum emulador integrado para {console['name']}.",
                },
                status=409,
            )
            return

        rom_path = Path(game["path"]).resolve()
        if not rom_path.exists():
            self.send_json({"ok": False, "error": f"Arquivo do jogo não encontrado: {rom_path}"}, status=404)
            return

        use_fs = body.get("fullscreen")
        if use_fs is None:
            use_fs = bool(APP.state["settings"].get("fullscreen", True))

        arg_template = console.get("fullscreenArgs") if use_fs else console.get("args")
        if not arg_template:
            arg_template = ["{rom}"]

        cmd = [str(exe_path)] + [a.replace("{rom}", str(rom_path)) for a in arg_template]

        try:
            proc = launch_process(cmd, exe_path.parent)
            track_playtime_session(game_id, proc)
        except Exception as e:
            self.send_json({"ok": False, "error": f"Falha ao abrir emulador: {e}"}, status=500)
            return

        now = int(time.time())
        recent = [r for r in APP.state.get("recent", []) if r.get("gameId") != game_id]
        recent.insert(0, {"gameId": game_id, "lastPlayed": now})
        APP.state["recent"] = recent[:40]
        save_state(APP.state)

        emu_name = console.get("emulatorName") or exe_path.stem
        self.send_json({
            "ok": True,
            "message": f"Abrindo {game['title']} no {emu_name}...",
        })

    def handle_launch_emulator(self, body: dict):
        console_id = body.get("consoleId")
        console = APP.get_console_cfg(console_id) if console_id else None
        if not console:
            self.send_json({"ok": False, "error": "Console não encontrado."}, status=404)
            return

        exe_path = resolve_config_path(console.get("exe", ""))
        if not exe_path or not exe_path.exists():
            self.send_json(
                {
                    "ok": False,
                    "needsEmulator": True,
                    "consoleId": console["id"],
                    "error": f"Nenhum emulador integrado para {console['name']}.",
                },
                status=409,
            )
            return

        try:
            launch_process([str(exe_path)], exe_path.parent)
        except Exception as e:
            self.send_json({"ok": False, "error": f"Falha ao abrir emulador: {e}"}, status=500)
            return

        self.send_json({
            "ok": True,
            "message": f"Abrindo {console.get('emulatorName') or exe_path.stem}...",
        })

    def handle_open_folder(self, body: dict):
        game_id = body.get("gameId")
        console_id = body.get("consoleId")

        if game_id:
            game = APP.get_game(game_id)
            if not game:
                self.send_json({"ok": False, "error": "Jogo não encontrado."}, status=404)
                return
            target = Path(game["path"]).resolve()
            if os.name == "nt":
                subprocess.Popen(["explorer", f"/select,{target}"])
            self.send_json({"ok": True})
            return

        if console_id:
            console = APP.get_console_cfg(console_id)
            if not console:
                self.send_json({"ok": False, "error": "Console não encontrado."}, status=404)
                return
            folder = resolve_config_path(console["folder"])
            folder.mkdir(parents=True, exist_ok=True)
            if os.name == "nt":
                os.startfile(str(folder))
            self.send_json({"ok": True})
            return

        self.send_json({"ok": False, "error": "Informe gameId ou consoleId."}, status=400)

    def handle_install_pick(self, body: dict):
        mode = body.get("mode", "files")
        if mode not in ("files", "folder"):
            mode = "files"
        title = "Selecionar arquivos de jogos" if mode == "files" else "Selecionar pasta do jogo"
        try:
            paths = run_native_picker(mode, title)
        except Exception as e:
            self.send_json({"ok": False, "error": str(e)}, status=500)
            return

        items = [inspect_source_path(p) for p in paths if Path(p).exists()]
        self.send_json({"ok": True, "items": items})

    def handle_install_execute(self, body: dict):
        items = body.get("items", [])
        transfer_mode = body.get("transferMode", "move")
        if transfer_mode not in ("move", "copy"):
            transfer_mode = "move"

        if not items or not isinstance(items, list):
            self.send_json({"ok": False, "error": "Nenhum arquivo na fila de instalação."}, status=400)
            return

        config = load_config()
        results = []
        errors = []
        config_dirty = False
        before_ids = {c["id"] for c in config["consoles"]}

        for item in items:
            try:
                res = install_single_item(item, transfer_mode, config)
                results.append(res)
                config_dirty = True
            except Exception as e:
                errors.append({"path": item.get("path", ""), "name": Path(item.get("path", "")).name, "error": str(e)})

        if config_dirty:
            save_config(config)

        new_consoles = [c["name"] for c in config["consoles"] if c["id"] not in before_ids]
        lib = APP.refresh()

        self.send_json({
            "ok": len(results) > 0,
            "installedCount": len(results),
            "results": results,
            "errors": errors,
            "newConsoles": new_consoles,
            "library": lib,
            "error": errors[0]["error"] if (not results and errors) else None,
        })

    def handle_emulator_pick(self, body: dict):
        mode = body.get("mode", "emu_archive")
        if mode not in ("emu_archive", "emu_exe"):
            mode = "emu_archive"
        title = (
            "Selecionar arquivo .zip / .7z do emulador"
            if mode == "emu_archive"
            else "Selecionar executável (.exe) do emulador"
        )
        try:
            paths = run_native_picker(mode, title)
        except Exception as e:
            self.send_json({"ok": False, "error": str(e)}, status=500)
            return

        if not paths:
            self.send_json({"ok": True, "path": None})
            return

        picked = paths[0]
        payload = {"ok": True, "path": picked, "name": Path(picked).name}
        if mode == "emu_exe":
            payload["profile"] = presets.detect_emulator_profile(picked)
        self.send_json(payload)

    def handle_emulator_extract(self, body: dict):
        console_id = body.get("consoleId")
        archive_raw = body.get("archivePath")
        if not console_id or not archive_raw:
            self.send_json({"ok": False, "error": "consoleId e archivePath são obrigatórios."}, status=400)
            return

        console = APP.get_console_cfg(console_id)
        if not console:
            self.send_json({"ok": False, "error": "Console não encontrado."}, status=404)
            return

        archive_path = Path(archive_raw)
        if not archive_path.exists():
            self.send_json({"ok": False, "error": "Arquivo compactado não encontrado."}, status=404)
            return

        try:
            res = extract_emulator_archive(console, archive_path)
        except Exception as e:
            self.send_json({"ok": False, "error": f"Falha ao extrair emulador: {e}"}, status=500)
            return

        self.send_json({"ok": True, **res})

    def handle_emulator_link(self, body: dict):
        console_id = body.get("consoleId")
        exe_raw = str(body.get("exePath", "")).strip()
        emulator_name = str(body.get("emulatorName", "")).strip()
        args = body.get("args")
        fullscreen_args = body.get("fullscreenArgs")

        if not console_id or not exe_raw:
            self.send_json({"ok": False, "error": "Selecione o executável do emulador."}, status=400)
            return

        exe_path = Path(exe_raw)
        if not exe_path.exists() or not exe_path.is_file():
            self.send_json({"ok": False, "error": f"Executável não encontrado: {exe_raw}"}, status=404)
            return

        config = load_config()
        target = next((c for c in config["consoles"] if c["id"] == console_id), None)
        if not target:
            self.send_json({"ok": False, "error": "Console não encontrado."}, status=404)
            return

        profile = presets.detect_emulator_profile(str(exe_path))
        target["exe"] = to_config_rel_path(exe_path)
        target["emulatorName"] = emulator_name or profile["name"]
        target["args"] = args if (isinstance(args, list) and args) else profile["args"]
        target["fullscreenArgs"] = (
            fullscreen_args if (isinstance(fullscreen_args, list) and fullscreen_args) else profile["fullscreenArgs"]
        )

        save_config(config)
        lib = APP.refresh()

        self.send_json({
            "ok": True,
            "message": f"{target['emulatorName']} integrado em {target['name']}!",
            "library": lib,
        })

    def handle_install_quick_add(self, body: dict):
        console_id = body.get("consoleId")
        mode = body.get("mode", "files")
        transfer_mode = body.get("transferMode", "move")
        if transfer_mode not in ("move", "copy"):
            transfer_mode = "move"
        if mode not in ("files", "folder"):
            mode = "files"

        console = APP.get_console_cfg(console_id) if console_id else None
        if not console:
            self.send_json({"ok": False, "error": "Console não encontrado."}, status=404)
            return

        title = (
            f"Adicionar jogos em {console['name']}"
            if mode == "files"
            else f"Adicionar pasta de jogo em {console['name']}"
        )
        try:
            paths = run_native_picker(mode, title)
        except Exception as e:
            self.send_json({"ok": False, "error": str(e)}, status=500)
            return

        if not paths:
            self.send_json({"ok": True, "cancelled": True, "installedCount": 0})
            return

        config = load_config()
        results = []
        errors = []
        for raw_p in paths:
            p = Path(raw_p)
            if not p.exists():
                continue
            want_extract = p.is_file() and (p.suffix.lower() in presets.ARCHIVE_EXTENSIONS) and should_extract_for_console(p, console_id)
            try:
                res = install_single_item(
                    {"path": str(p), "consoleId": console_id, "extract": want_extract},
                    transfer_mode,
                    config,
                )
                results.append(res)
            except Exception as e:
                errors.append({"name": p.name, "error": str(e)})

        if results:
            save_config(config)
        lib = APP.refresh()

        self.send_json({
            "ok": len(results) > 0,
            "cancelled": False,
            "installedCount": len(results),
            "results": results,
            "errors": errors,
            "library": lib,
            "error": errors[0]["error"] if (not results and errors) else None,
        })

    def handle_console_create(self, body: dict):
        preset_id = str(body.get("presetId", "")).strip()
        custom_name = str(body.get("name", "")).strip()
        custom_color = str(body.get("color", "")).strip()

        config = load_config()
        try:
            if preset_id and preset_id != "__custom__":
                if any(c["id"] == preset_id for c in config["consoles"]):
                    self.send_json({"ok": False, "error": "Este console já existe na sua biblioteca."}, status=400)
                    return
                created = ensure_console_in_config(config, preset_id)
            else:
                if not custom_name:
                    self.send_json({"ok": False, "error": "Digite um nome para o novo emulador/console."}, status=400)
                    return
                if any(c["name"].lower() == custom_name.lower() for c in config["consoles"]):
                    self.send_json({"ok": False, "error": f'Já existe um console chamado "{custom_name}".'}, status=400)
                    return
                created = ensure_console_in_config(config, "__custom__", custom_name=custom_name)
                if custom_color:
                    created["accent"] = custom_color
                    created["gradient"] = [custom_color, "#181a24"]
        except Exception as e:
            self.send_json({"ok": False, "error": str(e)}, status=400)
            return

        save_config(config)
        lib = APP.refresh()
        self.send_json({
            "ok": True,
            "console": created,
            "message": f'Console "{created["name"]}" criado com pasta de jogos pronta!',
            "library": lib,
        })

    def handle_console_delete(self, body: dict):
        console_id = body.get("consoleId")
        config = load_config()
        target = next((c for c in config["consoles"] if c["id"] == console_id), None)
        if not target:
            self.send_json({"ok": False, "error": "Console não encontrado."}, status=404)
            return
        config["consoles"] = [c for c in config["consoles"] if c["id"] != console_id]
        save_config(config)
        lib = APP.refresh()
        self.send_json({
            "ok": True,
            "message": f'"{target["name"]}" removido da lista (seus arquivos no disco foram preservados).',
            "library": lib,
        })

    def handle_game_delete(self, body: dict):
        game_id = body.get("gameId")
        game = APP.get_game(game_id) if game_id else None
        if not game:
            self.send_json({"ok": False, "error": "Jogo não encontrado."}, status=404)
            return

        console = APP.get_console_cfg(game["consoleId"])
        jogos_dir = resolve_config_path(console["folder"]) if console else None
        game_path = Path(game["path"]).resolve()

        # Check if game sits inside a dedicated subfolder (e.g. PS1 .cue + .bin tracks)
        target_to_delete = game_path
        if jogos_dir and game_path.parent != jogos_dir:
            try:
                rel_parts = game_path.relative_to(jogos_dir).parts
                if len(rel_parts) >= 2:
                    sub = jogos_dir / rel_parts[0]
                    # Only recycle the whole subfolder if no other scanned game lives inside it
                    others_in_sub = [
                        g for g in APP.library.get("games", [])
                        if g["id"] != game_id and str(Path(g["path"]).resolve()).startswith(str(sub.resolve()) + os.sep)
                    ]
                    if not others_in_sub:
                        target_to_delete = sub
            except ValueError:
                pass

        try:
            recycle_or_delete(target_to_delete)
        except Exception as e:
            self.send_json({"ok": False, "error": f"Falha ao remover arquivo: {e}"}, status=500)
            return

        # Clean up cached cover & recent/lists references
        for ext in (".png", ".jpg", ".jpeg", ".webp"):
            cpath = COVERS_DIR / f"{game_id}{ext}"
            if cpath.exists():
                try:
                    cpath.unlink()
                except OSError:
                    pass
        APP.state["recent"] = [r for r in APP.state.get("recent", []) if r.get("gameId") != game_id]
        for lst in APP.state.get("lists", []):
            if game_id in lst.get("games", []):
                lst["games"] = [gid for gid in lst["games"] if gid != game_id]
        save_state(APP.state)

        lib = APP.refresh()
        self.send_json({
            "ok": True,
            "message": f'"{game["title"]}" movido para a Lixeira.',
            "library": lib,
        })

    def handle_emulator_open_folder(self, body: dict):
        console_id = body.get("consoleId")
        console = APP.get_console_cfg(console_id) if console_id else None
        if not console:
            self.send_json({"ok": False, "error": "Console não encontrado."}, status=404)
            return
        exe_path = resolve_config_path(console.get("exe", ""))
        if exe_path and exe_path.exists():
            folder = exe_path.parent
        else:
            jogos_dir = resolve_config_path(console["folder"])
            folder = jogos_dir.parent if jogos_dir else get_library_root(APP.config)
        folder.mkdir(parents=True, exist_ok=True)
        if os.name == "nt":
            os.startfile(str(folder))
        self.send_json({"ok": True})

    def _console_bios_check(self, body: dict) -> dict | None:
        console = APP.get_console_cfg(str(body.get("consoleId") or ""))
        if not console:
            self.send_json({"ok": False, "error": "Console não encontrado."}, status=404)
            return None
        all_exes = [p for p in (resolve_config_path(c.get("exe", "")) for c in APP.config.get("consoles", [])) if p]
        check = bios_check.check_console(
            console, resolve_config_path(console.get("exe", "")), resolve_config_path(console.get("folder", "")), all_exes
        )
        if not check:
            self.send_json({"ok": False, "error": "Este emulador não precisa de BIOS."}, status=400)
            return None
        return check

    def handle_emulator_bios_open(self, body: dict):
        check = self._console_bios_check(body)
        if not check:
            return
        folder = Path(check["dir"])
        # Create the folder the emulator reads from (it may not exist yet), but
        # never a whole new tree: its parent must already be there.
        if not folder.exists() and folder.parent.is_dir():
            folder.mkdir(exist_ok=True)
        if not folder.exists():
            self.send_json({"ok": False, "error": "A pasta ainda não existe. Abra o emulador uma vez primeiro."}, status=404)
            return
        if os.name == "nt":
            os.startfile(str(folder))
        self.send_json({"ok": True})

    def handle_emulator_bios_fix(self, body: dict):
        # The copy plan is recomputed here; the page only says which console.
        check = self._console_bios_check(body)
        if not check:
            return
        try:
            message = bios_check.apply_fix(check)
        except (ValueError, OSError) as e:
            self.send_json({"ok": False, "error": str(e)}, status=400)
            return
        lib = APP.refresh()
        self.send_json({"ok": True, "message": message, "library": lib})

    def handle_change_library_root(self, body: dict):
        try:
            paths = run_native_picker("folder", "Escolher pasta raiz dos consoles e jogos")
        except Exception as e:
            self.send_json({"ok": False, "error": str(e)}, status=500)
            return
        if not paths:
            self.send_json({"ok": True, "cancelled": True})
            return
        chosen = Path(paths[0]).resolve()
        config = load_config()
        config["libraryRoot"] = to_config_rel_path(chosen)
        save_config(config)
        lib = APP.refresh()
        self.send_json({"ok": True, "libraryRoot": str(chosen), "library": lib})

    def handle_list_create(self, body: dict):
        name = str(body.get("name", "")).strip()
        if not name:
            self.send_json({"ok": False, "error": "Digite um nome para a lista."}, status=400)
            return
        icon = str(body.get("icon") or "gem").strip()[:24] or "gem"
        color = str(body.get("color") or "#6366f1").strip()[:20] or "#6366f1"
        initial_game_id = body.get("gameId")

        lists = APP.state.get("lists", [])
        for existing in lists:
            if existing["name"].lower() == name.lower():
                self.send_json({"ok": False, "error": f'Já existe uma lista chamada "{existing["name"]}".'}, status=400)
                return

        slug = re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-")[:24] or "lista"
        list_id = f"{slug}-{uuid.uuid4().hex[:6]}"
        games = [initial_game_id] if (initial_game_id and APP.get_game(initial_game_id)) else []

        new_list = {
            "id": list_id,
            "name": name[:60],
            "icon": icon,
            "color": color,
            "games": games,
        }
        lists.append(new_list)
        APP.state["lists"] = lists
        save_state(APP.state)
        self.send_json({"ok": True, "list": new_list, "lists": lists})

    def handle_list_update(self, body: dict):
        list_id = body.get("listId")
        lists = APP.state.get("lists", [])
        target = next((l for l in lists if l["id"] == list_id), None)
        if not target:
            self.send_json({"ok": False, "error": "Lista não encontrada."}, status=404)
            return

        if "name" in body:
            new_name = str(body["name"]).strip()
            if not new_name:
                self.send_json({"ok": False, "error": "O nome da lista não pode ficar vazio."}, status=400)
                return
            for other in lists:
                if other["id"] != list_id and other["name"].lower() == new_name.lower():
                    self.send_json({"ok": False, "error": f'Já existe uma lista chamada "{other["name"]}".'}, status=400)
                    return
            target["name"] = new_name[:60]

        if "icon" in body and str(body["icon"]).strip():
            target["icon"] = str(body["icon"]).strip()[:24]
        if "color" in body and str(body["color"]).strip():
            target["color"] = str(body["color"]).strip()[:20]

        save_state(APP.state)
        self.send_json({"ok": True, "list": target, "lists": lists})

    def handle_list_delete(self, body: dict):
        list_id = body.get("listId")
        lists = APP.state.get("lists", [])
        new_lists = [l for l in lists if l["id"] != list_id]
        if len(new_lists) == len(lists):
            self.send_json({"ok": False, "error": "Lista não encontrada."}, status=404)
            return
        APP.state["lists"] = new_lists
        save_state(APP.state)
        self.send_json({"ok": True, "lists": new_lists})

    def handle_list_toggle_game(self, body: dict):
        list_id = body.get("listId")
        game_id = body.get("gameId")
        if not list_id or not game_id:
            self.send_json({"ok": False, "error": "listId e gameId são obrigatórios."}, status=400)
            return

        lists = APP.state.get("lists", [])
        target = next((l for l in lists if l["id"] == list_id), None)
        if not target:
            self.send_json({"ok": False, "error": "Lista não encontrada."}, status=404)
            return

        games = list(target.get("games", []))
        want = body.get("inList")
        if want is None:
            want = game_id not in games

        if want and game_id not in games:
            games.insert(0, game_id)
        elif not want and game_id in games:
            games.remove(game_id)

        target["games"] = games
        save_state(APP.state)
        self.send_json({
            "ok": True,
            "listId": list_id,
            "gameId": game_id,
            "inList": game_id in games,
            "lists": lists,
        })

    def handle_settings(self, body: dict):
        settings = APP.state.get("settings", {})
        if "fullscreen" in body:
            settings["fullscreen"] = bool(body["fullscreen"])
        if "autoFetchCovers" in body:
            settings["autoFetchCovers"] = bool(body["autoFetchCovers"])
        if "autoBackupSaves" in body:
            settings["autoBackupSaves"] = bool(body["autoBackupSaves"])
        themes.apply_appearance_change(settings, body)
        if "cardSize" in body and body["cardSize"] in ("sm", "md", "lg"):
            settings["cardSize"] = body["cardSize"]
        if "uiSound" in body and body["uiSound"] in ("off", "switch", "ps5"):
            settings["uiSound"] = body["uiSound"]
        if "uiSoundVolume" in body:
            try:
                settings["uiSoundVolume"] = max(0.05, min(1.0, float(body["uiSoundVolume"])))
            except (TypeError, ValueError):
                pass
        if "cover3dEffect" in body:
            settings["cover3dEffect"] = bool(body["cover3dEffect"])
        if "bootIntro" in body:
            settings["bootIntro"] = bool(body["bootIntro"])
        if "crtLines" in body:
            settings["crtLines"] = bool(body["crtLines"])
        if "pixelCoversColor" in body:
            settings["pixelCoversColor"] = bool(body["pixelCoversColor"])
        if "updateCheck" in body:
            settings["updateCheck"] = bool(body["updateCheck"])
        if "updateSkipped" in body and updates.parse_version(body["updateSkipped"]):
            settings["updateSkipped"] = str(body["updateSkipped"]).strip()
        APP.state["settings"] = settings
        save_state(APP.state)
        self.send_json({"ok": True, "settings": settings})

    def handle_game_meta_update(self, body: dict):
        game_id = body.get("gameId")
        if not game_id or not APP.get_game(game_id):
            self.send_json({"ok": False, "error": "Jogo não encontrado."}, status=404)
            return
        meta_map = APP.state.setdefault("gameMeta", {})
        gm = meta_map.setdefault(game_id, {})

        if "customTitle" in body:
            ct = str(body["customTitle"] or "").strip()[:120]
            if ct:
                gm["customTitle"] = ct
            else:
                gm.pop("customTitle", None)

        if "rating" in body:
            try:
                r = max(0, min(5, int(body["rating"])))
                gm["rating"] = r
            except (TypeError, ValueError):
                pass

        if "notes" in body:
            gm["notes"] = str(body["notes"] or "")[:4000]

        if "completed" in body:
            comp = bool(body["completed"])
            gm["completed"] = comp
            if comp:
                if int(gm.get("completions") or 0) < 1:
                    gm["completions"] = 1
                if not gm.get("completedAt"):
                    gm["completedAt"] = time.strftime("%Y-%m-%d")
            else:
                gm["completions"] = 0

        if "completedAt" in body:
            raw_date = str(body["completedAt"] or "").strip()[:20]
            gm["completedAt"] = raw_date

        if any(k in body for k in ("synopsis", "releaseYear", "genres")):
            if "synopsis" in body:
                gm["synopsis"] = str(body["synopsis"] or "").strip()[:3000]
            if "releaseYear" in body:
                m_year = re.search(r"\b(19[5-9]\d|20\d\d)\b", str(body["releaseYear"] or ""))
                gm["releaseYear"] = m_year.group(1) if m_year else None
            if "genres" in body:
                raw = body["genres"]
                items = raw if isinstance(raw, list) else str(raw or "").split(",")
                genres = []
                for item in items:
                    g = re.sub(r"\s+", " ", str(item)).strip()[:30]
                    if g and g.lower() not in {x.lower() for x in genres}:
                        genres.append(g)
                gm["genres"] = genres[:4]
            gm["metaManual"] = True
            gm["metaFetched"] = True
            gm["metaVersion"] = covers.META_VERSION

        if "completions" in body:
            try:
                cnt = max(0, min(99, int(body["completions"])))
                gm["completions"] = cnt
                if cnt > 0:
                    gm["completed"] = True
                    if not gm.get("completedAt"):
                        gm["completedAt"] = time.strftime("%Y-%m-%d")
                else:
                    gm["completed"] = False
            except (TypeError, ValueError):
                pass

        if "verdict" in body:
            gm["verdict"] = str(body["verdict"] or "").strip()[:300]

        save_state(APP.state)
        lib = APP.refresh()
        self.send_json({"ok": True, "meta": gm, "library": lib})

    def handle_game_fetch_info(self, body: dict):
        game_id = body.get("gameId")
        force = bool(body.get("force", False))
        article = str(body.get("article") or "").strip()[:500]
        game = APP.get_game(game_id) if game_id else None
        if not game:
            self.send_json({"ok": False, "error": "Jogo não encontrado."}, status=404)
            return

        gm = APP.state.setdefault("gameMeta", {}).setdefault(game_id, {})
        if not force and not article and not metadata_is_stale(gm) and gm.get("metaFetched"):
            self.send_json({"ok": True, "cached": True, "meta": gm})
            return

        try:
            fetched = covers.fetch_metadata_from_article(article) if article else covers.fetch_game_metadata(game)
        except covers.LookupUnavailable:
            self.send_json({"ok": False, "error": "Não deu para falar com a Wikipédia agora. Tente de novo em instantes."}, status=503)
            return
        if article and not fetched:
            self.send_json({"ok": False, "error": "Artigo não encontrado na Wikipédia."}, status=404)
            return

        gm = APP.state.setdefault("gameMeta", {}).setdefault(game_id, {})
        apply_fetched_metadata(gm, fetched)
        save_state(APP.state)
        patch_library_game_meta(game_id, gm)
        self.send_json({"ok": True, "found": bool(fetched), "meta": gm})

    def handle_home_layout(self, body: dict):
        lists = APP.state.get("lists", [])
        layout = normalize_home_layout(APP.state.get("homeLayout"), lists)

        if "order" in body and isinstance(body["order"], list):
            layout["order"] = body["order"]

        if "collapsed" in body and isinstance(body["collapsed"], list):
            layout["collapsed"] = body["collapsed"]

        shelf_color = body.get("shelfColor")
        if isinstance(shelf_color, dict):
            sid = str(shelf_color.get("shelfId", "")).strip()
            col = str(shelf_color.get("color", "")).strip()[:20]
            if sid and col:
                if sid.startswith("list:"):
                    lid = sid.split("list:", 1)[1]
                    target_list = next((l for l in lists if l["id"] == lid), None)
                    if target_list:
                        target_list["color"] = col
                elif sid in ("recent", "all"):
                    layout.setdefault("colors", {})[sid] = col

        layout = normalize_home_layout(layout, lists)
        APP.state["homeLayout"] = layout
        save_state(APP.state)
        self.send_json({"ok": True, "homeLayout": layout, "lists": lists})

    def handle_sidebar_layout(self, body: dict):
        sl = normalize_sidebar_layout(APP.state.get("sidebarLayout"))
        lists = APP.state.get("lists", [])

        if "consoleOrder" in body and isinstance(body["consoleOrder"], list):
            sl["consoleOrder"] = [str(x).strip() for x in body["consoleOrder"] if str(x or "").strip()]

        if "listOrder" in body and isinstance(body["listOrder"], list):
            order_ids = [str(x).strip() for x in body["listOrder"] if str(x or "").strip()]
            sl["listOrder"] = order_ids
            # Keep lists array in sync with user's sidebar list order
            by_id = {l["id"]: l for l in lists}
            reordered = [by_id[lid] for lid in order_ids if lid in by_id]
            for l in lists:
                if l["id"] not in order_ids:
                    reordered.append(l)
            lists = reordered
            APP.state["lists"] = lists

        if "collapsed" in body and isinstance(body["collapsed"], list):
            sl["collapsed"] = [str(x).strip() for x in body["collapsed"] if str(x or "").strip()]

        group_games = body.get("groupGames")
        if isinstance(group_games, dict):
            gkey = str(group_games.get("groupKey", "")).strip()
            gids = group_games.get("gameIds")
            if gkey and isinstance(gids, list):
                cleaned_ids = [str(x).strip() for x in gids if str(x or "").strip()]
                sl.setdefault("gameOrder", {})[gkey] = cleaned_ids
                # If reordering games inside a custom list, persist list.games order too
                if gkey.startswith("l:"):
                    lid = gkey[2:]
                    target_list = next((l for l in lists if l["id"] == lid), None)
                    if target_list:
                        existing = set(target_list.get("games", []))
                        new_games = [gid for gid in cleaned_ids if gid in existing]
                        for gid in target_list.get("games", []):
                            if gid not in new_games:
                                new_games.append(gid)
                        target_list["games"] = new_games

        sl = normalize_sidebar_layout(sl)
        APP.state["sidebarLayout"] = sl
        save_state(APP.state)
        self.send_json({"ok": True, "sidebarLayout": sl, "lists": lists})

    def handle_cover_upload(self, body: dict):
        game_id = body.get("gameId")
        if not game_id or not APP.get_game(game_id):
            self.send_json({"ok": False, "error": "Jogo não encontrado."}, status=404)
            return

        for ext in (".png", ".jpg", ".jpeg", ".webp"):
            old = COVERS_DIR / f"{game_id}{ext}"
            if old.exists():
                old.unlink()

        data_url = body.get("dataUrl")
        image_url = body.get("url")

        if data_url and isinstance(data_url, str) and data_url.startswith("data:image/"):
            try:
                header, b64 = data_url.split(",", 1)
                ext = ".png"
                if "jpeg" in header or "jpg" in header:
                    ext = ".jpg"
                elif "webp" in header:
                    ext = ".webp"
                raw = base64.b64decode(b64)
                dest = COVERS_DIR / f"{game_id}{ext}"
                dest.write_bytes(raw)
                APP.state.get("coverMisses", {}).pop(game_id, None)
                save_state(APP.state)
                self.send_json({"ok": True, "coverVersion": int(time.time())})
                return
            except Exception as e:
                self.send_json({"ok": False, "error": f"Imagem inválida: {e}"}, status=400)
                return

        if image_url and isinstance(image_url, str) and image_url.startswith(("http://", "https://")):
            ua = covers.WIKI_USER_AGENT if ("wikimedia.org" in image_url or "wikipedia.org" in image_url) else covers.USER_AGENT
            res = covers.fetch_url_bytes(image_url, timeout=8.0, user_agent=ua)
            if not res:
                self.send_json({"ok": False, "error": "Não foi possível baixar a imagem desta URL."}, status=400)
                return
            raw, ctype = res
            ext = covers.ext_from_ctype_or_data(raw, ctype)
            dest = COVERS_DIR / f"{game_id}{ext}"
            dest.write_bytes(raw)
            APP.state.get("coverMisses", {}).pop(game_id, None)
            save_state(APP.state)
            self.send_json({"ok": True, "coverVersion": int(time.time())})
            return

        self.send_json({"ok": False, "error": "Envie um arquivo de imagem ou uma URL válida."}, status=400)

    def handle_cover_search(self, body: dict):
        game_id = body.get("gameId")
        game = APP.get_game(game_id) if game_id else None
        if not game:
            self.send_json({"ok": False, "error": "Jogo não encontrado."}, status=404)
            return
        console_cfg = APP.get_console_cfg(game["consoleId"])
        if not console_cfg:
            self.send_json({"ok": False, "error": "Console não encontrado."}, status=404)
            return
        options = covers.search_cover_options(game, console_cfg, max_results=6)
        self.send_json({"ok": True, "options": options})

    def handle_covers_retry_missing(self, body: dict):
        APP.state["coverMisses"] = {}
        save_state(APP.state)
        self.send_json({"ok": True})

    def handle_cover_reset(self, body: dict):
        game_id = body.get("gameId")
        if not game_id:
            self.send_json({"ok": False, "error": "gameId obrigatório."}, status=400)
            return
        for ext in (".png", ".jpg", ".jpeg", ".webp"):
            old = COVERS_DIR / f"{game_id}{ext}"
            if old.exists():
                old.unlink()
        APP.state.get("coverMisses", {}).pop(game_id, None)
        save_state(APP.state)
        self.send_json({"ok": True})

    # ==================== SCREENSHOTS & BANNER HANDLERS ====================
    def handle_screenshots_list(self, body: dict):
        game_id = body.get("gameId")
        game = APP.get_game(game_id) if game_id else None
        if not game:
            self.send_json({"ok": False, "error": "Jogo não encontrado."}, status=404)
            return
        console = APP.get_console_cfg(game["consoleId"])
        exe_path = resolve_config_path(console.get("exe", "")) if console else None
        emu_dirs = saves_media.detect_emulator_screenshot_dirs(console, exe_path) if console else []
        gdir = get_game_screenshots_dir(game, APP.config)
        items = saves_media.list_game_screenshots_in_dir(game_id, gdir)
        banner_file = APP.state.get("banners", {}).get(game_id)
        self.send_json({
            "ok": True,
            "screenshots": items,
            "bannerFile": banner_file,
            "screenshotsDir": str(gdir),
            "emuScreenshotDirs": [str(d) for d in emu_dirs],
        })

    def handle_screenshots_pick(self, body: dict):
        game_id = body.get("gameId")
        game = APP.get_game(game_id) if game_id else None
        if not game:
            self.send_json({"ok": False, "error": "Jogo não encontrado."}, status=404)
            return
        try:
            paths = run_native_picker("images", "Selecionar screenshots do jogo")
        except Exception as e:
            self.send_json({"ok": False, "error": str(e)}, status=500)
            return
        if not paths:
            self.send_json({"ok": True, "cancelled": True, "added": 0})
            return

        gdir = get_game_screenshots_dir(game, APP.config)
        gdir.mkdir(parents=True, exist_ok=True)
        added = 0
        for raw in paths:
            src = Path(raw)
            if not src.exists() or src.suffix.lower() not in saves_media.IMAGE_EXTS:
                continue
            dest = unique_dest_path(gdir, f"shot_{int(time.time())}_{saves_media.safe_name(src.stem)}{src.suffix.lower()}")
            shutil.copy2(src, dest)
            added += 1

        items = saves_media.list_game_screenshots_in_dir(game_id, gdir)
        self.send_json({"ok": True, "cancelled": False, "added": added, "screenshots": items})

    def handle_screenshots_upload(self, body: dict):
        game_id = body.get("gameId")
        data_url = body.get("dataUrl")
        game = APP.get_game(game_id) if game_id else None
        if not game:
            self.send_json({"ok": False, "error": "Jogo não encontrado."}, status=404)
            return
        if not data_url or not isinstance(data_url, str) or not data_url.startswith("data:image/"):
            self.send_json({"ok": False, "error": "Imagem inválida na área de transferência."}, status=400)
            return
        try:
            header, b64 = data_url.split(",", 1)
            ext = ".png"
            if "jpeg" in header or "jpg" in header:
                ext = ".jpg"
            elif "webp" in header:
                ext = ".webp"
            raw = base64.b64decode(b64)
            gdir = get_game_screenshots_dir(game, APP.config)
            gdir.mkdir(parents=True, exist_ok=True)
            dest = unique_dest_path(gdir, f"paste_{int(time.time())}{ext}")
            dest.write_bytes(raw)
        except Exception as e:
            self.send_json({"ok": False, "error": f"Falha ao salvar print: {e}"}, status=400)
            return

        items = saves_media.list_game_screenshots_in_dir(game_id, gdir)
        self.send_json({"ok": True, "fileName": dest.name, "screenshots": items})

    def handle_screenshots_import_emu(self, body: dict):
        game_id = body.get("gameId")
        game = APP.get_game(game_id) if game_id else None
        if not game:
            self.send_json({"ok": False, "error": "Jogo não encontrado."}, status=404)
            return
        console = APP.get_console_cfg(game["consoleId"])
        exe_path = resolve_config_path(console.get("exe", "")) if console else None
        console_shots_root = get_console_screenshots_dir(console, APP.config)
        emu_dirs = [
            d for d in (saves_media.detect_emulator_screenshot_dirs(console, exe_path) if console else [])
            if d.resolve() != console_shots_root
        ]
        if not emu_dirs:
            self.send_json({"ok": False, "error": "Nenhuma pasta de screenshots encontrada para este emulador."}, status=404)
            return

        gdir = get_game_screenshots_dir(game, APP.config)
        gdir.mkdir(parents=True, exist_ok=True)
        existing_sigs = {(p.name.lower(), p.stat().st_size) for p in gdir.iterdir() if p.is_file()}

        # Collect images from emulator screenshot dirs (latest 30)
        found_imgs: list[Path] = []
        for d in emu_dirs:
            for p in d.rglob("*"):
                if p.is_file() and p.suffix.lower() in saves_media.IMAGE_EXTS:
                    found_imgs.append(p)
        found_imgs.sort(key=lambda x: x.stat().st_mtime, reverse=True)

        added = 0
        for src in found_imgs[:30]:
            sig = (src.name.lower(), src.stat().st_size)
            if sig in existing_sigs:
                continue
            dest = unique_dest_path(gdir, src.name)
            shutil.copy2(src, dest)
            existing_sigs.add((dest.name.lower(), dest.stat().st_size))
            added += 1

        items = saves_media.list_game_screenshots_in_dir(game_id, gdir)
        self.send_json({
            "ok": True,
            "added": added,
            "screenshots": items,
            "message": f"{added} print(s) importado(s) do emulador!" if added > 0 else "Nenhum print novo encontrado na pasta do emulador.",
        })

    def handle_screenshots_delete(self, body: dict):
        game_id = body.get("gameId")
        filename = Path(str(body.get("fileName", ""))).name
        game = APP.get_game(game_id) if game_id else None
        if not game or not filename:
            self.send_json({"ok": False, "error": "Parâmetros inválidos."}, status=400)
            return
        gdir = get_game_screenshots_dir(game, APP.config)
        target = (gdir / filename).resolve()
        try:
            target.relative_to(gdir)
            if target.exists():
                target.unlink()
        except ValueError:
            pass
        banners = APP.state.setdefault("banners", {})
        if banners.get(game_id) == filename:
            banners.pop(game_id, None)
            save_state(APP.state)
        items = saves_media.list_game_screenshots_in_dir(game_id, gdir)
        self.send_json({"ok": True, "screenshots": items, "bannerFile": banners.get(game_id)})

    def handle_screenshots_set_banner(self, body: dict):
        game_id = body.get("gameId")
        filename = body.get("fileName")
        game = APP.get_game(game_id) if game_id else None
        if not game:
            self.send_json({"ok": False, "error": "Jogo não encontrado."}, status=404)
            return
        banners = APP.state.setdefault("banners", {})
        if not filename:
            banners.pop(game_id, None)
        else:
            safe_fn = Path(str(filename)).name
            gdir = get_game_screenshots_dir(game, APP.config)
            if not (gdir / safe_fn).exists():
                self.send_json({"ok": False, "error": "Screenshot não encontrada."}, status=404)
                return
            banners[game_id] = safe_fn
        save_state(APP.state)
        lib = APP.refresh()
        self.send_json({"ok": True, "bannerFile": banners.get(game_id), "library": lib})

    # ==================== SAVES BACKUP & RESTORE HANDLERS ====================
    def handle_saves_info(self, body: dict):
        game_id = body.get("gameId")
        game = APP.get_game(game_id) if game_id else None
        if not game:
            self.send_json({"ok": False, "error": "Jogo não encontrado."}, status=404)
            return
        console = APP.get_console_cfg(game["consoleId"])
        exe_path = resolve_config_path(console.get("exe", "")) if console else None
        jogos_dir = resolve_config_path(console.get("folder", "")) if console else None
        detected = saves_media.detect_game_save_targets(game, console, exe_path, jogos_dir)
        backups_root = get_console_backups_dir(console, APP.config)
        game_bucket = game_media_folder_name(game)
        console_bucket = console_backup_bucket_name(console)

        # List backups from game bucket and console bucket (deduplicated by path)
        seen_paths: set[str] = set()
        bks: list[dict] = []
        bucket_candidates = [game_bucket, console_bucket] if detected["scope"] == "game" else [console_bucket]
        for bkt in bucket_candidates:
            for item in saves_media.list_backups(bkt, backups_root):
                key = str(Path(item["path"]).resolve()).lower()
                if key not in seen_paths:
                    seen_paths.add(key)
                    bks.append(item)
        bks.sort(key=lambda b: b["createdAt"], reverse=True)

        self.send_json({
            "ok": True,
            "scope": detected["scope"],
            "targets": [str(t) for t in detected["targets"]],
            "primaryDir": str(detected["primaryDir"]) if detected["primaryDir"] else "",
            "customSavePath": console.get("savePath", ""),
            "backupsRoot": str(backups_root),
            "backups": bks,
            "autoBackupSaves": bool(APP.state.get("settings", {}).get("autoBackupSaves", True)),
        })

    def handle_saves_backup(self, body: dict):
        mode = body.get("mode", "game")

        if mode == "all":
            created = []
            errors = []
            for console in APP.config.get("consoles", []):
                exe_path = resolve_config_path(console.get("exe", ""))
                jogos_dir = resolve_config_path(console.get("folder", ""))
                dirs = saves_media.detect_console_save_dirs(console, exe_path, jogos_dir)
                # For GBA/retro where saves live in Jogos/, pick only save files instead of copying GBs of ROMs!
                targets = []
                for d in dirs:
                    if jogos_dir and d.resolve() == jogos_dir.resolve():
                        for f in d.rglob("*"):
                            if f.is_file() and f.suffix.lower() in (".sav", ".srm", ".dsv", ".fla", ".eep", ".mpk"):
                                targets.append(f)
                    else:
                        targets.append(d)
                if not targets:
                    continue
                try:
                    base_dir = dirs[0] if dirs else None
                    bk = saves_media.create_save_backup(
                        bucket_id=console_backup_bucket_name(console),
                        label=console["name"],
                        targets=targets,
                        backups_root=get_console_backups_dir(console, APP.config),
                        keep_last=3,
                        trigger="manual",
                        base_dir=base_dir,
                        console_id=console["id"],
                        scope="console",
                    )
                    created.append(bk)
                except FileNotFoundError:
                    continue
                except Exception as e:
                    errors.append(f"{console['name']}: {e}")
            self.send_json({
                "ok": len(created) > 0,
                "count": len(created),
                "backups": created,
                "errors": errors,
                "message": f"Backup geral concluído: {len(created)} console(s) salvo(s)!",
                "error": "Nenhum arquivo de save encontrado nos emuladores." if not created else None,
            })
            return

        game_id = body.get("gameId")
        game = APP.get_game(game_id) if game_id else None
        if not game:
            self.send_json({"ok": False, "error": "Jogo não encontrado."}, status=404)
            return
        console = APP.get_console_cfg(game["consoleId"])
        exe_path = resolve_config_path(console.get("exe", ""))
        jogos_dir = resolve_config_path(console.get("folder", ""))
        detected = saves_media.detect_game_save_targets(game, console, exe_path, jogos_dir)
        if not detected["targets"]:
            self.send_json({
                "ok": False,
                "error": "Nenhum save detectado automaticamente. Use 'Pasta de saves' para indicar onde o emulador salva.",
            }, status=404)
            return

        backups_root = get_console_backups_dir(console, APP.config)
        bucket_id = game_media_folder_name(game) if detected["scope"] == "game" else console_backup_bucket_name(console)
        label = game["title"] if detected["scope"] == "game" else console["name"]
        try:
            bk = saves_media.create_save_backup(
                bucket_id=bucket_id,
                label=label,
                targets=detected["targets"],
                backups_root=backups_root,
                keep_last=3,
                trigger="manual",
                base_dir=detected["primaryDir"],
                console_id=console["id"],
                game_title=game.get("autoTitle") or game.get("title") or "",
                scope=detected["scope"],
            )
        except Exception as e:
            self.send_json({"ok": False, "error": str(e)}, status=400)
            return

        self.send_json({
            "ok": True,
            "backup": bk,
            "message": f"Backup salvo ({bk['fileCount']} arquivo(s), {bk['sizeFormatted']})!",
        })

    def handle_saves_restore(self, body: dict):
        backup_path_raw = body.get("path")
        if not backup_path_raw:
            self.send_json({"ok": False, "error": "Backup não informado."}, status=400)
            return
        zp = Path(backup_path_raw).resolve()
        matched_root = resolve_allowed_backup_root(zp, APP.config)
        if not matched_root:
            self.send_json({"ok": False, "error": "Caminho de backup inválido."}, status=400)
            return

        target_base_dir = None
        game_id = body.get("gameId")
        if game_id:
            game = APP.get_game(game_id)
            if game:
                console = APP.get_console_cfg(game["consoleId"])
                if console:
                    exe_path = resolve_config_path(console.get("exe", ""))
                    jogos_dir = resolve_config_path(console.get("folder", ""))
                    detected = saves_media.detect_game_save_targets(game, console, exe_path, jogos_dir)
                    target_base_dir = detected.get("primaryDir")

        try:
            res = saves_media.restore_save_backup(zp, matched_root, target_base_dir=target_base_dir)
        except Exception as e:
            self.send_json({"ok": False, "error": f"Falha ao restaurar backup: {e}"}, status=500)
            return
        self.send_json({
            "ok": True,
            "restoredCount": res["restoredCount"],
            "message": f"{res['restoredCount']} arquivo(s) restaurado(s)! (Uma cópia de segurança do save anterior foi salva automaticamente.)",
        })

    def handle_saves_delete_backup(self, body: dict):
        backup_path_raw = body.get("path")
        zp = Path(str(backup_path_raw or "")).resolve()
        matched_root = resolve_allowed_backup_root(zp, APP.config)
        if matched_root and zp.exists() and zp.suffix.lower() == ".zip":
            zp.unlink()
            self.send_json({"ok": True})
            return
        self.send_json({"ok": False, "error": "Backup não encontrado."}, status=404)

    def handle_saves_pick_folder(self, body: dict):
        target = body.get("target", "console_save")
        if target == "backups_root":
            try:
                paths = run_native_picker("folder", "Escolher pasta para guardar backups de saves")
            except Exception as e:
                self.send_json({"ok": False, "error": str(e)}, status=500)
                return
            if not paths:
                self.send_json({"ok": True, "cancelled": True})
                return
            chosen = Path(paths[0]).resolve()
            cfg = load_config()
            cfg["backupsRoot"] = to_config_rel_path(chosen)
            save_config(cfg)
            lib = APP.refresh()
            self.send_json({"ok": True, "backupsRoot": str(chosen), "library": lib})
            return

        console_id = body.get("consoleId")
        cfg = load_config()
        console = next((c for c in cfg["consoles"] if c["id"] == console_id), None)
        if not console:
            self.send_json({"ok": False, "error": "Console não encontrado."}, status=404)
            return
        try:
            paths = run_native_picker("folder", f"Escolher pasta de saves de {console['name']}")
        except Exception as e:
            self.send_json({"ok": False, "error": str(e)}, status=500)
            return
        if not paths:
            self.send_json({"ok": True, "cancelled": True})
            return
        console["savePath"] = str(Path(paths[0]).resolve())
        save_config(cfg)
        APP.refresh()
        self.send_json({"ok": True, "savePath": console["savePath"]})

    def handle_saves_open_folder(self, body: dict):
        target = body.get("target", "backups_root")
        if target == "backups_root":
            game_id = body.get("gameId")
            console_id = body.get("consoleId")
            console = None
            if game_id:
                game = APP.get_game(game_id)
                if game:
                    console = APP.get_console_cfg(game["consoleId"])
            elif console_id:
                console = APP.get_console_cfg(console_id)
            folder = get_console_backups_dir(console, APP.config) if console else get_backups_root(APP.config)
            folder.mkdir(parents=True, exist_ok=True)
            if os.name == "nt":
                os.startfile(str(folder))
            self.send_json({"ok": True})
            return
        game_id = body.get("gameId")
        game = APP.get_game(game_id) if game_id else None
        if not game:
            self.send_json({"ok": False, "error": "Jogo não encontrado."}, status=404)
            return
        console = APP.get_console_cfg(game["consoleId"])
        exe_path = resolve_config_path(console.get("exe", ""))
        jogos_dir = resolve_config_path(console.get("folder", ""))
        detected = saves_media.detect_game_save_targets(game, console, exe_path, jogos_dir)
        folder = detected["primaryDir"]
        if not folder or not folder.exists():
            self.send_json({"ok": False, "error": "Pasta de saves ainda não encontrada para este emulador."}, status=404)
            return
        if os.name == "nt":
            os.startfile(str(folder))
        self.send_json({"ok": True})


def start_background_tasks() -> None:
    """Call once wherever a server is started: launch.pyw (the shortcut) builds
    its own server and never goes through run_server."""
    threading.Thread(target=metadata_refresh_worker, name="metadata-refresh", daemon=True).start()
    if FROZEN:
        threading.Thread(target=self_update.clean_leftovers, name="update-leftovers", daemon=True).start()


def run_server(port: int | None = None):
    cfg = load_config()
    bind_port = port or int(cfg.get("port", 47821))
    server = ThreadingHTTPServer(("127.0.0.1", bind_port), LauncherHandler)
    print(f"Monolith server running at http://127.0.0.1:{bind_port}")
    start_background_tasks()
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()


if __name__ == "__main__":
    run_server()
