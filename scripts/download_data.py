#!/usr/bin/env python3
"""
Download Roman roads datasets for the visualization project.

Sources:
- Harvard Dataverse (current): Roman roads v2008
- AWMC GitHub (alternative): Barrington Atlas roads
- Itiner-e (2025): high-resolution dataset, download links only
"""

import requests
from pathlib import Path
import zipfile
import sys


def download_file(url: str, dest: Path, desc: str = "file"):
    """Download a file with progress indication."""
    print(f"Downloading {desc}...")
    print(f"  From: {url}")
    print(f"  To: {dest}")

    response = requests.get(url, stream=True)
    response.raise_for_status()

    total_size = int(response.headers.get("content-length", 0))
    dest.parent.mkdir(parents=True, exist_ok=True)

    with open(dest, "wb") as f:
        downloaded = 0
        for chunk in response.iter_content(chunk_size=8192):
            f.write(chunk)
            downloaded += len(chunk)
            if total_size:
                percent = (downloaded / total_size) * 100
                print(f"  Progress: {percent:.1f}%", end="\r")

    print(f"\n  ✓ Downloaded {desc}")
    return dest


def download_harvard_dataverse():
    """
    Download Harvard Dataverse Roman Roads v2008.

    Note: Harvard Dataverse doesn't provide direct download URLs.
    Users need to manually download from:
    https://dataverse.harvard.edu/dataset.xhtml?persistentId=doi:10.7910/DVN/TI0KAU
    """
    print("\n" + "=" * 70)
    print("Harvard Dataverse - Roman Roads v2008")
    print("=" * 70)
    print("\nUnfortunately, Harvard Dataverse requires manual download.")
    print("\nSteps:")
    print(
        "1. Visit: https://dataverse.harvard.edu/dataset.xhtml?persistentId=doi:10.7910/DVN/TI0KAU"
    )
    print("2. Click 'Access Dataset' → 'Original Format ZIP'")
    print("3. Extract to: data/harvard/")
    print("\nFiles you should have:")
    print("  - roman_roads_v2008.shp")
    print("  - roman_roads_v2008.dbf")
    print("  - roman_roads_v2008.prj")
    print("  - roman_roads_v2008.shx")
    print("  - roman_roads_v2008.sbn")


def download_awmc_github():
    """
    Download AWMC geodata from GitHub (alternative source).

    The AWMC geodata collection is available on GitHub.
    This is the Barrington Atlas roads dataset.
    """
    print("\n" + "=" * 70)
    print("AWMC GitHub - Barrington Atlas Roads")
    print("=" * 70)

    # AWMC geodata repository
    base_url = "https://raw.githubusercontent.com/AWMC/geodata/master/cultural-data/ba_roads"

    files = ["ba_roads.shp", "ba_roads.dbf", "ba_roads.prj", "ba_roads.shx"]

    dest_dir = Path("data/awmc")
    dest_dir.mkdir(parents=True, exist_ok=True)

    try:
        for filename in files:
            url = f"{base_url}/{filename}"
            dest = dest_dir / filename
            download_file(url, dest, filename)

        print("\n✓ AWMC data downloaded successfully!")
        print(f"Location: {dest_dir.absolute()}")
        return True
    except Exception as e:
        print(f"\n✗ Error downloading AWMC data: {e}")
        print("\nAlternative: Clone the full repo:")
        print("  git clone https://github.com/AWMC/geodata.git")
        print("  cp geodata/cultural-data/ba_roads/* data/awmc/")
        return False


def download_itinere():
    """Print where to download the Itiner-e dataset (2025)."""
    print("\n" + "=" * 70)
    print("Itiner-e Dataset (2025)")
    print("=" * 70)
    print("\nItiner-e is a high-resolution dataset published in Scientific Data (2025).")
    print("Each road segment has a certainty level: certain, conjectured or hypothetical.")
    print("\nDownload from:")
    print("  https://itiner-e.org/route-segments/download")
    print("  or Zenodo: https://doi.org/10.5281/zenodo.17122148")


def verify_shapefile_components():
    """
    Explain what each shapefile component does.
    """
    print("\n" + "=" * 70)
    print("Understanding Shapefile Components")
    print("=" * 70)
    print("""
A "shapefile" is actually a collection of files:

REQUIRED:
  .shp - The geometry (WHERE things are - points, lines, polygons)
  .shx - Spatial index (helps find features quickly)
  .dbf - Attribute data (WHAT they are - names, types, metadata)

HIGHLY RECOMMENDED:
  .prj - Coordinate Reference System (HOW to place on Earth)
         Without this, you won't know what coordinate system is used!

OPTIONAL:
  .sbn/.sbx - Spatial index for faster queries (can regenerate)
  .cpg - Character encoding
  .xml - Metadata

MINIMUM TO WORK:
  You NEED: .shp, .shx, .dbf
  You WANT: .prj (or you'll have to guess the CRS)

The .shp file alone is NOT enough!
""")


def main():
    print("\n" + "=" * 70)
    print("Roman Roads Data Download Script")
    print("=" * 70)

    print("\nAvailable datasets:\n")
    print("1. Harvard Dataverse (manual download) - Current default")
    print("2. AWMC GitHub (automatic) - Barrington Atlas")
    print("3. Itiner-e (2025) - high-resolution dataset, download links only")
    print("4. Explain shapefile components")
    print("5. Download all available")

    choice = input("\nEnter choice (1-5) or 'q' to quit: ").strip()

    if choice == "1":
        download_harvard_dataverse()
    elif choice == "2":
        download_awmc_github()
    elif choice == "3":
        download_itinere()
    elif choice == "4":
        verify_shapefile_components()
    elif choice == "5":
        download_harvard_dataverse()
        download_awmc_github()
        download_itinere()
        verify_shapefile_components()
    elif choice.lower() == "q":
        print("Goodbye!")
        return
    else:
        print("Invalid choice")
        return 1

    print("\n" + "=" * 70)
    print("Done!")
    print("=" * 70)

    return 0


if __name__ == "__main__":
    sys.exit(main())
