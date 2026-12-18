# AgartalaGrid-GIS — Architecture

Python GIS backend (FastAPI) + React + MapLibre frontend for Agartala pedestrian accessibility.

## Architecture

- **Backend:** `src/api.py` — FastAPI app serving parquet outputs as JSON/GeoJSON
- **Frontend:** React 19 + Vite + MapLibre GL + Tailwind CSS
- **Data:** GeoParquet outputs in `data/processed/` produced by `notebooks/`

## Endpoints

| Endpoint | Description |
|----------|-------------|
| `GET /live` | Process liveness check → `{"status":"alive"}` |
| `GET /health` | Readiness: 200 if all parquets loaded + row counts; 503 otherwise |
| `GET /api/boundary` | Agartala boundary GeoJSON FeatureCollection (EPSG:4326) |
| `GET /api/amenities?category=X` | Amenity points GeoJSON, optional `?category=` filter |
| `GET /api/h3_blocks` | Scored H3 blocks JSON list (no WKB; hex boundaries derived client-side via h3-js) |

## Data Pipeline

Run notebooks in order to produce parquet outputs:

1. `notebooks/01_extract_agartala_osm.ipynb` — boundary, amenities, walk graph
2. `notebooks/02_duckdb_h3_pipeline.ipynb` — H3 grid + amenity counts
3. `notebooks/03_network_routing_and_scoring.ipynb` — network snapping + walkability scores → `h3_walk_accessibility_res9.parquet`

## Run Locally

### Backend (terminal 1)
```powershell
# Activate .h3venv, then:
.h3venv\Scripts\python.exe -m pip install -r requirements-api.txt
.h3venv\Scripts\python.exe -m uvicorn src.api:app --port 8000
```

### Frontend (terminal 2)
```powershell
cd <frontend-dir>
npm install --legacy-peer-deps
npm run dev   # http://localhost:3000, proxies /api to localhost:8000
```

## Project Structure

```
AgartalaGrid-GIS/
├── src/
│   ├── __init__.py        # Constants (CRS, H3 res, walk params)
│   ├── crs_h3.py          # CRS helpers, H3 grid, schema normalization
│   ├── routing.py         # Walk graph, KD-tree snapping, scoring
│   ├── spatial_db.py      # DuckDB spatial registration + aggregation
│   ├── viz.py             # Folium rendering utilities
│   └── api.py             # FastAPI backend (NEW)
├── app.py                 # Entrypoint: `uvicorn app:app` (NEW)
├── requirements-api.txt   # FastAPI runtime deps (NEW)
├── data/
│   ├── raw/
│   │   └── agartala_boundary.geojson  # Boundary source (traced from AMC ward map; committed)
│   └── processed/                     # GeoParquet outputs (gitignored)
├── notebooks/             # Pipeline notebooks (read-only)
├── docs/
└── frontend/              # React + MapLibre app (separate repo/zip)
```

## Boundary data

The Agartala Municipal Corporation boundary is read from `data/raw/agartala_boundary.geojson` (traced from the official AMC ward map; approximate). Notebook 01 reads this file and raises `FileNotFoundError` if it is missing — there is **no hull or bbox fallback**.

To replace it with the official AMC ward shapefile:

1. Dissolve the ward polygons into a single Polygon/MultiPolygon in EPSG:4326.
2. Save as `data/raw/agartala_boundary.geojson` (it is git-tracked via a `!data/raw/agartala_boundary.geojson` exception to the `*.geojson` ignore rule).
3. Re-run notebooks 01, 02 and 03 in order to regenerate `data/processed/agartala_boundary.parquet` and all downstream parquets.

## CRS

- **EPSG:4326** — all web-facing geometries (boundary, amenities, H3 centroids)
- **EPSG:32646** (UTM 46N) — metric routing, snapping, area calculations
