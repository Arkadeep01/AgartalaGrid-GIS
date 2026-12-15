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

### Day 1: Data Extraction, Street Graph & DuckDB Spatial Joins

#### Stage 1.1: OSM Amenity & Walk Network Extraction (`notebooks/01_extract_agartala_osm.ipynb`)
* **Tasks:**
  1. Establish the Agartala study boundary in `EPSG:4326` via `osmnx.geocode_to_gdf`, trying AMC/Agartala queries first and falling back to a local walk-network hull or study box if polygon geocoding/Overpass is unavailable.
  2. Query 4 public-service layers from the study polygon via `osmnx.features_from_polygon`:
     * **Transit:** `{"highway": ["bus_stop"], "railway": ["station", "halt"], "amenity": ["bus_station"]}`
     * **Healthcare:** `{"amenity": ["hospital", "clinic", "doctors"]}`
     * **Schools:** `{"amenity": ["school"]}`
     * **Parks:** `{"leisure": ["park", "garden", "recreation_ground"]}`
  3. Project point/building amenities to `EPSG:32646` to compute representative centroids, then reproject back to `EPSG:4326`. Keep `parks` as valid `Polygon`/`MultiPolygon` geometries (with `park_area_m2`).
  4. Download the walkable street graph from the study polygon (`osmnx.graph_from_polygon(..., network_type="walk")`) with Overpass endpoint fallbacks/retries, save the GraphML, then export walk nodes/edges to GeoParquet. Edge records include `length_m`, `walk_sec`, and `walk_min` using an assumed pedestrian speed of `1.33 m/s` (~4.8 km/h).
* **Outputs:**
  * `data/processed/agartala_boundary.parquet` (study boundary, `EPSG:4326`)
  * `data/processed/transit.parquet` (point layer)
  * `data/processed/healthcare.parquet` (point layer)
  * `data/processed/schools.parquet` (point layer)
  * `data/processed/parks.parquet` (polygon layer with `park_area_m2`)
  * `data/processed/agartala_walk.graphml` (walk graph)
  * `data/processed/walk_nodes.parquet` and `data/processed/walk_edges.parquet` (routable walk network)

#### Stage 1.2: H3 Grid Generation & DuckDB Spatial Pipeline (`notebooks/02_duckdb_h3_pipeline.ipynb`)
* **Tasks:**
  1. Generate an **H3 Resolution 9** hexagonal grid covering the study boundary (H3 cell polygons/centroids in `EPSG:4326`, area computed in `EPSG:32646`).
  2. Load DuckDB (`INSTALL spatial; LOAD spatial;`), register the H3 grid and amenity/network layers, and run SQL spatial joins in `EPSG:32646`:
     * Count transit features intersecting a 150 m buffer around each H3 cell (`ST_Intersects(ST_Buffer(...))`).
     * Count healthcare, school, and park features intersecting a 300 m buffer around each H3 cell.
  3. Save the H3 building-block table and render static/interactive maps for inspection.
* **Outputs:**
  * `data/processed/h3_blocks_res9.parquet` ? H3 building blocks (`h3_index`, `h3_res`, `centroid_lat`, `centroid_lon`, `area_m2`, `geometry`) with amenity counts (`transit_count`, `healthcare_count`, `school_count`, `park_count`).

---

### Day 2: Network Routing & Walkability Scoring

#### Stage 2.1: Network Reachability & Scoring (`notebooks/03_network_routing_and_scoring.ipynb`)
* **Tasks:**
  1. Load `h3_blocks_res9.parquet`, `walk_nodes.parquet`, `walk_edges.parquet`, and amenity layers from `data/processed/`.
  2. Build a pedestrian `NetworkX` graph from the saved walk nodes/edges (projected to `EPSG:32646`; edge travel time derived from `length_m` and `WALK_SPEED_MPS = 1.33`).
  3. Snap H3 block centroids and amenity points to nearest walk-network nodes.
  4. For each amenity category (transit, healthcare, schools, parks), compute shortest network distance to the nearest amenity using `nx.multi_source_dijkstra_path_length` on the reversed graph.
  5. Convert distances to walking minutes and a 0?100 distance-decay accessibility score (`max_walk_m = 1200`); compute `walkability_score` as the mean of available category scores.
* **Outputs:**
  * `data/processed/h3_walk_accessibility_res9.parquet` ? scored H3 blocks with per-category walk distance/time/score fields (e.g., `healthcare_walk_m`, `healthcare_walk_min`, `healthcare_access_score`) and overall `walkability_score`.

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