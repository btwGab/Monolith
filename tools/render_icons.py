"""Generate every Monolith icon file. The icon geometry lives here (build_svg).

Development tool only (the app itself never runs it). Needs Google Chrome or Microsoft Edge
(headless rendering) and Pillow (`pip install pillow`).

    python Launcher/tools/render_icons.py            # write all icon files
    python Launcher/tools/render_icons.py --preview  # only write a preview sheet to the temp folder

Outputs:
    assets/monolith.svg   master vector (512 px nominal size)
    assets/monolith.png   512 px raster
    assets/monolith.ico   multi-size Windows icon (16-256 px), used by "Criar Atalho.bat"
    web/favicon.ico       copy of monolith.ico
    web/icon.png          256 px window/tab icon
    web/favicon.svg       small-size vector variant, used for the tab and the top bar

The prism's front edge is chamfered into a thin lit facet (the light seam). Small sizes use a
wider facet so the light stays visible. The boot intro in web/index.html (#boot-intro) uses the
same geometry with FACET_HALF_WIDTH["master"]: keep them in sync when changing the shape.
"""
import os
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

LAUNCHER_DIR = Path(__file__).resolve().parent.parent
RENDER_PX = 1024
ICO_SIZES = [256, 128, 64, 48, 32, 24, 16]

# Half width of the lit front facet, in icon units (the icon is 64 x 64 units).
FACET_HALF_WIDTH = {"master": 1.4, "favicon": 1.8, "medium": 1.8, "small": 2.3}

# Prism geometry (isometric, square base): top vertex, side x positions, heights.
CX, TOP_Y, HALF_W, HALF_H, HEIGHT = 32.0, 12.6, 11.0, 6.35, 26.0
SLOPE = HALF_H / HALF_W


def _f(v: float) -> str:
    return f"{v:.2f}".rstrip("0").rstrip(".")


def build_svg(h: float, comment: str, nominal_size: int | None = 512) -> str:
    """Return the icon SVG with a front facet of half width `h` units."""
    left_x, right_x = CX - HALF_W, CX + HALF_W
    side_top = TOP_Y + HALF_H                       # y of the left/right top corners
    front_top = TOP_Y + 2 * HALF_H                  # y of the (virtual) front top vertex
    fx0, fx1 = CX - h, CX + h                       # facet x range
    ft = front_top - SLOPE * h                      # facet top y (on the top face outline)
    fb = ft + HEIGHT                                # facet bottom y
    side_bottom = side_top + HEIGHT
    bleed = 2.6                                     # width of the light spill on the side faces

    def pts(*p):
        return " ".join(f"{_f(x)},{_f(y)}" for x, y in p)

    size_attr = f' width="{nominal_size}" height="{nominal_size}"' if nominal_size else ""
    top_face = pts((CX, TOP_Y), (right_x, side_top), (fx1, ft), (fx0, ft), (left_x, side_top))
    left_face = pts((left_x, side_top), (fx0, ft), (fx0, fb), (left_x, side_bottom))
    right_face = pts((right_x, side_top), (fx1, ft), (fx1, fb), (right_x, side_bottom))
    left_bleed = pts((fx0 - bleed, ft - SLOPE * bleed), (fx0, ft), (fx0, fb), (fx0 - bleed, fb - SLOPE * bleed))
    right_bleed = pts((fx1 + bleed, ft - SLOPE * bleed), (fx1, ft), (fx1, fb), (fx1 + bleed, fb - SLOPE * bleed))
    refl_left = pts((left_x, side_bottom), (fx0, fb), (fx0, fb + 26), (left_x, side_bottom + 26))
    refl_right = pts((right_x, side_bottom), (fx1, fb), (fx1, fb + 26), (right_x, side_bottom + 26))

    return f"""<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"{size_attr}>
  <title>Monolith</title>
  <!-- {comment} -->
  <defs>
    <clipPath id="mTileClip">
      <rect width="64" height="64" rx="14" />
    </clipPath>
    <linearGradient id="mTile" x1="0" y1="0" x2="0.4" y2="1">
      <stop offset="0" stop-color="#1f2024" />
      <stop offset="1" stop-color="#08080a" />
    </linearGradient>
    <linearGradient id="mLeft" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#3a3a40" />
      <stop offset="1" stop-color="#0b0b0d" />
    </linearGradient>
    <linearGradient id="mRight" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#1f1f23" />
      <stop offset="1" stop-color="#050506" />
    </linearGradient>
    <linearGradient id="mTop" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#8a8a94" />
      <stop offset="1" stop-color="#45454d" />
    </linearGradient>
    <radialGradient id="mTopSpill" cx="{_f(CX)}" cy="{_f(ft)}" r="9" gradientUnits="userSpaceOnUse">
      <stop offset="0" stop-color="#ffffff" stop-opacity="0.5" />
      <stop offset="1" stop-color="#ffffff" stop-opacity="0" />
    </radialGradient>
    <linearGradient id="mFacet" x1="0" y1="{_f(ft)}" x2="0" y2="{_f(fb)}" gradientUnits="userSpaceOnUse">
      <stop offset="0" stop-color="#ffffff" />
      <stop offset="0.12" stop-color="#f8fafc" />
      <stop offset="0.6" stop-color="#dfe5ec" stop-opacity="0.82" />
      <stop offset="1" stop-color="#dfe5ec" stop-opacity="0.45" />
    </linearGradient>
    <linearGradient id="mSpillL" x1="{_f(fx0 - bleed)}" y1="0" x2="{_f(fx0)}" y2="0" gradientUnits="userSpaceOnUse">
      <stop offset="0" stop-color="#ffffff" stop-opacity="0" />
      <stop offset="1" stop-color="#ffffff" stop-opacity="0.16" />
    </linearGradient>
    <linearGradient id="mSpillR" x1="{_f(fx1 + bleed)}" y1="0" x2="{_f(fx1)}" y2="0" gradientUnits="userSpaceOnUse">
      <stop offset="0" stop-color="#ffffff" stop-opacity="0" />
      <stop offset="1" stop-color="#ffffff" stop-opacity="0.09" />
    </linearGradient>
    <linearGradient id="mFacetReflect" x1="0" y1="{_f(fb)}" x2="0" y2="{_f(fb + 12)}" gradientUnits="userSpaceOnUse">
      <stop offset="0" stop-color="#dfe5ec" stop-opacity="0.4" />
      <stop offset="1" stop-color="#dfe5ec" stop-opacity="0" />
    </linearGradient>
    <linearGradient id="mFaceReflect" x1="0" y1="{_f(side_bottom)}" x2="0" y2="62" gradientUnits="userSpaceOnUse">
      <stop offset="0" stop-color="#4a4a52" stop-opacity="0.5" />
      <stop offset="1" stop-color="#4a4a52" stop-opacity="0" />
    </linearGradient>
  </defs>

  <!-- Tile -->
  <rect width="64" height="64" rx="14" fill="url(#mTile)" />
  <rect x="0.5" y="0.5" width="63" height="63" rx="13.5" fill="none" stroke="#ffffff" stroke-opacity="0.07" />

  <!-- Floor reflection -->
  <g clip-path="url(#mTileClip)">
    <polygon points="{refl_left}" fill="url(#mFaceReflect)" />
    <polygon points="{refl_right}" fill="url(#mFaceReflect)" opacity="0.55" />
    <rect x="{_f(fx0)}" y="{_f(fb)}" width="{_f(2 * h)}" height="12" fill="url(#mFacetReflect)" />
  </g>

  <!-- Prism -->
  <polygon points="{left_face}" fill="url(#mLeft)" />
  <polygon points="{right_face}" fill="url(#mRight)" />
  <polygon points="{top_face}" fill="url(#mTop)" />

  <!-- Light: lit front facet, spilling softly onto the top and side faces -->
  <polygon points="{top_face}" fill="url(#mTopSpill)" />
  <polygon points="{left_bleed}" fill="url(#mSpillL)" />
  <polygon points="{right_bleed}" fill="url(#mSpillR)" />
  <rect x="{_f(fx0)}" y="{_f(ft)}" width="{_f(2 * h)}" height="{_f(HEIGHT)}" fill="url(#mFacet)" />
</svg>
"""


def find_browser() -> str:
    candidates = [
        Path(os.environ.get("ProgramFiles", r"C:\Program Files")) / "Google" / "Chrome" / "Application" / "chrome.exe",
        Path(os.environ.get("ProgramFiles(x86)", r"C:\Program Files (x86)")) / "Google" / "Chrome" / "Application" / "chrome.exe",
        Path(os.environ.get("LocalAppData", "")) / "Google" / "Chrome" / "Application" / "chrome.exe",
        Path(os.environ.get("ProgramFiles(x86)", r"C:\Program Files (x86)")) / "Microsoft" / "Edge" / "Application" / "msedge.exe",
        Path(os.environ.get("ProgramFiles", r"C:\Program Files")) / "Microsoft" / "Edge" / "Application" / "msedge.exe",
    ]
    for p in candidates:
        if p.exists():
            return str(p)
    sys.exit("Chrome or Edge not found.")


def render(browser: str, svg: str, work: Path, name: str):
    from PIL import Image

    svg = svg.replace('width="512" height="512"', f'width="{RENDER_PX}" height="{RENDER_PX}"', 1)
    html = work / f"{name}.html"
    html.write_text(
        "<!DOCTYPE html><html><head><style>html,body{margin:0;background:transparent;overflow:hidden}"
        f"svg{{display:block}}</style></head><body>{svg}</body></html>",
        encoding="utf-8",
    )
    png = work / f"{name}.png"
    subprocess.run(
        [browser, "--headless=new", "--disable-gpu", "--hide-scrollbars", "--force-device-scale-factor=1",
         "--default-background-color=00000000", f"--window-size={RENDER_PX},{RENDER_PX}",
         f"--user-data-dir={work / ('profile_' + name)}", f"--screenshot={png}", html.as_uri()],
        check=True, capture_output=True, timeout=90,
    )
    img = Image.open(png).convert("RGBA")
    img.load()
    if img.size != (RENDER_PX, RENDER_PX):
        sys.exit(f"Unexpected render size {img.size}.")
    return img


def main() -> None:
    try:
        from PIL import Image
    except ImportError:
        sys.exit("Pillow is required: pip install pillow")

    preview_only = "--preview" in sys.argv
    master_svg = build_svg(
        FACET_HALF_WIDTH["master"],
        "Master icon, generated by tools/render_icons.py: edit build_svg there and re-run instead.",
    )
    favicon_svg = build_svg(
        FACET_HALF_WIDTH["favicon"],
        "Small-size variant (wider lit facet for 16-32 px), generated by tools/render_icons.py.",
        nominal_size=None,
    )

    browser = find_browser()
    work = Path(tempfile.mkdtemp(prefix="monolith_icons_"))
    try:
        variants = {"normal": render(browser, master_svg, work, "normal")}
        for key in ("medium", "small"):
            variants[key] = render(browser, build_svg(FACET_HALF_WIDTH[key], key), work, key)
    finally:
        shutil.rmtree(work, ignore_errors=True)

    def sized(n: int):
        key = "small" if n <= 16 else "medium" if n <= 32 else "normal"
        return variants[key].resize((n, n), Image.LANCZOS)

    if preview_only:
        sheet = Image.new("RGBA", (16 + sum(n + 16 for n in [512] + ICO_SIZES[2:]), 544), (60, 60, 64, 255))
        x = 16
        for n in [512] + ICO_SIZES[2:]:
            sheet.alpha_composite(sized(n), (x, 16))
            x += n + 16
        out = Path(tempfile.gettempdir()) / "monolith_icon_preview.png"
        sheet.save(out)
        print(f"Preview written to {out}")
        return

    (LAUNCHER_DIR / "assets" / "monolith.svg").write_text(master_svg, encoding="utf-8")
    (LAUNCHER_DIR / "web" / "favicon.svg").write_text(favicon_svg, encoding="utf-8")
    sized(512).save(LAUNCHER_DIR / "assets" / "monolith.png", optimize=True)
    sized(256).save(LAUNCHER_DIR / "web" / "icon.png", optimize=True)
    ico_imgs = [sized(n) for n in ICO_SIZES]
    ico_path = LAUNCHER_DIR / "assets" / "monolith.ico"
    ico_imgs[0].save(ico_path, format="ICO", sizes=[(n, n) for n in ICO_SIZES], append_images=ico_imgs[1:])
    shutil.copyfile(ico_path, LAUNCHER_DIR / "web" / "favicon.ico")
    print("Icons regenerated.")


if __name__ == "__main__":
    main()
