"""Check that the web app data has no geometric drift from the source datasets.

The pipeline (web/pipeline/build.ts) reprojects with proj4 in TypeScript. This script redoes the
reprojection independently with GeoPandas/pyproj from the raw files in data/, and compares every
vertex of the app's JSON with the source, both ways:
  - each output vertex must sit on a source vertex (nothing moved or invented),
  - each source vertex must be in the output (nothing dropped or simplified).

Run from the repo root, after `npm run data` in web/:
    uv run python scripts/check_web_geometry.py
Prints [OK] or [FAIL] per dataset and exits 1 on any failure.
"""

import gzip
import json
import sys
from pathlib import Path

import geopandas as gpd
import numpy as np
import pandas as pd
import shapely
from pyproj import CRS

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "data"
APP = ROOT / "web" / "public" / "data"
TOL_M = 1.0  # maximum allowed distance between an output vertex and its source vertex
# DARMC 2008 shapefile: Lambert Conformal Conic on ED50 (International 1924), as in build.ts.
HARVARD_CRS = CRS.from_proj4(
    "+proj=lcc +lat_1=43 +lat_2=62 +lat_0=30 +lon_0=10 +x_0=0 +y_0=0 +ellps=intl "
    "+towgs84=-87,-98,-121,0,0,0,0 +units=m +no_defs"
)


def haversine_m(a: np.ndarray, b: np.ndarray) -> np.ndarray:
    """Great-circle distance in metres between two (n, 2) arrays of lon/lat."""
    lon1, lat1, lon2, lat2 = map(np.radians, (a[:, 0], a[:, 1], b[:, 0], b[:, 1]))
    s = (
        np.sin((lat2 - lat1) / 2) ** 2
        + np.cos(lat1) * np.cos(lat2) * np.sin((lon2 - lon1) / 2) ** 2
    )
    return 2 * 6371008.8 * np.arcsin(np.minimum(1, np.sqrt(s)))


def coords_of(geoms) -> np.ndarray:
    """All vertices of a sequence of shapely geometries, as an (n, 2) lon/lat array."""
    return shapely.get_coordinates(np.asarray(list(geoms), dtype=object))


def nearest_m(points: np.ndarray, targets: np.ndarray) -> np.ndarray:
    """For each point, distance in metres to the nearest target point."""
    tree = shapely.STRtree(shapely.points(targets))
    idx, _ = tree.query_nearest(shapely.points(points), return_distance=True, all_matches=False)
    out = np.empty(len(points))
    out[idx[0]] = haversine_m(points[idx[0]], targets[idx[1]])
    return out


def report(name: str, out_xy: np.ndarray, src_xy: np.ndarray, both_ways: bool = True) -> bool:
    """Compare output vertices with source vertices, print one line, return True if within TOL_M."""
    moved = nearest_m(out_xy, src_xy)
    ok = moved.max() <= TOL_M
    msg = f"{len(out_xy):,} output vertices, max {moved.max():.3f} m from a source vertex"
    if both_ways:
        dropped = nearest_m(src_xy, out_xy)
        ok = ok and dropped.max() <= TOL_M
        msg += f"; {len(src_xy):,} source vertices, max {dropped.max():.3f} m from an output vertex"
    print(f"{'[OK]' if ok else '[FAIL]'} {name}: {msg}")
    return ok


def app_lines(name: str) -> np.ndarray:
    feats = json.loads((APP / name).read_text(encoding="utf-8"))["features"]
    return np.array([c for f in feats for c in f["geometry"]["coordinates"]], dtype=float)


def main() -> int:
    results = []

    # Itiner-e static 2024, declared EPSG:3395
    it = gpd.read_file(DATA / "itinere" / "itinere_roads.geojson").to_crs(4326)
    it_xy = coords_of(it.geometry)
    results.append(report("itinere.json", app_lines("itinere.json"), it_xy))

    # graph nodes are road ends (first end seen within the 150 m snap), so each must be a source vertex
    nodes = np.array(
        json.loads((APP / "graph.json").read_text(encoding="utf-8"))["nodes"], dtype=float
    )
    results.append(report("graph.json nodes", nodes, it_xy, both_ways=False))

    # DARMC 2008
    hv = gpd.read_file(DATA / "harvard" / "roman_roads_v2008.shp").set_crs(
        HARVARD_CRS, allow_override=True
    )
    results.append(
        report("harvard.json", app_lines("harvard.json"), coords_of(hv.to_crs(4326).geometry))
    )

    # cities: Pleiades representative points (or the seed position when there is no Pleiades match)
    cities = json.loads((APP / "cities.json").read_text(encoding="utf-8"))
    with gzip.open(
        DATA / "pleiades" / "pleiades-places-latest.csv.gz", "rt", encoding="utf-8"
    ) as f:
        pl = pd.read_csv(f, usecols=["id", "reprLat", "reprLong"], dtype={"id": str})
    pl = pl.dropna().set_index("id")
    matched = [c for c in cities if c["pleiades"]]
    out_xy = np.array([[c["lon"], c["lat"]] for c in matched])
    src_xy = pl.loc[[c["pleiades"] for c in matched], ["reprLong", "reprLat"]].to_numpy(dtype=float)
    d = haversine_m(out_xy, src_xy)
    ok = d.max() <= TOL_M
    unmatched = len(cities) - len(matched)
    print(
        f"{'[OK]' if ok else '[FAIL]'} cities.json: {len(matched)} cities, max {d.max():.3f} m from Pleiades "
        f"({unmatched} without a Pleiades match use their seed position)"
    )
    results.append(ok)

    # Natural Earth land (only polygons near the empire are kept, so check output -> source only)
    land = gpd.read_file(DATA / "naturalearth" / "ne_50m_land.geojson")
    results.append(
        report("land.json", app_lines_polygons(), coords_of(land.geometry), both_ways=False)
    )

    return 0 if all(results) else 1


def app_lines_polygons() -> np.ndarray:
    feats = json.loads((APP / "land.json").read_text(encoding="utf-8"))["features"]
    return np.array(
        [c for f in feats for ring in f["geometry"]["coordinates"] for c in ring], dtype=float
    )


if __name__ == "__main__":
    sys.exit(main())
