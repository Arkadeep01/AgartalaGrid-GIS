"""Pedestrian network graph construction, KD-tree snapping, and multi-source walk scoring."""

from __future__ import annotations

import geopandas as gpd
import networkx as nx
import numpy as np
import pandas as pd
from scipy.spatial import cKDTree  # type: ignore[reportAttributeAccessIssue]

from src import (
    AMENITY_CATEGORIES,
    CRS_GEO,
    CRS_UTM,
    DEFAULT_MAX_WALK_M,
    DEFAULT_WALK_SPEED_MPS,
)
from src.crs_h3 import normalize_accessibility_schema, to_geo, to_utm


def build_walk_graph(
    nodes_gdf: gpd.GeoDataFrame,
    edges_gdf: gpd.GeoDataFrame,
    crs_utm: str = CRS_UTM,
    walk_speed_mps: float = DEFAULT_WALK_SPEED_MPS,
) -> tuple[nx.MultiDiGraph, gpd.GeoDataFrame, gpd.GeoDataFrame]:
    """Build a UTM-weighted pedestrian MultiDiGraph with distance and walking travel time."""
    if walk_speed_mps <= 0:
        raise ValueError("walk_speed_mps must be greater than 0.")

    nodes_utm = to_utm(nodes_gdf, crs_utm).copy()
    edges_utm = to_utm(edges_gdf, crs_utm).copy()

    if "osmid" in nodes_utm.columns:
        node_ids = nodes_utm["osmid"]
    elif "node_id" in nodes_utm.columns:
        node_ids = nodes_utm["node_id"]
    else:
        node_ids = nodes_utm.index.to_series(index=nodes_utm.index)

    nodes_utm["_nid"] = node_ids.values
    nodes_utm["_x"] = nodes_utm.geometry.x
    nodes_utm["_y"] = nodes_utm.geometry.y

    if isinstance(edges_utm.index, pd.MultiIndex) and {"u", "v"}.issubset(set(edges_utm.index.names)):
        u_vals = edges_utm.index.get_level_values("u")
        v_vals = edges_utm.index.get_level_values("v")
    elif {"u", "v"}.issubset(edges_utm.columns):
        u_vals = edges_utm["u"]
        v_vals = edges_utm["v"]
    else:
        raise ValueError("walk_edges must provide 'u' and 'v' in columns or MultiIndex levels.")

    if "length_m" in edges_utm.columns:
        lengths_m = pd.to_numeric(edges_utm["length_m"], errors="coerce").fillna(edges_utm.geometry.length)
    elif "length" in edges_utm.columns:
        lengths_m = pd.to_numeric(edges_utm["length"], errors="coerce").fillna(edges_utm.geometry.length)
    else:
        lengths_m = edges_utm.geometry.length

    walk_times_sec = lengths_m / walk_speed_mps

    graph = nx.MultiDiGraph()
    for nid, x, y in nodes_utm[["_nid", "_x", "_y"]].itertuples(index=False, name=None):
        graph.add_node(nid, x=float(x), y=float(y))

    for u, v, dist_m, t_sec in zip(u_vals, v_vals, lengths_m, walk_times_sec):
        if pd.notna(dist_m) and float(dist_m) >= 0.0:
            d_val = float(dist_m)
            t_val = float(t_sec)
            graph.add_edge(u, v, length_m=d_val, walk_sec=t_val)
            graph.add_edge(v, u, length_m=d_val, walk_sec=t_val)

    return graph, nodes_utm, edges_utm


def snap_points_to_walk_nodes(
    points_xy: np.ndarray,
    nodes_utm: gpd.GeoDataFrame,
) -> tuple[np.ndarray, np.ndarray]:
    """Snap 2D UTM coordinates to nearest walking network nodes via cKDTree."""
    if len(points_xy) == 0:
        return np.array([]), np.array([], dtype=float)

    node_coords = nodes_utm[["_x", "_y"]].to_numpy(dtype=float)
    node_ids = nodes_utm["_nid"].to_numpy()
    tree = cKDTree(node_coords)
    snap_dists_m, nearest_idx = tree.query(points_xy, k=1)
    return node_ids[nearest_idx], snap_dists_m


def snap_blocks_and_amenities(
    blocks_gdf: gpd.GeoDataFrame,
    amenities_dict: dict[str, gpd.GeoDataFrame],
    nodes_utm: gpd.GeoDataFrame,
    crs_utm: str = CRS_UTM,
    max_snap_dist_m: float | None = None,
) -> tuple[gpd.GeoDataFrame, dict[str, list]]:
    """Snap H3 block centroids and amenity points to nearest walk nodes."""
    blocks_utm = to_utm(blocks_gdf, crs_utm).copy()
    centroids = blocks_utm.geometry.centroid
    block_xy = np.column_stack([centroids.x.to_numpy(), centroids.y.to_numpy()])

    snapped_nids, snap_dists = snap_points_to_walk_nodes(block_xy, nodes_utm)
    blocks_utm["walk_node_id"] = snapped_nids
    blocks_utm["centroid_snap_m"] = np.round(snap_dists, 2)

    if max_snap_dist_m is not None:
        blocks_utm["within_snap_threshold"] = blocks_utm["centroid_snap_m"] <= float(max_snap_dist_m)
    else:
        blocks_utm["within_snap_threshold"] = True

    amenity_node_map: dict[str, list] = {}
    for cat_name, gdf in amenities_dict.items():
        if gdf is None or gdf.empty:
            amenity_node_map[cat_name] = []
            continue
        gdf_utm = to_utm(gdf, crs_utm)
        rep_pts = gdf_utm.geometry.representative_point()
        xy = np.column_stack([rep_pts.x.to_numpy(), rep_pts.y.to_numpy()])
        a_nids, a_dists = snap_points_to_walk_nodes(xy, nodes_utm)
        if max_snap_dist_m is not None:
            a_nids = a_nids[a_dists <= float(max_snap_dist_m)]
        amenity_node_map[cat_name] = list(pd.unique(a_nids))

    return blocks_utm, amenity_node_map


def compute_multi_source_walk_distances(
    graph: nx.MultiDiGraph,
    target_nodes: list,
    weight: str = "length_m",
) -> dict:
    """Compute shortest walking cost from every reachable node to any target amenity node."""
    if not target_nodes:
        return {}
    valid_targets = [n for n in target_nodes if n in graph]
    if not valid_targets:
        return {}
    rev_graph = graph.reverse(copy=False)
    return nx.multi_source_dijkstra_path_length(rev_graph, valid_targets, weight=weight)


def score_h3_walk_accessibility(
    blocks_utm: gpd.GeoDataFrame,
    graph: nx.MultiDiGraph,
    amenity_targets: dict[str, list],
    walk_speed_mps: float = DEFAULT_WALK_SPEED_MPS,
    max_walk_m: float = DEFAULT_MAX_WALK_M,
    categories: tuple[str, ...] = AMENITY_CATEGORIES,
    crs_geo: str = CRS_GEO,
) -> gpd.GeoDataFrame:
    """Score H3 blocks (0-100) using linear distance decay over pedestrian walking distances."""
    if max_walk_m <= 0:
        raise ValueError("max_walk_m must be greater than 0.")
    if walk_speed_mps <= 0:
        raise ValueError("walk_speed_mps must be greater than 0.")

    scored = blocks_utm.copy()
    active_cats: list[str] = []

    for cat in categories:
        dist_map = compute_multi_source_walk_distances(graph, amenity_targets.get(cat, []), weight="length_m")
        if not dist_map:
            continue
        active_cats.append(cat)
        dists = scored["walk_node_id"].map(dist_map)
        scored[f"{cat}_walk_m"] = dists.round(1)
        scored[f"{cat}_walk_min"] = (dists / walk_speed_mps / 60.0).round(2)

    decay_series: list[pd.Series] = []
    for cat in active_cats:
        col_m = f"{cat}_walk_m"
        decay = (1.0 - (scored[col_m].fillna(max_walk_m * 2.0) / max_walk_m)).clip(0.0, 1.0)
        scored[f"{cat}_access_score"] = (decay * 100.0).round(1)
        decay_series.append(decay)

    if decay_series:
        composite = pd.concat(decay_series, axis=1).mean(axis=1)
        scored["walkability_score"] = (composite * 100.0).round(1)
    else:
        scored["walkability_score"] = 0.0

    scored_4326 = to_geo(scored, crs_geo)
    return normalize_accessibility_schema(scored_4326, categories=categories, max_walk_m=max_walk_m)
