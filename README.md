# AgartalaGrid-GIS

Pedestrian livability and H3 Resolution-9 walking reachability for Agartala, Tripura.

## Architecture

- **Backend:** Python FastAPI serving GeoParquet outputs as JSON/GeoJSON
- **Frontend:** React 19 + Vite + MapLibre GL + Tailwind CSS
- **Pipeline:** OSMnx -> DuckDB Spatial -> H3 grid -> NetworkX scoring -> GeoParquet

## Quick Start

### Backend (port 8000)
```powershell
.h3venv\Scripts\python.exe -m pip install -r requirements-api.txt
.h3venv\Scripts\python.exe -m uvicorn src.api:app --port 8000
```

### Frontend (port 3000)
```powershell
cd frontend
npm install --legacy-peer-deps
npm run dev
```

## Endpoints

- `GET /live` - liveness
- `GET /health` - readiness with dataset row counts
- `GET /api/boundary` - Agartala boundary GeoJSON (EPSG:4326)
- `GET /api/amenities?category=X` - amenity points GeoJSON (`transit|healthcare|schools|parks`)
- `GET /api/h3_blocks` - scored H3 blocks JSON

## Environment

- `ALLOWED_ORIGINS` - CORS allowlist for backend (default `http://localhost:3000`)
- `ALLOWED_ORIGIN_REGEX` - optional regex for preview origins (e.g. Vercel)
- `DATA_DIR` - override parquet data directory (default `data/processed`)
- `VITE_API_BASE_URL` - frontend API base URL. **Build-time only**: set this in the Vercel project settings (or at build) so the value is baked into the bundle.

## Data Prerequisites

Run `notebooks/01` -> `02` -> `03` to produce `data/processed/*.parquet` before starting the backend.

### Boundary data

The Agartala Municipal Corporation boundary is read from `data/raw/agartala_boundary.geojson` (traced from the official AMC ward map; approximate). It must be a Polygon or MultiPolygon in EPSG:4326.

- Notebook 01 reads this file and raises `FileNotFoundError` if it is missing — there is **no hull or bbox fallback**.
- To replace it with the official AMC ward shapefile: dissolve the wards into one geometry, save as `data/raw/agartala_boundary.geojson`, then re-run notebooks 01, 02 and 03 in order.

### Place names

Block area names come from OSM place nodes (suburb, neighbourhood, quarter, village, hamlet, locality, town) fetched via Overpass and saved to `data/processed/localities.csv` by `scripts/fetch_places.py`. Each block is labelled with the nearest place within 1.5 km (approximate, not official wards). To regenerate: run `python scripts/fetch_places.py`. To edit names manually, modify `data/processed/localities.csv` (columns: name, place, lat, lon) and restart the backend.

