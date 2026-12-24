"""Appearance registry: which themes exist and which colors each one offers.

A theme is the shape of the interface (layout, type, materials, motion). A color is
a palette inside that theme. The page gets both as `data-theme` and `data-color` on
<html>, and the CSS of each pair lives in web/css under
`:root[data-theme="<theme>"][data-color="<color>"]`.

To add a theme or a color, add it here and write its CSS: the server validation, the
saved settings and the Appearance window all read from this list. The first color of a
theme is its default. `swatch` is what the window previews: (shell, background, accent).
"""

THEMES = [
    {
        "id": "monolith",
        "name": "Monolith",
        "description": "Um salão escuro com os jogos em monólitos de vidro",
        "colors": [
            {"id": "graphite", "name": "Grafite", "swatch": ["#1a1a1e", "#0c0c0e", "#ffffff"]},
            {"id": "oled", "name": "Preto OLED", "swatch": ["#101014", "#000000", "#ffffff"]},
            {"id": "steam", "name": "Azul Steam", "swatch": ["#2a475e", "#1b2838", "#66c0f4"]},
            {"id": "retro", "name": "Roxo arcade", "swatch": ["#302447", "#15101f", "#ec4899"]},
        ],
    },
    {
        "id": "16bit",
        "name": "Cartucho 16-bit",
        "description": "Um console, com os jogos em cartuchos",
        "colors": [
            {"id": "classic", "name": "Clássico claro", "swatch": ["#cdcad4", "#3f3b4a", "#5b4a9e"]},
            {"id": "graphite", "name": "Grafite", "swatch": ["#34343a", "#1c1c20", "#5b4a9e"]},
            {"id": "oled", "name": "Preto OLED", "swatch": ["#1a1a1f", "#000000", "#5b4a9e"]},
            {"id": "steam", "name": "Azul Steam", "swatch": ["#2a3f56", "#17222f", "#2f74b5"]},
            {"id": "retro", "name": "Roxo arcade", "swatch": ["#3a2753", "#1c1229", "#b92c80"]},
        ],
    },
    {
        "id": "8bit",
        "name": "Portátil 8-bit",
        "description": "Uma tela de bolso em 4 tons, com medalhas",
        "colors": [
            {"id": "night", "name": "Noite", "swatch": ["#24472c", "#0d1911", "#cfe690"]},
            {"id": "green", "name": "Verde clássico", "swatch": ["#93a645", "#c5cf74", "#1c2b14"]},
            {"id": "gray", "name": "Cinza", "swatch": ["#3b3b3e", "#0f0f10", "#f0f0f0"]},
            {"id": "amber", "name": "Âmbar", "swatch": ["#542d0a", "#170c03", "#ffd587"]},
        ],
    },
    {
        "id": "canais",
        "name": "Canais",
        "description": "Uma parede de TVs, com cada jogo em um canal",
        "colors": [
            {"id": "porcelain", "name": "Porcelana", "swatch": ["#ffffff", "#e6ecef", "#0b8396"]},
            {"id": "peach", "name": "Pêssego", "swatch": ["#fffdfb", "#f6e4d9", "#c4472f"]},
            {"id": "mint", "name": "Menta", "swatch": ["#fdfffe", "#dcefe4", "#157a56"]},
            {"id": "night", "name": "Sala de noite", "swatch": ["#3a465e", "#1d2433", "#7cc4ff"]},
        ],
    },
]

DEFAULT_THEME = THEMES[0]["id"]
COLORS_BY_THEME = {t["id"]: [c["id"] for c in t["colors"]] for t in THEMES}

# Until December 2026 the four palettes of the Monolith theme were saved as themes
LEGACY_THEMES = ("graphite", "oled", "steam", "retro")


def default_colors() -> dict:
    return {theme: colors[0] for theme, colors in COLORS_BY_THEME.items()}


def normalize_appearance(settings: dict) -> dict:
    """Make `theme` and `colors` valid in place, upgrading settings saved before the split."""
    theme = settings.get("theme")
    saved = settings.get("colors")
    colors = dict(saved) if isinstance(saved, dict) else {}
    if theme in LEGACY_THEMES:
        colors["monolith"] = theme
        theme = "monolith"
    if theme not in COLORS_BY_THEME:
        theme = DEFAULT_THEME
    settings["theme"] = theme
    settings["colors"] = {
        t: colors[t] if colors.get(t) in allowed else allowed[0]
        for t, allowed in COLORS_BY_THEME.items()
    }
    return settings


def apply_appearance_change(settings: dict, body: dict) -> None:
    """Handle the `theme` and `color` fields of a settings request. A color always
    belongs to the active theme, and each theme remembers its own. Unknown values are ignored."""
    normalize_appearance(settings)
    if body.get("theme") in COLORS_BY_THEME:
        settings["theme"] = body["theme"]
    if body.get("color") in COLORS_BY_THEME[settings["theme"]]:
        settings["colors"][settings["theme"]] = body["color"]
