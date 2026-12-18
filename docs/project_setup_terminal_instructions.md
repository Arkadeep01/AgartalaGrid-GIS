# Project Setup & Run Instructions - FastAPI Backend + React Frontend

This guide covers running the Python FastAPI backend and the React MapLibre frontend for AgartalaGrid-GIS.

## Architecture

- **Backend:** FastAPI (`src/api.py`), served by uvicorn on port 8000
- **Frontend:** React 19 + Vite + MapLibre GL, served on port 3000
- **Data:** GeoParquet outputs in `data/processed/` from `notebooks/`

## 1. Backend Setup

Create/activate `.h3venv` and install API dependencies:

```powershell
# From D:\AgartalaGrid-GIS
python -m venv .h3venv
.\.h3venv\Scripts\Activate.ps1
.h3venv\Scripts\python.exe -m pip install -r requirements-api.txt
```

## 2. Data Pipeline (run notebooks first)

Before running notebooks, place the boundary source at `data/raw/agartala_boundary.geojson` (Polygon/MultiPolygon, EPSG:4326, traced from the AMC ward map). Notebook 01 reads this file and raises `FileNotFoundError` if missing — there is **no hull or bbox fallback**.

Run notebooks in order to produce parquet outputs:


1. `notebooks/01_extract_agartala_osm.ipynb` - boundary, amenities, walk graph
2. `notebooks/02_duckdb_h3_pipeline.ipynb` - H3 grid + amenity counts
3. `notebooks/03_network_routing_and_scoring.ipynb` - network scoring -> `h3_walk_accessibility_res9.parquet`

## 3. Run Backend

```powershell
.h3venv\Scripts\python.exe -m uvicorn src.api:app --port 8000
```

Verify:
- `http://localhost:8000/live` -> `{"status":"alive"}`
- `http://localhost:8000/health` -> readiness with row counts
- `http://localhost:8000/api/h3_blocks` -> scored blocks JSON

## 4. Run Frontend

From the frontend directory:

```powershell
npm install --legacy-peer-deps
npm run dev      # http://localhost:3000
```

Vite proxies `/api`, `/live`, `/health` to `http://localhost:8000`.

## 5. Environment Variables

| Variable | Default | Purpose |
|----------|---------|---------|
| `ALLOWED_ORIGINS` | `http://localhost:3000` | CORS origins for the FastAPI backend |
| `ALLOWED_ORIGIN_REGEX` | (unset) | Optional regex for CORS origins (e.g. Vercel preview URLs) |
| `DATA_DIR` | `./data/processed` (relative to `src/api.py`) | Directory containing parquet outputs |
| `VITE_API_BASE_URL` | `` (same-origin) | Frontend API base URL (build-time; set in Vercel project settings) |
