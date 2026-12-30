"""Automated smoke & regression test suite for Monolith (Python stdlib unittest, zero deps).

Run from repository root:
    python -m unittest discover -s Launcher/tests -v
"""
import base64
import http.server
import hashlib
import importlib.util
import io
import json
import mimetypes
import os
import pathlib
import re
import sys
import tempfile
import time
import unittest
import xml.etree.ElementTree as ET
import zipfile
from html.parser import HTMLParser
from unittest import mock

LAUNCHER_DIR = pathlib.Path(__file__).resolve().parent.parent
sys.path.insert(0, str(LAUNCHER_DIR))

import server  # noqa: E402
import storage  # noqa: E402
import themes  # noqa: E402
import self_update  # noqa: E402
import updates  # noqa: E402


def _get_handler_class():
    return next(
        v
        for v in vars(server).values()
        if isinstance(v, type)
        and issubclass(v, http.server.BaseHTTPRequestHandler)
        and v.__module__ == "server"
    )


class _FakeServer:
    server_address = ("127.0.0.1", 47821)

    def __init__(self):
        self.shutdown_called = False

    def shutdown(self):
        self.shutdown_called = True


class _FakeProc:
    def __init__(self):
        self.terminated = False

    def poll(self):
        return None

    def terminate(self):
        self.terminated = True


def _make_dummy_handler():
    handler_cls = _get_handler_class()

    class DummyHandler(handler_cls):
        def __init__(self):
            self.server = _FakeServer()
            self.last_status = None
            self.last_payload = None

        def post_json(self, path: str, payload: dict, extra_headers: dict | None = None):
            raw = json.dumps(payload).encode("utf-8")
            self.path = path
            self.headers = {
                "Content-Length": str(len(raw)),
                "Content-Type": "application/json",
                "Host": "127.0.0.1:47821",
            }
            if extra_headers:
                for k, v in extra_headers.items():
                    if v is None:
                        self.headers.pop(k, None)
                    else:
                        self.headers[k] = v
            self.rfile = io.BytesIO(raw)
            self.last_status = None
            self.last_payload = None
            self.do_POST()

        def get(self, path: str, extra_headers: dict | None = None):
            self.path = path
            self.headers = {"Host": "127.0.0.1:47821"}
            self.headers.update(extra_headers or {})
            self.last_status = None
            self.last_payload = None
            self.do_GET()

        def send_json(self, data, status=200):
            self.last_status = status
            self.last_payload = data

    return DummyHandler()


class MonolithBackendTests(unittest.TestCase):
    def setUp(self):
        self._tmp = tempfile.TemporaryDirectory()
        self.td = pathlib.Path(self._tmp.name)
        self.console_dir = self.td / "Arquivos" / "Super Nintendo"
        self.jogos_dir = self.console_dir / "Jogos"
        self.jogos_dir.mkdir(parents=True)

        self.rom_file = self.jogos_dir / "Chrono Trigger (USA).sfc"
        self.rom_file.write_bytes(b"fake-rom-data")
        self.sav_file = self.jogos_dir / "Chrono Trigger (USA).srm"
        self.sav_file.write_bytes(b"original-save-v1")

        # Redirect storage paths cleanly to temp dir
        self._orig_paths = (
            server.STATE_PATH,
            server.CONFIG_PATH,
            server.LEGACY_SCREENSHOTS_DIR,
            server.LEGACY_BACKUPS_DIR,
        )
        self._set_paths(
            self.td / "state.json",
            self.td / "config.json",
            self.td / "legacy_shots",
            self.td / "legacy_bks",
        )

        cfg = {
            "appName": "Monolith",
            "defaultFullscreen": True,
            "libraryRoot": str(self.td / "Arquivos"),
            "consoles": [
                {
                    "id": "snes",
                    "name": "Super Nintendo",
                    "shortName": "SNES",
                    "accent": "#7b61ff",
                    "gradient": ["#4c1d95", "#7b61ff"],
                    "exe": "",
                    "args": ["{rom}"],
                    "fullscreenArgs": [],
                    "folder": str(self.jogos_dir),
                    "extensions": [".sfc"],
                    "recursive": False,
                }
            ],
        }
        server.save_config(cfg)
        server.APP.refresh()
        self.gid = server.APP.library["games"][0]["id"]
        self.h = _make_dummy_handler()

    def _set_paths(self, state_p, config_p, leg_shots_p, leg_bks_p):
        server.STATE_PATH = state_p
        server.CONFIG_PATH = config_p
        server.LEGACY_SCREENSHOTS_DIR = leg_shots_p
        server.LEGACY_BACKUPS_DIR = leg_bks_p
        if hasattr(server, "storage"):
            server.storage.STATE_PATH = state_p
            server.storage.CONFIG_PATH = config_p
            server.storage.LEGACY_SCREENSHOTS_DIR = leg_shots_p
            server.storage.LEGACY_BACKUPS_DIR = leg_bks_p

    def tearDown(self):
        self._set_paths(*self._orig_paths)
        server.APP.refresh()
        self._tmp.cleanup()

    def test_playtime_sessions_and_hof_persistence(self):
        now = time.time()
        server.record_playtime_seconds(self.gid, 1800, started_wall=now - 1800, ended_wall=now)
        server.APP.refresh()
        lib = server.APP.library
        self.assertEqual(lib["games"][0]["playtimeSeconds"], 1800)
        self.assertEqual(len(lib["sessions"]), 1)
        self.assertEqual(lib["sessions"][0]["consoleId"], "snes")

        self.h.post_json("/api/game/meta", {
            "gameId": self.gid,
            "completed": True,
            "completedAt": "2026-12-08",
            "completions": 2,
            "verdict": "Classico absoluto",
        })
        self.assertEqual(self.h.last_status, 200)

        self.h.post_json("/api/settings", {"cover3dEffect": False, "bootIntro": False})
        self.assertEqual(self.h.last_status, 200)

        server.APP.refresh()
        g = server.APP.library["games"][0]
        self.assertTrue(g["completed"])
        self.assertEqual(g["completedAt"], "2026-12-08")
        self.assertEqual(g["completions"], 2)
        self.assertEqual(g["verdict"], "Classico absoluto")
        self.assertFalse(server.APP.library["settings"]["cover3dEffect"])
        self.assertFalse(server.APP.library["settings"]["bootIntro"])

    def test_theme_and_tv_lines_settings(self):
        self.h.post_json("/api/settings", {"theme": "16bit", "crtLines": True})
        self.assertEqual(self.h.last_status, 200)
        self.h.post_json("/api/settings", {"theme": "inexistente"})
        server.APP.refresh()
        settings = server.APP.library["settings"]
        self.assertEqual(settings["theme"], "16bit")
        self.assertTrue(settings["crtLines"])
        self.assertTrue(settings["bootIntro"])

        # Who had turned off the old title screen of this theme keeps the start screen off
        settings["titleScreen"] = False
        storage.save_state(server.APP.state)
        loaded = storage.load_state(server.APP.config)["settings"]
        self.assertFalse(loaded["bootIntro"])
        self.assertNotIn("titleScreen", loaded)

    def test_8bit_theme_and_colored_covers_settings(self):
        self.assertFalse(server.APP.library["settings"].get("pixelCoversColor", False))
        self.h.post_json("/api/settings", {"theme": "8bit", "pixelCoversColor": True})
        self.assertEqual(self.h.last_status, 200)
        server.APP.refresh()
        settings = server.APP.library["settings"]
        self.assertEqual(settings["theme"], "8bit")
        self.assertEqual(settings["colors"]["8bit"], "night")
        self.assertTrue(settings["pixelCoversColor"])

    def test_canais_theme_settings(self):
        self.h.post_json("/api/settings", {"theme": "canais"})
        self.assertEqual(self.h.last_status, 200)
        server.APP.refresh()
        settings = server.APP.library["settings"]
        self.assertEqual(settings["theme"], "canais")
        self.assertEqual(settings["colors"]["canais"], "porcelain")

        # A color of another theme is not accepted
        self.h.post_json("/api/settings", {"color": "oled"})
        self.assertEqual(server.APP.state["settings"]["colors"]["canais"], "porcelain")

    def test_each_theme_accepts_and_remembers_its_colors(self):
        for theme in themes.THEMES:
            self.h.post_json("/api/settings", {"theme": theme["id"]})
            for color in theme["colors"]:
                self.h.post_json("/api/settings", {"color": color["id"]})
                self.assertEqual(server.APP.state["settings"]["colors"][theme["id"]], color["id"])

        # Each theme keeps its last color, even after a restart, and refuses foreign ones
        self.h.post_json("/api/settings", {"theme": "monolith"})
        self.h.post_json("/api/settings", {"color": "classic"})
        server.APP.refresh()
        settings = server.APP.library["settings"]
        self.assertEqual(settings["theme"], "monolith")
        self.assertEqual(settings["colors"], {t["id"]: t["colors"][-1]["id"] for t in themes.THEMES})
        self.assertEqual(server.APP.library["themes"], themes.THEMES)

    def test_settings_saved_before_theme_and_color_split(self):
        server.APP.state["settings"].pop("colors", None)
        server.APP.state["settings"]["theme"] = "steam"
        server.save_state(server.APP.state)
        server.APP.refresh()
        settings = server.APP.library["settings"]
        self.assertEqual(settings["theme"], "monolith")
        self.assertEqual(settings["colors"]["monolith"], "steam")
        self.assertEqual(settings["colors"]["16bit"], "classic")

    def test_lists_preserve_vector_icon_keys(self):
        self.h.post_json("/api/lists/create", {"name": "Classicos", "icon": "trophy", "color": "#f59e0b"})
        self.assertEqual(self.h.last_status, 200)
        server.APP.refresh()
        created = next((l for l in server.APP.library["lists"] if l["name"] == "Classicos"), None)
        self.assertIsNotNone(created)
        self.assertEqual(created["icon"], "trophy")

    def test_per_console_screenshots_and_banner(self):
        tiny_png = base64.b64encode(b"\x89PNG\r\n\x1a\n" + b"\x00" * 24).decode("ascii")
        self.h.post_json("/api/screenshots/upload", {"gameId": self.gid, "dataUrl": f"data:image/png;base64,{tiny_png}"})
        self.assertEqual(self.h.last_status, 200)
        fn = self.h.last_payload["fileName"]
        expected = self.console_dir / "Screenshots" / "Chrono_Trigger" / fn
        self.assertTrue(expected.exists())

        self.h.post_json("/api/screenshots/set-banner", {"gameId": self.gid, "fileName": fn})
        self.assertEqual(self.h.last_status, 200)
        self.assertEqual(self.h.last_payload["library"]["games"][0]["bannerFile"], fn)

        self.h.post_json("/api/screenshots/delete", {"gameId": self.gid, "fileName": fn})
        self.assertEqual(self.h.last_status, 200)
        self.assertFalse(expected.exists())

    def test_per_console_backups_max_3_and_restore(self):
        # Create 4 sequential backups with distinct mtimes and verify pruning keeps at most 3
        bk_dir = self.console_dir / "Backups" / "Chrono_Trigger"
        created_paths = []
        for i in range(4):
            self.sav_file.write_bytes(f"save-v{i}".encode())
            self.h.post_json("/api/saves/backup", {"gameId": self.gid})
            self.assertEqual(self.h.last_status, 200)
            p = pathlib.Path(self.h.last_payload["backup"]["path"])
            # Ensure distinct filenames/mtimes if created within same second
            if p in created_paths:
                alt = p.with_name(f"Chrono_Trigger_20261208_00000{i}.zip")
                p.rename(alt)
                p = alt
            os.utime(p, (1700000000 + i * 10, 1700000000 + i * 10))
            created_paths.append(p)

        # Trigger one more backup so pruning enforces max 3 regular zips
        self.sav_file.write_bytes(b"save-final")
        self.h.post_json("/api/saves/backup", {"gameId": self.gid})
        self.assertEqual(self.h.last_status, 200)
        regular = [p for p in bk_dir.glob("*.zip") if not p.name.startswith("pre_restore_")]
        self.assertLessEqual(len(regular), 3)

        # Corrupt save and restore latest backup
        latest = pathlib.Path(self.h.last_payload["backup"]["path"])
        self.sav_file.write_bytes(b"corrupted")
        self.h.post_json("/api/saves/restore", {"gameId": self.gid, "path": str(latest)})
        self.assertEqual(self.h.last_status, 200)
        self.assertEqual(self.sav_file.read_bytes(), b"save-final")

        # Delete backup
        self.h.post_json("/api/saves/delete-backup", {"path": str(latest)})
        self.assertEqual(self.h.last_status, 200)
        self.assertFalse(latest.exists())

    def test_shutdown_route(self):
        self.h.post_json("/api/shutdown", {})
        self.assertEqual(self.h.last_status, 200)
        time.sleep(0.1)
        self.assertTrue(self.h.server.shutdown_called)

    def test_same_origin_post_is_accepted(self):
        self.h.post_json(
            "/api/settings",
            {"bootIntro": False},
            {"Origin": "http://127.0.0.1:47821", "Sec-Fetch-Site": "same-origin"},
        )
        self.assertEqual(self.h.last_status, 200)

    def test_cross_site_requests_are_blocked(self):
        """A web page on another site must not be able to drive the local API (CSRF / DNS rebinding)."""
        exe_before = server.load_config()["consoles"][0]["exe"]
        blocked_cases = [
            {"Origin": "https://evil.example"},
            {"Origin": "null"},
            {"Origin": "http://127.0.0.1:9999"},
            {"Host": "evil.example:47821"},
            {"Sec-Fetch-Site": "cross-site"},
            {"Content-Type": "text/plain"},
            {"Content-Type": None},
        ]
        for headers in blocked_cases:
            with self.subTest(headers=headers):
                self.h.post_json(
                    "/api/emulator/link",
                    {"consoleId": "snes", "exePath": sys.executable, "args": ["/c", "calc"]},
                    headers,
                )
                self.assertEqual(self.h.last_status, 403)
                self.assertFalse(self.h.last_payload["ok"])

        self.h.post_json("/api/shutdown", {}, {"Origin": "https://evil.example"})
        self.assertEqual(self.h.last_status, 403)
        time.sleep(0.1)
        self.assertFalse(self.h.server.shutdown_called)
        self.assertEqual(server.load_config()["consoles"][0]["exe"], exe_before)

    def test_get_with_foreign_host_is_blocked(self):
        self.h.get("/api/library", {"Host": "rebind.evil.example:47821"})
        self.assertEqual(self.h.last_status, 403)
        self.h.get("/api/health")
        self.assertEqual(self.h.last_status, 200)
        self.assertTrue(self.h.last_payload["ok"])


class UpdateCheckTests(unittest.TestCase):
    """The new-version notice, without touching the network or the user's settings."""

    def setUp(self):
        fresh = mock.patch.dict(updates._last, {"release": None, "until": 0.0})
        fresh.start()
        self.addCleanup(fresh.stop)

    def _answer(self, payload):
        body = payload if isinstance(payload, bytes) else json.dumps(payload).encode("utf-8")
        return mock.patch.object(updates.urllib.request, "urlopen", return_value=io.BytesIO(body))

    def test_versions_compare_as_numbers(self):
        with self._answer({"tag_name": "v1.10.0"}):
            info = updates.status("1.9.3", {})
        self.assertEqual((info["latest"], info["available"], info["skipped"]), ("1.10.0", True, False))
        for current in ("1.10.0", "2.0.0"):
            self.assertFalse(updates.status(current, {})["available"])
        self.assertTrue(updates.status("1.9.3", {"updateSkipped": "1.10.0"})["skipped"])
        self.assertFalse(updates.status("1.9.3", {"updateSkipped": "1.9.9"})["skipped"])

    def test_bad_answers_and_no_internet_give_no_notice(self):
        for payload in ({"tag_name": "v2.0.0<script>"}, {"message": "Not Found"}, ["x"], b"<html>"):
            updates._last["until"] = 0.0
            with self._answer(payload):
                self.assertFalse(updates.status("1.0.0", {})["available"], payload)
        updates._last["until"] = 0.0
        with mock.patch.object(updates.urllib.request, "urlopen", side_effect=OSError("sem rede")) as call:
            self.assertFalse(updates.status("1.0.0", {})["available"])
            updates.status("1.0.0", {})
            self.assertEqual(call.call_count, 1)  # waits before trying again

    def test_turned_off_never_asks(self):
        with mock.patch.object(updates.urllib.request, "urlopen") as call:
            info = updates.status("1.0.0", {"updateCheck": False})
        call.assert_not_called()
        self.assertEqual((info["enabled"], info["available"]), (False, False))

    def test_settings_and_download_page(self):
        handler = _make_dummy_handler()
        sent = []
        handler.send_json = lambda payload, status=200: sent.append((status, payload))
        with (
            mock.patch.dict(server.APP.state, {"settings": {"updateCheck": True, "updateSkipped": ""}}),
            mock.patch.object(server, "save_state"),
        ):
            handler.handle_settings({"updateCheck": False, "updateSkipped": "1.2.0"})
            handler.handle_settings({"updateSkipped": "<b>"})
        saved = sent[-1][1]["settings"]
        self.assertEqual((saved["updateCheck"], saved["updateSkipped"]), (False, "1.2.0"))
        with mock.patch.object(server.webbrowser, "open", return_value=True) as opened:
            handler.handle_update_open()
        opened.assert_called_once_with("https://github.com/btwGab/Monolith/releases/latest")
        self.assertEqual(sent[-1], (200, {"ok": True}))


    def test_package_needs_a_published_hash_and_a_fixed_address(self):
        good = {
            "name": "Monolith-2.0.0-windows.zip", "state": "uploaded", "size": 10, "digest": "sha256:" + "a" * 64,
            "browser_download_url": "https://example.com/other.zip",
        }
        package = updates.find_package({"tag_name": "v2.0.0", "assets": [good]}, "2.0.0")
        self.assertEqual(package, {
            "url": "https://github.com/btwGab/Monolith/releases/download/v2.0.0/Monolith-2.0.0-windows.zip",
            "sha256": "a" * 64, "size": 10,
        })
        for change in ({"digest": None}, {"size": 0}, {"size": 10**12}, {"state": "new"}, {"name": "x.zip"}):
            answer = {"tag_name": "v2.0.0", "assets": [{**good, **change}]}
            self.assertIsNone(updates.find_package(answer, "2.0.0"), change)


class SelfUpdateTests(unittest.TestCase):
    """Update agora: files only, in a temporary folder. Nothing is downloaded or opened."""

    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.app = pathlib.Path(tmp.name).resolve() / "Monolith"
        (self.app / "data" / "update").mkdir(parents=True)
        self.archive = self.app / "data" / "update" / "package.zip"
        values = {
            "LAUNCHER_DIR": self.app, "DATA_DIR": self.app / "data", "RESOURCE_DIR": self.app / "_internal-1.0.0",
            "WORK_DIR": self.app / "data" / "update", "RESULT_PATH": self.app / "data" / "update-result.json",
            "CONFIG_PATH": self.app / "data" / "config.json", "STATE_PATH": self.app / "data" / "state.json",
            "READY_PATH": self.app / "data" / "update" / "ready.json",
            "MAIN_EXE": self.app / "Monolith.exe", "NEW_EXE": self.app / "Monolith.new.exe",
            "OLD_EXE": self.app / "Monolith.old.exe", "SWAP_EXE": self.app / "Monolith.swap.exe",
        }
        for name, value in values.items():
            patch = mock.patch.object(self_update, name, value)
            patch.start()
            self.addCleanup(patch.stop)
        job = mock.patch.dict(self_update._job, {"phase": "idle", "percent": 0, "version": "", "error": ""})
        job.start()
        self.addCleanup(job.stop)
        (self.app / "Monolith.exe").write_text("old")
        (self.app / "_internal-1.0.0").mkdir()

    def _zip(self, extra=()):
        names = ["Monolith/Monolith.exe", "Monolith/LEIA-ME.txt", "Monolith/_internal-2.0.0/web/index.html", *extra]
        with zipfile.ZipFile(self.archive, "w") as zf:
            for name in names:
                zf.writestr(name, "new")

    def test_download_refuses_what_does_not_match(self):
        body = b"x" * 100
        good = {"url": "https://x", "size": 100, "sha256": hashlib.sha256(body).hexdigest()}
        for package in ({**good, "size": 200}, {**good, "size": 50}, {**good, "sha256": "0" * 64}):
            with mock.patch.object(self_update.urllib.request, "urlopen", return_value=io.BytesIO(body)):
                with self.assertRaises(self_update.UpdateError):
                    self_update.download(package, self.archive)
        with mock.patch.object(self_update.urllib.request, "urlopen", return_value=io.BytesIO(body)):
            self_update.download(good, self.archive)
        self.assertEqual(self.archive.read_bytes(), body)

    def test_unpack_puts_the_new_version_beside_the_old(self):
        self._zip()
        self_update.unpack(self.archive, "2.0.0")
        self.assertEqual((self.app / "Monolith.exe").read_text(), "old")
        self.assertEqual((self.app / "Monolith.new.exe").read_text(), "new")
        self.assertTrue((self.app / "_internal-2.0.0" / "web" / "index.html").is_file())

    def test_unpack_refuses_unexpected_files(self):
        for name in (
            "Monolith/data/state.json", "Monolith/_internal-2.0.0/../../../out.txt", "Monolith/_internal-1.0.0/a.dll",
            "Monolith/_internal-2.0.0/C:/out.txt", "Monolith/extra.exe", "other/a.txt",
        ):
            self._zip([name])
            with self.assertRaises(self_update.UpdateError, msg=name):
                self_update.unpack(self.archive, "2.0.0")
            self.assertFalse((self.app / "_internal-2.0.0").exists(), name)

    def _finish(self, opens_well):
        (self.app / "Monolith.new.exe").write_text("new")
        (self.app / "data" / "config.json").write_text("{}")
        opened = []

        def check(_app, _version):
            (self.app / "data" / "config.json").write_text("changed by the new version")
            return opens_well

        with (
            mock.patch.object(self_update, "_process_handle", return_value=None),
            mock.patch.object(self_update, "_open_program", side_effect=lambda exe: opened.append(pathlib.Path(exe).read_text())),
            mock.patch.object(self_update, "opened_well", side_effect=check),
            mock.patch.object(self_update, "_kill_tree"),
        ):
            code = self_update.finish(["1", storage.APP_VERSION])
        return code, opened

    def test_swap_keeps_the_new_version_when_it_opens(self):
        self.assertEqual(self._finish(True), (0, ["new"]))
        self.assertEqual(self_update.take_result(), {"version": storage.APP_VERSION, "ok": True})
        self.assertIsNone(self_update.take_result())

    def test_swap_brings_the_old_version_and_settings_back(self):
        self.assertEqual(self._finish(False), (5, ["new", "old"]))
        self.assertEqual((self.app / "Monolith.exe").read_text(), "old")
        self.assertEqual((self.app / "data" / "config.json").read_text(), "{}")
        self_update.write_json(self_update.RESULT_PATH, {"version": "0.0.1"})
        self.assertFalse(self_update.take_result()["ok"])

    def test_leftovers_go_away_and_the_rest_stays(self):
        for name in ("_internal", "_internal-0.9.0", "_internal-mine", "Jogos"):
            (self.app / name).mkdir()
        for name in ("Monolith.new.exe", "Monolith.old.exe"):
            (self.app / name).write_text("x")
        with mock.patch.object(self_update, "FROZEN", True):
            with mock.patch.object(sys, "executable", str(self.app / "Monolith.exe")):
                self.assertTrue(self_update.remove_leftovers())
        self.assertEqual(
            sorted(p.name for p in self.app.iterdir()), ["Jogos", "Monolith.exe", "_internal-1.0.0", "_internal-mine", "data"]
        )

    def test_never_starts_with_a_game_or_task_running(self):
        with server.TASKS:
            self.assertTrue(server.something_is_running())
            with self.assertRaises(self_update.UpdateError):
                self_update.start({}, "2.0.0", server.something_is_running)
        self.assertFalse(server.something_is_running())
        self.assertEqual(self_update.job()["phase"], "idle")

    def test_only_the_packaged_app_installs(self):
        self.assertFalse(self_update.installable({"url": "x"}))


class MonolithStaticAndPortabilityTests(unittest.TestCase):
    def test_mime_types_for_svg_and_js(self):
        svg_type, _ = mimetypes.guess_type("emblem.svg")
        self.assertEqual(svg_type, "image/svg+xml")
        js_type, _ = mimetypes.guess_type("main.js")
        self.assertIn(js_type, ("text/javascript", "application/javascript"))

    def test_es_module_imports_match_exports(self):
        js_dir = LAUNCHER_DIR / "web" / "js"
        files = sorted(js_dir.glob("*.js"))
        self.assertGreaterEqual(len(files), 8)
        exports_map = {}
        all_exports = set()
        for f in files:
            src = f.read_text(encoding="utf-8")
            exps = set(re.findall(r"^export\s+(?:async\s+)?(?:function|const|let|var|class)\s+([A-Za-z0-9_$]+)", src, re.M))
            exports_map[f.name] = exps
            all_exports.update(exps)

        for f in files:
            src = f.read_text(encoding="utf-8")
            imported = set()
            for names_str, target in re.findall(r'import\s*\{([^}]+)\}\s*from\s*"\.\/([^"]+)";', src):
                self.assertIn(target, exports_map, f"{f.name} imports unknown module {target}")
                for n in [s.strip() for s in names_str.split(",") if s.strip()]:
                    imported.add(n)
                    self.assertIn(n, exports_map[target], f"{f.name} imports missing '{n}' from {target}")

            own = exports_map[f.name] | set(re.findall(r"(?:^|\s)(?:async\s+)?function\s+([A-Za-z0-9_$]+)\s*\(", src))
            body = re.sub(r'import\s*\{[^}]+\}\s*from\s*"[^"]+";', "", src)
            body = re.sub(r"/\*[\s\S]*?\*/|//[^\n]*", "", body)
            body = re.sub(r'"(?:\\.|[^"\\])*"|\'(?:\\.|[^\'\\])*\'', '""', body)
            for sym in all_exports:
                if sym in own or sym in imported:
                    continue
                self.assertIsNone(
                    re.search(rf"(?<![.\w$]){re.escape(sym)}(?![\w$:])", body),
                    f"{f.name} references '{sym}' without importing it or using nav.{sym}",
                )

    def test_html_svg_and_css_integrity(self):
        html = (LAUNCHER_DIR / "web" / "index.html").read_text(encoding="utf-8")
        HTMLParser().feed(html)
        self.assertIn('id="fullscreen-toggle"', html)
        self.assertNotIn('id="app-fullscreen-btn"', html)
        self.assertNotIn('id="app-minimize-btn"', html)
        self.assertNotIn('id="app-maximize-btn"', html)
        self.assertNotIn('id="app-close-btn"', html)

        for svg_path in (LAUNCHER_DIR / "web" / "assets").glob("*.svg"):
            root = ET.fromstring(svg_path.read_text(encoding="utf-8"))
            self.assertTrue(root.tag.endswith("svg"), f"Invalid SVG: {svg_path}")

        css_files = [LAUNCHER_DIR / "web" / "styles.css"]
        css_dir = LAUNCHER_DIR / "web" / "css"
        if css_dir.exists():
            css_files.extend(sorted(css_dir.glob("*.css")))
        for cf in css_files:
            nc = re.sub(r"/\*.*?\*/", "", cf.read_text(encoding="utf-8"), flags=re.S)
            self.assertEqual(nc.count("{"), nc.count("}"), f"Unbalanced CSS braces in {cf.name}")

    def test_every_theme_color_has_its_css(self):
        css = "".join(p.read_text(encoding="utf-8") for p in (LAUNCHER_DIR / "web" / "css").glob("*.css"))
        for theme in themes.THEMES:
            for color in theme["colors"][1:]:  # the first color is the theme's own base
                self.assertIn(f':root[data-theme="{theme["id"]}"][data-color="{color["id"]}"]', css)

    def test_css_references_exist_and_fonts_have_mime(self):
        web = LAUNCHER_DIR / "web"
        for cf in [web / "styles.css", *sorted((web / "css").glob("*.css"))]:
            for ref in re.findall(r'url\("(/[^")]+)"\)', cf.read_text(encoding="utf-8")):
                self.assertTrue((web / ref.lstrip("/")).is_file(), f"{cf.name} references missing {ref}")
        self.assertEqual(mimetypes.guess_type("pixel.ttf")[0], "font/ttf")

    def test_zero_pictorial_emojis_in_ui_and_docs(self):
        emoji_rx = re.compile(r"[\U0001F300-\U0001FAFF\u26A0\u2699\u270F\uFE0F\u23F0-\u23FF]+")
        targets = [
            LAUNCHER_DIR / "web" / "index.html",
            LAUNCHER_DIR / "web" / "styles.css",
            LAUNCHER_DIR / "server.py",
            LAUNCHER_DIR / "ESPECIFICACAO.md",
        ]
        for folder in (LAUNCHER_DIR / "web" / "js", LAUNCHER_DIR / "web" / "css"):
            if folder.exists():
                targets.extend(sorted(folder.glob("*.*")))
        app_js = LAUNCHER_DIR / "web" / "app.js"
        if app_js.exists():
            targets.append(app_js)

        for p in targets:
            if not p.exists():
                continue
            txt = p.read_text(encoding="utf-8")
            self.assertIsNone(emoji_rx.search(txt), f"Pictorial emoji found in {p.relative_to(LAUNCHER_DIR)}")

    @unittest.skipUnless(os.name == "nt", "Windows only")
    def test_launch_retries_when_windows_refuses_breakaway(self):
        calls = []

        def fake_popen(cmd, **kwargs):
            calls.append(kwargs["creationflags"])
            if len(calls) == 1:
                raise PermissionError(5, "Acesso negado")
            return "proc"

        with mock.patch.object(server.subprocess, "Popen", fake_popen):
            self.assertEqual(server.launch_process(["emu.exe"], LAUNCHER_DIR), "proc")
        self.assertEqual(calls[0] & ~calls[1], server.subprocess.CREATE_BREAKAWAY_FROM_JOB)

    def test_picker_answer_survives_the_windows_code_page(self):
        import file_picker

        chosen = "C:/Jogos/Pok\u00e9mon \u65e5\u672c"
        raw = io.BytesIO()
        pipe = io.TextIOWrapper(raw, encoding="cp1252", write_through=True)
        with (
            mock.patch.object(file_picker.tk, "Tk"),
            mock.patch.object(file_picker.filedialog, "askdirectory", return_value=chosen),
            mock.patch.object(sys, "argv", ["file_picker.py", "folder", "Pasta"]),
            mock.patch.object(sys, "stdout", pipe),
        ):
            file_picker.main()
        self.assertEqual(json.loads(raw.getvalue().decode("utf-8"))["paths"], [chosen])

    def test_release_version_and_packaged_paths(self):
        sys.path.insert(0, str(LAUNCHER_DIR / "tools"))
        try:
            import build_release
        finally:
            sys.path.pop(0)
        self.assertEqual(build_release.read_version(), storage.APP_VERSION)
        self.assertIn(storage.APP_VERSION, build_release.README_TXT.format(version=storage.APP_VERSION))

        # Packaged: the interface comes from the bundle, data/ stays next to the program.
        with tempfile.TemporaryDirectory() as tmp:
            app = pathlib.Path(tmp).resolve() / "Monolith"
            app.mkdir()
            spec = importlib.util.spec_from_file_location("storage_packaged", LAUNCHER_DIR / "storage.py")
            packaged = importlib.util.module_from_spec(spec)
            with (
                mock.patch.object(sys, "frozen", True, create=True),
                mock.patch.object(sys, "_MEIPASS", str(app / "_internal-1.0.0"), create=True),
                mock.patch.object(sys, "executable", str(app / "Monolith.exe")),
            ):
                spec.loader.exec_module(packaged)
            self.assertEqual(packaged.WEB_DIR, app / "_internal-1.0.0" / "web")
            self.assertEqual(packaged.DATA_DIR, app / "data")
            self.assertEqual(packaged.PICKER_COMMAND, [str(app / "Monolith.exe"), "--picker"])

    def test_zero_hardcoded_personal_paths(self):
        bad_patterns = [re.compile(p, re.I) for p in [r"D:\\Games", r"D:/Games", r"\bgabri\b"]]
        skip_dirs = {"data", "__pycache__", ".git", "assets", "tests"}
        text_exts = {".py", ".pyw", ".html", ".css", ".js", ".json", ".md", ".bat", ".vbs", ".txt"}
        leaks = []
        for root, dirs, files in os.walk(LAUNCHER_DIR):
            dirs[:] = [d for d in dirs if d not in skip_dirs]
            for fn in files:
                p = pathlib.Path(root) / fn
                if p.suffix.lower() not in text_exts:
                    continue
                content = p.read_text(encoding="utf-8", errors="ignore")
                for rx in bad_patterns:
                    if rx.search(content):
                        leaks.append((str(p.relative_to(LAUNCHER_DIR)), rx.pattern))
        self.assertEqual(leaks, [], f"Portability leaks found: {leaks}")


if __name__ == "__main__":
    unittest.main()
