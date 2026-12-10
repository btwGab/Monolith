"""BIOS / keys / firmware check for emulators that cannot boot games without them.

Each check looks where that emulator itself looks (portable folder or the
user-profile folder, honoring the emulator's own settings file), so the answer
matches what the emulator will do. When the file exists somewhere else nearby
(next to the emulator, in the console folder, or in another Switch emulator),
the check also offers a copy into the right place.

Emulators without a check (Dolphin, PPSSPP, mGBA, Snes9x...) return None.
"""
import configparser
import os
import shutil
from pathlib import Path

PS1_BIOS_SIZES = {512 * 1024, 1024 * 1024, 4 * 1024 * 1024}
PS2_BIOS_MIN = 4 * 1024 * 1024
PS2_BIOS_MAX = 8 * 1024 * 1024
YUZU_FAMILY = {
    "yuzu": "yuzu",
    "eden": "eden",
    "eglantine": "eglantine",
    "suyu": "suyu",
    "sudachi": "sudachi",
    "citron": "citron",
    "torzu": "yuzu",
}
MAX_SCAN_ENTRIES = 4000


# ---------------------------------------------------------------- helpers
def _documents_dir() -> Path:
    if os.name == "nt":
        try:
            import ctypes
            from ctypes import wintypes

            buf = ctypes.create_unicode_buffer(wintypes.MAX_PATH)
            # CSIDL_PERSONAL = 5 (honors a Documents folder moved to another drive)
            if ctypes.windll.shell32.SHGetFolderPathW(None, 5, None, 0, buf) == 0 and buf.value:
                return Path(buf.value)
        except Exception:
            pass
    return Path.home() / "Documents"


def _env_dir(name: str) -> Path | None:
    v = os.environ.get(name)
    return Path(v) if v else None


def _read_ini(path: Path) -> configparser.RawConfigParser | None:
    if not path.is_file():
        return None
    cp = configparser.RawConfigParser(strict=False)
    cp.optionxform = str  # keep key case
    try:
        cp.read(path, encoding="utf-8-sig")
    except (configparser.Error, OSError, UnicodeDecodeError):
        return None
    return cp


def _ini_get(cp, section: str, key: str) -> str:
    if not cp or not cp.has_section(section):
        return ""
    return str(cp.get(section, key, fallback="") or "").strip()


def _resolve(base: Path, value: str, default: str) -> Path:
    p = Path(value or default)
    return p if p.is_absolute() else base / p


def _files(folder: Path) -> list[Path]:
    try:
        return sorted(p for p in folder.iterdir() if p.is_file())
    except OSError:
        return []


def _size(p: Path) -> int:
    try:
        return p.stat().st_size
    except OSError:
        return -1


def _walk_files(roots: list[Path], max_depth: int = 3):
    """Files under roots, shallow and bounded (console folders can be huge)."""
    seen = 0
    for root in roots:
        if not root or not root.is_dir():
            continue
        stack = [(root, 0)]
        while stack:
            folder, depth = stack.pop()
            try:
                with os.scandir(folder) as it:
                    entries = list(it)
            except OSError:
                continue
            for e in entries:
                seen += 1
                if seen > MAX_SCAN_ENTRIES:
                    return
                try:
                    if e.is_dir(follow_symlinks=False):
                        if depth < max_depth:
                            stack.append((Path(e.path), depth + 1))
                    elif e.is_file(follow_symlinks=False):
                        yield Path(e.path)
                except OSError:
                    continue


def _same_dir(a: Path, b: Path) -> bool:
    try:
        return a.resolve() == b.resolve()
    except OSError:
        return str(a).lower() == str(b).lower()


def _result(kind, status, summary, detail, folder, fix=None, emulator=""):
    return {
        "kind": kind,
        "status": status,  # ok | partial | missing
        "summary": summary,
        "detail": detail,
        "dir": str(folder) if folder else "",
        "fix": fix,
        "emulator": emulator,
    }


# ---------------------------------------------------------------- PS1 (DuckStation)
def _looks_like_ps1_bios(p: Path) -> bool:
    return _size(p) in PS1_BIOS_SIZES and p.suffix.lower() in ("", ".bin", ".rom", ".bios")


def _ps1_rank(p: Path) -> int:
    n = p.name.lower()
    # US first (SCPH-1001/5501/7001...), then any scph, then the rest
    if any(k in n for k in ("1001", "5501", "7001", "7003", "9001")):
        return 0
    return 1 if "scph" in n or "ps1" in n or "psx" in n else 2


def check_duckstation(exe: Path, console_root: Path | None) -> dict:
    exe_dir = exe.parent
    if (exe_dir / "portable.txt").exists() or (exe_dir / "settings.ini").exists():
        user_dir = exe_dir
    else:
        local = _env_dir("LOCALAPPDATA")
        candidates = [d for d in (local / "DuckStation" if local else None, _documents_dir() / "DuckStation") if d]
        user_dir = next((d for d in candidates if d.is_dir()), candidates[0])
    cp = _read_ini(user_dir / "settings.ini")
    bios_dir = _resolve(user_dir, _ini_get(cp, "BIOS", "SearchDirectory"), "bios")

    found = [p for p in _files(bios_dir) if _size(p) in PS1_BIOS_SIZES]
    if found:
        names = ", ".join(p.name for p in found[:3])
        return _result("BIOS", "ok", names, f"Pasta da BIOS do DuckStation: {bios_dir}", bios_dir, emulator="DuckStation")

    fix = None
    roots = [exe_dir, console_root] if console_root else [exe_dir]
    cands = sorted(
        (p for p in _walk_files(roots) if _looks_like_ps1_bios(p) and not _same_dir(p.parent, bios_dir)),
        key=_ps1_rank,
    )
    if cands:
        src = cands[0]
        fix = {"action": "copy", "label": f"Copiar {src.name} para a pasta certa", "sources": [str(src)], "target": str(bios_dir)}
    detail = f"O DuckStation procura a BIOS em {bios_dir}"
    if fix:
        detail += f", mas ela está em {src.parent}."
    else:
        detail += ". Coloque lá um arquivo de BIOS do PS1 (ex.: SCPH1001.BIN)."
    return _result("BIOS", "missing", "BIOS não encontrada", detail, bios_dir, fix, emulator="DuckStation")


# ---------------------------------------------------------------- PS2 (PCSX2)
def _looks_like_ps2_bios(p: Path) -> bool:
    s = _size(p)
    return PS2_BIOS_MIN <= s <= PS2_BIOS_MAX and p.suffix.lower() in (".bin", ".rom0", ".rom", "")


def check_pcsx2(exe: Path, console_root: Path | None) -> dict:
    exe_dir = exe.parent
    portable = (exe_dir / "portable.ini").exists() or (exe_dir / "portable.txt").exists()
    data_dir = exe_dir if portable else _documents_dir() / "PCSX2"
    cp = _read_ini(data_dir / "inis" / "PCSX2.ini")
    bios_dir = _resolve(data_dir, _ini_get(cp, "Folders", "Bios"), "bios")
    selected = _ini_get(cp, "Filenames", "BIOS")

    if selected and (bios_dir / selected).is_file():
        return _result("BIOS", "ok", selected, f"Pasta da BIOS do PCSX2: {bios_dir}", bios_dir, emulator="PCSX2")

    in_dir = [p for p in _files(bios_dir) if _looks_like_ps2_bios(p)]
    if in_dir:
        return _result(
            "BIOS", "partial", "BIOS não selecionada",
            f"Há BIOS em {bios_dir}, mas nenhuma está selecionada. Abra o PCSX2 e escolha uma em Configurações > BIOS.",
            bios_dir, emulator="PCSX2",
        )

    fix = None
    roots = [exe_dir, console_root] if console_root else [exe_dir]
    cands = [p for p in _walk_files(roots) if _looks_like_ps2_bios(p) and not _same_dir(p.parent, bios_dir)]
    if cands:
        src = sorted(cands, key=lambda p: (0 if "scph" in p.name.lower() else 1, p.name))[0]
        fix = {"action": "copy", "label": f"Copiar {src.name} para a pasta certa", "sources": [str(src)], "target": str(bios_dir)}
    detail = f"O PCSX2 procura a BIOS em {bios_dir}"
    detail += f", e há uma em {src.parent}. Depois de copiar, selecione-a em Configurações > BIOS." if fix else ". Coloque lá a BIOS do PS2 e selecione-a em Configurações > BIOS."
    return _result("BIOS", "missing", "BIOS não encontrada", detail, bios_dir, fix, emulator="PCSX2")


# ---------------------------------------------------------------- Switch (yuzu family / Ryujinx)
def _yuzu_dirs(exe: Path) -> tuple[Path, Path] | None:
    """(user dir, nand dir) of a yuzu-family emulator."""
    stem = exe.stem.lower().split("-")[0]
    folder_name = YUZU_FAMILY.get(stem)
    if not folder_name:
        return None
    portable = exe.parent / "user"
    if portable.is_dir():
        user_dir = portable
    else:
        appdata = _env_dir("APPDATA")
        if not appdata:
            return None
        user_dir = appdata / folder_name
    nand = user_dir / "nand"
    cp = _read_ini(user_dir / "config" / "qt-config.ini")
    custom = _ini_get(cp, "Data%20Storage", "nand_directory")
    if custom and _ini_get(cp, "Data%20Storage", "nand_directory\\default").lower() == "false":
        nand = Path(custom)
    return user_dir, nand


def _has_firmware(registered: Path) -> bool:
    try:
        with os.scandir(registered) as it:
            return any(e.name.lower().endswith(".nca") for e in it)
    except OSError:
        return False


def _switch_sources(exclude_user_dir: Path, all_exes: list[Path]) -> list[tuple[Path, Path]]:
    """Other yuzu-family installs on this PC that already have prod.keys."""
    seen, out = set(), []
    dirs: list[tuple[Path, Path]] = []
    for other in all_exes:
        d = _yuzu_dirs(other)
        if d:
            dirs.append(d)
    appdata = _env_dir("APPDATA")
    if appdata:
        for name in sorted(set(YUZU_FAMILY.values())):
            u = appdata / name
            dirs.append((u, u / "nand"))
    for user_dir, nand in dirs:
        key = str(user_dir).lower()
        if key in seen or _same_dir(user_dir, exclude_user_dir):
            continue
        seen.add(key)
        if (user_dir / "keys" / "prod.keys").is_file():
            out.append((user_dir, nand))
    return out


def check_yuzu_family(exe: Path, emu_name: str, all_exes: list[Path]) -> dict | None:
    dirs = _yuzu_dirs(exe)
    if not dirs:
        return None
    user_dir, nand = dirs
    keys_dir = user_dir / "keys"
    registered = nand / "system" / "Contents" / "registered"
    has_keys = (keys_dir / "prod.keys").is_file()
    has_fw = _has_firmware(registered)

    if has_keys and has_fw:
        return _result("Chaves e firmware", "ok", "Instalados", f"Pasta de dados do {emu_name}: {user_dir}", keys_dir, emulator=emu_name)

    fix = None
    sources = _switch_sources(user_dir, all_exes)
    if sources:
        src_user, src_nand = next(((u, n) for u, n in sources if _has_firmware(n / "system" / "Contents" / "registered")), sources[0])
        src_reg = src_nand / "system" / "Contents" / "registered"
        copy_fw = not has_fw and _has_firmware(src_reg)
        files = [str(p) for p in (src_user / "keys" / "prod.keys", src_user / "keys" / "title.keys") if p.is_file()]
        if not has_keys or copy_fw:
            what = "chaves e firmware" if (not has_keys and copy_fw) else ("firmware" if copy_fw else "chaves")
            # portable installs keep data in <emulator>/user: name the emulator folder instead
            src_name = src_user.parent.name if src_user.name.lower() == "user" else src_user.name
            fix = {
                "action": "switch",
                "label": f"Copiar {what} do {src_name}",
                "sources": files if not has_keys else [],
                "target": str(keys_dir),
                "firmwareFrom": str(src_reg) if copy_fw else "",
                "firmwareTo": str(registered) if copy_fw else "",
            }

    if not has_keys:
        summary = "Faltam prod.keys e firmware" if not has_fw else "Falta prod.keys"
        detail = f"O {emu_name} procura as chaves em {keys_dir}."
    else:
        summary = "Firmware não instalado"
        detail = f"As chaves estão ok, mas não há firmware em {registered}. Muitos jogos precisam dele."
    if fix:
        detail += f" Outro emulador deste PC já tem: {src_user}."
    else:
        detail += " Instale pelo próprio emulador (menu Ferramentas)."
    return _result("Chaves e firmware", "missing" if not has_keys else "partial", summary, detail, keys_dir, fix, emulator=emu_name)


def check_ryujinx(exe: Path) -> dict:
    portable = exe.parent / "portable"
    appdata = _env_dir("APPDATA")
    base = portable if portable.is_dir() else (appdata / "Ryujinx" if appdata else portable)
    keys_dir = base / "system"
    has_keys = (keys_dir / "prod.keys").is_file()
    has_fw = _has_firmware(base / "bis" / "system" / "Contents" / "registered")
    if has_keys and has_fw:
        return _result("Chaves e firmware", "ok", "Instalados", f"Pasta de dados do Ryujinx: {base}", keys_dir, emulator="Ryujinx")
    if not has_keys:
        return _result("Chaves e firmware", "missing", "Falta prod.keys", f"O Ryujinx procura as chaves em {keys_dir}.", keys_dir, emulator="Ryujinx")
    return _result("Chaves e firmware", "partial", "Firmware não instalado", "Instale o firmware em Ferramentas > Instalar firmware no Ryujinx.", keys_dir, emulator="Ryujinx")


# ---------------------------------------------------------------- PS3 (RPCS3)
def check_rpcs3(exe: Path) -> dict:
    flash = exe.parent / "dev_flash"
    if (flash / "vsh" / "module" / "vsh.self").is_file():
        return _result("Firmware", "ok", "Instalado", f"Firmware em {flash}", flash, emulator="RPCS3")
    return _result(
        "Firmware", "missing", "Firmware do PS3 não instalado",
        "Baixe o PS3UPDAT.PUP no site da Sony e instale em File > Install Firmware no RPCS3.",
        exe.parent, emulator="RPCS3",
    )


# ---------------------------------------------------------------- entry points
def check_console(console: dict, exe: Path | None, folder: Path | None, all_exes: list[Path] | None = None) -> dict | None:
    """Status of what this console's emulator needs besides itself, or None
    when the emulator needs nothing (or is not one we know how to check)."""
    if not exe or not exe.is_file():
        return None
    name = exe.stem.lower()
    console_root = folder.parent if folder else None
    try:
        if name.startswith("duckstation"):
            return check_duckstation(exe, console_root)
        if name.startswith("pcsx2"):
            return check_pcsx2(exe, console_root)
        if name.split("-")[0] in YUZU_FAMILY:
            return check_yuzu_family(exe, console.get("emulatorName") or exe.stem, all_exes or [])
        if name.startswith("ryujinx"):
            return check_ryujinx(exe)
        if name.startswith("rpcs3"):
            return check_rpcs3(exe)
    except Exception:
        return None
    return None


def apply_fix(check: dict) -> str:
    """Run the copy a check proposed. Only copies (never moves or overwrites)."""
    fix = (check or {}).get("fix") or {}
    target = Path(fix.get("target") or "")
    if not fix or not str(target):
        raise ValueError("Nada para corrigir automaticamente.")
    copied = 0
    if fix.get("sources"):
        target.mkdir(parents=True, exist_ok=True)
        for src in fix["sources"]:
            s = Path(src)
            dest = target / s.name
            if s.is_file() and not dest.exists():
                shutil.copy2(s, dest)
                copied += 1
    if fix.get("firmwareFrom") and fix.get("firmwareTo"):
        src_dir, dst_dir = Path(fix["firmwareFrom"]), Path(fix["firmwareTo"])
        dst_dir.mkdir(parents=True, exist_ok=True)
        with os.scandir(src_dir) as it:
            entries = list(it)
        for e in entries:
            dest = dst_dir / e.name
            if dest.exists():
                continue
            if e.is_dir(follow_symlinks=False):
                shutil.copytree(e.path, dest)
            else:
                shutil.copy2(e.path, dest)
            copied += 1
    if not copied:
        raise ValueError("Os arquivos já estavam no lugar.")
    return f"{copied} {'arquivo copiado' if copied == 1 else 'arquivos copiados'}."
