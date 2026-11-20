# Viae: Roman roads, eleven ways

Static web app on GitHub Pages: eleven views of the Roman road network, from the phase 1 glow map to network maths. TypeScript, Vite, MapLibre GL JS; no backend, no API keys.

| Key | Mode               | What it shows                                                               |
| --- | ------------------ | --------------------------------------------------------------------------- |
| 1   | Glow               | Phase 1 neon look in WebGL, by certainty or main roads only                 |
| 2   | 2008 vs 2025       | Swipe between DARMC 2008 and Itiner-e 2025, highlight what is new           |
| 3   | Travel wave        | Dijkstra from a city, light spreading at foot, cart, horse or courier speed |
| 4   | Time warp          | Time-distance cartogram: radius = travel time from the chosen city          |
| 5   | Metro map          | Automatic octilinear schematic, morphing from geography                     |
| 6   | Network X-ray      | Betweenness centrality, bridges, degree distribution                        |
| 7   | Break the empire   | Percolation: random vs most-central-first road removal                      |
| 8   | Peutinger scroll   | The empire as a long parchment strip, Tabula roads in red                   |
| 9   | Ride the road      | Camera along the shortest route over 3D terrain, Roman miles                |
| 0   | Roman under modern | Overlay on today's streets or satellite, nearest Roman road to you          |
| T   | Build-up           | Dated segments appearing year by year                                       |

`/` or Ctrl+K searches cities and modes, `?` opens sources and credits, `P` hides the panel, `C` the city names. Global switches at the bottom left (all map modes): basemap none / streets / satellite (`B`), 2008 DARMC roads coloured by source map scale (`O`). The URL keeps the mode, origin city and speed (`#wave/lutetia/30`).

## Run locally

```bash
cd web
npm ci
npm run data:download   # raw datasets into ../data (about 90 MB, cached)
npm run data            # pipeline: ../data -> public/data (about 10 s)
npm run dev             # http://localhost:5173/roman_roads/
```

`BASE=/ npm run dev` serves at the root instead. `npm run build` writes `dist/`; `npm run lint` runs eslint and prettier.

## Layout

```
pipeline/   Node data pipeline (tsx): reprojection, graph build, metrics, metro layout
  build.ts    Itiner-e (EPSG:3395) and DARMC (Lambert conformal conic, ED50) to WGS84,
              endpoint snapping + T-junction splits, Brandes betweenness, bridges,
              percolation curves, "new in 2025" diff, city matching against Pleiades
  metro.ts    relative neighbourhood graph between cities, line chaining, octilinear relaxation
  cities.ts   curated city list
src/
  lib/graph.ts  CSR graph, Dijkstra, Brandes, union-find, seeded PRNG (shared by pipeline and app)
  modes/*.ts    one file per mode
  canvas.ts     pan / zoom canvas for the warp, metro and Peutinger modes
scripts/    data download; copy of the previews and Folium maps for the gallery and how-it-works pages
index.html         the app
gallery.html       phase 1 renders
how-it-works.html  the learning page: map data basics, glow, alignment, the pipeline
```

Data files in `public/data` (generated, not in git): `itinere.json` 25.4 MB (8.0 MB gzip, full resolution: no simplification, 6 decimals), `graph.json`, `metrics.json`, `metro.json`, `harvard.json` (loaded only by the compare mode), `land.json`, `cities.json`.

Check that the app data has no drift from the sources (independent reprojection with pyproj, every vertex compared both ways, 1 m tolerance), from the repo root after `npm run data`:

```bash
uv run python scripts/check_web_geometry.py
```

## Data and credits

- Itiner-e: Brughmans, de Soto, Pažout, Bjerregaard Vahlstrup (2024), [itiner-e.org](https://itiner-e.org); de Soto et al. (2025), Scientific Data 12, 1731, [doi:10.1038/s41597-025-06140-z](https://doi.org/10.1038/s41597-025-06140-z); static version [doi:10.5281/zenodo.17122148](https://doi.org/10.5281/zenodo.17122148). CC BY 4.0.
- DARMC Roman Road Network (version 2008), McCormick et al., [doi:10.7910/DVN/TI0KAU](https://doi.org/10.7910/DVN/TI0KAU). CC BY-NC 3.0: non-commercial use only, which applies to the compare mode and the phase 1 gallery.
- Pleiades (CC BY 3.0), Natural Earth (public domain), Esri basemaps, Mapzen terrarium terrain tiles.
- Prior work and inspiration listed in the app's About dialog: Itiner-e's own route finder, ORBIS, Omnes Viae, Sasha Trubetskoy's subway map, the @researchremora map that started this project.
