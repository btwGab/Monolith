"""Monolith ROM scanner, title cleaner, and library snapshot builder."""
import hashlib
import os
import re
import time
from pathlib import Path

import bios_check
import presets
import storage
import themes
from covers import META_VERSION
from storage import (
    COVERS_DIR,
    ROOT_DIR,
    get_backups_root,
    get_game_screenshots_dir,
    get_library_root,
    migrate_legacy_media_and_backups,
    normalize_home_layout,
    normalize_sidebar_layout,
    resolve_config_path,
)


def clean_game_title(raw_stem: str) -> str:
    name = raw_stem.strip()
    name = re.sub(r"^(?:NSP|XCI|NSZ|XCZ)\s*[-–:]\s*", "", name, flags=re.IGNORECASE)
    name = re.sub(r"\]\s*\+\s*\[", "][", name)
    name = re.sub(r"\[[^\]]*\]", " ", name)
    name = re.sub(r"\([^)]*\)", " ", name)
    name = re.sub(r"\b_?patched\b", " ", name, flags=re.IGNORECASE)
    name = name.replace("_ ", ": ").replace("_", " ")
    name = re.sub(r"\s+", " ", name).strip(" -+_.")
    m = re.match(r"^([^,:–-]+?),\s*(The|A|An)\b(.*)$", name, flags=re.IGNORECASE)
    if m:
        main_part, article, rest = m.group(1).strip(), m.group(2).strip(), m.group(3)
        article_fixed = article[0].upper() + article[1:].lower()
        name = f"{article_fixed} {main_part}{rest}"
    name = re.sub(r"\s+", " ", name).strip(" -")
    return name or raw_stem


def extract_switch_title_id(raw_stem: str) -> str | None:
    m = re.search(r"\b(0100[0-9A-Fa-f]{12})\b", raw_stem)
    if m:
        return m.group(1).upper()
    return None


def format_size(num_bytes: int) -> str:
    units = ["B", "KB", "MB", "GB", "TB"]
    val = float(num_bytes)
    for u in units:
        if val < 1024.0 or u == units[-1]:
            return f"{val:.1f} {u}" if u != "B" else f"{int(val)} B"
        val /= 1024.0
    return f"{num_bytes} B"


def path_size(p: Path) -> int:
    if p.is_file():
        try:
            return p.stat().st_size
        except OSError:
            return 0
    total = 0
    for dp, _dn, fns in os.walk(p):
        for fn in fns:
            try:
                total += (Path(dp) / fn).stat().st_size
            except OSError:
                pass
    return total


def stable_game_id(console_id: str, rel_path: str) -> str:
    key = f"{console_id}::{rel_path.lower().replace(os.sep, '/')}"
    return hashlib.sha1(key.encode("utf-8")).hexdigest()[:12]


def find_local_cover(game_id: str, rom_path: Path) -> Path | None:
    for ext in (".png", ".jpg", ".jpeg", ".webp"):
        p = COVERS_DIR / f"{game_id}{ext}"
        if p.exists() and p.stat().st_size > 100:
            return p
    for ext in (".png", ".jpg", ".jpeg", ".webp"):
        sib = rom_path.with_suffix(ext)
        if sib.exists() and sib.stat().st_size > 100:
            return sib
    return None


def scan_console_games(console: dict, exe_exists: bool) -> list[dict]:
    folder = resolve_config_path(console.get("folder", ""))
    if not folder or not folder.exists() or not folder.is_dir():
        return []

    exts = {e.lower() for e in console.get("extensions", [])}
    prefer_disc = bool(console.get("preferDiscManifest", False))
    games: list[dict] = []

    for dirpath, _dirnames, filenames in os.walk(folder):
        current_dir = Path(dirpath)
        lower_map = [(fn, Path(fn).suffix.lower()) for fn in filenames]
        dir_exts = {ext for _, ext in lower_map}

        for fn, ext in lower_map:
            if exts and ext not in exts:
                continue
            if not exts and ext in (".sav", ".srm", ".state", ".png", ".jpg", ".jpeg", ".webp", ".txt", ".nfo"):
                continue
            if prefer_disc:
                if ".m3u" in dir_exts and ext != ".m3u":
                    continue
                if any(e in dir_exts for e in (".cue", ".ccd", ".mds")) and ext in (".bin", ".img"):
                    continue

            full_path = current_dir / fn
            try:
                stat = full_path.stat()
            except OSError:
                continue

            try:
                rel_from_root = os.path.relpath(full_path, ROOT_DIR)
            except ValueError:
                rel_from_root = str(full_path)
            raw_stem = full_path.stem
            title = clean_game_title(raw_stem)
            gid = stable_game_id(console["id"], rel_from_root)
            cover_path = find_local_cover(gid, full_path)

            games.append({
                "id": gid,
                "title": title,
                "rawStem": raw_stem,
                "fileName": fn,
                "path": str(full_path),
                "relativePath": rel_from_root.replace("\\", "/"),
                "consoleId": console["id"],
                "consoleName": console["name"],
                "consoleShortName": console["shortName"],
                "emulatorName": console.get("emulatorName") or "Emulador pendente",
                "needsEmulator": not exe_exists,
                "accent": console["accent"],
                "gradient": console["gradient"],
                "extension": ext.lstrip(".").upper(),
                "sizeBytes": stat.st_size,
                "sizeFormatted": format_size(stat.st_size),
                "switchTitleId": extract_switch_title_id(raw_stem) if console.get("switchTitleIdLookup") else None,
                "hasLocalCover": cover_path is not None,
                "coverVersion": int(cover_path.stat().st_mtime) if cover_path else 0,
            })

    games.sort(key=lambda g: g["title"].lower())
    return games


def build_library(config: dict, state: dict, active_sessions: dict | None = None) -> dict:
    consoles_out = []
    all_games = []
    games_by_id = {}
    existing_ids = set()

    all_exes = [p for p in (resolve_config_path(c.get("exe", "")) for c in config.get("consoles", [])) if p]
    for c in config.get("consoles", []):
        existing_ids.add(c["id"])
        exe_path = resolve_config_path(c.get("exe", ""))
        exe_exists = bool(exe_path and exe_path.exists() and exe_path.is_file())
        folder_path = resolve_config_path(c.get("folder", ""))
        c_games = scan_console_games(c, exe_exists)
        all_games.extend(c_games)
        for g in c_games:
            games_by_id[g["id"]] = g

        consoles_out.append({
            "id": c["id"],
            "name": c["name"],
            "shortName": c["shortName"],
            "emulatorName": c.get("emulatorName") or "",
            "accent": c["accent"],
            "gradient": c["gradient"],
            "exePath": str(exe_path) if exe_path else "",
            "exeExists": exe_exists,
            "needsEmulator": not exe_exists,
            "args": c.get("args", ["{rom}"]),
            "fullscreenArgs": c.get("fullscreenArgs", ["{rom}"]),
            "folderPath": str(folder_path) if folder_path else "",
            "folderExists": bool(folder_path and folder_path.exists()),
            "gameCount": len(c_games),
            "extensions": c.get("extensions", []),
            # BIOS / keys / firmware the emulator needs (None = nothing to check)
            "bios": bios_check.check_console(c, exe_path, folder_path, all_exes) if exe_exists else None,
        })

    recent_map = {r["gameId"]: r for r in state.get("recent", [])}
    raw_lists = state.get("lists", [])

    game_list_ids: dict[str, list[str]] = {}
    lists_out = []
    for lst in raw_lists:
        valid_ids = [gid for gid in lst.get("games", []) if gid in games_by_id]
        for gid in valid_ids:
            game_list_ids.setdefault(gid, []).append(lst["id"])
        lists_out.append({
            "id": lst["id"],
            "name": lst["name"],
            "icon": lst.get("icon", "gem"),
            "color": lst.get("color", "#6366f1"),
            "games": valid_ids,
        })

    playtime_map = state.get("playtime", {})
    banners_map = state.get("banners", {})
    meta_map = state.get("gameMeta", {})
    consoles_by_id = {c["id"]: c for c in config.get("consoles", [])}
    active_snapshot = dict(active_sessions) if active_sessions else {}

    for g in all_games:
        g["autoTitle"] = g["title"]

    migrate_legacy_media_and_backups(config, games_by_id, consoles_by_id)

    for g in all_games:
        rec = recent_map.get(g["id"])
        g["lastPlayed"] = rec["lastPlayed"] if rec else None
        g["listIds"] = game_list_ids.get(g["id"], [])
        saved_sec = int(playtime_map.get(g["id"], 0) or 0)
        sess = active_snapshot.get(g["id"])
        live_sec = max(0, int(time.monotonic() - sess["startedAt"])) if sess else 0
        g["playtimeSeconds"] = saved_sec + live_sec
        g["isRunning"] = sess is not None
        banner_fn = banners_map.get(g["id"])
        game_shots_dir = get_game_screenshots_dir(g, config, consoles_by_id)
        if banner_fn and (game_shots_dir / banner_fn).exists():
            g["bannerFile"] = banner_fn
            g["bannerUrl"] = f"/api/screenshots/{g['id']}/{banner_fn}"
        else:
            g["bannerFile"] = None
            g["bannerUrl"] = None

        gm = meta_map.get(g["id"], {}) if isinstance(meta_map.get(g["id"]), dict) else {}
        if gm.get("customTitle"):
            g["title"] = str(gm["customTitle"]).strip()
        g["customTitle"] = gm.get("customTitle") or ""
        g["rating"] = int(gm.get("rating") or 0)
        g["notes"] = str(gm.get("notes") or "")
        g["synopsis"] = str(gm.get("synopsis") or "")
        g["releaseYear"] = gm.get("releaseYear") or None
        g["genres"] = gm.get("genres") if isinstance(gm.get("genres"), list) else []
        g["wikiUrl"] = str(gm.get("wikiUrl") or "")
        g["metaFetched"] = bool(gm.get("metaFetched", False))
        g["metaManual"] = bool(gm.get("metaManual", False))
        # Fetched by the older lookup (may hold the console's or the series' article).
        g["metaStale"] = bool(g["metaFetched"]) and not g["metaManual"] and int(gm.get("metaVersion") or 0) < META_VERSION
        g["completed"] = bool(gm.get("completed", False))
        g["completedAt"] = str(gm.get("completedAt") or "")
        g["completions"] = int(gm.get("completions") or (1 if g["completed"] else 0))
        g["verdict"] = str(gm.get("verdict") or "")

    recent_valid = [
        {"gameId": r["gameId"], "lastPlayed": r.get("lastPlayed", 0)}
        for r in state.get("recent", [])
        if r.get("gameId") in games_by_id
    ]
    recent_valid.sort(key=lambda r: r.get("lastPlayed", 0), reverse=True)

    sessions_raw = state.get("sessions", [])
    sessions_valid = []
    for s in sessions_raw[-600:]:
        if not isinstance(s, dict):
            continue
        gid = s.get("gameId")
        dur = int(s.get("durationSec", 0) or 0)
        if not gid or dur < 2:
            continue
        sessions_valid.append({
            "gameId": gid,
            "consoleId": s.get("consoleId") or (games_by_id[gid]["consoleId"] if gid in games_by_id else ""),
            "startedAt": int(s.get("startedAt") or 0),
            "endedAt": int(s.get("endedAt") or 0),
            "durationSec": dur,
        })
    sessions_valid.sort(key=lambda x: x["endedAt"], reverse=True)

    available_presets = [p for p in presets.CONSOLE_PRESETS if p["id"] not in existing_ids]

    home_layout = normalize_home_layout(state.get("homeLayout"), lists_out)
    sidebar_layout = normalize_sidebar_layout(state.get("sidebarLayout"))

    return {
        "appName": config.get("appName", "Monolith"),
        "rootDir": str(ROOT_DIR),
        "libraryRoot": str(get_library_root(config)),
        "backupsRoot": str(get_backups_root(config)),
        "settings": state["settings"],
        "themes": themes.THEMES,
        "consoles": consoles_out,
        "presets": available_presets,
        "games": all_games,
        "recent": recent_valid,
        "sessions": sessions_valid,
        "lists": lists_out,
        "homeLayout": home_layout,
        "sidebarLayout": sidebar_layout,
    }
