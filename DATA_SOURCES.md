# Roman Roads Data Sources - Complete Guide

## Original Inspiration Sources

### Primary Visual Inspiration

**Terence (@researchremora)** created the "roads that glow" visualization:
- Tweet: https://x.com/researchremora/status/1710725613202378943
- Quote: "Yet another road map of the Roman Empire. But this time, the roads glow as they should. 😎"
- Tool: rayshader (R package)
- Date: October 2023

**Brilliant Maps** shared the map as "Roads of the Roman Empire":
- https://brilliantmaps.com/roads-of-the-roman-empire/

**Sasha Trubetskoy**: the Roman roads as a subway-style map

## Data Sources (Ranked by Ease of Use)

### 1. Harvard Dataverse (Current Default) ⭐

**Pros:**
- Well-documented
- Widely used
- 7,154 road segments
- Stable URL

**Cons:**
- Requires manual download (no direct API)
- Somewhat dated (2008)

**Download:**
1. Visit: https://dataverse.harvard.edu/dataset.xhtml?persistentId=doi:10.7910/DVN/TI0KAU
2. Click "Access Dataset" → "Original Format ZIP"
3. Extract to `data/harvard/`

**What you get:**
```
roman_roads_v2008.shp     # Geometry (REQUIRED)
roman_roads_v2008.dbf     # Attributes (REQUIRED)
roman_roads_v2008.prj     # CRS info (REQUIRED)
roman_roads_v2008.shx     # Spatial index (REQUIRED)
roman_roads_v2008.sbn     # Spatial index binary (optional but included)
```

### 2. AWMC - Ancient World Mapping Center

**Barrington Atlas Roads** - The original scholarly source

**Pros:**
- Academic standard
- Based on Barrington Atlas
- Available on GitHub

**Cons:**
- Old direct URL is broken: ~~http://awmc.unc.edu/awmc/map_data/shapefiles/ba_roads/~~
- Need to use GitHub or Project Mercury

**Download options:**

**A) GitHub (automated):**
```bash
python scripts/download_data.py  # Option 2
# Downloads from: https://github.com/AWMC/geodata
```

**B) Manual from GitHub:**
1. Visit: https://github.com/AWMC/geodata
2. Navigate to: `cultural-data/ba_roads/`
3. Download: `ba_roads.shp`, `.dbf`, `.prj`, `.shx`
4. Place in: `data/awmc/`

**C) Project Mercury:**
- Visit: https://projectmercury.eu/datasets/
- Download Barrington Atlas roads
- Note: Focuses on road network topology

### 3. Itiner-e (2024) - Future / Phase 3 🚀

**The most comprehensive dataset** - Nearly doubles known Roman roads

**Pros:**
- Most recent (2024)
- Highest resolution
- 14,769 road segments (2x more than Harvard)
- Includes uncertainty levels
- Published in Nature Scientific Data

**Cons:**
- Large file (~30+ MB)
- More complex (needs filtering by certainty)
- Overkill for basic visualization

**Download:**
- Primary: https://itiner-e.org/route-segments/download
- Zenodo: (check itiner-e.org for latest link)
- Paper: https://www.nature.com/articles/s41597-025-06140-z

**Planned for Phase 3** - Will include Python library to work with this dataset

## Understanding Shapefiles

### What Files Are Needed?

A "shapefile" is **not one file** - it's a collection:

#### ABSOLUTELY REQUIRED
```
.shp - The geometries (lines, points, polygons)
.shx - Spatial index (helps find features)
.dbf - Attribute table (names, metadata)
```

#### STRONGLY RECOMMENDED
```
.prj - Coordinate Reference System
       WITHOUT THIS: You won't know what coordinates mean!
       WITH THIS: GeoPandas knows how to map it correctly
```

#### OPTIONAL
```
.sbn/.sbx - Spatial index (binary, can regenerate)
.cpg - Character encoding
.xml - Metadata
```

### Can You Use Just .shp?

**No!** The `.shp` file alone is useless. Minimum you need:
- `.shp` (geometry)
- `.shx` (index)
- `.dbf` (attributes)

**Best practice:** Keep all files together. GeoPandas needs them all to work correctly.

### Example: Loading a Shapefile

```python
import geopandas as gpd

# GeoPandas finds all associated files automatically
# Just point to the .shp file:
roads = gpd.read_file("data/harvard/roman_roads_v2008.shp")

# Behind the scenes, it loads:
# - roman_roads_v2008.shp (geometry)
# - roman_roads_v2008.dbf (attributes)
# - roman_roads_v2008.prj (CRS)
# - roman_roads_v2008.shx (index)
```

## Automated Download Script

Use the provided script:

```bash
python scripts/download_data.py
```

**Options:**
1. Harvard Dataverse - Instructions for manual download
2. AWMC GitHub - Automatic download
3. Itiner-e - Information about Phase 3 dataset
4. Explain shapefile components
5. Show all information

## Which Dataset to Use?

### For Phase 1 (Learning/Tutorial): Harvard Dataverse ⭐
- Well-documented
- Manageable size
- Perfect for learning GeoPandas
- **Current default**

### For Better Accuracy: AWMC Barrington Atlas
- Academic standard
- Same as Project Mercury source
- Good balance of detail and usability

### For Phase 3 (Advanced): Itiner-e
- Most complete
- Latest research
- Best for serious analysis
- Includes uncertainty information

## Download Status Checklist

After downloading, verify you have:

```bash
ls -la data/harvard/
# Should see:
# roman_roads_v2008.shp
# roman_roads_v2008.dbf
# roman_roads_v2008.prj
# roman_roads_v2008.shx
# roman_roads_v2008.sbn (optional)
```

Test loading:
```python
import geopandas as gpd
roads = gpd.read_file("data/harvard/roman_roads_v2008.shp")
print(f"Loaded {len(roads)} road segments")
print(f"CRS: {roads.crs}")
```

Should output:
```
Loaded 7,154 road segments
CRS: PROJCS["Europe_Lambert_Conformal_Conic",...]
```

## Sources Summary

| Dataset | Segments | Year | Size | Phase | Download |
|---------|----------|------|------|-------|----------|
| Harvard | 7,154 | 2008 | ~3MB | 1 (current) | Manual |
| AWMC | ~7,000 | ~2008 | ~3MB | 1 (alternative) | GitHub |
| Itiner-e | 14,769 | 2024 | ~30MB | 3 (future) | Auto |

## Credits & Attribution

When using this data, cite:

**For Harvard Dataverse:**
- McCormick, Michael et al. "Roman Road Network (version 2008)"
- Harvard Dataverse, doi:10.7910/DVN/TI0KAU

**For AWMC:**
- Ancient World Mapping Center, University of North Carolina
- Barrington Atlas of the Greek and Roman World

**For Itiner-e (Phase 3):**
- Laignelet, A. et al. (2024)
- "Itiner-e: A comprehensive geodatabase of the Roman road network"
- Nature Scientific Data, doi:10.1038/s41597-025-06140-z

**Visual inspiration:**
- Terence Teo (@researchremora) - Rayshader visualization, shared by Brilliant Maps
- Sasha Trubetskoy - Roman roads as a subway-style map

---

**Need help?** Run `python scripts/download_data.py` for interactive assistance.
