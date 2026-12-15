"""Folium map rendering utilities for amenity layers."""

from __future__ import annotations

import folium
import geopandas as gpd


def render_amenity_layers_on_map(
    m: folium.Map,
    layers_dict: dict[str, gpd.GeoDataFrame],
    selected_categories: list[str],
    all_categories: list[str],
    crs_geo: str = "EPSG:4326",
) -> folium.Map:
    """Keep multi-layer styling when multiple/all layers are active; add pin pointers for single selection."""
    single_selection = len(selected_categories) == 1
    active_single_cat = selected_categories[0] if single_selection else None

    pointer_colors = {
        "transit": "orange",
        "healthcare": "red",
        "schools": "blue",
        "parks": "green",
    }

    layer_styles = {
        "parks": {"color": "#15803d", "fillColor": "#22c55e", "fillOpacity": 0.45},
        "schools": {"color": "#1d4ed8", "marker_kwds": {"radius": 4}},
        "healthcare": {"color": "#dc2626", "marker_kwds": {"radius": 5}},
        "transit": {"color": "#d97706", "marker_kwds": {"radius": 4}},
    }

    for cat in all_categories:
        if cat not in selected_categories:
            continue
        gdf = layers_dict.get(cat)
        if gdf is None or gdf.empty:
            continue

        gdf_4326 = gdf.to_crs(crs_geo)

        # If all categories are selected, preserve your standard .explore() overlay styling
        if not single_selection:
            tooltip_cols = [
                c
                for c in ["name", "amenity", "leisure", "highway", "park_area_m2"]
                if c in gdf_4326.columns
            ]
            m = gdf_4326.explore(
                m=m,
                name=cat,
                tooltip=tooltip_cols if tooltip_cols else False,
                **layer_styles.get(cat, {}),
            )
        else:
            # Single amenity selected: render crisp location pointer pins above features
            pin_group = folium.FeatureGroup(name=f"{cat.title()} Pointers", show=True)
            pin_color = pointer_colors.get(active_single_cat or cat, "orange")

            for idx, row in gdf_4326.iterrows():
                geom = row.geometry
                if geom is None or geom.is_empty:
                    continue
                pt = geom if geom.geom_type == "Point" else geom.representative_point()
                label_name = row.get("name") or f"{cat.title()} #{idx + 1}"
                detail_tag = row.get("amenity") or row.get("leisure") or row.get("highway") or cat
                extra_info = (
                    f"<br>Area: {round(float(row['park_area_m2']), 1)} m²"
                    if "park_area_m2" in gdf_4326.columns and row.get("park_area_m2") is not None
                    else ""
                )
                popup_html = f"<b>{label_name}</b><br>Type: {detail_tag}{extra_info}"

                folium.Marker(
                    location=[float(pt.y), float(pt.x)],
                    tooltip=str(label_name),
                    popup=folium.Popup(popup_html, max_width=240),
                    icon=folium.Icon(color=pin_color, icon="info-sign"),
                ).add_to(pin_group)

            pin_group.add_to(m)

    return m
