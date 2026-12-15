"""CRS helpers, H3 hexagonal grid construction, boundary loading, and singular/plural schema normalization."""

from __future__ import annotations

from pathlib import Path

import geopandas as gpd
import h3
import osmnx as ox
import pandas as pd
from shapely.geometry import Polygon

from src import AMENITY_CATEGORIES, CRS_GEO, CRS_UTM, DEFAULT_H3_RESOLUTION


def to_geo(gdf: gpd.GeoDataFrame, crs_geo: str = CRS_GEO) -> gpd.GeoDataFrame:
    """Ensure a GeoDataFrame is in geographic WGS 84 (EPSG:4326)."""
    if gdf.empty:
        return gdf.copy()
    if gdf.crs is None:
        return gdf.set_crs(crs_geo)
    return gdf.to_crs(crs_geo)


def to_utm(gdf: gpd.GeoDataFrame, crs_utm: str = CRS_UTM) -> gpd.GeoDataFrame:
    """Project a GeoDataFrame to UTM Zone 46N (EPSG:32646) for metric calculations."""
    if gdf.empty:
        return gdf.copy()
    if gdf.crs is None:
        return gdf.set_crs(CRS_GEO).to_crs(crs_utm)
    return gdf.to_crs(crs_utm)


def _h3_cell_to_polygon_4326(h3_index: str) -> Polygon:
    """Convert an H3 cell index into a Shapely Polygon in (lon, lat) EPSG:4326 order."""
    boundary = h3.cell_to_boundary(h3_index)
    # h3 returns (lat, lon) pairs; Shapely expects (lon, lat)
    coords = [(lon, lat) for lat, lon in boundary]
    return Polygon(coords)


def build_h3_grid(
    boundary_gdf: gpd.GeoDataFrame,
    resolution: int = DEFAULT_H3_RESOLUTION,
    crs_geo: str = CRS_GEO,
    crs_utm: str = CRS_UTM,
) -> gpd.GeoDataFrame:
    """Generate an H3 grid covering the study boundary with centroid and UTM area attributes."""
    boundary_4326 = to_geo(boundary_gdf, crs_geo)
    union_geom = boundary_4326.geometry.union_all()

    if hasattr(h3, "geo_to_cells"):
        cells = sorted(h3.geo_to_cells(union_geom.__geo_interface__, res=resolution))
    else:
        # Fallback for older h3 APIs if needed
        cells = sorted(h3.polyfill(union_geom.__geo_interface__, resolution, geo_json_conformant=True))  # type: ignore[reportAttributeAccessIssue]

    rows = []
    for cell in cells:
        lat, lon = h3.cell_to_latlng(cell)
        rows.append(
            {
                "h3_index": cell,
                "h3_res": int(resolution),
                "centroid_lat": round(float(lat), 6),
                "centroid_lon": round(float(lon), 6),
                "geometry": _h3_cell_to_polygon_4326(cell),
            }
        )

    grid_4326 = gpd.GeoDataFrame(rows, crs=crs_geo)
    if not grid_4326.empty:
        grid_utm = to_utm(grid_4326, crs_utm)
        grid_4326["area_m2"] = grid_utm.geometry.area
    else:
        grid_4326["area_m2"] = pd.Series(dtype="float64")

    return grid_4326


def normalize_accessibility_schema(
    gdf: gpd.GeoDataFrame,
    categories: tuple[str, ...] = AMENITY_CATEGORIES,
    max_walk_m: float = 1200.0,
) -> gpd.GeoDataFrame:
    """Normalize singular/plural amenity columns and safely handle zeros/nulls."""
    df = gdf.copy()

    # Map singular/plural variants so both canonical and notebook column names work cleanly
    singular_to_plural = {
        "transit": "transit",
        "healthcare": "healthcare",
        "school": "schools",
        "schools": "schools",
        "park": "parks",
        "parks": "parks",
    }

    for cat in categories:
        plural = singular_to_plural.get(cat, cat)
        singular = plural[:-1] if plural.endswith("s") and plural != "transit" else plural

        count_col = f"{singular}_count"
        if count_col not in df.columns and f"{plural}_count" in df.columns:
            df[count_col] = df[f"{plural}_count"]
        if count_col not in df.columns:
            df[count_col] = 0
        df[count_col] = pd.to_numeric(df[count_col], errors="coerce").fillna(0).astype(int)

        for suffix, canonical_prefix in [
            ("walk_m", plural),
            ("walk_min", plural),
            ("access_score", plural),
        ]:
            target_col = f"{canonical_prefix}_{suffix}"
            alt_col = f"{singular}_{suffix}"
            if target_col not in df.columns and alt_col in df.columns:
                df[target_col] = df[alt_col]
            if target_col not in df.columns:
                df[target_col] = pd.NA
            else:
                df[target_col] = pd.to_numeric(df[target_col], errors="coerce")

        score_col = f"{plural}_access_score"
        dist_col = f"{plural}_walk_m"
        if df[score_col].isna().all() and not df[dist_col].isna().all():
            decay = (1.0 - (df[dist_col].fillna(max_walk_m * 2.0) / max_walk_m)).clip(0.0, 1.0)
            df[score_col] = (decay * 100.0).round(1)

    if "walkability_score" not in df.columns:
        score_cols = [f"{singular_to_plural.get(c, c)}_access_score" for c in categories]
        present_scores = [c for c in score_cols if c in df.columns]
        if present_scores:
            df["walkability_score"] = df[present_scores].fillna(0.0).mean(axis=1).round(1)
        else:
            df["walkability_score"] = 0.0
    else:
        df["walkability_score"] = pd.to_numeric(df["walkability_score"], errors="coerce").fillna(0.0).round(1)

    if "h3_res" in df.columns and not df["h3_res"].empty:
        df["h3_res"] = pd.to_numeric(df["h3_res"], errors="coerce").fillna(DEFAULT_H3_RESOLUTION).astype(int)

    return df


def get_real_agartala_boundary(raw_dir: Path, crs_geo: str = CRS_GEO) -> gpd.GeoDataFrame:
    """Fetch a real Polygon/MultiPolygon boundary for Agartala, preferring local GeoJSON if present."""
    local_candidates = [
        raw_dir / "agartala_boundary.geojson",
        raw_dir / "agartala_municipal.geojson",
        raw_dir / "agartala_wards.geojson",
    ]
    for candidate in local_candidates:
        if candidate.exists():
            gdf_local = gpd.read_file(candidate)
            gdf_local = gdf_local[
                gdf_local.geometry.notna()
                & ~gdf_local.geometry.is_empty
                & gdf_local.geometry.geom_type.isin(["Polygon", "MultiPolygon"])
            ].to_crs(crs_geo)
            if not gdf_local.empty:
                merged = gpd.GeoDataFrame(
                    {"name": ["Agartala Municipal Boundary"], "source": [candidate.name]},
                    geometry=[gdf_local.geometry.union_all()],
                    crs=crs_geo,
                )
                return merged

    queries = [
        "Agartala Municipal Corporation, Tripura, India",
        "Agartala, West Tripura, Tripura, India",
        "Agartala, Tripura, India",
    ]
    for q in queries:
        try:
            gdf_try = ox.geocode_to_gdf(q)
            gdf_try = gdf_try[
                gdf_try.geometry.notna()
                & ~gdf_try.geometry.is_empty
                & gdf_try.geometry.geom_type.isin(["Polygon", "MultiPolygon"])
            ].to_crs(crs_geo)
            if not gdf_try.empty:
                return gpd.GeoDataFrame(
                    {"name": [q], "source": ["osm_nominatim_polygon"]},
                    geometry=[gdf_try.geometry.union_all()],
                    crs=crs_geo,
                )
        except Exception:
            continue

    raise RuntimeError(
        "No real polygon boundary found via OSMnx or local GeoJSON in data/raw/. "
        "Drop an Agartala boundary GeoJSON/Shapefile in data/raw/ to avoid a rectangular box fallback."
    )