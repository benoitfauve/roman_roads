# Roman Roads Visualisation

**Glowing maps of the Roman road network with Python, and Viae, a web map built on the same data**

This project started when I saw the [Roads of the Roman Empire map](https://brilliantmaps.com/roads-of-the-roman-empire/) by @researchremora and wondered: how do you create that striking glowing effect? Where does the data come from?

In here: two short notebooks where I learnt to read and draw the data in Python, a script for the glow pictures, and [Viae](https://benoitfauve.github.io/roman_roads/) (`web/`, on GitHub Pages), a web map with eleven views of the network and a page on how it works.

![The Roman road network as glowing lines](examples/previews/itinere_soft_glow.jpg)

## What You'll Learn

- **Geospatial fundamentals** - Shapefiles, CRS, coordinate transformations
- **GeoPandas basics** - Loading, manipulating, and plotting geographic data
- **Visualisation techniques** - Multi-pass rendering for glow effects
- **Web maps** - Folium (Leaflet) pages written from Python
- **Image post-processing** - Using Pillow for Gaussian blur
- **High-resolution output** - Creating publication-quality maps

## Notebooks

The notebooks are where I learn: written by hand, then tidied up with AI.

1. **[01_map_data_basics.ipynb](notebooks/01_map_data_basics.ipynb)**: on DARMC 2008, `read_file`, coordinate systems and datums, lengths and buffers in the right projection, the region near Paris on OpenStreetMap, a Folium web map with the glow
2. **[02_2025_data_and_alignment.ipynb](notebooks/02_2025_data_and_alignment.ipynb)**: the 2025 roads (World Mercator, length on the ellipsoid, certainty), then 2008 vs 2025: why they do not line up, measured at one crossing (La Maladrerie, Orgeres-en-Beauce), with both datasets on one web map

The full-network glow pictures come from `scripts/glow.py` (`uv run python scripts/glow.py`, about 15 s).

The first notebooks (`phase1_*`, January to May 2026) are in the git history.

## Viae, the web app

Live at [benoitfauve.github.io/roman_roads](https://benoitfauve.github.io/roman_roads/).

![Viae, the 2008 vs 2025 mode: DARMC 2008 on the left, Itiner-e 2025 on the right](examples/previews/viae_2008_vs_2025.jpg)

Viae is an interactive map of the 2025 road network (Itiner-e) in the browser, built with MapLibre and TypeScript in [`web/`](web/). Unlike the notebooks, it was mostly built by AI, with some human supervision and checks (for example, that the map keeps the source geometry). It has eleven modes:

| Mode | Shows |
|---|---|
| Glow | the neon look of the notebooks, live in WebGL, from the empire down to a single road |
| 2008 vs 2025 | swipe between the DARMC and Itiner-e networks |
| Roman under modern | the ancient roads over today's map, and the nearest Roman road to you |
| Build-up | roads with a known construction date appear year by year |
| Network X-ray | betweenness centrality: which roads carry the most shortest paths |
| Break the empire | cut roads at random or the most central first, and watch the network fall apart |
| Travel wave | light spreads from a city at walking, cart, horse or courier speed |
| Time warp | the map bends so that distance equals travel time |
| Ride the road | a camera follows the shortest road between two cities over 3D terrain |
| Metro map | the network as a subway diagram |
| Peutinger scroll | the empire as a long strip, in the manner of the Tabula Peutingeriana |

A Node pipeline (`web/pipeline/`) prepares the data once: it keeps the full source geometry, joins road ends within 20 m into junctions, and computes travel times, centrality and bridges. A second page, `how-it-works.html`, collects what the notebooks show.

Run it locally (Node 22, as in the CI):

```bash
cd web
npm install
npm run data:download   # DARMC, Itiner-e, Pleiades, Natural Earth into ../data
npm run data            # the pipeline: writes public/data
npm run dev             # http://localhost:5173/roman_roads/
```

It is published on GitHub Pages by `.github/workflows/pages.yml`.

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
scripts/nbconvert_headless.sh notebooks/01_map_data_basics.ipynb
```

Run in order: `01`, `02`. Notebook 02 also reads `web/public/data/`, written by `npm run data` in `web/`.

Format the code with `uv run black .` (settings in `pyproject.toml`).

### Data Required

`cd web && npm run data:download` fetches everything into `data/` (DARMC 2008, Itiner-e 2025, Pleiades, Natural Earth). OpenStreetMap tiles are downloaded by the notebooks and cached in `data/tiles/`.

The DARMC files, for example, land in `data/harvard/`:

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
roman_roads/
├── notebooks/
│   ├── 01_map_data_basics.ipynb
│   └── 02_2025_data_and_alignment.ipynb
├── data/                                   # downloaded, not in git
├── examples/
│   ├── previews/                           # small JPEGs written by the notebooks and glow.py
│   ├── maps/                               # Folium web maps written by the notebooks
│   └── phase1/                             # previews and maps from the first notebooks
├── web/                                    # Viae web map and the how-it-works page
├── notes/                                  # one note per technique
├── scripts/                                # glow pictures, download, headless run, geometry check
├── pyproject.toml
├── uv.lock
└── README.md
```

## Data Sources & Attribution

**Original inspiration:**
- Terence Teo (@researchremora), "Roads that glow as they should", made with rayshader, first posted on 7 October 2023 on [X](https://x.com/researchremora/status/1710725613202378943) and [Instagram](https://www.instagram.com/p/CyG50JtxleN/)
- [Brilliant Maps - Roads of the Roman Empire](https://brilliantmaps.com/roads-of-the-roman-empire/), sharing the map by @researchremora

**Roman roads data:**
1. **Itiner-e** (static version 2024, published 2025, high-resolution): the web map, notebook 02 and the glow pictures
   - [Itiner-e.org](https://itiner-e.org/), [Zenodo](https://doi.org/10.5281/zenodo.17122148)
2. **DARMC Roman Road Network** (version 2008, Harvard Dataverse, 7,154 lines): notebook 01 and the 2008 views of the web map
   - [Harvard Dataverse](https://dataverse.harvard.edu/dataset.xhtml?persistentId=doi:10.7910/DVN/TI0KAU)

Details, licences and download steps: [DATA_SOURCES.md](DATA_SOURCES.md).

**Additional resources:**
- [ORBIS](https://orbis.stanford.edu) - Stanford's geospatial network model
- [Pleiades](https://pleiades.stoa.org) - Ancient places gazetteer

## Notes

- The dataset is a compilation from multiple sources - suitable for visualisation but use cautiously for historical research
- Positions: the DARMC 2008 roads were traced from maps at 1:150,000 to 1:1,000,000 and are often kilometres off (3.4 km at La Maladrerie); Itiner-e is much closer (notebook 02). Reading the DARMC file without its 1950 datum adds about 170 m on top

## Licence

Code under the MIT licence, see [LICENSE](LICENSE). Each dataset keeps its own licence: Itiner-e CC BY 4.0, DARMC 2008 CC BY-NC 3.0 (non-commercial), Pleiades CC BY 3.0, Natural Earth public domain. See [DATA_SOURCES.md](DATA_SOURCES.md).
