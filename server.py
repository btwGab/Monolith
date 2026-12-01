import base64
import hashlib
import json
import mimetypes
import os
import re
import shutil
import subprocess
import sys
import tempfile
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
import uuid
import zipfile
from http import HTTPStatus
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

LAUNCHER_DIR = Path(__file__).resolve().parent
ROOT_DIR = LAUNCHER_DIR.parent
WEB_DIR = LAUNCHER_DIR / "web"
DATA_DIR = LAUNCHER_DIR / "data"
COVERS_DIR = DATA_DIR / "covers"
SCREENSHOTS_DIR = DATA_DIR / "screenshots"
DEFAULT_BACKUPS_DIR = DATA_DIR / "backups"
CONFIG_PATH = DATA_DIR / "config.json"
LEGACY_CONFIG_PATH = LAUNCHER_DIR / "config.json"
STATE_PATH = DATA_DIR / "state.json"
PICKER_SCRIPT = LAUNCHER_DIR / "file_picker.py"

sys.path.insert(0, str(LAUNCHER_DIR))
import covers  # noqa: E402
import presets  # noqa: E402
import saves_media  # noqa: E402

DATA_DIR.mkdir(parents=True, exist_ok=True)
COVERS_DIR.mkdir(parents=True, exist_ok=True)
SCREENSHOTS_DIR.mkdir(parents=True, exist_ok=True)
DEFAULT_BACKUPS_DIR.mkdir(parents=True, exist_ok=True)

STATE_LOCK = threading.Lock()
CONFIG_LOCK = threading.Lock()
SESSIONS_LOCK = threading.Lock()
ACTIVE_SESSIONS: dict[str, dict] = {}
COVER_FETCH_LOCKS: dict[str, threading.Lock] = {}
COVER_LOCKS_GUARD = threading.Lock()

DETACHED_FLAGS = 0
CREATE_NO_WINDOW = 0
if os.name == "nt":
    DETACHED_FLAGS = (
        getattr(subprocess, "DETACHED_PROCESS", 0x00000008)
        | getattr(subprocess, "CREATE_NEW_PROCESS_GROUP", 0x00000200)
        | getattr(subprocess, "CREATE_BREAKAWAY_FROM_JOB", 0x01000000)
    )
    CREATE_NO_WINDOW = getattr(subprocess, "CREATE_NO_WINDOW", 0x08000000)


def default_lists() -> list[dict]:
    return [
        {"id": "favoritos", "name": "Favoritos", "icon": "★", "color": "#f59e0b", "games": []},
        {"id": "jogando", "name": "Jogando Agora", "icon": "▶", "color": "#3b82f6", "games": []},
        {"id": "finalizados", "name": "Finalizados", "icon": "✓", "color": "#22c55e", "games": []},
    ]


def default_config() -> dict:
    # Portable default: use sibling ../Arquivos if it exists, else <this_folder>/data/Biblioteca
    lib_root = "Arquivos" if (ROOT_DIR / "Arquivos").exists() else f"{LAUNCHER_DIR.name}/data/Biblioteca"
    return {
        "appName": "Monolith",
        "port": 47821,
        "defaultFullscreen": True,
        "libraryRoot": lib_root,
        "consoles": [],
    }


def save_config_unlocked(config: dict) -> None:
    CONFIG_PATH.parent.mkdir(parents=True, exist_ok=True)
    tmp = CONFIG_PATH.with_suffix(".tmp")
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(config, f, indent=2, ensure_ascii=False)
    tmp.replace(CONFIG_PATH)


def load_config() -> dict:
    with CONFIG_LOCK:
        if not CONFIG_PATH.exists():
            if LEGACY_CONFIG_PATH.exists():
                with open(LEGACY_CONFIG_PATH, "r", encoding="utf-8") as f:
                    cfg = json.load(f)
                if "libraryRoot" not in cfg:
                    cfg["libraryRoot"] = "Arquivos" if (ROOT_DIR / "Arquivos").exists() else f"{LAUNCHER_DIR.name}/data/Biblioteca"
                save_config_unlocked(cfg)
                try:
                    LEGACY_CONFIG_PATH.unlink()
                except OSError:
                    pass
                return cfg
            cfg = default_config()
            save_config_unlocked(cfg)
            return cfg
        with open(CONFIG_PATH, "r", encoding="utf-8") as f:
            cfg = json.load(f)
        if "libraryRoot" not in cfg:
            cfg["libraryRoot"] = "Arquivos" if (ROOT_DIR / "Arquivos").exists() else f"{LAUNCHER_DIR.name}/data/Biblioteca"
        return cfg


def save_config(config: dict) -> None:
    with CONFIG_LOCK:
        save_config_unlocked(config)


def get_library_root(config: dict) -> Path:
    raw = config.get("libraryRoot")
    if raw:
        p = resolve_config_path(raw)
        if p:
            return p
    if (ROOT_DIR / "Arquivos").exists():
        return (ROOT_DIR / "Arquivos").resolve()
    return (DATA_DIR / "Biblioteca").resolve()


def get_backups_root(config: dict) -> Path:
    raw = config.get("backupsRoot")
    if raw:
        p = resolve_config_path(raw)
        if p:
            p.mkdir(parents=True, exist_ok=True)
            return p
    DEFAULT_BACKUPS_DIR.mkdir(parents=True, exist_ok=True)
    return DEFAULT_BACKUPS_DIR.resolve()


def default_home_layout(lists: list[dict]) -> dict:
    return {
        "order": ["recent"] + [f"list:{l['id']}" for l in lists] + ["all"],
        "collapsed": [],
        "colors": {
            "recent": "#22c55e",
            "all": "#e5e7eb",
        },
    }


def normalize_home_layout(raw: dict | None, lists: list[dict]) -> dict:
    base = default_home_layout(lists)
    if not isinstance(raw, dict):
        return base

    valid_ids = ["recent"] + [f"list:{l['id']}" for l in lists] + ["all"]
    valid_set = set(valid_ids)

    raw_order = raw.get("order") if isinstance(raw.get("order"), list) else []
    order = []
    for sid in raw_order:
        if sid in valid_set and sid not in order:
            order.append(sid)
    # Insert any missing/newly created shelves (new lists go right before 'all' if 'all' is present)
    for sid in valid_ids:
        if sid not in order:
            if sid.startswith("list:") and "all" in order:
                order.insert(order.index("all"), sid)
            else:
                order.append(sid)

    raw_collapsed = raw.get("collapsed") if isinstance(raw.get("collapsed"), list) else []
    collapsed = [sid for sid in dict.fromkeys(raw_collapsed) if sid in valid_set]

    raw_colors = raw.get("colors") if isinstance(raw.get("colors"), dict) else {}
    colors = {
        "recent": str(raw_colors.get("recent") or "#22c55e")[:20],
        "all": str(raw_colors.get("all") or "#e5e7eb")[:20],
    }
    return {"order": order, "collapsed": collapsed, "colors": colors}


def default_sidebar_layout() -> dict:
    return {
        "consoleOrder": [],
        "listOrder": [],
        "gameOrder": {},
        "collapsed": [],
    }


def normalize_sidebar_layout(raw: dict | None) -> dict:
    base = default_sidebar_layout()
    if not isinstance(raw, dict):
        return base

    def clean_str_list(val) -> list[str]:
        if not isinstance(val, list):
            return []
        out: list[str] = []
        for item in val:
            s = str(item or "").strip()
            if s and s not in out:
                out.append(s)
        return out

    base["consoleOrder"] = clean_str_list(raw.get("consoleOrder"))
    base["listOrder"] = clean_str_list(raw.get("listOrder"))
    base["collapsed"] = clean_str_list(raw.get("collapsed"))

    raw_go = raw.get("gameOrder")
    if isinstance(raw_go, dict):
        cleaned_go: dict[str, list[str]] = {}
        for k, v in raw_go.items():
            ks = str(k or "").strip()
            vl = clean_str_list(v)
            if ks and vl:
                cleaned_go[ks] = vl
        base["gameOrder"] = cleaned_go
    return base


def default_state(config: dict) -> dict:
    lists = default_lists()
    return {
        "recent": [],
        "playtime": {},
        "banners": {},
        "gameMeta": {},
        "lists": lists,
        "homeLayout": default_home_layout(lists),
        "sidebarLayout": default_sidebar_layout(),
        "settings": {
            "fullscreen": bool(config.get("defaultFullscreen", True)),
            "autoFetchCovers": True,
            "autoBackupSaves": True,
            "theme": "graphite",
            "cardSize": "md",
            "uiSound": "switch",
            "uiSoundVolume": 0.45,
        },
        "coverMisses": {},
        "coverEngineVersion": covers.COVER_ENGINE_VERSION,
    }


def load_state(config: dict) -> dict:
    with STATE_LOCK:
        if not STATE_PATH.exists():
            state = default_state(config)
            save_state_unlocked(state)
            return state
        try:
            with open(STATE_PATH, "r", encoding="utf-8") as f:
                data = json.load(f)
        except Exception:
            data = default_state(config)

        base = default_state(config)
        base.update(data)
        base["settings"] = {**default_state(config)["settings"], **data.get("settings", {})}
        base["recent"] = data.get("recent", [])
        base["playtime"] = data.get("playtime", {}) if isinstance(data.get("playtime"), dict) else {}
        base["banners"] = data.get("banners", {}) if isinstance(data.get("banners"), dict) else {}
        base["gameMeta"] = data.get("gameMeta", {}) if isinstance(data.get("gameMeta"), dict) else {}
        base["sidebarLayout"] = normalize_sidebar_layout(data.get("sidebarLayout"))
        base["coverMisses"] = data.get("coverMisses", {})

        # Reset old cover misses when cover engine gains new providers
        if int(data.get("coverEngineVersion", 1)) < covers.COVER_ENGINE_VERSION:
            base["coverMisses"] = {}
            base["coverEngineVersion"] = covers.COVER_ENGINE_VERSION
            save_state_unlocked(base)

        if "lists" not in data or not isinstance(data.get("lists"), list):
            migrated = default_lists()
            old_favs = data.get("favorites", [])
            if isinstance(old_favs, list) and old_favs:
                migrated[0]["games"] = list(dict.fromkeys(old_favs))
            base["lists"] = migrated
            base.pop("favorites", None)
            save_state_unlocked(base)
        else:
            clean_lists = []
            for item in data["lists"]:
                if not isinstance(item, dict) or not item.get("id") or not item.get("name"):
                    continue
                clean_lists.append({
                    "id": str(item["id"]),
                    "name": str(item["name"]).strip()[:60],
                    "icon": str(item.get("icon") or "◈")[:4],
                    "color": str(item.get("color") or "#6366f1")[:20],
                    "games": list(dict.fromkeys(item.get("games", []))),
                })
            base["lists"] = clean_lists

        base["homeLayout"] = normalize_home_layout(data.get("homeLayout"), base["lists"])
        return base


def save_state_unlocked(state: dict) -> None:
    tmp = STATE_PATH.with_suffix(".tmp")
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(state, f, indent=2, ensure_ascii=False)
    tmp.replace(STATE_PATH)


def save_state(state: dict) -> None:
    with STATE_LOCK:
        save_state_unlocked(state)


def resolve_config_path(raw: str) -> Path | None:
    if not raw or not str(raw).strip():
        return None
    p = Path(raw)
    if p.is_absolute():
        return p.resolve()
    return (ROOT_DIR / p).resolve()


def to_config_rel_path(path: Path) -> str:
    resolved = path.resolve()
    try:
        return str(resolved.relative_to(ROOT_DIR.resolve())).replace("\\", "/")
    except ValueError:
        return str(resolved)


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


def sanitize_folder_name(name: str) -> str:
    cleaned = re.sub(r'[<>:"/\\|?*]+', " ", name).strip(" .")
    cleaned = re.sub(r"\s+", " ", cleaned)
    return cleaned or "Console"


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

            rel_from_root = os.path.relpath(full_path, ROOT_DIR)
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


def build_library(config: dict, state: dict) -> dict:
    consoles_out = []
    all_games = []
    games_by_id = {}
    existing_ids = set()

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
            "icon": lst.get("icon", "◈"),
            "color": lst.get("color", "#6366f1"),
            "games": valid_ids,
        })

    playtime_map = state.get("playtime", {})
    banners_map = state.get("banners", {})
    meta_map = state.get("gameMeta", {})
    with SESSIONS_LOCK:
        active_snapshot = dict(ACTIVE_SESSIONS)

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
        if banner_fn and (SCREENSHOTS_DIR / g["id"] / banner_fn).exists():
            g["bannerFile"] = banner_fn
            g["bannerUrl"] = f"/api/screenshots/{g['id']}/{banner_fn}"
        else:
            g["bannerFile"] = None
            g["bannerUrl"] = None

        gm = meta_map.get(g["id"], {}) if isinstance(meta_map.get(g["id"]), dict) else {}
        g["autoTitle"] = g["title"]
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

    recent_valid = [
        {"gameId": r["gameId"], "lastPlayed": r.get("lastPlayed", 0)}
        for r in state.get("recent", [])
        if r.get("gameId") in games_by_id
    ]
    recent_valid.sort(key=lambda r: r.get("lastPlayed", 0), reverse=True)

    available_presets = [p for p in presets.CONSOLE_PRESETS if p["id"] not in existing_ids]

    home_layout = normalize_home_layout(state.get("homeLayout"), lists_out)
    sidebar_layout = normalize_sidebar_layout(state.get("sidebarLayout"))

    return {
        "appName": config.get("appName", "Monolith"),
        "rootDir": str(ROOT_DIR),
        "libraryRoot": str(get_library_root(config)),
        "backupsRoot": str(get_backups_root(config)),
        "settings": state["settings"],
        "consoles": consoles_out,
        "presets": available_presets,
        "games": all_games,
        "recent": recent_valid,
        "lists": lists_out,
        "homeLayout": home_layout,
        "sidebarLayout": sidebar_layout,
    }


# ==================== ARCHIVE & INSTALLER HELPERS ====================
def run_native_picker(mode: str, title: str) -> list[str]:
    proc = subprocess.run(
        [sys.executable, str(PICKER_SCRIPT), mode, title],
        capture_output=True,
        text=True,
        encoding="utf-8",
        creationflags=CREATE_NO_WINDOW,
    )
    if proc.returncode != 0:
        raise RuntimeError(proc.stderr.strip() or "Falha ao abrir seletor do Windows.")
    data = json.loads(proc.stdout.strip() or "{}")
    return [p for p in data.get("paths", []) if p]


def list_archive_entries(archive_path: Path) -> list[str]:
    ext = archive_path.suffix.lower()
    if ext == ".zip":
        try:
            with zipfile.ZipFile(archive_path, "r") as zf:
                return [i.filename for i in zf.infolist() if not i.is_dir()]
        except Exception:
            return []
    if ext in (".7z", ".rar"):
        try:
            proc = subprocess.run(
                ["tar", "-tf", str(archive_path)],
                capture_output=True,
                text=True,
                encoding="utf-8",
                errors="replace",
                creationflags=CREATE_NO_WINDOW,
                timeout=15,
            )
            if proc.returncode == 0:
                return [
                    line.strip()
                    for line in proc.stdout.splitlines()
                    if line.strip() and not line.strip().endswith("/")
                ]
        except Exception:
            return []
    return []


def extract_archive(archive_path: Path, dest_dir: Path) -> None:
    dest_dir.mkdir(parents=True, exist_ok=True)
    ext = archive_path.suffix.lower()
    if ext == ".zip":
        dest_resolved = dest_dir.resolve()
        with zipfile.ZipFile(archive_path, "r") as zf:
            for member in zf.infolist():
                target = (dest_dir / member.filename).resolve()
                if not str(target).startswith(str(dest_resolved)):
                    raise ValueError(f"Caminho inseguro no zip: {member.filename}")
            zf.extractall(dest_dir)
        return

    if ext in (".7z", ".rar"):
        proc = subprocess.run(
            ["tar", "-xf", str(archive_path), "-C", str(dest_dir)],
            capture_output=True,
            text=True,
            encoding="utf-8",
            errors="replace",
            creationflags=CREATE_NO_WINDOW,
        )
        if proc.returncode != 0:
            raise RuntimeError(
                f"Não foi possível extrair {archive_path.name}. "
                f"{proc.stderr.strip() or 'Formato não suportado pelo extrator nativo.'}"
            )
        return

    raise ValueError(f"Formato compactado não suportado: {ext}")


def detect_console_from_names(filenames: list[str]) -> tuple[str | None, str]:
    exts = [Path(fn).suffix.lower() for fn in filenames]
    ext_set = set(exts)

    # Check unambiguous extensions first
    for e in exts:
        if e in presets.UNIQUE_EXT_TO_CONSOLE:
            return presets.UNIQUE_EXT_TO_CONSOLE[e], f"Detectado pela extensão {e.upper()}"

    # Disc manifest heuristics
    if ".cue" in ext_set and ".bin" in ext_set:
        return "ps1", "Detectado conjunto .CUE + .BIN (PS1)"
    if ".m3u" in ext_set:
        return "ps1", "Detectado playlist .M3U (PS1)"

    # Switch title ID in filename
    for fn in filenames:
        if extract_switch_title_id(Path(fn).stem):
            return "switch1", "Detectado Title ID de Nintendo Switch"

    # Ambiguous disc formats
    if ".cso" in ext_set:
        return "psp", "Sugestão para .CSO (PSP / PS2)"

    return None, "Extensão ambígua — escolha o console"


def inspect_source_path(raw_path: str) -> dict:
    p = Path(raw_path)
    is_dir = p.is_dir()
    ext = "" if is_dir else p.suffix.lower()
    is_archive = (not is_dir) and (ext in presets.ARCHIVE_EXTENSIONS)
    size_bytes = path_size(p)

    inner_files: list[str] = []
    if is_dir:
        for dp, _dn, fns in os.walk(p):
            for fn in fns:
                inner_files.append(fn)
    elif is_archive:
        inner_files = list_archive_entries(p)
    else:
        inner_files = [p.name]

    detected_id, reason = detect_console_from_names(inner_files if inner_files else [p.name])
    if not detected_id and is_archive:
        # Also try archive filename itself (e.g. Switch Title ID on zip name)
        detected_id, reason = detect_console_from_names([p.name])

    recommended_extract = False
    extract_hint = ""
    if is_archive:
        inner_exts = {Path(fn).suffix.lower() for fn in inner_files}
        if ext in (".7z", ".rar"):
            recommended_extract = True
            extract_hint = f"Arquivo {ext.upper()} — extração recomendada"
        elif detected_id in presets.ZIP_FRIENDLY_CONSOLES and len(inner_files) <= 2 and not (
            inner_exts & {".cue", ".bin", ".iso", ".chd", ".rvz", ".nsp", ".xci"}
        ):
            recommended_extract = False
            extract_hint = "Este console lê .ZIP diretamente"
        else:
            recommended_extract = True
            if ".cue" in inner_exts and ".bin" in inner_exts:
                extract_hint = "Contém .CUE + .BIN — será extraído em subpasta"
            elif len(inner_files) > 1:
                extract_hint = f"Contém {len(inner_files)} arquivos — extração recomendada"
            elif len(inner_files) == 1:
                inner_ext = Path(inner_files[0]).suffix.upper()
                extract_hint = f"Contém {inner_ext} — extração recomendada"
            else:
                extract_hint = "Extração recomendada"

    return {
        "path": str(p),
        "name": p.name,
        "stem": p.stem,
        "isDir": is_dir,
        "extension": ext.lstrip(".").upper() if ext else "PASTA",
        "sizeBytes": size_bytes,
        "sizeFormatted": format_size(size_bytes),
        "isArchive": is_archive,
        "innerFileCount": len(inner_files),
        "detectedConsoleId": detected_id,
        "detectReason": reason,
        "recommendedExtract": recommended_extract,
        "extractHint": extract_hint,
    }


def unique_dest_path(dest_dir: Path, name: str) -> Path:
    candidate = dest_dir / name
    if not candidate.exists():
        return candidate
    stem = Path(name).stem
    suffix = Path(name).suffix
    i = 2
    while True:
        alt = dest_dir / f"{stem} ({i}){suffix}"
        if not alt.exists():
            return alt
        i += 1


def ensure_console_in_config(
    config: dict,
    console_id: str,
    custom_name: str | None = None,
    extra_exts: list[str] | None = None,
) -> dict:
    # 1. Existing console
    for c in config["consoles"]:
        if c["id"] == console_id:
            if extra_exts:
                cur = {e.lower() for e in c.get("extensions", [])}
                for e in extra_exts:
                    el = e.lower()
                    if el and el.startswith(".") and el not in cur:
                        c.setdefault("extensions", []).append(el)
                        cur.add(el)
            folder = resolve_config_path(c["folder"])
            if folder:
                folder.mkdir(parents=True, exist_ok=True)
            return c

    # 2. Preset console
    lib_root = get_library_root(config)
    preset = next((p for p in presets.CONSOLE_PRESETS if p["id"] == console_id), None)
    if preset:
        folder_name = sanitize_folder_name(preset["folderName"])
        jogos_dir = lib_root / folder_name / "Jogos"
        jogos_dir.mkdir(parents=True, exist_ok=True)
        exts = list(preset["extensions"])
        for e in (extra_exts or []):
            if e and e.startswith(".") and e.lower() not in exts:
                exts.append(e.lower())

        new_entry = {
            "id": preset["id"],
            "name": preset["name"],
            "shortName": preset["shortName"],
            "emulatorName": "",
            "accent": preset["accent"],
            "gradient": list(preset["gradient"]),
            "folder": to_config_rel_path(jogos_dir),
            "exe": "",
            "args": ["{rom}"],
            "fullscreenArgs": ["{rom}"],
            "extensions": exts,
            "preferDiscManifest": bool(preset.get("preferDiscManifest", False)),
            "libretroSystems": list(preset.get("libretroSystems", [])),
        }
        config["consoles"].append(new_entry)
        return new_entry

    # 3. Custom console
    clean_name = (custom_name or "").strip()
    if not clean_name:
        raise ValueError("Informe o nome do novo console.")
    for existing in config["consoles"]:
        if existing["name"].lower() == clean_name.lower():
            if extra_exts:
                cur = {e.lower() for e in existing.get("extensions", [])}
                for e in extra_exts:
                    el = e.lower()
                    if el and el.startswith(".") and el not in cur:
                        existing.setdefault("extensions", []).append(el)
                        cur.add(el)
            folder = resolve_config_path(existing["folder"])
            if folder:
                folder.mkdir(parents=True, exist_ok=True)
            return existing
    folder_name = sanitize_folder_name(clean_name)
    slug = re.sub(r"[^a-z0-9]+", "_", clean_name.lower()).strip("_")[:24] or f"console_{uuid.uuid4().hex[:4]}"
    existing_ids = {c["id"] for c in config["consoles"]}
    cid = slug
    n = 2
    while cid in existing_ids:
        cid = f"{slug}_{n}"
        n += 1

    jogos_dir = lib_root / folder_name / "Jogos"
    jogos_dir.mkdir(parents=True, exist_ok=True)

    exts = []
    for e in (extra_exts or []):
        if e and e.startswith(".") and e.lower() not in exts:
            exts.append(e.lower())
    if not exts:
        exts = [".rom", ".iso", ".bin", ".chd", ".zip"]

    short = clean_name[:12].strip()
    palette = [
        ("#6366F1", "#312E81"),
        ("#0EA5E9", "#0C4A6E"),
        ("#10B981", "#064E3B"),
        ("#F59E0B", "#78350F"),
        ("#EC4899", "#831843"),
        ("#8B5CF6", "#4C1D95"),
    ]
    g1, g2 = palette[len(config["consoles"]) % len(palette)]

    new_entry = {
        "id": cid,
        "name": clean_name[:60],
        "shortName": short,
        "emulatorName": "",
        "accent": g1,
        "gradient": [g1, g2],
        "folder": to_config_rel_path(jogos_dir),
        "exe": "",
        "args": ["{rom}"],
        "fullscreenArgs": ["{rom}"],
        "extensions": exts,
        "preferDiscManifest": True,
        "libretroSystems": [],
    }
    config["consoles"].append(new_entry)
    return new_entry


def install_single_item(item: dict, transfer_mode: str, config: dict) -> dict:
    src = Path(item["path"])
    if not src.exists():
        raise FileNotFoundError(f"Arquivo não encontrado: {src.name}")

    console_id = item.get("consoleId")
    custom_name = item.get("customConsoleName")
    want_extract = bool(item.get("extract", False))
    is_archive = src.is_file() and (src.suffix.lower() in presets.ARCHIVE_EXTENSIONS)

    # Determine extensions we will end up with so console accepts them
    discovered_exts: list[str] = []
    if is_archive and want_extract:
        for entry in list_archive_entries(src):
            e = Path(entry).suffix.lower()
            if e and e not in (".txt", ".nfo", ".png", ".jpg", ".url", ".md"):
                discovered_exts.append(e)
    elif src.is_dir():
        for _dp, _dn, fns in os.walk(src):
            for fn in fns:
                e = Path(fn).suffix.lower()
                if e and e not in (".txt", ".nfo", ".png", ".jpg", ".url", ".md"):
                    discovered_exts.append(e)
    else:
        if src.suffix:
            discovered_exts.append(src.suffix.lower())

    console = ensure_console_in_config(config, console_id, custom_name, discovered_exts)
    jogos_dir = resolve_config_path(console["folder"])
    jogos_dir.mkdir(parents=True, exist_ok=True)

    if is_archive and want_extract:
        with tempfile.TemporaryDirectory(dir=str(jogos_dir), prefix="_extract_") as tmp_name:
            tmp_dir = Path(tmp_name)
            extract_archive(src, tmp_dir)

            # Inspect extracted contents
            top_items = [x for x in tmp_dir.iterdir() if x.name.lower() != "__macosx"]
            all_files = [f for f in tmp_dir.rglob("*") if f.is_file() and "__macosx" not in str(f).lower()]
            if not all_files:
                raise RuntimeError(f"Nenhum arquivo extraído de {src.name}.")

            if len(top_items) == 1 and top_items[0].is_file():
                # Single ROM/ISO file -> place directly in Jogos/
                dest = unique_dest_path(jogos_dir, top_items[0].name)
                shutil.move(str(top_items[0]), str(dest))
                installed_target = dest
            elif len(top_items) == 1 and top_items[0].is_dir():
                # Single folder inside archive -> check if it contains just 1 file (e.g., folder/game.iso)
                inner_files = [f for f in top_items[0].rglob("*") if f.is_file()]
                if len(inner_files) == 1 and inner_files[0].suffix.lower() not in (".bin", ".cue"):
                    dest = unique_dest_path(jogos_dir, inner_files[0].name)
                    shutil.move(str(inner_files[0]), str(dest))
                    installed_target = dest
                else:
                    dest = unique_dest_path(jogos_dir, top_items[0].name)
                    shutil.move(str(top_items[0]), str(dest))
                    installed_target = dest
            else:
                # Multiple files at root (e.g. PS1 .cue + .bin tracks) -> create clean subfolder
                folder_dest = unique_dest_path(jogos_dir, sanitize_folder_name(src.stem))
                folder_dest.mkdir(parents=True, exist_ok=True)
                for ti in top_items:
                    shutil.move(str(ti), str(folder_dest / ti.name))
                installed_target = folder_dest

        # Delete source archive only after verified extraction if mode == move
        if transfer_mode == "move":
            try:
                src.unlink()
            except OSError:
                pass
    else:
        dest = unique_dest_path(jogos_dir, src.name)
        if src.is_dir():
            if transfer_mode == "move":
                shutil.move(str(src), str(dest))
            else:
                shutil.copytree(str(src), str(dest))
        else:
            if transfer_mode == "move":
                shutil.move(str(src), str(dest))
            else:
                shutil.copy2(str(src), str(dest))
        installed_target = dest

    return {
        "source": str(src),
        "destination": str(installed_target),
        "consoleId": console["id"],
        "consoleName": console["name"],
        "needsEmulator": not bool(resolve_config_path(console.get("exe", ""))),
    }


def extract_emulator_archive(console: dict, archive_path: Path, config: dict | None = None) -> dict:
    jogos_dir = resolve_config_path(console["folder"])
    lib_root = get_library_root(config or load_config())
    console_root = jogos_dir.parent if jogos_dir else (lib_root / sanitize_folder_name(console["name"]))
    console_root.mkdir(parents=True, exist_ok=True)

    with tempfile.TemporaryDirectory(dir=str(console_root), prefix="_emu_extract_") as tmp_name:
        tmp_dir = Path(tmp_name)
        extract_archive(archive_path, tmp_dir)

        top_items = [x for x in tmp_dir.iterdir() if x.name.lower() != "__macosx"]
        if len(top_items) == 1 and top_items[0].is_dir():
            target_name = top_items[0].name
            if target_name.lower() == "jogos":
                target_name = sanitize_folder_name(archive_path.stem)
            dest_dir = unique_dest_path(console_root, target_name)
            shutil.move(str(top_items[0]), str(dest_dir))
        else:
            folder_name = sanitize_folder_name(archive_path.stem)
            if folder_name.lower() == "jogos":
                folder_name = f"{folder_name}_emu"
            dest_dir = unique_dest_path(console_root, folder_name)
            dest_dir.mkdir(parents=True, exist_ok=True)
            for ti in top_items:
                shutil.move(str(ti), str(dest_dir / ti.name))

    exes = list(dest_dir.rglob("*.exe"))
    exes.sort(key=lambda e: presets.score_emulator_exe(e, dest_dir), reverse=True)

    candidates = []
    for idx, exe in enumerate(exes):
        candidates.append({
            "path": str(exe),
            "relPath": str(exe.relative_to(dest_dir)).replace("\\", "/"),
            "name": exe.name,
            "recommended": idx == 0,
            "profile": presets.detect_emulator_profile(str(exe)),
        })

    return {
        "extractedDir": str(dest_dir),
        "candidates": candidates,
    }


def recycle_or_delete(target: Path) -> bool:
    """Send file or directory to Windows Recycle Bin (safe/recoverable), with direct delete fallback."""
    target = target.resolve()
    if not target.exists():
        return True
    if os.name == "nt":
        escaped = str(target).replace("'", "''")
        if target.is_dir():
            ps = (
                "Add-Type -AssemblyName Microsoft.VisualBasic; "
                f"[Microsoft.VisualBasic.FileIO.FileSystem]::DeleteDirectory('{escaped}', 'OnlyErrorDialogs', 'SendToRecycleBin')"
            )
        else:
            ps = (
                "Add-Type -AssemblyName Microsoft.VisualBasic; "
                f"[Microsoft.VisualBasic.FileIO.FileSystem]::DeleteFile('{escaped}', 'OnlyErrorDialogs', 'SendToRecycleBin')"
            )
        try:
            proc = subprocess.run(
                ["powershell", "-NoProfile", "-Command", ps],
                capture_output=True,
                creationflags=CREATE_NO_WINDOW,
                timeout=15,
            )
            if proc.returncode == 0 and not target.exists():
                return True
        except Exception:
            pass
    # Fallback direct delete
    if target.is_dir():
        shutil.rmtree(target)
    else:
        target.unlink()
    return True


def should_extract_for_console(src: Path, console_id: str) -> bool:
    ext = src.suffix.lower()
    if ext in (".7z", ".rar"):
        return True
    if ext != ".zip":
        return False
    inner = list_archive_entries(src)
    inner_exts = {Path(fn).suffix.lower() for fn in inner}
    if console_id in presets.ZIP_FRIENDLY_CONSOLES and len(inner) <= 2 and not (
        inner_exts & {".cue", ".bin", ".iso", ".chd", ".rvz", ".nsp", ".xci"}
    ):
        return False
    return True


# ==================== COVER FETCHING ====================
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
        return subprocess.Popen(
            cmd,
            cwd=str(cwd),
            creationflags=DETACHED_FLAGS,
            close_fds=True,
        )
    return subprocess.Popen(cmd, cwd=str(cwd), start_new_session=True)


def record_playtime_seconds(game_id: str, elapsed: int) -> None:
    if elapsed < 2:
        return
    with STATE_LOCK:
        pt = APP.state.setdefault("playtime", {})
        pt[game_id] = int(pt.get(game_id, 0) or 0) + int(elapsed)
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
        bucket_id = game["id"] if detected["scope"] == "game" else console["id"]
        label = game["title"] if detected["scope"] == "game" else console["name"]
        saves_media.create_save_backup(
            bucket_id=bucket_id,
            label=label,
            targets=detected["targets"],
            backups_root=get_backups_root(APP.config),
            keep_last=5,
            trigger="auto",
        )
    except Exception:
        pass


def track_playtime_session(game_id: str, proc: subprocess.Popen) -> None:
    """Zero-CPU playtime tracker: OS kernel wakes this daemon thread via proc.wait()."""
    started = time.monotonic()
    with SESSIONS_LOCK:
        ACTIVE_SESSIONS[game_id] = {"startedAt": started, "pid": proc.pid}

    def _waiter():
        try:
            proc.wait()
        finally:
            elapsed = 0
            with SESSIONS_LOCK:
                sess = ACTIVE_SESSIONS.get(game_id)
                if sess and sess.get("pid") == proc.pid:
                    elapsed = max(0, int(round(time.monotonic() - sess["startedAt"])))
                    ACTIVE_SESSIONS.pop(game_id, None)
            record_playtime_seconds(game_id, elapsed)
            if elapsed >= 5:
                auto_backup_game_saves(game_id)

    threading.Thread(target=_waiter, name=f"playtime-{game_id}", daemon=True).start()


def flush_active_sessions() -> None:
    """Save elapsed playtime for any still-running games before launcher shutdown."""
    to_save = []
    now = time.monotonic()
    with SESSIONS_LOCK:
        for gid, sess in list(ACTIVE_SESSIONS.items()):
            elapsed = max(0, int(round(now - sess["startedAt"])))
            sess["startedAt"] = now
            if elapsed >= 2:
                to_save.append((gid, elapsed))
    for gid, elapsed in to_save:
        record_playtime_seconds(gid, elapsed)


class LauncherState:
    def __init__(self):
        self.config = load_config()
        self.state = load_state(self.config)
        self.library = build_library(self.config, self.state)
        self.last_ping = time.time()

    def refresh(self) -> dict:
        self.config = load_config()
        self.state = load_state(self.config)
        self.library = build_library(self.config, self.state)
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
        LAUNCHER_DIR / "server.py",
        LAUNCHER_DIR / "covers.py",
        LAUNCHER_DIR / "presets.py",
        LAUNCHER_DIR / "saves_media.py",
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

        if path == "/api/health":
            self.send_json({
                "ok": True,
                "app": APP.config.get("appName", "Monolith"),
                "codeMtime": SERVER_CODE_MTIME,
            })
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
        safe_fn = Path(filename).name
        target = (SCREENSHOTS_DIR / game_id / safe_fn).resolve()
        root_resolved = SCREENSHOTS_DIR.resolve()
        if not str(target).startswith(str(root_resolved)) or not target.exists() or not target.is_file():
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

        try:
            body = self.read_json_body()
        except Exception as e:
            self.send_json({"ok": False, "error": f"JSON inválido: {e}"}, status=400)
            return

        routes = {
            "/api/ping": lambda b: self.handle_ping(),
            "/api/shutdown": lambda b: self.handle_shutdown(),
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
            handler(body)
        else:
            self.send_json({"ok": False, "error": "Endpoint não encontrado"}, status=404)

    def handle_ping(self):
        APP.last_ping = time.time()
        with SESSIONS_LOCK:
            running = list(ACTIVE_SESSIONS.keys())
        self.send_json({"ok": True, "runningGameIds": running})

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
        icon = str(body.get("icon") or "◈").strip()[:4] or "◈"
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
            target["icon"] = str(body["icon"]).strip()[:4]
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
        if "theme" in body and body["theme"] in ("graphite", "oled", "steam", "retro"):
            settings["theme"] = body["theme"]
        if "cardSize" in body and body["cardSize"] in ("sm", "md", "lg"):
            settings["cardSize"] = body["cardSize"]
        if "uiSound" in body and body["uiSound"] in ("off", "switch", "ps5"):
            settings["uiSound"] = body["uiSound"]
        if "uiSoundVolume" in body:
            try:
                settings["uiSoundVolume"] = max(0.05, min(1.0, float(body["uiSoundVolume"])))
            except (TypeError, ValueError):
                pass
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

        save_state(APP.state)
        lib = APP.refresh()
        self.send_json({"ok": True, "meta": gm, "library": lib})

    def handle_game_fetch_info(self, body: dict):
        game_id = body.get("gameId")
        force = bool(body.get("force", False))
        game = APP.get_game(game_id) if game_id else None
        if not game:
            self.send_json({"ok": False, "error": "Jogo não encontrado."}, status=404)
            return
        console = APP.get_console_cfg(game["consoleId"])
        if not console:
            self.send_json({"ok": False, "error": "Console não encontrado."}, status=404)
            return

        meta_map = APP.state.setdefault("gameMeta", {})
        gm = meta_map.setdefault(game_id, {})

        if not force and gm.get("metaFetched") and gm.get("synopsis"):
            self.send_json({"ok": True, "cached": True, "meta": gm})
            return

        fetched = covers.fetch_game_metadata(game, console)
        gm["metaFetched"] = True
        if fetched:
            gm["synopsis"] = fetched.get("synopsis", "")
            gm["releaseYear"] = fetched.get("releaseYear")
            gm["genres"] = fetched.get("genres", [])
            gm["wikiUrl"] = fetched.get("wikiUrl", "")
        save_state(APP.state)
        APP.library = build_library(APP.config, APP.state)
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
        items = saves_media.list_game_screenshots(game_id, SCREENSHOTS_DIR)
        banner_file = APP.state.get("banners", {}).get(game_id)
        self.send_json({
            "ok": True,
            "screenshots": items,
            "bannerFile": banner_file,
            "emuScreenshotDirs": [str(d) for d in emu_dirs],
        })

    def handle_screenshots_pick(self, body: dict):
        game_id = body.get("gameId")
        if not game_id or not APP.get_game(game_id):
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

        gdir = SCREENSHOTS_DIR / game_id
        gdir.mkdir(parents=True, exist_ok=True)
        added = 0
        for raw in paths:
            src = Path(raw)
            if not src.exists() or src.suffix.lower() not in saves_media.IMAGE_EXTS:
                continue
            dest = unique_dest_path(gdir, f"shot_{int(time.time())}_{saves_media.safe_name(src.stem)}{src.suffix.lower()}")
            shutil.copy2(src, dest)
            added += 1

        items = saves_media.list_game_screenshots(game_id, SCREENSHOTS_DIR)
        self.send_json({"ok": True, "cancelled": False, "added": added, "screenshots": items})

    def handle_screenshots_upload(self, body: dict):
        game_id = body.get("gameId")
        data_url = body.get("dataUrl")
        if not game_id or not APP.get_game(game_id):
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
            gdir = SCREENSHOTS_DIR / game_id
            gdir.mkdir(parents=True, exist_ok=True)
            dest = unique_dest_path(gdir, f"paste_{int(time.time())}{ext}")
            dest.write_bytes(raw)
        except Exception as e:
            self.send_json({"ok": False, "error": f"Falha ao salvar print: {e}"}, status=400)
            return

        items = saves_media.list_game_screenshots(game_id, SCREENSHOTS_DIR)
        self.send_json({"ok": True, "fileName": dest.name, "screenshots": items})

    def handle_screenshots_import_emu(self, body: dict):
        game_id = body.get("gameId")
        game = APP.get_game(game_id) if game_id else None
        if not game:
            self.send_json({"ok": False, "error": "Jogo não encontrado."}, status=404)
            return
        console = APP.get_console_cfg(game["consoleId"])
        exe_path = resolve_config_path(console.get("exe", "")) if console else None
        emu_dirs = saves_media.detect_emulator_screenshot_dirs(console, exe_path) if console else []
        if not emu_dirs:
            self.send_json({"ok": False, "error": "Nenhuma pasta de screenshots encontrada para este emulador."}, status=404)
            return

        gdir = SCREENSHOTS_DIR / game_id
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

        items = saves_media.list_game_screenshots(game_id, SCREENSHOTS_DIR)
        self.send_json({
            "ok": True,
            "added": added,
            "screenshots": items,
            "message": f"{added} print(s) importado(s) do emulador!" if added > 0 else "Nenhum print novo encontrado na pasta do emulador.",
        })

    def handle_screenshots_delete(self, body: dict):
        game_id = body.get("gameId")
        filename = Path(str(body.get("fileName", ""))).name
        if not game_id or not filename:
            self.send_json({"ok": False, "error": "Parâmetros inválidos."}, status=400)
            return
        target = (SCREENSHOTS_DIR / game_id / filename).resolve()
        if str(target).startswith(str(SCREENSHOTS_DIR.resolve())) and target.exists():
            target.unlink()
        banners = APP.state.setdefault("banners", {})
        if banners.get(game_id) == filename:
            banners.pop(game_id, None)
            save_state(APP.state)
        items = saves_media.list_game_screenshots(game_id, SCREENSHOTS_DIR)
        self.send_json({"ok": True, "screenshots": items, "bannerFile": banners.get(game_id)})

    def handle_screenshots_set_banner(self, body: dict):
        game_id = body.get("gameId")
        filename = body.get("fileName")
        if not game_id or not APP.get_game(game_id):
            self.send_json({"ok": False, "error": "Jogo não encontrado."}, status=404)
            return
        banners = APP.state.setdefault("banners", {})
        if not filename:
            banners.pop(game_id, None)
        else:
            safe_fn = Path(str(filename)).name
            if not (SCREENSHOTS_DIR / game_id / safe_fn).exists():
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
        backups_root = get_backups_root(APP.config)
        bucket_id = game["id"] if detected["scope"] == "game" else console["id"]

        # List backups from both game bucket and console bucket if applicable
        bks = saves_media.list_backups(bucket_id, backups_root)
        if bucket_id != console["id"]:
            bks = bks + saves_media.list_backups(console["id"], backups_root)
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
        backups_root = get_backups_root(APP.config)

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
                    bk = saves_media.create_save_backup(
                        bucket_id=console["id"],
                        label=console["name"],
                        targets=targets,
                        backups_root=backups_root,
                        keep_last=5,
                        trigger="manual",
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

        bucket_id = game["id"] if detected["scope"] == "game" else console["id"]
        label = game["title"] if detected["scope"] == "game" else console["name"]
        try:
            bk = saves_media.create_save_backup(
                bucket_id=bucket_id,
                label=label,
                targets=detected["targets"],
                backups_root=backups_root,
                keep_last=5,
                trigger="manual",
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
        backups_root = get_backups_root(APP.config)
        zp = Path(backup_path_raw).resolve()
        if not str(zp).startswith(str(backups_root.resolve())):
            self.send_json({"ok": False, "error": "Caminho de backup inválido."}, status=400)
            return
        try:
            res = saves_media.restore_save_backup(zp, backups_root)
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
        backups_root = get_backups_root(APP.config)
        zp = Path(str(backup_path_raw or "")).resolve()
        if str(zp).startswith(str(backups_root.resolve())) and zp.exists() and zp.suffix.lower() == ".zip":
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
            folder = get_backups_root(APP.config)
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


def run_server(port: int | None = None):
    cfg = load_config()
    bind_port = port or int(cfg.get("port", 47821))
    server = ThreadingHTTPServer(("127.0.0.1", bind_port), LauncherHandler)
    print(f"Monolith server running at http://127.0.0.1:{bind_port}")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()


if __name__ == "__main__":
    p = int(sys.argv[1]) if len(sys.argv) > 1 else None
    run_server(p)
