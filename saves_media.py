"""Save-game detection, backup/restore (.zip with pre-restore safety), and screenshots helpers."""
import json
import os
import re
import shutil
import time
import zipfile
from datetime import datetime
from pathlib import Path

BACKUP_META_NAME = "_monolith_backup_meta.json"
LEGACY_BACKUP_META_NAME = "_gamehub_backup_meta.json"
IMAGE_EXTS = {".png", ".jpg", ".jpeg", ".webp"}
SAVE_FILE_EXTS = {
    ".sav", ".srm", ".fla", ".eep", ".mpk", ".sra", ".dsv",
    ".mcr", ".mcd", ".ps2", ".gci", ".raw", ".bin", ".dat",
}


def safe_name(text: str, max_len: int = 64) -> str:
    s = re.sub(r'[<>:"/\\|?*]+', "_", str(text or "")).strip(" ._")
    s = re.sub(r"\s+", "_", s)
    return s[:max_len] or "item"


def format_size(num_bytes: int) -> str:
    units = ["B", "KB", "MB", "GB"]
    val = float(num_bytes)
    for u in units:
        if val < 1024.0 or u == units[-1]:
            return f"{int(val)} B" if u == "B" else f"{val:.1f} {u}"
        val /= 1024.0
    return f"{num_bytes} B"


def _existing_dirs(candidates: list[Path]) -> list[Path]:
    found: list[Path] = []
    seen: set[str] = set()
    for p in candidates:
        try:
            if p and p.exists() and p.is_dir():
                key = str(p.resolve()).lower()
                if key not in seen:
                    seen.add(key)
                    found.append(p.resolve())
        except OSError:
            pass
    return found


def _env_path(var: str, *parts: str) -> Path | None:
    base = os.environ.get(var)
    if not base:
        return None
    return Path(base).joinpath(*parts)


# ==================== SAVE DETECTION ====================
def detect_console_save_dirs(console_cfg: dict, exe_path: Path | None, jogos_dir: Path | None) -> list[Path]:
    """Return candidate save directories for a console (custom path first, then auto-detected)."""
    custom = console_cfg.get("savePath")
    if custom:
        cp = Path(custom)
        if cp.exists() and cp.is_dir():
            return [cp.resolve()]

    cid = (console_cfg.get("id") or "").lower()
    emu_name = (console_cfg.get("emulatorName") or "").lower()
    emu_dir = exe_path.parent if exe_path else None
    candidates: list[Path] = []

    if emu_dir:
        # Portable save folders commonly used inside emulator dirs
        for rel in (
            "Saves",
            "Save",
            "saves",
            "sav",
            "config/sav",
            "memcards",
            "User/GC",
            "User/Wii",
            "memstick/PSP/SAVEDATA",
            "user/nand/user/save",
            "nand/user/save",
        ):
            candidates.append(emu_dir / rel)

    # Standard Windows AppData / Documents locations
    if cid in ("switch1", "switch2") or any(k in emu_name for k in ("yuzu", "eden", "eglantine", "ryujinx")):
        for app in ("yuzu", "eden", "eglantine", "suyu"):
            p = _env_path("APPDATA", app, "nand", "user", "save")
            if p:
                candidates.append(p)
        p_ryu = _env_path("APPDATA", "Ryujinx", "bis", "user", "save")
        if p_ryu:
            candidates.append(p_ryu)

    if cid == "wii_gc" or "dolphin" in emu_name:
        for base in (_env_path("APPDATA", "Dolphin Emulator"), _env_path("USERPROFILE", "Documents", "Dolphin Emulator")):
            if base:
                candidates.extend([base / "GC", base / "Wii" / "title"])

    if cid == "ps2" or "pcsx2" in emu_name:
        for base in (_env_path("USERPROFILE", "Documents", "PCSX2"), _env_path("APPDATA", "PCSX2")):
            if base:
                candidates.append(base / "memcards")

    if cid == "ps1" or "duckstation" in emu_name:
        for base in (_env_path("USERPROFILE", "Documents", "DuckStation"), _env_path("APPDATA", "DuckStation")):
            if base:
                candidates.append(base / "memcards")

    if cid == "psp" or "ppsspp" in emu_name:
        for base in (_env_path("USERPROFILE", "Documents", "PPSSPP"), _env_path("APPDATA", "PPSSPP")):
            if base:
                candidates.append(base / "PSP" / "SAVEDATA")

    if cid == "nes" or "fceux" in emu_name:
        p = _env_path("APPDATA", "fceux", "sav")
        if p:
            candidates.append(p)

    dirs = _existing_dirs(candidates)
    if not dirs and jogos_dir and jogos_dir.exists():
        # GBA / mGBA / some retro emulators keep .sav right next to ROMs in Jogos/
        dirs.append(jogos_dir.resolve())
    return dirs


def detect_game_save_targets(game: dict, console_cfg: dict, exe_path: Path | None, jogos_dir: Path | None) -> dict:
    """
    Find the most specific save file(s) or folder(s) for a game.
    Returns { "scope": "game" | "console", "targets": [Path, ...], "primaryDir": Path | None }
    """
    rom_path = Path(game["path"]).resolve()
    raw_stem = game.get("rawStem", rom_path.stem)
    cid = (console_cfg.get("id") or "").lower()
    save_dirs = detect_console_save_dirs(console_cfg, exe_path, jogos_dir)

    # 1. Check exact sibling saves next to ROM (mGBA .sav, Snes9x .srm, melonDS .dsv, etc.)
    sibling_hits: list[Path] = []
    if rom_path.parent.exists():
        for ext in (".sav", ".srm", ".dsv", ".fla", ".eep", ".mpk", ".sra"):
            sib = rom_path.with_suffix(ext)
            if sib.exists() and sib.is_file():
                sibling_hits.append(sib)
    if sibling_hits:
        return {"scope": "game", "targets": sibling_hits, "primaryDir": rom_path.parent}

    # 2. Switch Title ID specific folder inside nand/user/save/<zeros>/<user>/<TITLE_ID>
    tid = (game.get("switchTitleId") or "").upper()
    if tid and cid in ("switch1", "switch2"):
        tid_hits: list[Path] = []
        for sdir in save_dirs:
            try:
                for p in sdir.rglob("*"):
                    if p.is_dir() and p.name.upper() == tid:
                        tid_hits.append(p.resolve())
            except OSError:
                pass
        if tid_hits:
            return {"scope": "game", "targets": tid_hits, "primaryDir": tid_hits[0]}

    # 3. Game-stem matching files inside console save dirs (SNES Snes9x Saves/*.srm, RMG Save/*, FCEUX sav/*)
    stem_hits: list[Path] = []
    stem_lower = raw_stem.lower()
    clean_lower = game.get("title", "").lower()
    for sdir in save_dirs:
        if jogos_dir and sdir.resolve() == jogos_dir.resolve():
            continue
        try:
            for item in sdir.iterdir():
                if not item.is_file():
                    continue
                if item.suffix.lower() not in SAVE_FILE_EXTS and not re.match(r"^\.(00\d|ss\d|st\d)$", item.suffix.lower()):
                    continue
                il = item.stem.lower()
                if il == stem_lower or (len(clean_lower) >= 5 and clean_lower in il):
                    stem_hits.append(item.resolve())
        except OSError:
            pass
    if stem_hits:
        return {"scope": "game", "targets": stem_hits, "primaryDir": stem_hits[0].parent}

    # 4. Console-level save directory fallback (PS1/PS2 memory cards, Dolphin GC/Wii, RMG Save, etc.)
    non_jogos_dirs = [d for d in save_dirs if not (jogos_dir and d.resolve() == jogos_dir.resolve())]
    if non_jogos_dirs:
        # Only include dirs that actually have files
        populated = [d for d in non_jogos_dirs if any(d.rglob("*"))]
        chosen = populated or non_jogos_dirs[:1]
        return {"scope": "console", "targets": chosen, "primaryDir": chosen[0]}

    return {"scope": "none", "targets": [], "primaryDir": save_dirs[0] if save_dirs else None}


# ==================== BACKUP & RESTORE ====================
def _compute_rel_path(file_path: Path, target: Path, base_dir: Path | None) -> str:
    if base_dir:
        try:
            return file_path.resolve().relative_to(base_dir.resolve()).as_posix()
        except ValueError:
            pass
    if target.is_dir():
        try:
            return file_path.resolve().relative_to(target.resolve()).as_posix()
        except ValueError:
            pass
    return file_path.name


def read_backup_meta(zip_path: Path) -> dict:
    try:
        with zipfile.ZipFile(zip_path, "r") as zf:
            names = zf.namelist()
            meta_key = BACKUP_META_NAME if BACKUP_META_NAME in names else (LEGACY_BACKUP_META_NAME if LEGACY_BACKUP_META_NAME in names else None)
            if meta_key:
                return json.loads(zf.read(meta_key).decode("utf-8"))
    except Exception:
        pass
    return {}


def create_save_backup(
    *,
    bucket_id: str,
    label: str,
    targets: list[Path],
    backups_root: Path,
    keep_last: int = 3,
    trigger: str = "manual",
    base_dir: Path | None = None,
    console_id: str = "",
    game_title: str = "",
    scope: str = "game",
) -> dict:
    """Zip all target save files/dirs into backups_root/<bucket_id>/<label>_<timestamp>.zip."""
    if not targets:
        raise FileNotFoundError("Nenhum arquivo de save encontrado para fazer backup.")

    bucket_dir = backups_root / safe_name(bucket_id)
    bucket_dir.mkdir(parents=True, exist_ok=True)

    stamp = datetime.now().strftime("%Y%m%d_%H%M%S")
    prefix = "pre_restore_" if trigger == "pre_restore" else ""
    zip_name = f"{prefix}{safe_name(label)}_{stamp}.zip"
    zip_path = bucket_dir / zip_name

    restore_map: list[dict] = []
    file_count = 0

    with zipfile.ZipFile(zip_path, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=6) as zf:
        for idx, target in enumerate(targets):
            target = target.resolve()
            if not target.exists():
                continue
            if target.is_file():
                arc = f"t{idx}/{target.name}"
                zf.write(target, arc)
                restore_map.append({
                    "arc": arc,
                    "originalPath": str(target),
                    "relPath": _compute_rel_path(target, target, base_dir),
                })
                file_count += 1
            elif target.is_dir():
                for f in target.rglob("*"):
                    if not f.is_file():
                        continue
                    rel = f.relative_to(target)
                    arc = f"t{idx}/{rel.as_posix()}"
                    zf.write(f, arc)
                    restore_map.append({
                        "arc": arc,
                        "originalPath": str(f.resolve()),
                        "relPath": _compute_rel_path(f, target, base_dir),
                    })
                    file_count += 1

        meta = {
            "version": 2,
            "bucketId": bucket_id,
            "consoleId": console_id,
            "gameTitle": game_title,
            "scope": scope,
            "label": label,
            "trigger": trigger,
            "createdAt": int(time.time()),
            "fileCount": file_count,
            "restoreMap": restore_map,
        }
        zf.writestr(BACKUP_META_NAME, json.dumps(meta, indent=2, ensure_ascii=False))

    if file_count == 0:
        zip_path.unlink(missing_ok=True)
        raise FileNotFoundError("A pasta de saves está vazia — nenhum arquivo para fazer backup.")

    # Auto-prune old backups (keep at most keep_last regular backups, and at most 1 pre_restore snapshot)
    if keep_last > 0 and trigger != "pre_restore":
        regular = sorted(
            [p for p in bucket_dir.glob("*.zip") if not p.name.startswith("pre_restore_")],
            key=lambda p: p.stat().st_mtime,
            reverse=True,
        )
        for old in regular[keep_last:]:
            try:
                old.unlink()
            except OSError:
                pass
    elif trigger == "pre_restore":
        pre = sorted(
            [p for p in bucket_dir.glob("pre_restore_*.zip")],
            key=lambda p: p.stat().st_mtime,
            reverse=True,
        )
        for old in pre[1:]:
            try:
                old.unlink()
            except OSError:
                pass

    st = zip_path.stat()
    return {
        "fileName": zip_path.name,
        "path": str(zip_path),
        "bucketId": bucket_id,
        "label": label,
        "trigger": trigger,
        "createdAt": int(meta["createdAt"]),
        "sizeBytes": st.st_size,
        "sizeFormatted": format_size(st.st_size),
        "fileCount": file_count,
    }


def list_backups(bucket_id: str, backups_root: Path) -> list[dict]:
    bucket_dir = backups_root / safe_name(bucket_id)
    if not bucket_dir.exists():
        return []
    out: list[dict] = []
    for zp in sorted(bucket_dir.glob("*.zip"), key=lambda p: p.stat().st_mtime, reverse=True):
        st = zp.stat()
        meta = read_backup_meta(zp)
        out.append({
            "fileName": zp.name,
            "path": str(zp),
            "bucketId": bucket_id,
            "label": meta.get("label", zp.stem),
            "trigger": meta.get("trigger", "pre_restore" if zp.name.startswith("pre_restore_") else "manual"),
            "createdAt": int(meta.get("createdAt") or st.st_mtime),
            "sizeBytes": st.st_size,
            "sizeFormatted": format_size(st.st_size),
            "fileCount": int(meta.get("fileCount") or 0),
        })
    return out


def _resolve_restore_dest(entry: dict, target_base_dir: Path | None) -> Path:
    orig = Path(entry["originalPath"]) if entry.get("originalPath") else None
    rel = (entry.get("relPath") or "").strip().lstrip("/\\")

    # Prefer cross-PC relative path when target_base_dir is provided and either:
    # - originalPath doesn't exist / is on another machine's directory tree
    if target_base_dir and rel:
        base_resolved = target_base_dir.resolve()
        # Check if orig already lives inside target_base_dir (same PC)
        orig_in_base = False
        if orig:
            try:
                orig.resolve().relative_to(base_resolved)
                orig_in_base = True
            except Exception:
                orig_in_base = False

        if orig_in_base and orig is not None:
            return orig

        # Safely resolve relative path inside target_base_dir (prevent path traversal)
        candidate = (base_resolved / Path(*[p for p in rel.replace("\\", "/").split("/") if p and p not in (".", "..")])).resolve()
        try:
            candidate.relative_to(base_resolved)
            return candidate
        except ValueError:
            pass

    if orig is not None:
        return orig
    raise ValueError("Entrada de backup sem destino válido.")


def restore_save_backup(zip_path: Path, backups_root: Path, target_base_dir: Path | None = None) -> dict:
    if not zip_path.exists():
        raise FileNotFoundError("Arquivo de backup não encontrado.")

    with zipfile.ZipFile(zip_path, "r") as zf:
        names = zf.namelist()
        meta_key = BACKUP_META_NAME if BACKUP_META_NAME in names else (LEGACY_BACKUP_META_NAME if LEGACY_BACKUP_META_NAME in names else None)
        if not meta_key:
            raise ValueError("Este arquivo .zip não contém metadados de restauração do Monolith.")
        meta = json.loads(zf.read(meta_key).decode("utf-8"))
        restore_map = meta.get("restoreMap", [])
        if not restore_map:
            raise ValueError("Backup sem arquivos mapeados para restaurar.")

        # Resolve final destination paths (cross-PC aware!)
        resolved_pairs: list[tuple[str, Path]] = []
        for entry in restore_map:
            dest = _resolve_restore_dest(entry, target_base_dir)
            resolved_pairs.append((entry["arc"], dest))

        # 1. Create a pre-restore safety copy of any existing live files
        live_existing = [dest for _, dest in resolved_pairs if dest.exists()]
        safety_backup = None
        if live_existing:
            try:
                safety_backup = create_save_backup(
                    bucket_id=meta.get("bucketId", zip_path.parent.name),
                    label=meta.get("label", "save"),
                    targets=live_existing,
                    backups_root=backups_root,
                    keep_last=3,
                    trigger="pre_restore",
                    base_dir=target_base_dir,
                    console_id=meta.get("consoleId", ""),
                    game_title=meta.get("gameTitle", ""),
                    scope=meta.get("scope", "game"),
                )
            except Exception:
                pass

        # 2. Restore each file to its resolved location
        restored = 0
        for arc, dest in resolved_pairs:
            dest.parent.mkdir(parents=True, exist_ok=True)
            with zf.open(arc, "r") as src_f, open(dest, "wb") as dst_f:
                shutil.copyfileobj(src_f, dst_f)
            restored += 1

    return {
        "restoredCount": restored,
        "safetyBackup": safety_backup,
    }


# ==================== SCREENSHOTS HELPERS ====================
def detect_emulator_screenshot_dirs(console_cfg: dict, exe_path: Path | None) -> list[Path]:
    cid = (console_cfg.get("id") or "").lower()
    emu_name = (console_cfg.get("emulatorName") or "").lower()
    emu_dir = exe_path.parent if exe_path else None
    candidates: list[Path] = []

    if emu_dir:
        for rel in (
            "user/screenshots",
            "Screenshots",
            "screenshots",
            "ScreenShots",
            "snaps",
            "config/snaps",
            "User/ScreenShots",
            "memstick/PSP/SCREENSHOT",
        ):
            candidates.append(emu_dir / rel)

    if cid in ("switch1", "switch2") or any(k in emu_name for k in ("yuzu", "eden", "eglantine")):
        for app in ("yuzu", "eden", "eglantine"):
            p = _env_path("APPDATA", app, "screenshots")
            if p:
                candidates.append(p)
    if cid == "wii_gc" or "dolphin" in emu_name:
        for base in (_env_path("APPDATA", "Dolphin Emulator"), _env_path("USERPROFILE", "Documents", "Dolphin Emulator")):
            if base:
                candidates.append(base / "ScreenShots")
    if cid == "ps2" or "pcsx2" in emu_name:
        for base in (_env_path("USERPROFILE", "Documents", "PCSX2"), _env_path("APPDATA", "PCSX2")):
            if base:
                candidates.append(base / "snaps")
    if cid == "ps1" or "duckstation" in emu_name:
        for base in (_env_path("USERPROFILE", "Documents", "DuckStation"), _env_path("APPDATA", "DuckStation")):
            if base:
                candidates.append(base / "screenshots")

    return _existing_dirs(candidates)


def list_game_screenshots_in_dir(game_id: str, gdir: Path) -> list[dict]:
    if not gdir or not gdir.exists():
        return []
    out: list[dict] = []
    for p in sorted(gdir.iterdir(), key=lambda x: x.stat().st_mtime, reverse=True):
        if p.is_file() and p.suffix.lower() in IMAGE_EXTS:
            st = p.stat()
            out.append({
                "fileName": p.name,
                "url": f"/api/screenshots/{game_id}/{p.name}",
                "createdAt": int(st.st_mtime),
                "sizeFormatted": format_size(st.st_size),
            })
    return out


def list_game_screenshots(game_id: str, screenshots_root: Path) -> list[dict]:
    return list_game_screenshots_in_dir(game_id, screenshots_root / game_id)
