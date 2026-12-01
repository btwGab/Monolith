"""Multi-provider game cover art fetcher (GameTDB, Tinfoil, Libretro GitHub/CDN, Wikipedia)."""
import json
import re
import urllib.parse
import urllib.request
from pathlib import Path

COVER_ENGINE_VERSION = 2

USER_AGENT = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
    "AppleWebKit/537.36 (KHTML, like Gecko) "
    "Chrome/128.0.0.0 Safari/537.36"
)
WIKI_USER_AGENT = "MonolithLocalLauncher/2.0 (desktop personal game library)"

CONSOLE_SEARCH_HINTS = {
    "switch1": "Nintendo Switch",
    "switch2": "Nintendo Switch",
    "wii_gc": "Wii",
    "ps2": "PlayStation 2",
    "ps1": "PlayStation",
    "psp": "PSP",
    "n64": "Nintendo 64",
    "gba": "Game Boy Advance",
    "snes": "SNES",
    "nes": "NES",
    "nds": "Nintendo DS",
    "3ds": "Nintendo 3DS",
    "gbc": "Game Boy Color",
    "gb": "Game Boy",
    "wiiu": "Wii U",
    "megadrive": "Sega Genesis",
    "dreamcast": "Dreamcast",
    "ps3": "PlayStation 3",
}


def fetch_url_bytes(url: str, timeout: float = 5.0, user_agent: str = USER_AGENT) -> tuple[bytes, str] | None:
    req = urllib.request.Request(
        url,
        headers={
            "User-Agent": user_agent,
            "Accept": "image/avif,image/webp,image/png,image/jpeg,*/*;q=0.8",
        },
    )
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            if resp.status != 200:
                return None
            ctype = (resp.headers.get("Content-Type") or "").lower()
            if "svg" in ctype or url.lower().endswith(".svg"):
                return None
            if "image" not in ctype and not url.lower().endswith((".png", ".jpg", ".jpeg", ".webp")):
                return None
            data = resp.read(8 * 1024 * 1024)
            if len(data) < 1200:
                return None
            # Quick magic-byte check (PNG, JPEG, WEBP)
            if not (
                data.startswith(b"\x89PNG")
                or data.startswith(b"\xff\xd8\xff")
                or (data[:4] == b"RIFF" and data[8:12] == b"WEBP")
            ):
                return None
            return data, ctype
    except Exception:
        return None


def fetch_json(url: str, timeout: float = 5.0, user_agent: str = WIKI_USER_AGENT) -> dict | None:
    req = urllib.request.Request(
        url,
        headers={
            "User-Agent": user_agent,
            "Accept": "application/json",
        },
    )
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            if resp.status != 200:
                return None
            raw = resp.read(2 * 1024 * 1024)
            return json.loads(raw.decode("utf-8"))
    except Exception:
        return None


def ext_from_ctype_or_data(data: bytes, ctype: str = "") -> str:
    if data.startswith(b"\x89PNG") or "png" in ctype:
        return ".png"
    if data.startswith(b"\xff\xd8\xff") or "jpeg" in ctype or "jpg" in ctype:
        return ".jpg"
    if data[:4] == b"RIFF" and data[8:12] == b"WEBP" or "webp" in ctype:
        return ".webp"
    return ".png"


# ==================== CONSOLE GAME ID EXTRACTORS ====================
def extract_wii_gc_game_id(rom_path: Path) -> str | None:
    """Read 6-char Nintendo Wii/GameCube Game ID safely from first 528 bytes."""
    if not rom_path.exists() or not rom_path.is_file():
        return None
    ext = rom_path.suffix.lower()
    try:
        with open(rom_path, "rb") as f:
            head = f.read(528)
    except OSError:
        return None

    candidate = ""
    if ext in (".rvz", ".wia") and len(head) >= 0x5E and head[:3] in (b"RVZ", b"WIA"):
        candidate = head[0x58:0x5E].decode("ascii", errors="ignore")
    elif ext == ".wbfs" and len(head) >= 0x206 and head[:4] == b"WBFS":
        candidate = head[0x200:0x206].decode("ascii", errors="ignore")
    elif ext in (".iso", ".gcm") and len(head) >= 6:
        candidate = head[0:6].decode("ascii", errors="ignore")

    if re.fullmatch(r"[A-Z0-9]{6}", candidate):
        return candidate
    return None


def extract_ps_serial(game: dict) -> str | None:
    """Extract PlayStation serial like SLUS-00067 from path or filename."""
    haystack = f"{game.get('path', '')} {game.get('rawStem', '')}"
    m = re.search(r"\b((?:SLUS|SCUS|SLES|SCES|SLPS|SCPS|SLPM|ULUS|UCUS|ULES|UCES)[-_ ]?\d{5})\b", haystack, re.IGNORECASE)
    if m:
        s = m.group(1).upper().replace("_", "-").replace(" ", "-")
        if "-" not in s:
            s = f"{s[:4]}-{s[4:]}"
        return s
    return None


# ==================== LIBRETRO CANDIDATE NAMES ====================
def libretro_sanitize(name: str) -> str:
    return re.sub(r'[&*/:`<>?\\|"]', "_", name).strip()


def libretro_repo_name(system_name: str) -> str:
    return system_name.replace(" ", "_")


def candidate_libretro_names(game: dict) -> list[str]:
    raw = game.get("rawStem", "")
    title = game.get("title", "")
    candidates: list[str] = []

    def add(s: str):
        s = re.sub(r"\s+", " ", libretro_sanitize(s)).strip()
        if s and s not in candidates:
            candidates.append(s)

    # 1. Exact raw stem (No-Intro / Redump exact matches)
    add(raw)

    # 2. Strip [tags] and (vX.XX) / (Rev X) / (En,Fr,Es) while preserving region like (USA)
    no_brackets = re.sub(r"\s*\[[^\]]*\]", "", raw).strip()
    add(no_brackets)
    no_rev = re.sub(r"\s*\((?:v\d[^)]*|Rev\s*\d[^)]*|V\d[^)]*)\)", "", no_brackets, flags=re.IGNORECASE).strip()
    add(no_rev)
    no_lang = re.sub(r"\s*\((?:En|Ja|Fr|De|Es|It|Nl|Pt|Sv|No|Da|Fi)(?:,[A-Za-z+]+)+\)", "", no_rev).strip()
    add(no_lang)

    # 3. Replace "(U)" with "(USA)" and normalize "The_" -> "The -"
    fixed_raw = no_brackets.replace("(U)", "(USA)").replace("_ ", " - ")
    fixed_raw = re.sub(r"\s*\(V\d[^)]*\)", "", fixed_raw, flags=re.IGNORECASE).strip()
    add(fixed_raw)

    # 4. Build Libretro "Foo, The" and regular "The Foo" variants with common regions
    title_variants = [title]
    # Preserve "Super Mario Bros." dot if raw had it
    if "Bros." in raw and "Bros." not in title:
        title_variants.insert(0, title.replace("Bros", "Bros."))

    expanded_bases: list[str] = []
    for base in title_variants:
        dash_base = base.replace(": ", " - ")
        m = re.match(r"^The\s+(.+?)(\s*[-:].*)?$", dash_base)
        if m:
            comma_the = f"{m.group(1).strip()}, The{m.group(2) or ''}"
            if comma_the not in expanded_bases:
                expanded_bases.append(comma_the)
        if dash_base not in expanded_bases:
            expanded_bases.append(dash_base)
        if base not in expanded_bases:
            expanded_bases.append(base)

    for base in expanded_bases:
        for region in (
            "(USA)",
            "(USA, Europe)",
            "(World)",
            "(USA, Australia)",
            "(USA) (En,Fr,Es)",
            "(Europe)",
            "(USA) (Rev 1)",
        ):
            add(f"{base} {region}")
        add(base)

    return candidates


# ==================== PROVIDER 1: ID DATABASES (TINFOIL + GAMETDB) ====================
def provider_id_databases(game: dict, console: dict) -> list[dict]:
    """Return list of {source, url} candidates from Tinfoil / GameTDB."""
    out: list[dict] = []
    cid = game.get("consoleId", "")

    # Nintendo Switch via Title ID
    tid = game.get("switchTitleId")
    if tid:
        out.append({"source": "Tinfoil", "url": f"https://tinfoil.media/ti/{tid}/512/512/"})
        out.append({"source": "Tinfoil", "url": f"https://tinfoil.media/ti/{tid}/256/256/"})

    # Wii / GameCube via 6-char Disc Game ID
    if cid in ("wii_gc", "wii", "gamecube"):
        gid = extract_wii_gc_game_id(Path(game["path"]))
        if gid:
            for region in ("US", "EN", "PT"):
                out.append({"source": "GameTDB", "url": f"https://art.gametdb.com/wii/coverHQ/{region}/{gid}.jpg"})
                out.append({"source": "GameTDB", "url": f"https://art.gametdb.com/wii/cover/{region}/{gid}.png"})
                out.append({"source": "GameTDB", "url": f"https://art.gametdb.com/wii/cover3D/{region}/{gid}.png"})

    # PlayStation via serial if present in path
    if cid in ("ps1", "ps2", "psp"):
        serial = extract_ps_serial(game)
        if serial:
            tdb_sys = {"ps1": "ps1", "ps2": "ps2", "psp": "psp"}[cid]
            for region in ("US", "EN"):
                out.append({"source": "GameTDB", "url": f"https://art.gametdb.com/{tdb_sys}/coverHQ/{region}/{serial}.jpg"})
                out.append({"source": "GameTDB", "url": f"https://art.gametdb.com/{tdb_sys}/cover/{region}/{serial}.jpg"})

    return out


# ==================== PROVIDER 2: LIBRETRO (GITHUB RAW + CDN) ====================
def provider_libretro_urls(game: dict, console: dict, folder: str = "Named_Boxarts") -> list[dict]:
    systems = console.get("libretroSystems", [])
    if not systems:
        return []

    names = candidate_libretro_names(game)
    out: list[dict] = []
    for sys_name in systems:
        repo = urllib.parse.quote(libretro_repo_name(sys_name), safe="")
        sys_enc = urllib.parse.quote(sys_name, safe="")
        for name in names[:8]:
            name_enc = urllib.parse.quote(name, safe="")
            # Primary: GitHub Raw (Fastly CDN, super reliable)
            out.append({
                "source": "Libretro GitHub",
                "url": f"https://raw.githubusercontent.com/libretro-thumbnails/{repo}/master/{folder}/{name_enc}.png",
            })
        # Secondary mirror: thumbnails.libretro.com (first 3 best names)
        for name in names[:3]:
            name_enc = urllib.parse.quote(name, safe="")
            out.append({
                "source": "Libretro CDN",
                "url": f"https://thumbnails.libretro.com/{sys_enc}/{folder}/{name_enc}.png",
            })
    return out


# ==================== PROVIDER 3: WIKIPEDIA API (FUZZY TITLE SEARCH) ====================
def provider_wikipedia_urls(game: dict, console: dict) -> list[dict]:
    title = game.get("title", "").strip()
    if not title:
        return []

    hint = CONSOLE_SEARCH_HINTS.get(game.get("consoleId", ""), "")
    queries = []
    if hint:
        queries.append(f"{title} {hint} video game")
    queries.append(f"{title} video game")

    seen_pages: list[str] = []
    for q in queries:
        q_enc = urllib.parse.quote(q)
        search_url = (
            f"https://en.wikipedia.org/w/api.php?action=query&list=search"
            f"&srsearch={q_enc}&srlimit=3&format=json"
        )
        data = fetch_json(search_url, timeout=4.5)
        if not data:
            continue
        for item in data.get("query", {}).get("search", []):
            pt = item.get("title")
            if pt and pt not in seen_pages:
                seen_pages.append(pt)
        if seen_pages:
            break

    if not seen_pages:
        return []

    # Fetch pageimages for top candidate pages in one batch call!
    titles_param = urllib.parse.quote("|".join(seen_pages[:3]))
    img_api = (
        f"https://en.wikipedia.org/w/api.php?action=query&titles={titles_param}"
        f"&prop=pageimages&piprop=thumbnail|original&pithumbsize=600&format=json"
    )
    img_data = fetch_json(img_api, timeout=4.5)
    if not img_data:
        return []

    pages = img_data.get("query", {}).get("pages", {})
    # Preserve search ranking order
    by_title = {p.get("title"): p for p in pages.values()}
    out: list[dict] = []
    for pt in seen_pages[:3]:
        page = by_title.get(pt)
        if not page:
            continue
        thumb = page.get("thumbnail", {}).get("source")
        orig = page.get("original", {}).get("source")
        chosen = thumb or orig
        if not chosen or chosen.lower().endswith(".svg"):
            continue
        out.append({"source": "Wikipedia", "url": chosen, "userAgent": WIKI_USER_AGENT})
    return out


# ==================== PUBLIC API ====================
def fetch_best_cover(game: dict, console: dict, dest_dir: Path) -> tuple[Path, str] | None:
    """Try all cover providers in cascade and save the first valid cover found."""
    gid = game["id"]

    # Tier 1: Direct ID databases (Tinfoil for Switch, GameTDB for Wii/GC/PS)
    for cand in provider_id_databases(game, console):
        res = fetch_url_bytes(cand["url"], timeout=4.0)
        if res:
            data, ctype = res
            ext = ext_from_ctype_or_data(data, ctype)
            dest = dest_dir / f"{gid}{ext}"
            dest.write_bytes(data)
            return dest, cand["source"]

    # Tier 2: Libretro Boxarts (GitHub Raw + CDN)
    for cand in provider_libretro_urls(game, console, folder="Named_Boxarts"):
        res = fetch_url_bytes(cand["url"], timeout=3.5)
        if res:
            data, ctype = res
            ext = ext_from_ctype_or_data(data, ctype)
            dest = dest_dir / f"{gid}{ext}"
            dest.write_bytes(data)
            return dest, cand["source"]

    # Tier 3: Wikipedia fuzzy title search (works for ANY game/console!)
    for cand in provider_wikipedia_urls(game, console):
        res = fetch_url_bytes(cand["url"], timeout=4.5, user_agent=cand.get("userAgent", WIKI_USER_AGENT))
        if res:
            data, ctype = res
            ext = ext_from_ctype_or_data(data, ctype)
            dest = dest_dir / f"{gid}{ext}"
            dest.write_bytes(data)
            return dest, cand["source"]

    # Tier 4: Libretro Title Screens fallback (Named_Titles)
    for cand in provider_libretro_urls(game, console, folder="Named_Titles")[:6]:
        res = fetch_url_bytes(cand["url"], timeout=3.0)
        if res:
            data, ctype = res
            ext = ext_from_ctype_or_data(data, ctype)
            dest = dest_dir / f"{gid}{ext}"
            dest.write_bytes(data)
            return dest, "Libretro Title"

    return None


def search_cover_options(game: dict, console: dict, max_results: int = 6) -> list[dict]:
    """Search across ALL providers and return multiple verified cover URLs so the user can pick!"""
    found: list[dict] = []
    seen_urls: set[str] = set()

    def try_group(candidates: list[dict], limit_per_group: int = 2, timeout: float = 3.5):
        hits = 0
        for cand in candidates:
            if len(found) >= max_results or hits >= limit_per_group:
                break
            url = cand["url"]
            if url in seen_urls:
                continue
            ua = cand.get("userAgent", USER_AGENT)
            res = fetch_url_bytes(url, timeout=timeout, user_agent=ua)
            if res:
                seen_urls.add(url)
                found.append({"source": cand["source"], "url": url})
                hits += 1

    try_group(provider_id_databases(game, console), limit_per_group=2, timeout=3.5)
    try_group(provider_libretro_urls(game, console, folder="Named_Boxarts"), limit_per_group=2, timeout=3.0)
    try_group(provider_wikipedia_urls(game, console), limit_per_group=2, timeout=4.0)
    if len(found) < 2:
        try_group(provider_libretro_urls(game, console, folder="Named_Titles")[:4], limit_per_group=1, timeout=3.0)

    return found


# ==================== GAME METADATA (SYNOPSIS / YEAR / GENRE) ====================
GENRE_KEYWORDS = [
    ("metroidvania", "Metroidvania"),
    ("hack and slash", "Hack and Slash"),
    ("survival horror", "Terror"),
    ("terror", "Terror"),
    ("mundo aberto", "Mundo Aberto"),
    ("open world", "Mundo Aberto"),
    ("plataforma", "Plataforma"),
    ("platform", "Plataforma"),
    ("ação-aventura", "Ação e Aventura"),
    ("action-adventure", "Ação e Aventura"),
    ("rpg", "RPG"),
    ("role-playing", "RPG"),
    ("corrida", "Corrida"),
    ("racing", "Corrida"),
    ("esporte", "Esportes"),
    ("sports", "Esportes"),
    ("futebol", "Esportes"),
    ("luta", "Luta"),
    ("fighting", "Luta"),
    ("tiro", "Tiro"),
    ("shooter", "Tiro"),
    ("estratégia", "Estratégia"),
    ("strategy", "Estratégia"),
    ("quebra-cabeça", "Puzzle"),
    ("puzzle", "Puzzle"),
    ("simulação", "Simulação"),
    ("simulation", "Simulação"),
    ("ação", "Ação"),
    ("action", "Ação"),
    ("aventura", "Aventura"),
    ("adventure", "Aventura"),
]


def _parse_metadata_from_wiki_extract(extract: str, categories: list[str], title: str) -> dict:
    clean_text = re.sub(r"\s+", " ", (extract or "")).strip()
    # Keep up to 3 crisp sentences (~520 chars max)
    sentences = re.split(r"(?<=[.!?])\s+", clean_text)
    synopsis = ""
    for s in sentences[:4]:
        if len(synopsis) + len(s) > 540 and synopsis:
            break
        synopsis = f"{synopsis} {s}".strip()

    # Release year detection (prefer 1975-2029 in first 2 sentences or categories)
    year = None
    first_chunk = " ".join(sentences[:2])
    m_year = re.search(r"\b(19[789]\d|20[012]\d)\b", first_chunk)
    if m_year:
        year = m_year.group(1)
    else:
        for cat in categories:
            mc = re.search(r"\b(19[789]\d|20[012]\d)\b", cat)
            if mc:
                year = mc.group(1)
                break

    # Genre detection from first paragraph + categories
    haystack = (first_chunk + " " + " ".join(categories)).lower()
    genres: list[str] = []
    for kw, label in GENRE_KEYWORDS:
        if kw in haystack and label not in genres:
            if label in ("Ação", "Aventura") and "Ação e Aventura" in genres:
                continue
            genres.append(label)
        if len(genres) >= 3:
            break

    return {
        "synopsis": synopsis,
        "releaseYear": year,
        "genres": genres,
    }


def _query_wiki_lang(lang: str, title: str, hint: str) -> dict | None:
    suffix = "jogo eletrônico" if lang == "pt" else "video game"
    queries = [f"{title} {hint} {suffix}".strip(), f"{title} {suffix}"]
    page_title = None
    for q in queries:
        q_enc = urllib.parse.quote(q)
        url = (
            f"https://{lang}.wikipedia.org/w/api.php?action=query&list=search"
            f"&srsearch={q_enc}&srlimit=3&format=json"
        )
        data = fetch_json(url, timeout=5.0)
        results = data.get("query", {}).get("search", []) if data else []
        if results:
            page_title = results[0].get("title")
            break
    if not page_title:
        return None

    pt_enc = urllib.parse.quote(page_title)
    detail_url = (
        f"https://{lang}.wikipedia.org/w/api.php?action=query&titles={pt_enc}"
        f"&prop=extracts|categories|info&exintro=1&explaintext=1&inprop=url&cllimit=25&format=json"
    )
    detail = fetch_json(detail_url, timeout=5.0)
    if not detail:
        return None
    pages = detail.get("query", {}).get("pages", {})
    page = next(iter(pages.values()), None)
    if not page or not page.get("extract"):
        return None

    cats = [c.get("title", "") for c in page.get("categories", [])]
    parsed = _parse_metadata_from_wiki_extract(page.get("extract", ""), cats, page_title)
    if not parsed["synopsis"]:
        return None

    parsed["wikiUrl"] = page.get("fullurl", "")
    parsed["wikiLang"] = lang
    return parsed


def fetch_game_metadata(game: dict, console: dict) -> dict | None:
    """Fetch synopsis, release year and genres (tries PT-BR Wikipedia first, then EN)."""
    title = (game.get("autoTitle") or game.get("title") or "").strip()
    if not title:
        return None
    hint = CONSOLE_SEARCH_HINTS.get(game.get("consoleId", ""), "")

    # Prefer Portuguese Wikipedia first!
    pt_res = _query_wiki_lang("pt", title, hint)
    if pt_res and len(pt_res.get("synopsis", "")) >= 60:
        return pt_res

    en_res = _query_wiki_lang("en", title, hint)
    return en_res or pt_res

