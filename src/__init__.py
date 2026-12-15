"""Core spatial indexing, DuckDB storage, and pedestrian routing utilities for AgartalaGrid-GIS."""

CRS_GEO = "EPSG:4326"
CRS_UTM = "EPSG:32646"
DEFAULT_H3_RESOLUTION = 9
DEFAULT_WALK_SPEED_MPS = 1.33
DEFAULT_MAX_WALK_M = 1200.0

AMENITY_CATEGORIES: tuple[str, ...] = ("transit", "healthcare", "schools", "parks")

__all__ = [
    "CRS_GEO",
    "CRS_UTM",
    "DEFAULT_H3_RESOLUTION",
    "DEFAULT_WALK_SPEED_MPS",
    "DEFAULT_MAX_WALK_M",
    "AMENITY_CATEGORIES",
]