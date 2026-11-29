#!/usr/bin/env bash
# Downloads the raw datasets used by the web pipeline into ../data (kept out of git).
# Sources and licences: see ../DATA_SOURCES.md and the About dialog of the app.
set -euo pipefail
mkdir -p "$(dirname "$0")/../../data"
cd "$(dirname "$0")/../../data"
UA="viae-data-script (github.com/benoitfauve/roman_roads)"

fetch() { # url dest
  if [[ -s "$2" ]]; then echo "[OK] $2 (cached)"; return; fi
  mkdir -p "$(dirname "$2")"
  curl -fsSL -A "$UA" -o "$2.part" "$1" && mv "$2.part" "$2" && echo "[OK] $2"
}

# Itiner-e static version 2024 (de Soto et al. 2025), CC BY 4.0
fetch "https://zenodo.org/api/records/17122148/files/itinere_roads.geojson/content" itinere/itinere_roads.geojson

# DARMC Roman Road Network (version 2008), Harvard Dataverse, CC BY-NC 3.0
DV="https://dataverse.harvard.edu/api"
if [[ ! -s harvard/roman_roads_v2008.shp ]]; then
  mkdir -p harvard
  curl -fsSL -A "$UA" "$DV/datasets/:persistentId/?persistentId=doi:10.7910/DVN/TI0KAU" |
    python3 -c 'import json,sys; [print(f["dataFile"]["id"], f["dataFile"]["filename"]) for f in json.load(sys.stdin)["data"]["latestVersion"]["files"]]' |
    while read -r id name; do fetch "$DV/access/datafile/$id?format=original" "harvard/$name"; done
else
  echo "[OK] harvard (cached)"
fi

# Pleiades places, CC BY 3.0
fetch "https://atlantides.org/downloads/pleiades/dumps/pleiades-places-latest.csv.gz" pleiades/pleiades-places-latest.csv.gz

# Natural Earth 1:50m land, public domain
fetch "https://raw.githubusercontent.com/nvkelso/natural-earth-vector/v5.1.2/geojson/ne_50m_land.geojson" naturalearth/ne_50m_land.geojson
