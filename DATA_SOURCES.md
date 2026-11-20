# Data sources

## Roads

| Dataset | Content | Used by | Licence |
|---|---|---|---|
| [Itiner-e](https://itiner-e.org), static version 2024 ([Zenodo](https://doi.org/10.5281/zenodo.17122148)) | 14,769 segments, 298,961 km, World Mercator (EPSG:3395); certainty, slope and dates per segment | the web map, notebook 02, `scripts/glow.py` | CC BY 4.0 |
| [DARMC Roman Road Network, version 2008](https://doi.org/10.7910/DVN/TI0KAU) (Harvard Dataverse) | 7,154 lines, 190,492 km, Lambert conformal conic on the ED50 datum | notebook 01, the 2008 views of the web map | CC BY-NC 3.0 (non-commercial) |

Itiner-e gives each segment a certainty level: certain, conjectured or hypothetical. DARMC 2008 was traced from maps at 1:150,000 to 1:1,000,000 and is often kilometres off (notebook 02).

Not used here, listed for reference: the Barrington Atlas roads of the Ancient World Mapping Center ([AWMC geodata on GitHub](https://github.com/AWMC/geodata)) and [Project Mercury](https://projectmercury.eu/datasets/).

## Other data

- [Pleiades](https://pleiades.stoa.org) places (CC BY 3.0): city names and positions.
- [Natural Earth](https://www.naturalearthdata.com) 1:50m land (public domain): the land under the roads in the web map.

## Download

```bash
cd web
npm run data:download   # Itiner-e, DARMC, Pleiades, Natural Earth into ../data
```

Files land in `data/itinere/`, `data/harvard/`, `data/pleiades/` and `data/naturalearth/`, outside git. The older `scripts/download_data.py` prints the manual steps for DARMC and the Itiner-e links, and can fetch the AWMC roads.

## Shapefiles in short

The DARMC data is a shapefile: several files with the same base name.

| File | Holds | Needed |
|---|---|---|
| `.shp` | geometry | yes |
| `.shx` | index of the geometry | yes |
| `.dbf` | attributes | yes |
| `.prj` | coordinate system | yes, or the coordinates mean nothing |
| `.sbn`, `.sbx`, `.cpg`, `.xml` | spatial index, text encoding, metadata | no |

GeoPandas reads them all from the `.shp` path:

```python
import geopandas as gpd

roads = gpd.read_file("data/harvard/roman_roads_v2008.shp")
print(len(roads), roads.crs.name)  # 7154 Europe_Lambert_Conformal_Conic
```

## Inspiration

- **Terence Teo (@researchremora)**: "Yet another road map of the Roman Empire. But this time, the roads glow as they should. 😎", made with rayshader (R), posted on 7 October 2023, 18:35 UTC, on [X](https://x.com/researchremora/status/1710725613202378943) and [Instagram](https://www.instagram.com/p/CyG50JtxleN/).
- **Brilliant Maps** shared that map as [Roads of the Roman Empire](https://brilliantmaps.com/roads-of-the-roman-empire/).
- **Sasha Trubetskoy**: [Roman roads in the style of a subway map](https://sashamaps.net/maps/roman-roads-index/) (2017), the hand-drawn original that the metro mode tries to generate automatically.

## Tiles

- OpenStreetMap standard tiles, © OpenStreetMap contributors (ODbL); requests identify the project, per the [tile usage policy](https://operations.osmfoundation.org/policies/tiles/). The notebooks download them on demand and cache them in `data/tiles/`.
- Esri World Dark Gray Canvas, under the glow web map of notebook 01 (Tiles © Esri).
- Terrarium elevation tiles, [AWS open data terrain tiles](https://registry.opendata.aws/terrain-tiles/) (Mapzen; sources include SRTM, GMTED2010, ETOPO1), loaded live by the Ride mode of the web map.

## How to cite

- **Itiner-e**: de Soto, P., Pažout, A., Brughmans, T. et al. (2025). "Itiner-e: A high-resolution dataset of roads of the Roman Empire". Scientific Data 12, 1731, [doi:10.1038/s41597-025-06140-z](https://doi.org/10.1038/s41597-025-06140-z). Data: [doi:10.5281/zenodo.17122148](https://doi.org/10.5281/zenodo.17122148).
- **DARMC**: McCormick, M. et al. "Roman Road Network (version 2008)". Harvard Dataverse, [doi:10.7910/DVN/TI0KAU](https://doi.org/10.7910/DVN/TI0KAU).
- **Pleiades**: [pleiades.stoa.org](https://pleiades.stoa.org).
