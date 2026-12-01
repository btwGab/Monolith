from pathlib import Path

ARCHIVE_EXTENSIONS = {".zip", ".7z", ".rar"}

# Consoles that can natively load .zip ROMs directly without extracting
ZIP_FRIENDLY_CONSOLES = {
    "nes",
    "snes",
    "n64",
    "gba",
    "gb",
    "gbc",
    "megadrive",
    "mastersystem",
    "atari2600",
    "arcade",
    "pcengine",
    "neogeo",
}

# Preset catalog of popular extra consoles (used when creating a new console folder)
CONSOLE_PRESETS = [
    {
        "id": "nds",
        "name": "Nintendo DS",
        "shortName": "DS",
        "folderName": "Nintendo DS",
        "accent": "#64748B",
        "gradient": ["#64748B", "#1E293B"],
        "extensions": [".nds", ".dsi", ".ids", ".zip"],
        "libretroSystems": ["Nintendo - Nintendo DS"],
    },
    {
        "id": "3ds",
        "name": "Nintendo 3DS",
        "shortName": "3DS",
        "folderName": "Nintendo 3DS",
        "accent": "#EF4444",
        "gradient": ["#EF4444", "#7F1D1D"],
        "extensions": [".3ds", ".cci", ".cia", ".cxi", ".3dsx"],
        "libretroSystems": ["Nintendo - Nintendo 3DS"],
    },
    {
        "id": "gbc",
        "name": "Game Boy Color",
        "shortName": "GBC",
        "folderName": "Game Boy Color",
        "accent": "#8B5CF6",
        "gradient": ["#8B5CF6", "#4C1D95"],
        "extensions": [".gbc", ".gb", ".zip"],
        "libretroSystems": ["Nintendo - Game Boy Color", "Nintendo - Game Boy"],
    },
    {
        "id": "gb",
        "name": "Game Boy",
        "shortName": "GB",
        "folderName": "Game Boy",
        "accent": "#84CC16",
        "gradient": ["#65A30D", "#365314"],
        "extensions": [".gb", ".zip"],
        "libretroSystems": ["Nintendo - Game Boy"],
    },
    {
        "id": "wiiu",
        "name": "Nintendo Wii U",
        "shortName": "Wii U",
        "folderName": "Wii U",
        "accent": "#0EA5E9",
        "gradient": ["#0EA5E9", "#0369A1"],
        "extensions": [".wua", ".wux", ".wud", ".rpx"],
        "libretroSystems": ["Nintendo - Wii U"],
    },
    {
        "id": "megadrive",
        "name": "Mega Drive / Genesis",
        "shortName": "Mega Drive",
        "folderName": "Mega Drive",
        "accent": "#1D4ED8",
        "gradient": ["#2563EB", "#1E3A8A"],
        "extensions": [".md", ".gen", ".smd", ".bin", ".zip"],
        "libretroSystems": ["Sega - Mega Drive - Genesis"],
    },
    {
        "id": "mastersystem",
        "name": "Master System",
        "shortName": "Master",
        "folderName": "Master System",
        "accent": "#DC2626",
        "gradient": ["#DC2626", "#450A0A"],
        "extensions": [".sms", ".sg", ".zip"],
        "libretroSystems": ["Sega - Master System - Mark III"],
    },
    {
        "id": "dreamcast",
        "name": "Sega Dreamcast",
        "shortName": "Dreamcast",
        "folderName": "Dreamcast",
        "accent": "#F97316",
        "gradient": ["#F97316", "#9A3412"],
        "extensions": [".chd", ".gdi", ".cdi", ".cue", ".m3u"],
        "preferDiscManifest": True,
        "libretroSystems": ["Sega - Dreamcast"],
    },
    {
        "id": "saturn",
        "name": "Sega Saturn",
        "shortName": "Saturn",
        "folderName": "Sega Saturn",
        "accent": "#475569",
        "gradient": ["#475569", "#0F172A"],
        "extensions": [".chd", ".cue", ".m3u", ".iso", ".ccd"],
        "preferDiscManifest": True,
        "libretroSystems": ["Sega - Saturn"],
    },
    {
        "id": "ps3",
        "name": "PlayStation 3",
        "shortName": "PS3",
        "folderName": "PS3",
        "accent": "#334155",
        "gradient": ["#334155", "#090D16"],
        "extensions": [".iso", ".pkg", ".bin"],
        "libretroSystems": ["Sony - PlayStation 3"],
    },
    {
        "id": "psvita",
        "name": "PlayStation Vita",
        "shortName": "PS Vita",
        "folderName": "PS Vita",
        "accent": "#0284C7",
        "gradient": ["#0284C7", "#0C4A6E"],
        "extensions": [".vpk", ".zip"],
        "libretroSystems": ["Sony - PlayStation Vita"],
    },
    {
        "id": "xbox360",
        "name": "Xbox 360",
        "shortName": "Xbox 360",
        "folderName": "Xbox 360",
        "accent": "#16A34A",
        "gradient": ["#16A34A", "#14532D"],
        "extensions": [".iso", ".xex", ".zar"],
        "libretroSystems": ["Microsoft - Xbox 360"],
    },
    {
        "id": "atari2600",
        "name": "Atari 2600",
        "shortName": "Atari",
        "folderName": "Atari 2600",
        "accent": "#D97706",
        "gradient": ["#D97706", "#78350F"],
        "extensions": [".a26", ".bin", ".zip"],
        "libretroSystems": ["Atari - 2600"],
    },
    {
        "id": "arcade",
        "name": "Arcade / MAME",
        "shortName": "Arcade",
        "folderName": "Arcade",
        "accent": "#EC4899",
        "gradient": ["#EC4899", "#831843"],
        "extensions": [".zip", ".7z", ".chd"],
        "libretroSystems": ["MAME", "FBNeo - Arcade Games"],
    },
]

# Unambiguous extension -> consoleId mapping
UNIQUE_EXT_TO_CONSOLE = {
    ".gba": "gba",
    ".nes": "nes",
    ".fds": "nes",
    ".unif": "nes",
    ".sfc": "snes",
    ".smc": "snes",
    ".fig": "snes",
    ".swc": "snes",
    ".z64": "n64",
    ".n64": "n64",
    ".v64": "n64",
    ".rvz": "wii_gc",
    ".wbfs": "wii_gc",
    ".gcm": "wii_gc",
    ".gcz": "wii_gc",
    ".ciso": "wii_gc",
    ".wia": "wii_gc",
    ".nsp": "switch1",
    ".xci": "switch1",
    ".nsz": "switch1",
    ".xcz": "switch1",
    ".nro": "switch1",
    ".nds": "nds",
    ".dsi": "nds",
    ".ids": "nds",
    ".3ds": "3ds",
    ".cci": "3ds",
    ".cia": "3ds",
    ".cxi": "3ds",
    ".3dsx": "3ds",
    ".gbc": "gbc",
    ".gb": "gb",
    ".wua": "wiiu",
    ".wux": "wiiu",
    ".wud": "wiiu",
    ".rpx": "wiiu",
    ".md": "megadrive",
    ".gen": "megadrive",
    ".smd": "megadrive",
    ".sms": "mastersystem",
    ".gdi": "dreamcast",
    ".cdi": "dreamcast",
    ".vpk": "psvita",
    ".xex": "xbox360",
    ".a26": "atari2600",
}

# Known emulator executable profiles for automatic CLI setup
EMULATOR_PROFILES = [
    {"match": "melonds", "name": "melonDS", "args": ["{rom}"], "fullscreenArgs": ["-f", "{rom}"]},
    {"match": "desmume", "name": "DeSmuME", "args": ["{rom}"], "fullscreenArgs": ["--windowed-fullscreen", "{rom}"]},
    {"match": "azahar", "name": "Azahar", "args": ["{rom}"], "fullscreenArgs": ["-f", "{rom}"]},
    {"match": "citra", "name": "Citra", "args": ["{rom}"], "fullscreenArgs": ["-f", "{rom}"]},
    {"match": "lime3ds", "name": "Lime3DS", "args": ["{rom}"], "fullscreenArgs": ["-f", "{rom}"]},
    {"match": "cemu", "name": "Cemu", "args": ["-g", "{rom}"], "fullscreenArgs": ["-f", "-g", "{rom}"]},
    {"match": "rpcs3", "name": "RPCS3", "args": ["--no-gui", "{rom}"], "fullscreenArgs": ["--no-gui", "{rom}"]},
    {"match": "flycast", "name": "Flycast", "args": ["{rom}"], "fullscreenArgs": ["-config", "window:fullscreen=yes", "{rom}"]},
    {"match": "redream", "name": "Redream", "args": ["{rom}"], "fullscreenArgs": ["--fullscreen", "{rom}"]},
    {"match": "ryujinx", "name": "Ryujinx", "args": ["{rom}"], "fullscreenArgs": ["--fullscreen", "{rom}"]},
    {"match": "yuzu", "name": "Yuzu", "args": ["-g", "{rom}"], "fullscreenArgs": ["-f", "-g", "{rom}"]},
    {"match": "eglantine", "name": "Eglantine (Eden)", "args": ["-g", "{rom}"], "fullscreenArgs": ["-f", "-g", "{rom}"]},
    {"match": "eden", "name": "Eden", "args": ["-g", "{rom}"], "fullscreenArgs": ["-f", "-g", "{rom}"]},
    {"match": "suyu", "name": "Suyu", "args": ["-g", "{rom}"], "fullscreenArgs": ["-f", "-g", "{rom}"]},
    {"match": "dolphin", "name": "Dolphin", "args": ["-b", "-e", "{rom}"], "fullscreenArgs": ["-b", "-C", "Dolphin.Display.Fullscreen=True", "-e", "{rom}"]},
    {"match": "pcsx2", "name": "PCSX2", "args": ["--", "{rom}"], "fullscreenArgs": ["-fullscreen", "--", "{rom}"]},
    {"match": "duckstation", "name": "DuckStation", "args": ["--", "{rom}"], "fullscreenArgs": ["-fullscreen", "--", "{rom}"]},
    {"match": "ppsspp", "name": "PPSSPP", "args": ["{rom}"], "fullscreenArgs": ["--fullscreen", "{rom}"]},
    {"match": "mgba", "name": "mGBA", "args": ["{rom}"], "fullscreenArgs": ["-f", "{rom}"]},
    {"match": "snes9x", "name": "Snes9x", "args": ["{rom}"], "fullscreenArgs": ["-fullscreen", "{rom}"]},
    {"match": "bsnes", "name": "bsnes", "args": ["{rom}"], "fullscreenArgs": ["--fullscreen", "{rom}"]},
    {"match": "mesen", "name": "Mesen", "args": ["{rom}"], "fullscreenArgs": ["--fullscreen", "{rom}"]},
    {"match": "fceux", "name": "FCEUX", "args": ["{rom}"], "fullscreenArgs": ["--fullscreen", "1", "{rom}"]},
    {"match": "rmg", "name": "RMG", "args": ["{rom}"], "fullscreenArgs": ["-f", "{rom}"]},
    {"match": "project64", "name": "Project64", "args": ["{rom}"], "fullscreenArgs": ["{rom}"]},
    {"match": "blastem", "name": "BlastEm", "args": ["{rom}"], "fullscreenArgs": ["-f", "{rom}"]},
    {"match": "fusion", "name": "Kega Fusion", "args": ["{rom}"], "fullscreenArgs": ["-fullscreen", "{rom}"]},
    {"match": "gens", "name": "Gens", "args": ["{rom}"], "fullscreenArgs": ["{rom}"]},
    {"match": "xenia", "name": "Xenia", "args": ["{rom}"], "fullscreenArgs": ["--fullscreen", "{rom}"]},
    {"match": "vita3k", "name": "Vita3K", "args": ["{rom}"], "fullscreenArgs": ["-F", "{rom}"]},
    {"match": "stella", "name": "Stella", "args": ["{rom}"], "fullscreenArgs": ["-fullscreen", "1", "{rom}"]},
    {"match": "mame", "name": "MAME", "args": ["{rom}"], "fullscreenArgs": ["{rom}"]},
    {"match": "retroarch", "name": "RetroArch", "args": ["{rom}"], "fullscreenArgs": ["-f", "{rom}"]},
]

# Noise executables to deprioritize when scanning an extracted emulator folder
SKIP_EXE_KEYWORDS = (
    "updater",
    "uninstaller",
    "uninstall",
    "qtwebengineprocess",
    "crashpad",
    "vcredist",
    "vc_redist",
    "dxsetup",
    "dsptool",
    "dolphintool",
    "-cli",
    "-cmd",
    "-room",
    "mgba-sdl",
)


def detect_emulator_profile(exe_path: str) -> dict:
    p = Path(exe_path)
    stem_lower = p.stem.lower()
    for prof in EMULATOR_PROFILES:
        if prof["match"] in stem_lower:
            return {
                "name": prof["name"],
                "args": list(prof["args"]),
                "fullscreenArgs": list(prof["fullscreenArgs"]),
            }
    # Fallback: clean filename stem
    pretty = p.stem.replace("_", " ").replace("-", " ").strip()
    return {
        "name": pretty or "Emulador",
        "args": ["{rom}"],
        "fullscreenArgs": ["{rom}"],
    }


def score_emulator_exe(exe_path: Path, base_dir: Path) -> int:
    name_l = exe_path.name.lower()
    score = 100
    # Prefer shallower executables
    try:
        depth = len(exe_path.relative_to(base_dir).parts) - 1
        score -= depth * 12
    except ValueError:
        pass
    # Prefer known emulators
    for prof in EMULATOR_PROFILES:
        if prof["match"] in exe_path.stem.lower():
            score += 60
            break
    # Prefer 64-bit builds if both exist (e.g. PPSSPPWindows64.exe)
    if "64" in name_l:
        score += 10
    # Penalize helper/updater/cli executables
    for kw in SKIP_EXE_KEYWORDS:
        if kw in name_l:
            score -= 90
    return score
