"""FastAPI backend serving AgartalaGrid-GIS parquet outputs as JSON/GeoJSON."""

from __future__ import annotations

import hashlib
import json
import math
import os
import csv
from pathlib import Path
from typing import Any

import pandas as pd
from fastapi import FastAPI, HTTPException, Query, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.responses import JSONResponse, Response
from shapely.geometry import mapping, Point
from shapely.ops import transform
from shapely.wkb import loads

from fastapi import Request, Response
from fastapi.responses import JSONResponse

VERSION = "0.1.0"

MAX_LOCALITY_DIST_M = 1500

def _resolve_data_dir() -> Path:
    configured = os.environ.get("DATA_DIR")
    if configured:
        path = Path(configured)
        if not path.is_absolute():
            path = (Path(__file__).resolve().parent.parent / path).resolve()
        return path
    return (Path(__file__).resolve().parent.parent / "data" / "processed").resolve()


DATA_DIR = _resolve_data_dir()
PROJECT_ROOT = Path(__file__).resolve().parent.parent

# Singular/plural count column mapping (replicated from src/crs_h3.py because
# importing that module pulls in geopandas + h3, which are not API dependencies).
CATEGORY_COUNT_MAP = {
    "transit": "transit_count",
    "healthcare": "healthcare_count",
    "schools": "school_count",
    "parks": "park_count",
}

AMENITY_FILES = {
    "transit": "transit.parquet",
    "healthcare": "healthcare.parquet",
    "schools": "schools.parquet",
    "parks": "parks.parquet",
}

app = FastAPI(title="AgartalaGrid-GIS API", version=VERSION)

_default_origins = "http://localhost:3000,https://agartala-walkability-gis.vercel.app"
allowed_origins = os.environ.get("ALLOWED_ORIGINS", _default_origins)
origins = [o.strip() for o in allowed_origins.split(",") if o.strip()]
allowed_origin_regex = os.environ.get("ALLOWED_ORIGIN_REGEX")

app.add_middleware(GZipMiddleware)
app.add_middleware(
    CORSMiddleware,
    allow_origins=origins,
    allow_origin_regex=allowed_origin_regex,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

_boundary_gdf: Any = None
_boundary_area_km2: float | None = None
_boundary_name: str | None = None
_boundary_source: str | None = None
_amenity_gdfs: dict[str, Any] = {}
_blocks_df: Any = None
_loaded = False
_load_error: str | None = None
_nearest_names: dict[str, dict[str, str | None]] = {}
_localities: list[dict[str, Any]] = []
_zone_polys: list[tuple[str, Any]] = []


def _clean(v: Any) -> Any:
    """Convert NaN/inf to None for safe JSON serialization."""
    if v is None:
        return None
    if isinstance(v, float):
        if math.isnan(v) or math.isinf(v):
            return None
        return v
    return v


def _haversine_m(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    R = 6371000.0
    to_rad = math.radians
    d_lat = to_rad(lat2 - lat1)
    d_lon = to_rad(lon2 - lon1)
    a = (
        math.sin(d_lat / 2) ** 2
        + math.cos(to_rad(lat1)) * math.cos(to_rad(lat2)) * math.sin(d_lon / 2) ** 2
    )
    return 2 * R * math.asin(math.sqrt(a))


def _nearest_locality(lat: float, lon: float) -> tuple[str | None, float | None]:
    """Return (name, dist_m) of the nearest locality, with place-class preference.

    Prefers suburb/neighbourhood/quarter over village/hamlet/locality unless the
    preferred one is more than 400 m farther away than the nearest acceptable place.
    Capped at 1,500 m.
    """
    if not _localities:
        return None, None

    pref_best: dict[str, Any] | None = None
    pref_dist = math.inf
    acc_best: dict[str, Any] | None = None
    acc_dist = math.inf

    for loc in _localities:
        d = _haversine_m(lat, lon, float(loc["lat"]), float(loc["lon"]))
        place = loc.get("place", "")
        if place in {"suburb", "neighbourhood", "quarter"}:
            if d < pref_dist:
                pref_dist = d
                pref_best = loc
        if d < acc_dist:
            acc_dist = d
            acc_best = loc

    chosen: dict[str, Any] | None = None
    chosen_dist = math.inf

    if pref_best is not None and acc_best is not None:
        if pref_dist <= acc_dist + 400:
            chosen = pref_best
            chosen_dist = pref_dist
        else:
            chosen = acc_best
            chosen_dist = acc_dist
    elif pref_best is not None:
        chosen = pref_best
        chosen_dist = pref_dist
    elif acc_best is not None:
        chosen = acc_best
        chosen_dist = acc_dist

    if chosen is None or chosen_dist is None or chosen_dist > MAX_LOCALITY_DIST_M:
        return None, None

    return str(chosen.get("name", "")), round(chosen_dist)


def _zone_for_point(lat: float, lon: float) -> str | None:
    if not _zone_polys:
        return None
    pt = Point(lon, lat)
    for zone_name, poly in _zone_polys:
        if poly is not None and poly.contains(pt):
            return zone_name
    return None


def _wkb_to_geom(wkb: bytes | None) -> Any:
    if wkb is None:
        return None
    return loads(bytes(wkb))


def _feature_collection(gdf: Any) -> dict[str, Any]:
    features = []
    for _, row in gdf.iterrows():
        geom = _wkb_to_geom(row.get("geometry"))
        props = {k: _clean(v) for k, v in row.items() if k != "geometry"}
        features.append(
            {
                "type": "Feature",
                "geometry": mapping(geom) if geom is not None else None,
                "properties": props,
            }
        )
    return {"type": "FeatureCollection", "features": features}


def _compute_nearest_names() -> None:
    """Derive nearest amenity name per block per category from amenity parquets."""
    global _nearest_names
    if _blocks_df is None or _blocks_df.empty:
        return

    for _, block in _blocks_df.iterrows():
        h3_index = block.get("h3_index")
        block_lat = block.get("centroid_lat")
        block_lon = block.get("centroid_lon")
        names: dict[str, str | None] = {}
        if block_lat is None or block_lon is None:
            _nearest_names[str(h3_index)] = {cat: None for cat in AMENITY_FILES}
            continue
        for cat, gdf in _amenity_gdfs.items():
            if gdf is None or gdf.empty:
                names[cat] = None
                continue
            best_name: str | None = None
            best_dist = math.inf
            for _, a in gdf.iterrows():
                geom = _wkb_to_geom(a.get("geometry"))
                if geom is None or geom.is_empty:
                    continue
                pt = geom.representative_point() if geom.geom_type != "Point" else geom
                d = _haversine_m(float(block_lat), float(block_lon), float(pt.y), float(pt.x))
                if d < best_dist:
                    best_dist = d
                    best_name = _clean(a.get("name")) if a.get("name") is not None else None
            names[cat] = best_name
        _nearest_names[str(h3_index)] = names


@app.on_event("startup")
def _startup() -> None:
    global _boundary_gdf, _boundary_area_km2, _boundary_name, _boundary_source, _amenity_gdfs, _blocks_df, _loaded, _load_error, _localities, _zone_polys
    try:
        # Heavy/optional geospatial deps (not in requirements-api.txt); imported lazily.
        try:
            from pyproj import Transformer
        except Exception:  # noqa: BLE001
            Transformer = None
        try:
            import geopandas as gpd
        except Exception:  # noqa: BLE001
            gpd = None

        _boundary_gdf = pd.read_parquet(DATA_DIR / "agartala_boundary.parquet")
        if _boundary_gdf is not None and not _boundary_gdf.empty:
            first = _boundary_gdf.iloc[0]
            _boundary_name = str(first.get("name", "")) if first.get("name") is not None else None
            _boundary_source = str(first.get("source", "")) if first.get("source") is not None else None
            geom_wkb = first.get("geometry")
            if geom_wkb is not None:
                geom = loads(bytes(geom_wkb))
                if geom is not None and not geom.is_empty:
                    if Transformer is not None:
                        transformer = Transformer.from_crs("EPSG:4326", "EPSG:32646", always_xy=True)
                        geom_utm = transform(transformer.transform, geom)
                        _boundary_area_km2 = round(float(geom_utm.area) / 1e6, 3)

        # Load localities (optional; graceful if missing)
        localities_path = PROJECT_ROOT / "data" / "processed" / "localities.csv"
        if localities_path.exists():
            with open(localities_path, newline="", encoding="utf-8") as f:
                reader = csv.DictReader(f)
                for row in reader:
                    _localities.append(
                        {
                            "name": row["name"],
                            "place": row.get("place", ""),
                            "lat": float(row["lat"]),
                            "lon": float(row["lon"]),
                        }
                    )
            print(f"Loaded {len(_localities)} localities from {localities_path}")
        else:
            print(f"Warning: localities.csv not found at {localities_path}; locality will be null")

        # Load zone polygons from the traced boundary GeoJSON (4 original features)
        boundary_geojson = PROJECT_ROOT / "data" / "raw" / "agartala_boundary.geojson"
        if boundary_geojson.exists() and gpd is not None:
            zones_gdf = gpd.read_file(boundary_geojson)
            zones_gdf = zones_gdf[
                zones_gdf.geometry.notna()
                & ~zones_gdf.geometry.is_empty
                & zones_gdf.geometry.geom_type.isin(["Polygon", "MultiPolygon"])
            ]
            for _, zrow in zones_gdf.iterrows():
                zone_name = zrow.get("zone")
                if zone_name is None:
                    continue
                geom = zrow.geometry
                _zone_polys.append((str(zone_name), geom))
            print(f"Loaded {len(_zone_polys)} zone polygons from {boundary_geojson}")
        else:
            print(f"Warning: boundary GeoJSON not found at {boundary_geojson}; zone will be null")

        for cat, fname in AMENITY_FILES.items():
            _amenity_gdfs[cat] = pd.read_parquet(DATA_DIR / fname)
        _blocks_df = pd.read_parquet(DATA_DIR / "h3_walk_accessibility_res9.parquet")
        _compute_nearest_names()
        _loaded = True
    except Exception as exc:  # noqa: BLE001
        _load_error = str(exc)
        _loaded = False


@app.middleware("http")
async def _cache_control(request, call_next):
    response = await call_next(request)
    if request.url.path.startswith("/api/"):
        response.headers.setdefault("Cache-Control", "public, max-age=3600, s-maxage=3600")
    return response


def _json_cache_response(request: Request, payload: Any) -> Response:
    body = json.dumps(payload, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    etag = '"' + hashlib.sha256(body).hexdigest()[:16] + '"'
    headers = {"Cache-Control": "public, max-age=3600, s-maxage=3600", "ETag": etag}
    if request.headers.get("if-none-match") == etag:
        return Response(status_code=304, headers=headers)
    return Response(content=body, media_type="application/json", headers=headers)


@app.get("/live")
def live() -> dict[str, str]:
    return {"status": "alive"}



@app.api_route("/health", methods=["GET", "HEAD"])
def health(request: Request) -> Any:
    status_code = 200

    if not _loaded:
        status_code = 503
        content = {
            "status": "unhealthy",
            "reason": _load_error or "not loaded",
            "version": VERSION,
        }

    else:
        counts: dict[str, Any] = {
            "agartala_boundary": (
                int(len(_boundary_gdf))
                if _boundary_gdf is not None else 0
            ),
        }

        for cat in AMENITY_FILES:
            gdf = _amenity_gdfs.get(cat)
            counts[cat] = int(len(gdf)) if gdf is not None else 0

        counts["h3_blocks"] = (
            int(len(_blocks_df)) if _blocks_df is not None else 0
        )

        boundary_info: dict[str, Any] = {
            "name": _boundary_name,
            "source": _boundary_source,
            "area_km2": _boundary_area_km2,
        }

        if any(v == 0 for v in counts.values()):
            status_code = 503
            content = {
                "status": "unhealthy",
                "reason": "empty dataset",
                "counts": counts,
                "boundary": boundary_info,
                "version": VERSION,
            }
        else:
            content = {
                "status": "healthy",
                "counts": counts,
                "boundary": boundary_info,
                "version": VERSION,
            }

    # HEAD requests return headers without a response body.
    if request.method == "HEAD":
        return Response(status_code=status_code)

    return JSONResponse(
        status_code=status_code,
        content=content,
    )


@app.get("/api/boundary")
def boundary(request: Request) -> Response:
    if _boundary_gdf is None or _boundary_gdf.empty:
        return _json_cache_response(request, {"type": "FeatureCollection", "features": []})
    fc = _feature_collection(_boundary_gdf)
    if fc["features"] and _boundary_area_km2 is not None:
        fc["features"][0]["properties"]["area_km2"] = _boundary_area_km2
    return _json_cache_response(request, fc)


@app.get("/api/amenities")
def amenities(request: Request, category: str | None = Query(default=None)) -> Response:
    if category is not None and category not in AMENITY_FILES:
        allowed = ", ".join(sorted(AMENITY_FILES))
        raise HTTPException(
            status_code=422,
            detail=f"Invalid category '{category}'. Allowed categories: {allowed}.",
        )
    cats = [category] if category else list(AMENITY_FILES.keys())

    features: list[dict[str, Any]] = []
    for cat in cats:
        gdf = _amenity_gdfs.get(cat)
        if gdf is None or gdf.empty:
            continue
        for _, row in gdf.iterrows():
            geom = _wkb_to_geom(row.get("geometry"))
            props = {k: _clean(v) for k, v in row.items() if k != "geometry"}
            props["category"] = cat
            features.append(
                {
                    "type": "Feature",
                    "geometry": mapping(geom) if geom is not None else None,
                    "properties": props,
                }
            )
    return _json_cache_response(request, {"type": "FeatureCollection", "features": features})


@app.get("/api/h3_blocks")
def h3_blocks(request: Request) -> Response:
    if _blocks_df is None or _blocks_df.empty:
        return _json_cache_response(request, [])

    locality_count = 0
    zone_count = 0
    result: list[dict[str, Any]] = []
    for _, row in _blocks_df.iterrows():
        lat = _clean(row.get("centroid_lat"))
        lon = _clean(row.get("centroid_lon"))
        locality = None
        locality_dist_m = None
        zone = None
        if lat is not None and lon is not None:
            locality, locality_dist_m = _nearest_locality(float(lat), float(lon))
            zone = _zone_for_point(float(lat), float(lon))
            if locality is not None:
                locality_count += 1
            if zone is not None:
                zone_count += 1

        item: dict[str, Any] = {
            "h3_index": _clean(row.get("h3_index")),
            "centroid_lon": lon,
            "centroid_lat": lat,
            "centroid_snap_m": _clean(row.get("centroid_snap_m")),
            "walkability_score": _clean(row.get("walkability_score")),
            "locality": locality,
            "locality_dist_m": locality_dist_m,
            "zone": zone,
        }
        for cat in CATEGORY_COUNT_MAP:
            item[f"{cat}_count"] = _clean(row.get(CATEGORY_COUNT_MAP[cat]))
            item[f"{cat}_walk_m"] = _clean(row.get(f"{cat}_walk_m"))
            item[f"{cat}_walk_min"] = _clean(row.get(f"{cat}_walk_min"))
            item[f"{cat}_access_score"] = _clean(row.get(f"{cat}_access_score"))
        h3_index = str(row.get("h3_index", ""))
        item["nearest_name"] = _nearest_names.get(h3_index, {cat: None for cat in AMENITY_FILES})
        result.append(item)
    print(
        f"/api/h3_blocks: {len(result)} blocks, {locality_count} with locality, {zone_count} with zone"
    )
    return _json_cache_response(request, result)
