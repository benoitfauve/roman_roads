# Notes: how to, and what we learned

Short notes, one technique each, written while building the phase 1 notebooks and the Viae web app. Each can grow into a page on the site. Numbers come from `web/public/data/metrics.json` (pipeline run of November 2026).

## 1. Reading a shapefile

A shapefile is several files with the same base name: `.shp` geometry, `.shx` index, `.dbf` attributes, `.prj` coordinate system, `.sbn` / `.sbx` spatial index. GeoPandas reads them all from the `.shp` path. Lesson: always read the `.prj`. The DARMC 2008 file is in Lambert conformal conic on the ED50 datum, not in degrees; ignoring the datum shift moves everything by about 100 m. Code: `web/pipeline/build.ts` (Harvard section), `notebooks/phase1_01_geopandas_basics.ipynb`.

## 2. Making a neon glow

Draw every road several times, wide and faint first, thin and bright last. Matplotlib: four `plot` passes with decreasing linewidth and increasing alpha. Pillow: rasterise the wide passes, Gaussian blur, composite under a sharp core. WebGL (MapLibre): four line layers on one source with `line-blur`, widths interpolated with zoom. Lesson: on a dark background, two passes already give most of the effect; the extra passes are for the halo at low zoom. Code: `web/src/map.ts` (`GLOW_PASSES`), `notebooks/phase1_02_golden_glow.ipynb`.

## 3. Comparing two datasets 17 years apart

DARMC 2008: 7,154 lines, 190,492 km. Itiner-e 2025: 14,769 segments, 298,961 km. First attempt: a 2025 segment is "new" when it runs more than 3 km from any 2008 road (125,193 km). Benoit spotted the flaw between Chartres and Orleans: roads flagged new had a parallel 2008 line a few km away, i.e. the same road drawn off by the 2008 data. Second version: sample every 1 km; "same" when a 2008 line is within 3 km, "shifted" when the nearest 2008 line within 8 km runs in the same direction (within 25 degrees), otherwise "new". Result: 181,981 km same, 26,447 km shifted, 90,533 km new. Lesson: with a source this imprecise, a distance threshold alone mixes alignment error with real additions; direction helps, and it is still a heuristic, not a road-by-road match. Code: `build.ts`, "2025 vs 2008 matching".

## 4. Putting 15,000 roads on a static site

The phase 1 Folium pages inline the GeoJSON: 5 MB per page. A first version simplified the roads (Douglas-Peucker, about 90 m) and rounded to 4 decimals: 7.8 MB of JSON, 1.9 MB gzipped, but lines up to 88 m off the source, enough to miss a dirt track on a satellite view. The app now keeps the source geometry (6 decimals, about 0.1 m) and short property names: 25.4 MB, 8.0 MB gzipped. Simplifying at 1 to 2 m would only save 2%: the vertices are real detail. `scripts/check_web_geometry.py` redoes the reprojection with pyproj and compares every vertex with the source, both ways. Lesson: name the files `.json`, not `.geojson`; some static hosts do not compress unknown types. Next step if size matters: PMTiles, one file served with HTTP range requests.

## 5. Turning lines into a graph

Each road segment becomes an edge between its two end points. End points within 20 m are merged; an end point that touches the middle of another road splits it (29 T-junctions). Result: 10,064 junctions, 14,798 edges, 13 connected components (the main one holds 89.5% of junctions; Britain and Sicily are separate, no sea crossings). The tolerance was 150 m at first, which also merged ends that may be separate on purpose; 1 m (exact ends only) cut Singidunum off the Danube road, where two road ends sit 13 m apart, and dropped it from 4th to 707th in betweenness. Notebook 02 counts the gaps. Lesson: count components before anything else, it tells you whether the snapping works, then look at the places whose rank jumps.

## 6. Travel-time maps

Dijkstra from the chosen city, edge cost = length / passability (Itiner-e slope factor, 0.16 to 1), divided by a speed in km per day. Lutetia to Roma: 1,385 km, about 50 days on foot. The animation only needs the arrival time of each road; MapLibre feature state plus a paint expression on `time - arrival` does the rest. Code: `web/src/lib/graph.ts`, `web/src/modes/wave.ts`.

## 7. Do all roads lead to Rome?

Betweenness centrality with Brandes' algorithm, exact, on the graph with chains of two-road junctions contracted (8,381 nodes, 13,115 edges, about 6 s in Node). Top junctions: Sirmium, Singidunum, Naissus. Constantinople ranks 43rd of 7,545, Rome 959th. Lesson: Rome is at the end of a peninsula and the graph has no sea routes; the result says more about the Balkan corridor than about Rome. Compare with Pažout, Brughmans, de Soto et al. (2026), Nature Communications, doi:10.1038/s41467-026-75453-3: their graph has 10,516 nodes, 14,901 edges, 13 components; edge betweenness with igraph, cost = travel time from Tobler's hiking function `v = 6 exp(-3.5 |s + 0.05|)` km/h on the average slope of each segment; ferries at the Bosporus and Dardanelles. Results agree in broad strokes (coastal and Balkan corridor, Byzantium central, Rome off the main path). Itiner-e ships `Avg_Slope` (degrees) per segment, so the Tobler cost is computed directly (gradient = tan of the slope). Result: Spearman rank correlation 0.959 between the passability and Tobler edge rankings; Constantinople #43 in both, Rome #959 (passability) vs #919 (Tobler). The cost model barely matters at this scale; the graph does. The X-ray mode has a toggle. Their robustness test (randomly drop uncertain segments with probability 0.2, 100 runs) is a good addition to note 8.

## 8. Cutting roads

Percolation: remove segments in some order and track the largest connected piece. Computing it in reverse (add edges back with union-find) gives the whole curve in one pass. Random removal of 10% (one random order, seed 42): largest piece 85% of junctions. Most-central-first: 39%. At 20%: 34% vs 15%. Bridges (Tarjan): 858 segments, 10,810 km (to check on the map: many look like dead ends).

## 9. A metro map without drawing it

Stations: 80 cities matched to Pleiades. Link two cities when the shortest road between them does not pass within 10 km of a third (relative neighbourhood pruning keeps 100 of 258 candidate links). Chain links into lines by the smallest turn, name a line after the most common road name along it (Via Egnatia, Watling Street). Layout: relaxation that pulls each link to the nearest multiple of 45 degrees, with repulsion between stations and a weak spring to the real position. Lesson: the result reads as a metro map at once; label collisions are the remaining hard part, as for any automatic map.

## 10. Faking an old map

Peutinger scroll: keep longitude, squash latitude by about 6, parchment from a gradient plus per-pixel noise, sea as a green wash, roads cited on the Tabula in red (75,426 km in Itiner-e's itinerary field). Lesson: Iberia and most of Britain have no Tabula roads in the data, because the westernmost sheet of the scroll is lost.

## 11. How well do the old and new roads line up?

Seen on a phase 1 Folium map around Chartres: the 2008 roads meet 1 to 2 km west of the city and run beside the modern N10 and D935 instead of under them. Measured as the distance from each city's Pleiades position to the nearest junction of three or more roads:

| City | 2008 (DARMC) | 2025 (Itiner-e) |
|---|---|---|
| Autricum (Chartres) | 4.4 km | 0.0 km |
| Lutetia (Paris) | 3.8 km | 0.8 km |
| Burdigala (Bordeaux) | 5.6 km | 0.2 km |
| Lugdunum (Lyon) | 0.2 km | 0.5 km |
| Eboracum (York) | 0.4 km | 0.1 km |

The offsets point in all directions (median shift about 0.5 km), so it is not a projection or datum error in the pipeline; it is the precision of the source. DARMC traced the Barrington Atlas at 1:500,000 to 1:1,000,000 (its `SOURCE` field: 150K, 500K, 1M, TIB), where 1 mm of paper is 0.5 to 1 km, and its readme says it is "not intended for high-resolution spatial analysis". Itiner-e is much closer, but only 2.7% of it is "certain" (within 50 m in mountains, 200 m in plains). The app's compare mode has an overlay on a modern basemap with the 2008 lines coloured by source scale.

## 12. Dates in the data

DARMC 2008 has no dates (its `PERIOD` field is empty). Itiner-e has a start date (`Lower_Date`) and an end-of-use date (`Upper_Date`), each with an error span, but few roads carry them: 477 start dates, 198 end dates (9999 = unknown in the static release, although the field description says 0). 3,191 segments have a construction period in text ("Claudius (46 CE)", "Trajan (98-117 CE)"); parsing the first year gives 2,820 more start dates (`web/pipeline/dates.ts`, with tests). The build-up mode uses both, and turns roads dark red after their end date.
