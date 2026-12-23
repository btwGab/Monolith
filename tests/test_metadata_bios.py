"""Offline tests for the Wikipedia/Wikidata matching helpers and the BIOS check.

Run from repository root:
    python -m unittest discover -s Launcher/tests -v
"""
import os
import pathlib
import sys
import tempfile
import unittest
from unittest import mock

LAUNCHER_DIR = pathlib.Path(__file__).resolve().parent.parent
sys.path.insert(0, str(LAUNCHER_DIR))

import bios_check  # noqa: E402
import covers  # noqa: E402


def _entity(p31=(), p400=(), p136=(), dates=(), label="", sitelinks=None):
    def claims(prop, ids):
        return [{"mainsnak": {"datavalue": {"value": {"id": i}}}} for i in ids]

    ent = {
        "id": "Q1",
        "labels": {"en": {"value": label}} if label else {},
        "claims": {
            "P31": claims("P31", p31),
            "P400": claims("P400", p400),
            "P136": claims("P136", p136),
            "P577": [{"mainsnak": {"datavalue": {"value": {"time": t, "precision": 11}}}} for t in dates],
        },
        "sitelinks": sitelinks or {},
    }
    return ent


class TitleMatchingTests(unittest.TestCase):
    def test_rom_style_titles_match_article_titles(self):
        self.assertEqual(covers._clean_search_title("Grand Theft Auto - San Andreas (USA) [!]"), "Grand Theft Auto: San Andreas")
        self.assertEqual(covers._title_score("The Legend of Zelda - Ocarina of Time", ["The Legend of Zelda: Ocarina of Time"]), 1.0)
        self.assertEqual(covers._title_score("New Super Mario Bros U Deluxe", ["New Super Mario Bros. U Deluxe"]), 1.0)
        self.assertEqual(covers._title_score("Mega Man Zero", ["Mega Man Zero (video game)"]), 1.0)

    def test_compilation_subtitle_matches_the_game(self):
        title = covers._clean_search_title("Super Mario Advance 2 - Super Mario World")
        self.assertGreaterEqual(covers._title_score(title, ["Super Mario World"]), 0.62)
        # the full title still wins over a subtitle-only match
        self.assertGreater(
            covers._title_score("The Legend of Zelda - Ocarina of Time", ["The Legend of Zelda: Ocarina of Time"]),
            covers._title_score("The Legend of Zelda - Ocarina of Time", ["Ocarina of Time"]),
        )

    def test_multilingual_only_labels_are_used(self):
        fake = {"entities": {"Q10680": {"id": "Q10680", "labels": {"mul": {"value": "PlayStation 2"}}}}}
        covers._WD_LABEL_CACHE.pop("Q10680", None)
        with mock.patch.object(covers, "_wm_json", return_value=fake):
            self.assertEqual(covers._wd_labels(["Q10680"])["Q10680"]["en"], "PlayStation 2")
        covers._WD_LABEL_CACHE.pop("Q10680", None)

    def test_unrelated_titles_score_low(self):
        self.assertLess(covers._title_score("Super Mario Odyssey", ["Nintendo Switch"]), 0.62)
        self.assertLess(
            covers._title_score("Super Mario Bros", ["Super Mario Bros. 3"]),
            covers._title_score("Super Mario Bros", ["Super Mario Bros."]),
        )

    def test_series_and_consoles_are_not_games(self):
        self.assertTrue(covers._is_game_entity(_entity(p31=["Q7889"])))
        self.assertTrue(covers._is_game_entity(_entity(p31=["Q16070115"])))
        self.assertFalse(covers._is_game_entity(_entity(p31=["Q7058673"], p400=["Q8079"])))  # series
        self.assertFalse(covers._is_game_entity(_entity(p31=["Q8076"])))  # console, no platform

    def test_earliest_release_year(self):
        ent = _entity(dates=["+2008-04-27T00:00:00Z", "+2008-04-10T00:00:00Z", "+2009-01-01T00:00:00Z"])
        self.assertEqual(covers._earliest_year(ent), "2008")
        self.assertIsNone(covers._earliest_year(_entity()))

    def test_genre_labels_are_mapped_and_deduplicated(self):
        labels = {
            "Q1": {"en": "action-adventure game"},
            "Q2": {"en": "action game"},
            "Q3": {"en": "kart racing game"},
            "Q4": {"en": "post-apocalyptic video game"},
        }
        with mock.patch.object(covers, "_wd_labels", side_effect=lambda ids: {i: labels.get(i, {}) for i in ids}):
            self.assertEqual(covers._map_genres(["Q1", "Q2", "Q3", "Q4"]), ["Ação e aventura", "Corrida"])

    def test_unreachable_wikipedia_is_not_treated_as_no_article(self):
        with mock.patch.object(covers, "_wm_json", side_effect=covers.LookupUnavailable("offline")):
            with self.assertRaises(covers.LookupUnavailable):
                covers.fetch_game_metadata({"title": "Super Mario 64", "consoleId": "n64"})


class BackgroundTaskTests(unittest.TestCase):
    def test_every_server_entry_point_starts_background_tasks(self):
        for name in ("server.py", "launch.pyw"):
            src = (LAUNCHER_DIR / name).read_text(encoding="utf-8")
            starts = src.count("ThreadingHTTPServer((")
            self.assertGreaterEqual(starts, 1, name)
            calls = src.count("start_background_tasks()") - src.count("def start_background_tasks()")
            self.assertEqual(calls, starts, f"{name} starts a server without its background tasks")


class BiosCheckTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.root = pathlib.Path(self.tmp.name)

    def tearDown(self):
        self.tmp.cleanup()

    def _file(self, rel, size=16):
        p = self.root / rel
        p.parent.mkdir(parents=True, exist_ok=True)
        with open(p, "wb") as f:
            f.truncate(size)
        return p

    def test_duckstation_bios_next_to_exe_is_offered_for_copy(self):
        exe = self._file("PS1/duck/duckstation-qt-x64-ReleaseLTCG.exe")
        self._file("PS1/duck/bios/SCPH1001.BIN", 512 * 1024)
        local = self.root / "Local"
        (local / "DuckStation").mkdir(parents=True)
        with mock.patch.dict(os.environ, {"LOCALAPPDATA": str(local)}):
            check = bios_check.check_console({}, exe, self.root / "PS1" / "Jogos")
            self.assertEqual(check["status"], "missing")
            self.assertTrue(check["fix"])
            self.assertIn("copied", bios_check.apply_fix(check).replace("copiado", "copied"))
            again = bios_check.check_console({}, exe, self.root / "PS1" / "Jogos")
        self.assertEqual(again["status"], "ok")
        self.assertEqual(again["summary"], "SCPH1001.BIN")

    def test_pcsx2_portable_with_selected_bios_is_ok(self):
        exe = self._file("PS2/pcsx2/pcsx2.exe")
        self._file("PS2/pcsx2/portable.ini")
        self._file("PS2/pcsx2/bios/scph-90001.bin", 4 * 1024 * 1024)
        ini = self.root / "PS2/pcsx2/inis/PCSX2.ini"
        ini.parent.mkdir(parents=True)
        ini.write_text("[Filenames]\nBIOS = scph-90001.bin\n", encoding="utf-8")
        check = bios_check.check_console({}, exe, None)
        self.assertEqual(check["status"], "ok")

    def test_switch_keys_can_come_from_another_yuzu_install(self):
        yuzu = self._file("Switch 1/Yuzu/yuzu.exe")
        self._file("Switch 1/Yuzu/user/keys/prod.keys")
        self._file("Switch 1/Yuzu/user/nand/system/Contents/registered/a.nca")
        eden = self._file("Switch 2/eden/eden.exe")
        appdata = self.root / "Roaming"
        appdata.mkdir()
        with mock.patch.dict(os.environ, {"APPDATA": str(appdata)}):
            check = bios_check.check_console({"emulatorName": "Eden"}, eden, None, [yuzu, eden])
            self.assertEqual(check["status"], "missing")
            self.assertEqual(check["fix"]["label"], "Copiar chaves e firmware do Yuzu")
            bios_check.apply_fix(check)
            self.assertEqual(bios_check.check_console({"emulatorName": "Eden"}, eden, None, [yuzu, eden])["status"], "ok")

    def test_emulators_without_bios_return_none(self):
        exe = self._file("GBA/mGBA.exe")
        self.assertIsNone(bios_check.check_console({}, exe, None))


if __name__ == "__main__":
    unittest.main()
