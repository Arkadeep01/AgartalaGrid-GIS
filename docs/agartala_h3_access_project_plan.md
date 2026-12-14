# Agartala-H3-Access: Weekend Sprint Project Plan

**Objective:** Build an end-to-end, reproducible geospatial portfolio project evaluating urban public service accessibility (Transit, Healthcare, Schools, Parks) and street-network reachability across **Agartala, Tripura, India** using H3 hexagonal grids, DuckDB Spatial SQL, GeoParquet, OSMnx network analysis, and an interactive Streamlit dashboard.

---

## 1. Repository Structure

```text
Agartala-H3-Access/
├── src/
│   ├── __init__.py
│   ├── crs_h3.py            # H3 Res 9 grid & EPSG:4326 / EPSG:32646 helpers
│   ├── spatial_db.py        # DuckDB spatial joins & GeoParquet I/O
│   └── routing.py           # OSMnx / NetworkX walk times, isochrones & scoring
├── data/
│   ├── raw/                     # Cached OSM GraphML (.graphml) & raw extracts
│   └── processed/               # Clean GeoParquet layers & final scored H3 grid
├── docs/
│   ├── agartala_h3_access_project_plan.md        # Contains the project implementation plan
│   ├── Tech_Spec.md                              # Contains the description why the specific tech stack was used.
├── notebooks/
│   ├── 01_extract_agartala_osm.ipynb
│   ├── 02_duckdb_h3_pipeline.ipynb
│   └── 03_network_routing_and_scoring.ipynb
├── app.py                       # Interactive Streamlit + PyDeck/Folium dashboard
├── setup.py
├── requirements.txt             # Pinned Python dependencies
├── .gitignore                   # Excludes .venv/, __pycache__/, .ipynb_checkpoints/, raw caches
└── README.md                    # Methodology, CRS choices, screenshots & findings
```

---

## 2. Expected Libraries & Environment Setup

Create a dedicated virtual environment (`.venv`) with the following libraries:

| Category | Library | Purpose in Pipeline |
| :--- | :--- | :--- |
| **Vector GIS & Geometry** | `geopandas`, `shapely`, `pyproj` | Vector manipulation, geometry validation, and CRS transformations (`EPSG:4326` $\leftrightarrow$ `EPSG:32646`). |
| **OSM & Network Routing** | `osmnx` (v2+), `networkx` | Downloading Agartala boundary, amenity footprints, walkable street graph, and computing shortest-path walking times / isochrones. |
| **Spatial SQL & Storage** | `duckdb`, `pyarrow` | Out-of-core spatial SQL joins (`ST_Intersects`, `ST_DWithin`) and compressed GeoParquet I/O. |
| **Hexagonal Grid** | `h3` (v4+) | Generating H3 Resolution 8/9 hexagonal grids (`h3.geo_to_cells`) and neighbor ring smoothing (`h3.grid_disk`). |
| **Normalization** | `scikit-learn`, `pandas`, `numpy` | Scaling access metrics (`MinMaxScaler`) and computing weighted composite scores. |
| **Web Dashboard & Maps** | `streamlit`, `pydeck`, `folium`, `streamlit-folium` | Interactive web app with dynamic weight sliders, H3 3D/2D choropleths, and network isochrone overlays. |

---

## 3. Coordinate Reference Systems (CRS) Standard

* **Geographic CRS (`EPSG:4326` — WGS 84):** Used for H3 cell generation (`h3.geo_to_cells`), GeoParquet interchange, and PyDeck/Folium web map rendering.
* **Projected CRS (`EPSG:32646` — WGS 84 / UTM Zone 46N):** Used for all metric calculations in Agartala (park polygon area in $\text{m}^2$, centroid generation, Euclidean buffer checks via `ST_DWithin`, and street edge lengths in meters).

---

## 4. Day-by-Day Execution Plan & Desired Outputs

### Day 1: Data Extraction, Street Graph & DuckDB Spatial Joins (~5 Hours)

#### Stage 1.1: OSM Amenity & Walk Network Extraction (`notebooks/01_extract_agartala_osm.ipynb`)
* **Tasks:**
  1. Geocode `"Agartala, Tripura, India"` via `osmnx.geocode_to_gdf` to establish the study boundary.
  2. Query 4 public service layers via `osmnx.features_from_place`:
     * **Transit:** `{"highway": ["bus_stop"], "railway": ["station", "halt"]}`
     * **Healthcare:** `{"amenity": ["hospital", "clinic"]}`
     * **Schools:** `{"amenity": ["school"]}`
     * **Parks:** `{"leisure": ["park", "garden"]}`
  3. Project point/building amenities to `EPSG:32646` to extract clean centroids, then reproject back to `EPSG:4326`. Keep `parks` as valid `Polygon`/`MultiPolygon` geometries.
  4. Download the walkable street graph (`osmnx.graph_from_place(..., network_type="walk")`), add travel times assuming $4.5\text{ km/h}$ ($1.25\text{ m/s}$) walking speed, and save the graph + street nodes.
* **Desired Outputs:**
  * `data/processed/agartala_boundary.parquet` (1 boundary polygon, `EPSG:4326`)
  * `data/processed/transit.parquet` (Point GeoDataFrame)
  * `data/processed/healthcare.parquet` (Point GeoDataFrame)
  * `data/processed/schools.parquet` (Point GeoDataFrame)
  * `data/processed/parks.parquet` (Polygon GeoDataFrame)
  * `data/processed/walk_nodes.parquet` & `data/raw/agartala_walk.graphml` (Routable street network)

#### Stage 1.2: H3 Grid Generation & DuckDB Spatial Pipeline (`notebooks/02_duckdb_h3_pipeline.ipynb`)
* **Tasks:**
  1. Generate an **H3 Resolution 9** hexagonal grid (~0.10 $\text{km}^2$ per hex, suited for neighborhood walking scale in Agartala) covering the study boundary using native `h3.geo_to_cells` and `h3.cell_to_boundary`.
  2. Load DuckDB (`INSTALL spatial; LOAD spatial;`) and execute SQL spatial joins against the GeoParquet layers transformed to `EPSG:32646`:
     * Count amenities within each hexagon and within a $500\text{ m}$ and $1000\text{ m}$ catchment (`ST_DWithin`).
     * Calculate total park area ($\text{m}^2$) intersecting each cell (`ST_Area(ST_Intersection(...))`).
     * Count walkable street nodes (`walk_nodes.parquet`) per cell as an urban activity / built-up proxy so uninhabited agricultural edges or water bodies do not skew service gap detection.
* **Desired Outputs:**
  * `data/processed/agartala_h3_metrics.parquet` — Table indexed by `h3_index` containing `geometry` (`EPSG:4326`), raw counts (`transit_500m`, `transit_1000m`, `healthcare_1000m`, `schools_1000m`), `park_area_sqm`, and `street_node_count`.

---

### Day 2: Street-Network Routing, Index Scoring & Streamlit App (~4 Hours)

#### Stage 2.1: Network Reachability & Composite Index (`notebooks/03_network_routing_and_scoring.ipynb`)
* **Tasks:**
  1. **Shortest-Path Network Distance (`NetworkX` + `OSMnx`):** Snap each H3 cell centroid and each hospital/transit point to nearest nodes in `agartala_walk.graphml`, then compute actual street-network walking time (in minutes) to the nearest healthcare facility and transit stop (`nx.multi_source_dijkstra_path_length`).
  2. **Walking Isochrones:** Generate 5-, 10-, and 15-minute walking isochrone polygons around major hospitals and transit hubs (convex hull / ego-graph buffer of reachable street nodes) for visual overlay in the dashboard.
  3. **Normalization & Spatial Smoothing:**
     * Apply `MinMaxScaler` across the 4 pillar metrics (combining network proximity + catchment density).
     * Smooth each hexagon's sub-scores across its immediate neighbors (`h3.grid_disk(cell, k=1)`) to reflect adjacent neighborhood access.
  4. **Service Gap Flagging:** Flag cells in the **bottom 25% of composite access** that sit in the **top 50% of `street_node_count`** as **High-Priority Service Deserts**.
* **Desired Outputs:**
  * `data/processed/agartala_h3_scored.parquet` — Final scored GeoParquet containing normalized sub-scores (`score_transit`, `score_healthcare`, `score_schools`, `score_parks`), `walk_min_to_hospital`, `walk_min_to_transit`, `composite_score`, `is_service_desert` (boolean), and `geometry`.
  * `data/processed/service_isochrones.parquet` — 5/10/15-minute walking catchment polygons for healthcare and transit hubs.

#### Stage 2.2: Interactive Streamlit Dashboard & Packaging (`app.py` & `README.md`)
* **Tasks:**
  1. Build `app.py` using `@st.cache_data` to load `agartala_h3_scored.parquet` and `service_isochrones.parquet`.
  2. **Interactive Controls:**
     * Sidebar weight sliders (0.0 to 1.0) for **Transit**, **Healthcare**, **Schools**, and **Parks** that dynamically recalculate the composite index in real time.
     * Map mode selector: **Composite Livability Index**, **Street-Network Walk Time (Minutes)**, **Service Desert Hotspots**, and **10-Min Walking Isochrones**.
     * Interactive tooltip showing cell ID, composite score, nearest hospital walk time (mins), and amenity counts.
  3. Capture 3 high-resolution screenshots from the running app, write `README.md` with key spatial findings for Agartala, pin `requirements.txt`, and push to GitHub.
* **Desired Outputs:**
  * Working `app.py` deployable to Streamlit Community Cloud.
  * Complete GitHub repository (`Agartala-H3-Access`) with documented methodology, reproducible notebooks, and visual insights.