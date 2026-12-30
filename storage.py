"""Monolith persistence, portable path resolution, and legacy migration helpers."""
import json
import os
import re
import shutil
import subprocess
import sys
import threading
from pathlib import Path

APP_VERSION = "1.2.0"

# The release build (tools/build_release.py) runs as Monolith.exe: the interface files come
# bundled in a folder of their own, while data/ always stays next to the program.
FROZEN = bool(getattr(sys, "frozen", False))
LAUNCHER_DIR = Path(sys.executable if FROZEN else __file__).resolve().parent
RESOURCE_DIR = Path(getattr(sys, "_MEIPASS", LAUNCHER_DIR)) if FROZEN else LAUNCHER_DIR
ROOT_DIR = LAUNCHER_DIR.parent
WEB_DIR = RESOURCE_DIR / "web"
DATA_DIR = LAUNCHER_DIR / "data"
COVERS_DIR = DATA_DIR / "covers"
LEGACY_SCREENSHOTS_DIR = DATA_DIR / "screenshots"
LEGACY_BACKUPS_DIR = DATA_DIR / "backups"
CONFIG_PATH = DATA_DIR / "config.json"
LEGACY_CONFIG_PATH = LAUNCHER_DIR / "config.json"
STATE_PATH = DATA_DIR / "state.json"
PICKER_COMMAND = [sys.executable, "--picker"] if FROZEN else [sys.executable, str(LAUNCHER_DIR / "file_picker.py")]

if not FROZEN:
    sys.path.insert(0, str(LAUNCHER_DIR))
import covers  # noqa: E402
import saves_media  # noqa: E402
import themes  # noqa: E402

DATA_DIR.mkdir(parents=True, exist_ok=True)
COVERS_DIR.mkdir(parents=True, exist_ok=True)

STATE_LOCK = threading.Lock()
CONFIG_LOCK = threading.Lock()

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
        {"id": "favoritos", "name": "Favoritos", "icon": "star", "color": "#f59e0b", "games": []},
        {"id": "jogando", "name": "Jogando Agora", "icon": "play", "color": "#3b82f6", "games": []},
        {"id": "finalizados", "name": "Finalizados", "icon": "check", "color": "#22c55e", "games": []},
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


def sanitize_folder_name(name: str) -> str:
    cleaned = re.sub(r'[<>:"/\\|?*]+', " ", name).strip(" .")
    cleaned = re.sub(r"\s+", " ", cleaned)
    return cleaned or "Console"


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
    return get_library_root(config)


def get_console_root_dir(console_cfg: dict | None, config: dict) -> Path:
    if console_cfg:
        jogos_dir = resolve_config_path(console_cfg.get("folder", ""))
        if jogos_dir:
            if jogos_dir.name.lower() in ("jogos", "roms", "games"):
                return jogos_dir.parent.resolve()
            return jogos_dir.resolve()
        name = sanitize_folder_name(console_cfg.get("name") or console_cfg.get("id") or "Console")
        return (get_library_root(config) / name).resolve()
    return get_library_root(config)


def game_media_folder_name(game: dict) -> str:
    return saves_media.safe_name(game.get("autoTitle") or game.get("title") or game.get("id") or "game", 64)


def console_backup_bucket_name(console_cfg: dict) -> str:
    return saves_media.safe_name(console_cfg.get("name") or console_cfg.get("id") or "Console", 64)


def get_console_screenshots_dir(console_cfg: dict | None, config: dict) -> Path:
    return (get_console_root_dir(console_cfg, config) / "Screenshots").resolve()


def get_game_screenshots_dir(game: dict, config: dict, consoles_by_id: dict | None = None) -> Path:
    cid = game.get("consoleId")
    if consoles_by_id is not None:
        console_cfg = consoles_by_id.get(cid)
    else:
        console_cfg = next((c for c in config.get("consoles", []) if c.get("id") == cid), None)
    return (get_console_screenshots_dir(console_cfg, config) / game_media_folder_name(game)).resolve()


def get_console_backups_dir(console_cfg: dict | None, config: dict) -> Path:
    raw = config.get("backupsRoot")
    if raw:
        p = resolve_config_path(raw)
        if p:
            if console_cfg:
                return (p / saves_media.safe_name(console_cfg.get("id") or "console", 40)).resolve()
            return p.resolve()
    return (get_console_root_dir(console_cfg, config) / "Backups").resolve()


def resolve_allowed_backup_root(zp: Path, config: dict) -> Path | None:
    """Return the valid backups root containing zp, or None if outside allowed backup folders."""
    zp_res = zp.resolve()
    candidates: list[Path] = []
    for c in config.get("consoles", []):
        candidates.append(get_console_backups_dir(c, config))
    raw = config.get("backupsRoot")
    if raw:
        p = resolve_config_path(raw)
        if p:
            candidates.append(p.resolve())
    for root in candidates:
        try:
            zp_res.relative_to(root.resolve())
            return root.resolve()
        except ValueError:
            continue
    return None


def _move_dir_contents(src_dir: Path, dst_dir: Path, suffix_filter: set[str] | None = None) -> None:
    dst_dir.mkdir(parents=True, exist_ok=True)
    for item in list(src_dir.iterdir()):
        if not item.is_file():
            continue
        if suffix_filter and item.suffix.lower() not in suffix_filter:
            continue
        dest = dst_dir / item.name
        if dest.exists():
            dest = unique_dest_path(dst_dir, item.name)
        shutil.move(str(item), str(dest))
    try:
        if not any(src_dir.iterdir()):
            src_dir.rmdir()
    except OSError:
        pass


def _infer_console_for_legacy_backup_dir(bdir: Path, consoles_by_id: dict[str, dict], config: dict) -> tuple[dict | None, str | None]:
    """Infer (console_cfg, bucket_name) from zip metadata/original paths when game_id is no longer in library."""
    for zp in sorted(bdir.glob("*.zip"), reverse=True):
        meta = saves_media.read_backup_meta(zp)
        cid = meta.get("consoleId")
        if cid and cid in consoles_by_id:
            c = consoles_by_id[cid]
            bucket = (
                saves_media.safe_name(meta.get("gameTitle") or meta.get("label") or bdir.name, 64)
                if meta.get("scope") == "game"
                else console_backup_bucket_name(c)
            )
            return c, bucket
        for entry in meta.get("restoreMap", []):
            orig = str(entry.get("originalPath") or "").lower().replace("\\", "/")
            if not orig:
                continue
            for c in consoles_by_id.values():
                croot = str(get_console_root_dir(c, config)).lower().replace("\\", "/")
                if croot and croot in orig:
                    bucket = saves_media.safe_name(meta.get("label") or bdir.name, 64)
                    return c, bucket
    return None, None


def migrate_legacy_media_and_backups(config: dict, games_by_id: dict[str, dict], consoles_by_id: dict[str, dict]) -> None:
    """Move legacy Launcher/data/screenshots and Launcher/data/backups into each console folder inside libraryRoot."""
    if LEGACY_SCREENSHOTS_DIR.exists() and LEGACY_SCREENSHOTS_DIR.is_dir():
        for gdir in list(LEGACY_SCREENSHOTS_DIR.iterdir()):
            if not gdir.is_dir():
                continue
            game = games_by_id.get(gdir.name)
            if game:
                dest_dir = get_game_screenshots_dir(game, config, consoles_by_id)
                _move_dir_contents(gdir, dest_dir, saves_media.IMAGE_EXTS)
            else:
                try:
                    if not any(gdir.iterdir()):
                        gdir.rmdir()
                except OSError:
                    pass
        try:
            if not any(LEGACY_SCREENSHOTS_DIR.iterdir()):
                LEGACY_SCREENSHOTS_DIR.rmdir()
        except OSError:
            pass

    if LEGACY_BACKUPS_DIR.exists() and LEGACY_BACKUPS_DIR.is_dir():
        for bdir in list(LEGACY_BACKUPS_DIR.iterdir()):
            if not bdir.is_dir():
                continue
            target_console = None
            target_bucket = None
            if bdir.name in games_by_id:
                game = games_by_id[bdir.name]
                target_console = consoles_by_id.get(game.get("consoleId"))
                target_bucket = game_media_folder_name(game)
            elif bdir.name in consoles_by_id:
                target_console = consoles_by_id[bdir.name]
                target_bucket = console_backup_bucket_name(target_console)
            else:
                target_console, target_bucket = _infer_console_for_legacy_backup_dir(bdir, consoles_by_id, config)

            if target_console and target_bucket:
                dest_dir = get_console_backups_dir(target_console, config) / target_bucket
                _move_dir_contents(bdir, dest_dir, {".zip"})
            else:
                try:
                    if not any(bdir.iterdir()):
                        bdir.rmdir()
                except OSError:
                    pass
        try:
            if not any(LEGACY_BACKUPS_DIR.iterdir()):
                LEGACY_BACKUPS_DIR.rmdir()
        except OSError:
            pass


def default_home_layout(lists: list[dict]) -> dict:
    return {
        "order": ["recent"] + [f"list:{l['id']}" for l in lists] + ["all"],
        "collapsed": [],
        "colors": {
            "recent": "#e5e7eb",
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
        "recent": str(raw_colors.get("recent") or "#e5e7eb")[:20],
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
        "sessions": [],
        "banners": {},
        "gameMeta": {},
        "lists": lists,
        "homeLayout": default_home_layout(lists),
        "sidebarLayout": default_sidebar_layout(),
        "settings": {
            "fullscreen": bool(config.get("defaultFullscreen", True)),
            "autoFetchCovers": True,
            "autoBackupSaves": True,
            "theme": themes.DEFAULT_THEME,
            "colors": themes.default_colors(),
            "cardSize": "md",
            "uiSound": "switch",
            "uiSoundVolume": 0.45,
            "cover3dEffect": True,
            "bootIntro": True,
            "crtLines": False,
            "pixelCoversColor": False,
            "updateCheck": True,
            "updateSkipped": "",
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
        themes.normalize_appearance(base["settings"])
        # The 16-bit theme had its own switch for the start screen; now one switch serves every theme
        if base["settings"].pop("titleScreen", True) is False and base["settings"]["theme"] == "16bit":
            base["settings"]["bootIntro"] = False
        base["recent"] = data.get("recent", [])
        base["playtime"] = data.get("playtime", {}) if isinstance(data.get("playtime"), dict) else {}
        base["sessions"] = data.get("sessions", []) if isinstance(data.get("sessions"), list) else []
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
                    "icon": str(item.get("icon") or "gem")[:24],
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
