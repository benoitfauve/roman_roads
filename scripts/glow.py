"""Render the whole road network as a glowing picture.

Draws the roads several times with Matplotlib (wide and faint first, thin and bright last), then
adds a soft halo with a Pillow blur. Colours and widths were tuned by eye.

Run from the repository root:
    .venv/bin/python scripts/glow.py              # Itiner-e 2025
    .venv/bin/python scripts/glow.py --data darmc # DARMC 2008

Writes the full-size PNGs to examples/notebooks/ (local only) and two JPEG previews under 1 MB to
examples/previews/ (used by the "how it works" page).
"""

import argparse
from pathlib import Path

import geopandas as gpd
import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt  # pylint: disable=wrong-import-position
from PIL import Image, ImageFilter  # pylint: disable=wrong-import-position

ROOT = Path(__file__).resolve().parent.parent
SOURCES = {
    "itinere": ROOT / "data/itinere/itinere_roads.geojson",
    "darmc": ROOT / "data/harvard/roman_roads_v2008.shp",
}
OUT = ROOT / "examples/notebooks"
PREVIEWS = ROOT / "examples/previews"
BACKGROUND = "#0a0a0a"
PASSES = [  # (line width, colour, opacity), outer halo first
    (4.5, "#FF6347", 0.08),
    (3.5, "#FF8C00", 0.12),
    (2.5, "#FFA500", 0.18),
    (1.8, "#FFD700", 0.30),
    (1.2, "#FFFF00", 0.50),
    (0.8, "#FFFF99", 0.95),
]


def save_preview(png: Path, name: str, width: int = 1600) -> None:
    """Save a small JPEG copy of a render, for the web page."""
    img = Image.open(png).convert("RGB")
    img.thumbnail((width, width))
    img.save(PREVIEWS / name, quality=82)
    print(f"[OK] {PREVIEWS / name}: {(PREVIEWS / name).stat().st_size / 1e3:.0f} kB")


def render(data: str) -> None:
    """Write the line-pass glow and the soft glow for one dataset."""
    OUT.mkdir(parents=True, exist_ok=True)
    PREVIEWS.mkdir(parents=True, exist_ok=True)
    roads = gpd.read_file(SOURCES[data]).to_crs(3857)  # Web Mercator: the usual map look

    fig, ax = plt.subplots(figsize=(20, 12), dpi=200, facecolor=BACKGROUND)
    ax.set_facecolor(BACKGROUND)
    for width, colour, alpha in PASSES:
        roads.plot(ax=ax, linewidth=width, color=colour, alpha=alpha)
    ax.set_axis_off()
    sharp_png = OUT / f"{data}_golden_glow.png"
    fig.savefig(sharp_png, facecolor=BACKGROUND, bbox_inches="tight", pad_inches=0)
    plt.close(fig)
    save_preview(sharp_png, f"{data}_golden_glow.jpg")

    # Soft halo: blur the picture and mix it back under the sharp one (40% blur, 60% sharp)
    sharp = Image.open(sharp_png).convert("RGB")
    soft = Image.blend(sharp.filter(ImageFilter.GaussianBlur(radius=10)), sharp, alpha=0.6)
    soft_png = OUT / f"{data}_soft_glow.png"
    soft.save(soft_png)
    save_preview(soft_png, f"{data}_soft_glow.jpg")


def main() -> None:
    """Parse the arguments and render."""
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--data", choices=sorted(SOURCES), default="itinere")
    render(parser.parse_args().data)


if __name__ == "__main__":
    main()
