"""DuckDB Spatial registration and H3 amenity count aggregation."""

from __future__ import annotations

from pathlib import Path
import duckdb
import geopandas as gpd

from src import AMENITY_CATEGORIES, CRS_GEO, CRS_UTM
from src.crs_h3 import to_geo, to_utm


def get_spatial_connection(db_path: Path | None = None, read_only: bool = False) -> duckdb.DuckDBPyConnection:
    """Create a DuckDB connection with the spatial extension loaded."""
    conn = duckdb.connect(str(db_path), read_only=read_only) if db_path is not None else duckdb.connect(":memory:")
    conn.execute("INSTALL spatial; LOAD spatial;")
    return conn


def register_geodataframes_in_duckdb(
    conn: duckdb.DuckDBPyConnection,
    gdf_map: dict[str, gpd.GeoDataFrame],
    crs_geo: str = CRS_GEO,
    crs_utm: str = CRS_UTM,
) -> None:
    """Register GeoDataFrames as DuckDB Spatial tables with EPSG:4326 and UTM geometries."""
    for table_name, gdf in gdf_map.items():
        if gdf is None or gdf.empty:
            continue

        gdf_4326 = to_geo(gdf, crs_geo).copy()
        gdf_utm = to_utm(gdf, crs_utm).copy()

        attr_df = gdf_4326.drop(columns=["geometry"]).copy()
        attr_df["geom_wkt_4326"] = gdf_4326.geometry.to_wkt()
        attr_df["geom_wkt_utm"] = gdf_utm.geometry.to_wkt()

        view_name = f"_tmp_{table_name}"
        conn.register(view_name, attr_df)
        conn.execute(
            f"""
            CREATE OR REPLACE TABLE {table_name} AS
            SELECT
                * EXCLUDE (geom_wkt_4326, geom_wkt_utm),
                ST_GeomFromText(geom_wkt_4326) AS geom_4326,
                ST_GeomFromText(geom_wkt_utm) AS geom_utm
            FROM {view_name};
            """
        )


def aggregate_amenity_counts_by_h3(
    conn: duckdb.DuckDBPyConnection,
    h3_table: str = "h3_grid",
    categories: tuple[str, ...] = AMENITY_CATEGORIES,
    crs_geo: str = CRS_GEO,
) -> gpd.GeoDataFrame:
    """Count amenities intersecting each H3 block in DuckDB Spatial and return a GeoDataFrame."""
    existing_tables = {
        row[0]
        for row in conn.execute(
            "SELECT table_name FROM information_schema.tables WHERE table_schema = 'main';"
        ).fetchall()
    }

    select_parts = [
        "g.h3_index",
        "g.h3_res",
        "g.centroid_lat",
        "g.centroid_lon",
        "g.area_m2",
    ]
    join_parts = []

    singular_map = {
        "transit": "transit_count",
        "healthcare": "healthcare_count",
        "school": "school_count",
        "schools": "school_count",
        "park": "park_count",
        "parks": "park_count",
    }
    buffer_map = {
        "transit": 150.0,
        "healthcare": 300.0,
        "school": 300.0,
        "schools": 300.0,
        "park": 300.0,
        "parks": 300.0,
    }

    for cat in categories:
        out_col = singular_map.get(cat, f"{cat}_count")
        buffer_m = buffer_map.get(cat, 300.0)
        if cat in existing_tables:
            alias = f"agg_{cat}"
            select_parts.append(f"COALESCE({alias}.cnt, 0)::INTEGER AS {out_col}")
            join_parts.append(
                f"""
                LEFT JOIN (
                    SELECT
                        h.h3_index,
                        COUNT(a.geom_utm)::INTEGER AS cnt
                    FROM {h3_table} h
                    JOIN {cat} a
                        ON ST_Intersects(ST_Buffer(h.geom_utm, {buffer_m}), a.geom_utm)
                    GROUP BY h.h3_index
                ) {alias} ON g.h3_index = {alias}.h3_index
                """
            )
        else:
            select_parts.append(f"0::INTEGER AS {out_col}")

    select_parts.append("ST_AsText(g.geom_4326) AS geom_wkt")
    sql = f"""
        SELECT
            {", ".join(select_parts)}
        FROM {h3_table} g
        {" ".join(join_parts)}
        ORDER BY g.h3_index;
    """

    df = conn.execute(sql).df()
    geom = gpd.GeoSeries.from_wkt(df.pop("geom_wkt"))
    return gpd.GeoDataFrame(df, geometry=geom, crs=crs_geo)