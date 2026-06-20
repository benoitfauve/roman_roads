# Roman Roads Visualization

**Reproducing the Brilliant Maps Roman Empire Roads with Python**

This project started when I saw the [Roads of the Roman Empire map](https://brilliantmaps.com/roads-of-the-roman-empire/) by @researchremora and wondered: how do you create that striking glowing effect? Where does the data come from?

This repository documents the journey from curiosity to working code, teaching GeoPandas fundamentals along the way.

![Roman Roads Golden Glow](examples/phase1/roman_roads_golden_glow.png)

## What You'll Learn

- **Geospatial fundamentals** - Shapefiles, CRS, coordinate transformations
- **GeoPandas basics** - Loading, manipulating, and plotting geographic data
- **Visualization techniques** - Multi-pass rendering for glow effects
- **Image post-processing** - Using Pillow for Gaussian blur
- **High-resolution output** - Creating publication-quality maps

## Notebooks

Four notebooks that build on each other:

1. **[phase1_01_geopandas_basics.ipynb](notebooks/phase1_01_geopandas_basics.ipynb)** - Understanding shapefiles
2. **[phase1_02_golden_glow.ipynb](notebooks/phase1_02_golden_glow.ipynb)** - Multi-pass glow effect
3. **[phase1_04_final_style.ipynb](notebooks/phase1_04_final_style.ipynb)** - Matching the Brilliant Maps aesthetic

## Quick Start

### Installation

The environment is managed with [uv](https://docs.astral.sh/uv/) (`brew install uv`). Dependencies
are in `pyproject.toml`, exact versions in `uv.lock`.

```bash
uv sync
```

This creates `.venv/` in the project folder; no activation needed, prefix commands with `uv run`.

### Running the Notebooks

```bash
uv run jupyter lab
```

In VS Code, pick `.venv/bin/python` as the kernel. To run a notebook without the UI:

```bash
scripts/nbconvert_headless.sh notebooks/phase1_02_golden_glow.ipynb
```

Run in order: `phase1_01` → `phase1_02` → `phase1_04`

Format the code with `uv run black .` (settings in `pyproject.toml`).

### Data Required

Download the Harvard Dataverse Roman Roads dataset:

- [Roman Roads v2008 Shapefile](https://dataverse.harvard.edu/dataset.xhtml?persistentId=doi:10.7910%2FDVN%2FTI0KAU)

Place the files in `data/harvard/`:

```text
data/harvard/
├── roman_roads_v2008.shp
├── roman_roads_v2008.dbf
├── roman_roads_v2008.prj
├── roman_roads_v2008.shx
└── roman_roads_v2008.sbn
```

## Project Structure

```text
roman-roads/
├── notebooks/
│   ├── phase1_01_geopandas_basics.ipynb
│   ├── phase1_02_golden_glow.ipynb
│   └── phase1_04_final_style.ipynb
├── data/
│   └── harvard/
│       └── roman_roads_v2008.*             # 7,154 segments
├── examples/
│   └── phase1/                             # Generated outputs
├── pyproject.toml
├── uv.lock
└── README.md
```

## Data Sources & Attribution

**Original inspiration:**
- [Terence (@researchremora) on X](https://x.com/researchremora/status/1710725613202378943) - "Roads that glow as they should" using rayshader
- [Brilliant Maps - Roads of the Roman Empire](https://brilliantmaps.com/roads-of-the-roman-empire/), sharing the map by @researchremora

**Roman roads data (choose one):**
1. **Harvard Dataverse** (v2008, 7,154 segments) - Current default
   - [Download](https://dataverse.harvard.edu/dataset.xhtml?persistentId=doi:10.7910/DVN/TI0KAU)
2. **AWMC - Barrington Atlas** (alternative source)
   - [GitHub geodata](https://github.com/AWMC/geodata)
   - [Project Mercury](https://projectmercury.eu/datasets/)
3. **Itiner-e** (2024, high-resolution) - Future / Phase 3
   - [Itiner-e.org](https://itiner-e.org/) - Most comprehensive dataset

**Additional resources:**
- [ORBIS](https://orbis.stanford.edu) - Stanford's geospatial network model
- [Pleiades](https://pleiades.stoa.org) - Ancient places gazetteer

## Visualization Techniques

### Multi-Pass Glow Effect

The signature "neon" look comes from plotting the same data multiple times with progressively narrower linewidths and varying opacity:

```python
# Wide, transparent outer glow
roads.plot(ax=ax, linewidth=4.5, color='#FF6347', alpha=0.08)
# ... intermediate layers ...
# Narrow, bright core
roads.plot(ax=ax, linewidth=0.8, color='#FFFF99', alpha=0.95)
```

### Pillow Blur Compositing

For softer, photographic-quality halos:

```python
from PIL import Image, ImageFilter

img = Image.open('glow.png')
blurred = img.filter(ImageFilter.GaussianBlur(radius=10))
result = Image.blend(blurred, img, alpha=0.6)
```

## Notes

- The dataset is a compilation from multiple sources - suitable for visualization but use cautiously for historical research
- CRS transformations may result in ~1km positional variance
- For best results with glow effects, use high DPI (600+)

## Development

See [dev-plan.md](dev-plan.md) for future directions (accuracy checking, better datasets, Python library).

## License

MIT License - see [LICENSE](LICENSE) file.

Data source has its own license - check [Harvard Dataverse](https://dataverse.harvard.edu/dataset.xhtml?persistentId=doi:10.7910%2FDVN%2FTI0KAU).




