"""Fetch named place nodes/ways/relations from Overpass within the Agartala boundary
bounds plus a 1 km margin, and write data/processed/localities.csv.

Mirror list and retry logic follow the same pattern as the boundary fetch script:
overpass-api.de, overpass.kumi.systems, maps.mail.ru, overpass.private.coffee,
3 rounds with backoff.
"""

from __future__ import annotations

import json
import math
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

import geopandas as gpd
from shapely.geometry import shape
from shapely.ops import transform
from pyproj import Transformer

PROJECT_ROOT = Path(__file__).resolve().parent.parent
RAW_DIR = PROJECT_ROOT / "data" / "raw"
PROCESSED_DIR = PROJECT_ROOT / "data" / "processed"
PROCESSED_DIR.mkdir(parents=True, exist_ok=True)

BOUNDARY_GEOJSON = RAW_DIR / "agartala_boundary.geojson"
LOCALITIES_CSV = PROCESSED_DIR / "localities.csv"

MIRRORS = [
    "https://overpass-api.de/api/interpreter",
    "https://overpass.kumi.systems/api/interpreter",
    "https://maps.mail.ru/osm/tools/overpass/api/interpreter",
    "https://overpass.private.coffee/api/interpreter",
]

PLACE_CLASSES = "suburb|neighbourhood|quarter|village|hamlet|locality|town|city_block"

# ~1 km margin in degrees (roughly 0.01 deg lat, 0.014 deg lon at ~23.8°N)
MARGIN_DEG_LAT = 0.01
MARGIN_DEG_LON = 0.014

PREFERRED_PLACES = {"suburb", "neighbourhood", "quarter"}
ACCEPTABLE_PLACES = PREFERRED_PLACES | {"village", "hamlet", "locality", "town", "city_block"}
DEDUP_RADIUS_M = 300
MAX_LOCALITY_DIST_M = 1500


def haversine_m(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    R = 6371000.0
    to_rad = math.radians
    d_lat = to_rad(lat2 - lat1)
    d_lon = to_rad(lon2 - lon1)
    a = (
        math.sin(d_lat / 2) ** 2
        + math.cos(to_rad(lat1)) * math.cos(to_rad(lat2)) * math.sin(d_lon / 2) ** 2
    )
    return 2 * R * math.asin(math.sqrt(a))


def query_overpass(data: str, endpoint: str, timeout: int = 90) -> dict:
    url = endpoint + "?" + urllib.parse.urlencode({"data": data})
    req = urllib.request.Request(url, headers={"User-Agent": "agartala-places-fetch/1.0"})
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return json.load(r)


def fetch_places(min_lat: float, min_lon: float, max_lat: float, max_lon: float) -> list[dict]:
    q = (
        '[out:json][timeout:90];'
        f'nwr["place"~"^{PLACE_CLASSES}$"]["name"]({min_lat},{min_lon},{max_lat},{max_lon});'
        'out center tags;'
    )
    last_err: Exception | None = None
    for endpoint in MIRRORS:
        for attempt in range(3):
            try:
                return query_overpass(q, endpoint)
            except Exception as exc:  # noqa: BLE001
                last_err = exc
                time.sleep(2 * (attempt + 1))
    raise RuntimeError(f"All Overpass mirrors failed: {last_err}")


def main() -> None:
    if not BOUNDARY_GEOJSON.exists():
        raise FileNotFoundError(
            f"Boundary source not found: {BOUNDARY_GEOJSON}. "
            "Place the traced Agartala AMC boundary there first."
        )

    gdf = gpd.read_file(BOUNDARY_GEOJSON)
    gdf = gdf[
        gdf.geometry.notna()
        & ~gdf.geometry.is_empty
        & gdf.geometry.geom_type.isin(["Polygon", "MultiPolygon"])
    ]
    if gdf.empty:
        raise ValueError("No valid Polygon/MultiPolygon geometries in agartala_boundary.geojson")

    union = gdf.geometry.union_all()
    minx, miny, maxx, maxy = union.bounds

    min_lat = miny - MARGIN_DEG_LAT
    min_lon = minx - MARGIN_DEG_LON
    max_lat = maxy + MARGIN_DEG_LAT
    max_lon = maxx + MARGIN_DEG_LON

    print(f"Querying Overpass for places in bounds ({min_lat:.4f},{min_lon:.4f},{max_lat:.4f},{max_lon:.4f}) ...")
    data = fetch_places(min_lat, min_lon, max_lat, max_lon)
    elements = data.get("elements", [])
    print(f"Overpass returned {len(elements)} place elements")

    rows: list[dict] = []
    for el in elements:
        tags = el.get("tags", {}) or {}
        name = tags.get("name:en") or tags.get("name")
        if not name:
            continue
        place = tags.get("place", "")
        if place not in ACCEPTABLE_PLACES:
            continue

        lat = el.get("lat")
        lon = el.get("lon")
        if lat is None or lon is None:
            center = el.get("center")
            if center:
                lat = center.get("lat")
                lon = center.get("lon")
        if lat is None or lon is None:
            continue

        rows.append(
            {
                "name": str(name),
                "place": str(place),
                "lat": float(lat),
                "lon": float(lon),
            }
        )

    # De-duplicate by name within DEDUP_RADIUS_M
    deduped: list[dict] = []
    for row in rows:
        found_dup = False
        for existing in deduped:
            if existing["name"] == row["name"]:
                d = haversine_m(row["lat"], row["lon"], existing["lat"], existing["lon"])
                if d <= DEDUP_RADIUS_M:
                    found_dup = True
                    break
        if not found_dup:
            deduped.append(row)

    # Sort: preferred places first, then by name
    place_order = {p: i for i, p in enumerate(sorted(PREFERRED_PLACES))}

    def sort_key(r: dict):
        return (place_order.get(r["place"], 99), r["name"])

    deduped.sort(key=sort_key)

    out_path = LOCALITIES_CSV
    import csv

    with open(out_path, "w", newline="", encoding="utf-8") as f:
        writer = csv.DictWriter(f, fieldnames=["name", "place", "lat", "lon"])
        writer.writeheader()
        for r in deduped:
            writer.writerow(r)

    print(f"Wrote {len(deduped)} localities to {out_path}")


if __name__ == "__main__":
    main()
