"""Multi-provider game cover art fetcher (GameTDB, Tinfoil, Libretro GitHub/CDN, Wikipedia)."""
import difflib
import json
import re
import threading
import time
import urllib.error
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
# Wikipedia finds candidate articles; Wikidata confirms the article really is a
# game (not the console, the series or a same-named film) and supplies the
# release date and genres as structured data instead of guessing from prose.
META_VERSION = 2

# Wikidata "instance of" values accepted as a game article.
WD_GAME_TYPES = {
    "Q7889",      # video game
    "Q16070115",  # video game compilation
    "Q4393107",   # video game remake
    "Q209163",    # expansion add-on
    "Q21125433",  # free and open-source video game
}
WD_SERIES = "Q7058673"  # video game series (never what a ROM is)

# Platform labels (Wikidata, English, lowercase) per console id: a small bonus
# when the candidate was released on the console the ROM belongs to.
CONSOLE_PLATFORM_LABELS = {
    "switch1": {"nintendo switch"},
    "switch2": {"nintendo switch 2", "nintendo switch"},
    "wii_gc": {"wii", "nintendo gamecube"},
    "ps2": {"playstation 2"},
    "ps1": {"playstation", "playstation (console)"},
    "psp": {"playstation portable"},
    "n64": {"nintendo 64"},
    "gba": {"game boy advance"},
    "snes": {"super nintendo entertainment system", "super famicom"},
    "nes": {"nintendo entertainment system", "family computer"},
    "nds": {"nintendo ds"},
    "3ds": {"nintendo 3ds"},
    "gbc": {"game boy color"},
    "gb": {"game boy"},
    "wiiu": {"wii u"},
    "megadrive": {"sega genesis", "mega drive"},
    "dreamcast": {"dreamcast"},
    "ps3": {"playstation 3"},
}

# English Wikidata genre label keyword -> label shown in the app (first match wins).
WD_GENRE_KEYWORDS = [
    ("metroidvania", "Metroidvania"),
    ("survival horror", "Terror"),
    ("horror", "Terror"),
    ("hack and slash", "Hack and slash"),
    ("beat 'em up", "Beat 'em up"),
    ("action role-playing", "RPG de ação"),
    ("tactical role-playing", "RPG tático"),
    ("role-playing", "RPG"),
    ("action-adventure", "Ação e aventura"),
    ("platform", "Plataforma"),
    ("racing", "Corrida"),
    ("fighting", "Luta"),
    ("shoot 'em up", "Tiro"),
    ("shooter", "Tiro"),
    ("stealth", "Furtividade"),
    ("open world", "Mundo aberto"),
    ("sandbox", "Sandbox"),
    ("puzzle", "Puzzle"),
    ("party", "Party game"),
    ("rhythm", "Ritmo"),
    ("music", "Ritmo"),
    ("football", "Esportes"),
    ("soccer", "Esportes"),
    ("sport", "Esportes"),
    ("strategy", "Estratégia"),
    ("simulation", "Simulação"),
    ("adventure", "Aventura"),
    ("action", "Ação"),
]

# Fallback when Wikidata has no usable genre: keywords in the article intro.
TEXT_GENRE_KEYWORDS = [
    ("metroidvania", "Metroidvania"),
    ("survival horror", "Terror"),
    ("mundo aberto", "Mundo aberto"),
    ("open world", "Mundo aberto"),
    ("plataforma", "Plataforma"),
    ("platform", "Plataforma"),
    ("ação-aventura", "Ação e aventura"),
    ("action-adventure", "Ação e aventura"),
    ("rpg", "RPG"),
    ("role-playing", "RPG"),
    ("corrida", "Corrida"),
    ("racing", "Corrida"),
    ("luta", "Luta"),
    ("fighting", "Luta"),
    ("tiro", "Tiro"),
    ("shooter", "Tiro"),
    ("quebra-cabeça", "Puzzle"),
    ("puzzle", "Puzzle"),
    ("futebol", "Esportes"),
    ("esporte", "Esportes"),
    ("sports", "Esportes"),
]

# Wikimedia allows anonymous ("unidentified") API clients about 10 requests a
# minute across all its sites. A token bucket keeps us under that: short bursts
# (opening one game page) stay fast, long runs (the background fill) pace out.
_WM_LOCK = threading.Lock()
_WM_BUCKET = {"tokens": 8.0, "at": 0.0}
_WM_CAPACITY = 8.0
_WM_RATE = 9.0 / 60.0  # tokens per second
_WD_LABEL_CACHE: dict[str, dict] = {}
_INTRO_CACHE: dict[tuple[str, str], tuple[str, str]] = {}


def _wm_take_token() -> None:
    with _WM_LOCK:
        now = time.monotonic()
        b = _WM_BUCKET
        if b["at"]:
            b["tokens"] = min(_WM_CAPACITY, b["tokens"] + (now - b["at"]) * _WM_RATE)
        b["at"] = now
        if b["tokens"] < 1.0:
            wait = (1.0 - b["tokens"]) / _WM_RATE
            time.sleep(wait)
            b["tokens"] = 1.0
            b["at"] = time.monotonic()
        b["tokens"] -= 1.0


class LookupUnavailable(Exception):
    """Wikipedia/Wikidata could not be reached (offline, rate-limited). Callers
    must not treat this as "no article exists" and wipe existing data."""


def _wm_json(url: str, timeout: float = 8.0) -> dict:
    """GET a Wikimedia API URL politely: one request at a time, spaced out, and
    retried with backoff on 429/503 (the APIs rate-limit bursts)."""
    for attempt in range(4):
        _wm_take_token()
        req = urllib.request.Request(url, headers={"User-Agent": WIKI_USER_AGENT, "Accept": "application/json"})
        try:
            with urllib.request.urlopen(req, timeout=timeout) as resp:
                return json.loads(resp.read(4 * 1024 * 1024).decode("utf-8"))
        except urllib.error.HTTPError as e:
            if e.code not in (429, 503) or attempt == 3:
                raise LookupUnavailable(f"HTTP {e.code}") from e
            try:
                delay = float(e.headers.get("Retry-After") or 0)
            except ValueError:
                delay = 0
            with _WM_LOCK:
                _WM_BUCKET["tokens"] = 0.0
            time.sleep(min(max(delay, 5.0 * (2 ** attempt)), 30.0))
        except Exception as e:
            raise LookupUnavailable(str(e)) from e
    raise LookupUnavailable("sem resposta")


def _wiki_api(lang: str, params: dict) -> dict:
    q = {"action": "query", "format": "json", "formatversion": "2", **params}
    return _wm_json(f"https://{lang}.wikipedia.org/w/api.php?" + urllib.parse.urlencode(q))


def _wd_entities(ids: list[str], props: str, languages: str = "en|pt|mul") -> dict:
    out: dict = {}
    ids = [i for i in dict.fromkeys(ids) if i]
    for start in range(0, len(ids), 40):
        chunk = ids[start:start + 40]
        q = {
            "action": "wbgetentities", "format": "json", "ids": "|".join(chunk),
            "props": props, "languages": languages, "sitefilter": "enwiki|ptwiki",
        }
        data = _wm_json("https://www.wikidata.org/w/api.php?" + urllib.parse.urlencode(q))
        ents = (data or {}).get("entities", {})
        for key, ent in ents.items():
            if "missing" in ent:
                continue
            out[key] = ent
            # A merged item is returned under its new id; keep the asked id reachable.
            if ent.get("id") and ent["id"] != key:
                out[ent["id"]] = ent
    return out


def _wd_labels(ids: list[str]) -> dict[str, dict]:
    """English/Portuguese labels for genre/platform items, cached per process."""
    missing = [i for i in dict.fromkeys(ids) if i and i not in _WD_LABEL_CACHE]
    if missing:
        ents = _wd_entities(missing, "labels")
        for i in missing:
            labels = ents.get(i, {}).get("labels", {})
            vals = {lang: v.get("value", "") for lang, v in labels.items()}
            # Many items now keep their name only as a "mul" (multilingual) label.
            vals.setdefault("en", vals.get("mul", ""))
            _WD_LABEL_CACHE[i] = vals
    return {i: _WD_LABEL_CACHE.get(i, {}) for i in ids}


def _claim_ids(ent: dict, prop: str) -> list[str]:
    out = []
    for c in ent.get("claims", {}).get(prop, []):
        v = c.get("mainsnak", {}).get("datavalue", {}).get("value")
        if isinstance(v, dict) and v.get("id"):
            out.append(v["id"])
    return out


def _earliest_year(ent: dict) -> str | None:
    years = []
    for c in ent.get("claims", {}).get("P577", []):
        v = c.get("mainsnak", {}).get("datavalue", {}).get("value")
        if not isinstance(v, dict) or int(v.get("precision") or 0) < 9:
            continue
        m = re.match(r"^\+?(\d{4})-", str(v.get("time") or ""))
        if m and 1970 <= int(m.group(1)) <= 2100:
            years.append(int(m.group(1)))
    return str(min(years)) if years else None


def _norm_title(s: str) -> str:
    s = (s or "").lower()
    s = re.sub(r"\((?:[^)]*(?:video game|jogo|game)[^)]*)\)", " ", s)  # disambiguators
    s = s.replace("&", " and ").replace("+", " ")
    s = re.sub(r"[\u2019'`´]", "", s)
    s = re.sub(r"[^0-9a-zà-ÿ]+", " ", s)
    return re.sub(r"\s+", " ", s).strip()


def _title_score(game_title: str, names: list[str]) -> float:
    """Similarity of the ROM title to the item's names (0..1). A subtitle of two
    or more words also counts, slightly discounted: compilations and ports are
    often named "<Compilation> - <Game>" ("Super Mario Advance 2 - Super Mario
    World" is the article "Super Mario World")."""
    targets = [(_norm_title(game_title), 1.0)]
    parts = re.split(r"\s*:\s+|\s+-\s+", game_title or "")
    if len(parts) > 1 and len(_norm_title(parts[-1]).split()) >= 2:
        targets.append((_norm_title(parts[-1]), 0.9))
    best = 0.0
    for n in names:
        cand = _norm_title(n)
        if not cand:
            continue
        for target, weight in targets:
            r = 1.0 if cand == target else difflib.SequenceMatcher(None, target, cand).ratio()
            best = max(best, r * weight)
    return best


def _clean_search_title(title: str) -> str:
    t = re.sub(r"\s+-\s+", ": ", title or "")
    t = re.sub(r"[\[(][^\])]*[\])]", " ", t)  # (USA), [!], (Rev 1)...
    return re.sub(r"\s+", " ", t).strip()


def _search_candidates(lang: str, query: str, limit: int = 8) -> list[tuple[str, str]]:
    """(page title, wikidata id) of the top search hits, in search order. The
    intros come along in the same request and are cached for _page_intro."""
    data = _wiki_api(lang, {
        "generator": "search", "gsrsearch": query, "gsrlimit": str(limit),
        "prop": "pageprops|extracts|info", "ppprop": "wikibase_item",
        "exintro": "1", "explaintext": "1", "exlimit": "max", "inprop": "url", "redirects": "1",
    })
    pages = (data or {}).get("query", {}).get("pages", [])
    pages = sorted(pages, key=lambda p: p.get("index", 99))
    out = []
    for p in pages:
        title = p.get("title", "")
        if p.get("extract"):
            _INTRO_CACHE[(lang, title)] = (p["extract"], p.get("fullurl", ""))
        qid = p.get("pageprops", {}).get("wikibase_item")
        if qid:
            out.append((title, qid))
    return out


def _is_game_entity(ent: dict) -> bool:
    types = set(_claim_ids(ent, "P31"))
    if WD_SERIES in types:
        return False
    return bool(types & WD_GAME_TYPES) or bool(_claim_ids(ent, "P400"))


def _entity_names(ent: dict) -> list[str]:
    names = []
    for lang in ("en", "pt", "mul"):
        lbl = ent.get("labels", {}).get(lang, {}).get("value")
        if lbl:
            names.append(lbl)
        names.extend(a.get("value", "") for a in ent.get("aliases", {}).get(lang, []))
    for site in ("enwiki", "ptwiki"):
        t = ent.get("sitelinks", {}).get(site, {}).get("title")
        if t:
            names.append(t)
    return names


def _map_genres(genre_ids: list[str]) -> list[str]:
    labels = _wd_labels(genre_ids)
    out: list[str] = []
    for gid in genre_ids:
        en = (labels.get(gid, {}).get("en") or "").lower()
        for kw, label in WD_GENRE_KEYWORDS:
            if kw in en:
                if label not in out:
                    out.append(label)
                break
    # "Ação e aventura" already says "Ação"/"Aventura"; "RPG de ação" already says "RPG".
    if "Ação e aventura" in out:
        out = [g for g in out if g not in ("Ação", "Aventura")]
    if "RPG de ação" in out:
        out = [g for g in out if g not in ("RPG", "Ação")]
    return out[:3]


def _text_genres(text: str) -> list[str]:
    hay = (text or "").lower()
    out: list[str] = []
    for kw, label in TEXT_GENRE_KEYWORDS:
        if re.search(r"\b" + re.escape(kw) + r"\b", hay) and label not in out:
            out.append(label)
        if len(out) >= 2:
            break
    return out


def _trim_synopsis(extract: str, max_chars: int = 540) -> str:
    clean = re.sub(r"\s+", " ", extract or "").strip()
    sentences = re.split(r"(?<=[.!?])\s+", clean)
    out = ""
    for s in sentences[:5]:
        if out and len(out) + len(s) > max_chars:
            break
        out = f"{out} {s}".strip()
    return out


def _page_intro(lang: str, title: str) -> tuple[str, str]:
    """(plain-text intro, canonical URL) of one article."""
    if (lang, title) in _INTRO_CACHE:
        return _INTRO_CACHE[(lang, title)]
    data = _wiki_api(lang, {
        "titles": title, "prop": "extracts|info", "exintro": "1", "explaintext": "1",
        "inprop": "url", "redirects": "1",
    })
    pages = (data or {}).get("query", {}).get("pages", [])
    page = pages[0] if pages else {}
    if page.get("missing"):
        return "", ""
    result = (page.get("extract", "") or "", page.get("fullurl", "") or "")
    _INTRO_CACHE[(lang, title)] = result
    return result


def _metadata_from_entity(ent: dict, preferred_lang: str = "pt") -> dict | None:
    sitelinks = ent.get("sitelinks", {})
    order = ["pt", "en"] if preferred_lang == "pt" else ["en", "pt"]
    synopsis, url, lang_used = "", "", ""
    for lang in order:
        t = sitelinks.get(f"{lang}wiki", {}).get("title")
        if not t:
            continue
        intro, page_url = _page_intro(lang, t)
        text = _trim_synopsis(intro)
        if len(text) >= 60:
            synopsis, url, lang_used = text, page_url, lang
            break
        if text and not synopsis:
            synopsis, url, lang_used = text, page_url, lang
    if not synopsis and not url:
        return None

    genres = _map_genres(_claim_ids(ent, "P136")) or _text_genres(synopsis)
    year = _earliest_year(ent)
    if not year:
        m = re.search(r"\b(19[789]\d|20[0-3]\d)\b", synopsis)
        year = m.group(1) if m else None
    return {
        "synopsis": synopsis,
        "releaseYear": year,
        "genres": genres,
        "wikiUrl": url,
        "wikiLang": lang_used,
        "wikidataId": ent.get("id", ""),
    }


def find_game_entity(game: dict) -> dict | None:
    """Best Wikidata game item for a library entry, or None when nothing
    convincing is found (an empty synopsis beats a wrong one). Searches stop as
    soon as a near-exact match shows up, to keep the request count low."""
    raw_title = (game.get("customTitle") or game.get("autoTitle") or game.get("title") or "").strip()
    title = _clean_search_title(raw_title)
    if not title:
        return None
    wanted_platforms = CONSOLE_PLATFORM_LABELS.get(game.get("consoleId", ""), set())

    seen: set[str] = set()
    best, best_score = None, 0.0
    rank = 0
    for lang, query in (("en", f"{title} video game"), ("en", title), ("pt", f"{title} jogo eletrônico")):
        hits = [qid for _, qid in _search_candidates(lang, query) if qid not in seen]
        seen.update(hits)
        if not hits:
            continue
        ents = _wd_entities(hits, "claims|labels|aliases|sitelinks")
        games = [ents[q] for q in hits if q in ents and _is_game_entity(ents[q])]
        platform_labels = (
            _wd_labels([p for e in games for p in _claim_ids(e, "P400")]) if wanted_platforms and games else {}
        )
        for ent in games:
            rank += 1
            score = _title_score(title, _entity_names(ent))
            if wanted_platforms:
                plats = {(platform_labels.get(p, {}).get("en") or "").lower() for p in _claim_ids(ent, "P400")}
                if plats & wanted_platforms:
                    score += 0.12
            score -= rank * 0.004  # search order breaks ties
            if score > best_score:
                best, best_score = ent, score
        if best_score >= 0.95:
            break
    return best if best_score >= 0.62 else None


def fetch_game_metadata(game: dict, console: dict | None = None) -> dict | None:
    """Fetch synopsis (PT-BR first, then EN), release year and genres."""
    ent = find_game_entity(game)
    if not ent:
        return None
    return _metadata_from_entity(ent)


def fetch_metadata_from_article(ref: str) -> dict | None:
    """Metadata from an article the user picked: a Wikipedia URL or a page title
    (looked up on PT then EN). The article's intro is used even when Wikidata
    has nothing for it."""
    ref = (ref or "").strip()
    if not ref:
        return None
    lang_title: list[tuple[str, str]] = []
    m = re.match(r"^https?://([a-z]{2,3})(?:\.m)?\.wikipedia\.org/wiki/([^?#]+)", ref, re.I)
    if m:
        lang_title.append((m.group(1).lower(), urllib.parse.unquote(m.group(2)).replace("_", " ")))
    elif re.match(r"^https?://", ref, re.I):
        return None
    else:
        lang_title = [("pt", ref), ("en", ref)]

    for lang, title in lang_title:
        data = _wiki_api(lang, {"titles": title, "prop": "pageprops", "ppprop": "wikibase_item", "redirects": "1"})
        pages = (data or {}).get("query", {}).get("pages", [])
        page = pages[0] if pages else {}
        if not page or page.get("missing"):
            continue
        qid = page.get("pageprops", {}).get("wikibase_item")
        ent = _wd_entities([qid], "claims|sitelinks").get(qid) if qid else None
        if ent:
            meta = _metadata_from_entity(ent, preferred_lang=lang)
            if meta:
                return meta
        intro, url = _page_intro(lang, page.get("title", title))
        synopsis = _trim_synopsis(intro)
        if synopsis:
            m_year = re.search(r"\b(19[789]\d|20[0-3]\d)\b", synopsis)
            return {
                "synopsis": synopsis,
                "releaseYear": m_year.group(1) if m_year else None,
                "genres": _text_genres(synopsis),
                "wikiUrl": url,
                "wikiLang": lang,
                "wikidataId": qid or "",
            }
    return None
