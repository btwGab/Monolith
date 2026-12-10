"""Monolith native file picker, archive extraction, and game/emulator installer."""
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import uuid
import zipfile
from pathlib import Path

import presets
import storage
from scanner import clean_game_title, extract_switch_title_id, format_size, path_size
from storage import (
    CREATE_NO_WINDOW,
    PICKER_SCRIPT,
    get_library_root,
    load_config,
    resolve_config_path,
    sanitize_folder_name,
    save_config,
    to_config_rel_path,
    unique_dest_path,
)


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
